import test, { type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { choose } from '../server/bot.ts'
import { defaults } from '../shared/game.ts'
import { boot, client, group, wait, type Client } from './client.ts'
import { DatabaseSync } from 'node:sqlite'
import { cohort, outcomes } from '../server/outcomes.ts'
import type { RecordRoom } from '../server/service.ts'

const sprint = { ...defaults, sprint: true }
// The server clock and its turn timers run many times faster than real time.
const speed = 200
async function rig(t: TestContext, n: number, fast = false) {
  const base = Date.now()
  let shift = 0
  const clock = () => base + shift + (fast ? (performance.now() - from) * speed : Date.now() - base)
  const from = performance.now()
  if (fast) {
    const real = globalThis.setTimeout
    t.mock.method(globalThis, 'setTimeout', (fn: () => void, ms = 0, ...rest: []) =>
      // Longer waits belong to the sockets.
      real(fn, ms > 5 && ms < 9000 && ms !== 3000 ? ms / speed : ms, ...rest),
    )
  }
  const app = await boot(':memory:', undefined, () => Math.floor(clock()))
  t.after(app.close)
  const players = await group(app.url, n)
  await players[0].cmd('rules', { rules: sprint })
  return {
    app,
    players,
    code: players[0].v.code,
    advance: (ms: number) => void (shift += ms),
    // Plays every person's turn. The server plays the computers.
    async finish(people: Client[] = players) {
      for (let n = 0; ; n++) {
        assert(n < 20000, 'the match ends')
        const v = people.map((p) => p.v).sort((a, b) => b.v - a.v)[0]
        const g = v.game!
        if (g.phase === 'finished') return v
        const actor = people.find((p) => p.v.me === g.turn)
        if (actor) {
          if (!fast) shift += Math.max(0, g.ready + 10 - clock())
          else if (clock() < g.ready) {
            await wait(1)
            continue
          }
          const reply = await actor.cmd(g.phase === 'roll' ? 'roll' : 'move', {
            id: g.id,
            v: v.v,
            token: g.phase === 'move' ? choose(g) : undefined,
          })
          assert.equal(reply.error, undefined)
        } else await wait(1)
      }
    },
  }
}
const kinds = (c: Client) => c.v.players.map((p) => (!p ? '-' : p.bot === undefined ? 'P' : p.bot)).join('')

test('a host alone fills the table with computers, and friends take their seats', async (t) => {
  const f = await rig(t, 1)
  const [host] = f.players
  assert.equal((await host.cmd('start')).error, 'players')
  assert.equal((await host.cmd('computer', { open: true })).error, 'invalid', 'a level is needed')
  assert.equal((await host.cmd('computer', { open: true, level: 1 })).error, undefined)
  assert.equal(kinds(host), '111P')
  const names = host.v.players.map((p) => p!.name)
  assert.equal(new Set(names).size, 4)
  await host.cmd('computer', { level: 2 })
  assert.equal(kinds(host), '222P', 'one level for all')
  await host.cmd('computer', { open: false, a: 0 })
  assert.equal(kinds(host), '-22P')
  assert.equal(
    (await host.cmd('computer', { open: false, a: 3 })).error,
    'invalid',
    'a person is no computer',
  )

  const friend = await client(f.app.url)
  assert.equal((await friend.cmd('computer', { code: f.code, open: true, level: 0 })).error, 'seat')
  await friend.cmd('join', { code: f.code, name: 'Kai' })
  await host.cmd('sync')
  assert.equal(kinds(host), 'P22P', 'an empty seat goes first')
  assert.equal((await friend.cmd('computer', { open: false })).error, 'host')
  const two = await client(f.app.url)
  await two.cmd('join', { code: f.code, name: 'Aria' })
  const three = await client(f.app.url)
  await three.cmd('join', { code: f.code, name: 'Luna' })
  const four = await client(f.app.url)
  assert.equal((await four.cmd('join', { code: f.code, name: 'Zed' })).error, 'full')
  await host.cmd('sync')
  assert.equal(kinds(host), 'PPPP', 'friends replace computers')
  const room = await (await fetch(f.app.url + '/api/room/' + f.code)).json()
  assert.equal(room.size, 4)
})

test('a host who is alone starts a match with computers in one step', async (t) => {
  const f = await rig(t, 1)
  const [host] = f.players
  await host.cmd('computer', { open: true, level: 2, a: 0 })
  const before = host.v.v
  assert.equal((await host.cmd('start', { level: 2 })).error, undefined)
  assert.equal(kinds(host), '222P', 'computers take every free seat')
  assert.equal(host.v.game!.order.length, 4)
  assert.equal(host.v.v, before + 1, 'nobody can come in between the two')
  // A second tap that was already on its way does not start another match.
  const { id } = host.v.game!
  assert.equal((await host.cmd('start', { level: 2, v: before })).error, 'stale')
  assert.equal((await host.cmd('sync')).state!.game!.id, id)
})
test('a friend who joins at the same moment keeps the seat, and the host starts by hand', async (t) => {
  const f = await rig(t, 1)
  const [host] = f.players
  const { v } = host.v
  const friend = await client(f.app.url)
  await friend.cmd('join', { code: f.code, name: 'Kai' })
  assert.equal((await host.cmd('start', { level: 1, v })).error, 'stale', 'the host saw an older table')
  await host.cmd('sync')
  assert.equal(host.v.game, null)
  assert.equal((await host.cmd('start', { level: 1 })).error, 'invalid', 'two people decide for themselves')
  assert.equal(host.v.players.filter(Boolean).length, 2)
  assert.equal((await host.cmd('start')).error, undefined)
  assert.equal(host.v.game!.order.length, 2)
})
test('the daily counts know matches with computers and hosts who left alone', () => {
  const db = new DatabaseSync(':memory:')
  const counts = outcomes(db, () => 100)
  const person = { name: 'Host' },
    computer = { name: 'Nova', bot: 1 }
  const room = (players: object[], game: object | null = null) =>
    ({
      cohort: cohort(100, false),
      rules: { sprint: true },
      mode: 'classic',
      players,
      game,
    }) as unknown as RecordRoom
  const play = (r: RecordRoom, players: object[]) => {
    const next = { ...structuredClone(r), players, game: { id: 'g', phase: 'roll', last: null } }
    counts.record(next as unknown as RecordRoom, r)
    return next as unknown as RecordRoom
  }
  // Left alone, alone with computers, and with a friend who came and went.
  const lonely = room([person])
  counts.record(lonely)
  counts.closed(lonely)
  const solo = room([person])
  counts.record(solo)
  counts.closed(play(solo, [person, computer]))
  const pair = room([person, { name: 'Kai' }])
  counts.record(pair)
  counts.closed({ ...pair, players: [pair.players[0]] } as RecordRoom)
  counts.closed(undefined)
  const n = (event: string) =>
    counts
      .report()
      .rows.filter((r) => r.event === event)
      .reduce((sum, r) => sum + r.n, 0)
  assert.deepEqual(['rooms', 'pair', 'starts', 'computers', 'alone'].map(n), [3, 1, 1, 1, 1])
  assert.equal(counts.report().rows.find((r) => r.event === 'computers')!.mode, 'Sprint Classic')
  db.close()
})
test('computers play a whole match, never rank, and are ready for a rematch', async (t) => {
  const f = await rig(t, 1, true)
  const [host] = f.players
  await host.cmd('computer', { open: true, level: 2, a: 1 })
  assert.equal((await host.cmd('start')).error, undefined)
  assert.equal(host.v.game!.order.length, 2)
  const v = await f.finish()
  assert(!v.game!.last!.auto, 'a computer’s own move is not a stand-in move')
  const board = await host.s.timeout(3000).emitWithAck('standings', 'all')
  assert.equal(board.total, 0, 'no leaderboard points')
  const id = v.game!.id
  await host.cmd('rematch')
  assert.notEqual(host.v.game!.id, id)
  assert.equal(host.v.game!.phase, 'roll')
  assert.equal(host.v.players.filter((p) => p?.bot === 2).length, 1)
  // The room does not live on for computers.
  await f.finish()
  await host.cmd('leave')
  assert.equal((await fetch(f.app.url + '/api/room/' + f.code)).status, 404)
})

test('a computer never becomes host, and 2v2 can be completed with computers', async (t) => {
  const f = await rig(t, 2, true)
  const [host, friend] = f.players
  await host.cmd('mode', { mode: 'teams' })
  assert.equal((await host.cmd('start')).error, 'players')
  await host.cmd('computer', { open: true, level: 0 })
  await friend.cmd('sync')
  await host.cmd('leave')
  await friend.cmd('sync')
  assert.equal(friend.v.players[friend.v.me]!.host, true)
  await friend.cmd('computer', { open: true, level: 0 })
  assert.equal((await friend.cmd('start')).error, undefined)
  await f.finish([friend])
})

test('computers keep playing after a server restart', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'computers-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const file = join(dir, 'x.sqlite')
  const app = await boot(file)
  const [host] = await group(app.url, 1)
  const code = host.v.code
  await host.cmd('computer', { open: true, level: 1 })
  await host.cmd('start')
  host.s.disconnect()
  await app.close()
  const again = await boot(file)
  t.after(again.close)
  const back = await client(again.url, host.cookie)
  await back.cmd('sync', { code })
  assert(back.v.players.every((p) => p!.online))
  assert.equal(back.v.players.filter((p) => p!.bot === 1).length, 3)
  assert.notEqual(back.v.game!.phase, 'finished')
})

test('one silent player cannot hold up a rematch', async (t) => {
  const f = await rig(t, 3)
  const [a, b, c] = f.players
  await a.cmd('start')
  await f.finish()
  const gone: (string | undefined)[] = []
  c.s.on('gone', (_, reason?: string) => gone.push(reason))
  const id = a.v.game!.id
  await a.cmd('rematch', { id })
  assert.equal(a.v.voteBy, undefined, 'one of three is not enough')
  await b.cmd('rematch', { id })
  assert(b.v.voteBy, 'the countdown starts')
  await b.cmd('rematch', { id, open: false })
  assert.equal(b.v.voteBy, undefined, 'taking a vote back stops it')
  await b.cmd('rematch', { id })
  // Somebody who answers in time keeps the seat.
  f.advance(19000)
  await c.cmd('rematch', { id })
  assert.notEqual(c.v.game!.id, id)
  assert.equal(c.v.game!.order.length, 3)
  await f.finish()
  const second = a.v.game!.id
  await Promise.all([a, b].map((p) => p.cmd('rematch', { id: second })))
  f.advance(20001)
  await b.cmd('rematch', { id: second })
  await wait()
  await a.cmd('sync')
  assert.notEqual(a.v.game!.id, second)
  assert.equal(a.v.game!.order.length, 2)
  assert.deepEqual(gone, ['freed'])
})

test('with two players the one who answers gets a lobby instead of waiting forever', async (t) => {
  const f = await rig(t, 2)
  const [host, silent] = f.players
  await host.cmd('start')
  await f.finish()
  await silent.cmd('rematch')
  f.advance(20001)
  await silent.cmd('rematch')
  assert.equal(silent.v.game, null)
  assert.equal(silent.v.players[silent.v.me]!.host, true, 'the host seat moves on')
  assert.equal(silent.v.players.filter(Boolean).length, 1)
})
