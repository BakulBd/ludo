import { randomUUID } from 'node:crypto'
import test, { type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { choose } from '../server/bot.ts'
import { defaults } from '../shared/game.ts'
import type { Fans, Watcher } from '../shared/protocol.ts'
import { boot, client, group, wait, type Client } from './client.ts'

type News = { code: string; count: number; people: Watcher[]; fans: Fans }
async function table(t: TestContext, n: number, teams = false) {
  let now = Date.now()
  const app = await boot(':memory:', undefined, () => now)
  t.after(app.close)
  const players = await group(app.url, n, teams)
  await players[0].cmd('rules', { rules: { ...defaults, sprint: true, ranked: false } })
  const heard: News[] = []
  players[0].s.on('audience', (e: News) => heard.push(e))
  return {
    url: app.url,
    players,
    code: players[0].v.code,
    // What the first player last heard about the audience.
    news: () => heard.at(-1)!,
    advance: (ms: number) => {
      now += ms
    },
    async watch(name: string, avatar = 1) {
      const c = await client(app.url)
      const reply = await c.cmd('spectate', { code: players[0].v.code, name, avatar })
      assert.equal(reply.error, undefined)
      return Object.assign(c, { id: reply.state!.watchId! })
    },
    async finish(all: Client[] = players) {
      let v = (await all[0].cmd('sync')).state!
      while (v.game!.phase !== 'finished') {
        const g = v.game!
        now = Math.max(now, g.ready + 10)
        const actor = all.find((p) => p.v.me === g.turn)!
        const reply = await actor.cmd(g.phase === 'roll' ? 'roll' : 'move', {
          id: g.id,
          v: v.v,
          token: g.phase === 'move' ? choose(g) : undefined,
        })
        assert.equal(reply.error, undefined)
        v = reply.state!
      }
      await wait()
    },
  }
}
const names = (c: Client) => c.v.players.map((p) => p?.name).filter(Boolean)

test('spectators are listed by name and take free seats in the next match in the order they asked', async (t) => {
  const f = await table(t, 2)
  const [h, p] = f.players
  await h.cmd('start')
  const first = await f.watch('Aria', 4)
  const second = await f.watch('Kai')
  const third = await f.watch('Luna')
  await wait()
  assert.deepEqual(
    f.news().people.map((x) => [x.name, x.avatar, x.next]),
    [
      ['Aria', 4, undefined],
      ['Kai', 1, undefined],
      ['Luna', 1, undefined],
    ],
  )
  assert.doesNotMatch(JSON.stringify(f.news()), /uid|arrival|sender|portrait/)
  const v = h.v.v
  for (const c of [second, first, third, second]) assert.equal((await c.cmd('queue')).error, undefined)
  await wait()
  assert.deepEqual(
    f.news().people.map((x) => [x.name, x.next]),
    [
      ['Aria', 2],
      ['Kai', 1],
      ['Luna', 3],
    ],
  )
  assert.equal(h.v.v, v, 'asking for a seat never refuses somebody’s move')
  await f.finish()
  assert.equal(first.v.spectating, true, 'nobody is seated before the players decide')
  await h.cmd('rematch')
  await p.cmd('rematch')
  await wait()
  assert.equal(h.v.game!.phase, 'roll')
  assert.equal(h.v.game!.order.length, 4)
  assert.deepEqual(names(h).sort(), ['Aria', 'Kai', 'player0', 'player1'])
  assert(first.v.me >= 0 && !first.v.spectating)
  assert(second.v.me >= 0)
  assert.equal(third.v.spectating, true)
  assert.deepEqual(
    f.news().people.map((x) => [x.name, x.next]),
    [['Luna', 1]],
  )
  // The new players have the room chat, the spectator still does not.
  const heard: string[] = []
  third.s.onAny((name, e) => heard.push(name + JSON.stringify(e)))
  const got = new Promise<{ message: { body: string } }>((ok) => first.s.once('message', ok))
  await h.cmd('chat', { body: 'welcome in' })
  assert.equal((await got).message.body, 'welcome in')
  assert(!heard.join().includes('welcome in'))
  assert.equal((await third.cmd('chat', { body: 'hi' })).error, 'observer')
  // A full table keeps its players.
  const all = [h, p, first, second]
  await f.finish(all)
  for (const c of all) await c.cmd('rematch')
  await wait()
  assert.equal(h.v.game!.phase, 'roll')
  assert(!names(h).includes('Luna'))
  assert.equal(third.v.spectating, true)
})

test('a place in line ends with its owner, and a team match is completed from the line', async (t) => {
  const f = await table(t, 4, true)
  const [h, , , last] = f.players
  await h.cmd('start')
  const gone = await f.watch('Gone')
  const next = await f.watch('Next')
  await gone.cmd('queue')
  await next.cmd('queue')
  // Two windows of one person are one spectator, and closing one keeps the place.
  const tab = await client(f.url, next.cookie)
  await tab.cmd('spectate', { code: f.code, name: 'Next', avatar: 1 })
  await wait()
  assert.equal(f.news().count, 2)
  next.s.disconnect()
  gone.s.disconnect()
  await wait()
  assert.deepEqual(
    f.news().people.map((x) => [x.name, x.next]),
    [['Next', 1]],
  )
  await f.finish()
  await last.cmd('leave')
  for (const c of f.players.slice(0, 3)) await c.cmd('rematch')
  await wait()
  assert.equal(h.v.game!.phase, 'roll')
  assert.equal(h.v.mode, 'teams')
  assert(names(h).includes('Next') && !names(h).includes('player3'))
  assert(tab.v.me >= 0)
})

test('asking in a lobby gives a seat right away, and a spectator inherits a room everyone left', async (t) => {
  const f = await table(t, 2)
  const [h, p] = f.players
  const a = await f.watch('Aria')
  const reply = await a.cmd('queue')
  assert.equal(reply.error, undefined)
  await wait()
  assert(a.v.me >= 0)
  assert.deepEqual(names(h).sort(), ['Aria', 'player0', 'player1'])
  await a.cmd('leave')
  await h.cmd('start')
  const b = await f.watch('Kai')
  await b.cmd('queue')
  await b.cmd('queue', { open: false })
  await wait()
  assert.equal(f.news().people[0].next, undefined)
  await b.cmd('queue')
  await f.finish()
  await h.cmd('leave')
  await p.cmd('leave')
  await wait()
  assert.equal(b.v.game, null)
  assert(b.v.players[b.v.me]!.host)
  assert.deepEqual(names(b), ['Kai'])
})

test('the host removes a spectator for good and quiets their emojis, unless staff quieted them', async (t) => {
  const f = await table(t, 2)
  const [h, p] = f.players
  const fan = await f.watch('Fan')
  await h.cmd('start')
  const v = h.v.v
  assert.equal((await p.cmd('dismiss', { watcher: fan.id })).error, 'host')
  assert.equal((await fan.cmd('dismiss', { watcher: fan.id })).error, 'observer')
  const cheer = new Promise<{ name: string; from: string }>((ok) => p.s.once('cheer', ok))
  await fan.cmd('react', { emoji: 1 })
  assert.deepEqual([(await cheer).from, (await cheer).name], ['audience', 'Fan'])
  assert.equal((await h.cmd('audience', { quiet: true, open: false })).error, 'invalid')
  assert.equal((await h.cmd('audience', { quiet: true })).error, undefined)
  assert.equal((await fan.cmd('react', { emoji: 1 })).error, 'quiet')
  assert.equal((await h.cmd('audience', { quiet: false })).error, undefined)
  const before = h.v.v
  assert(before > v)
  const told = new Promise<string[]>((ok) => fan.s.once('gone', (...args: string[]) => ok(args)))
  assert.equal((await h.cmd('dismiss', { watcher: fan.id })).error, undefined)
  assert.deepEqual(await told, [f.code, 'removed'])
  await wait()
  assert.equal(h.v.v, before)
  assert.equal(f.news().count, 0)
  assert.equal((await fan.cmd('spectate', { code: f.code, name: 'Fan' })).error, 'removed')
  const again = await client(f.url, fan.cookie)
  assert.equal((await again.cmd('join', { code: f.code, name: 'Other name' })).error, 'removed')
  // Everybody else can still watch.
  await f.watch('Kai')
})

test('players see how many spectators are on their side, and never who', async (t) => {
  const f = await table(t, 2)
  const [h, p] = f.players
  await h.cmd('start')
  const [a, b] = [await f.watch('Aria'), await f.watch('Luna')]
  const [mine, other] = [h.v.me, p.v.me]
  let last: Fans | undefined
  const events: string[] = []
  p.s.on('fans', (e: { fans: Fans }) => {
    last = e.fans
    events.push(JSON.stringify(e))
  })
  p.s.on('audience', (e: News) => (last = e.fans))
  const count = async () => {
    await wait()
    assert.equal(last?.match, h.v.game!.id)
    return [last!.seats[mine], last!.seats[other]]
  }
  const v = h.v.v
  assert.equal((await a.cmd('support', { a: mine })).error, undefined)
  await b.cmd('support', { a: mine })
  assert.deepEqual(await count(), [2, 0])
  await b.cmd('support', { a: other })
  assert.deepEqual(await count(), [1, 1], 'a switch moves the supporter')
  const heard = events.length
  await b.cmd('support', { a: other })
  await wait()
  assert.equal(events.length, heard, 'the same side again is no news')
  assert.doesNotMatch(events.join(), /Aria|Luna|watcher|name|uid/)
  assert.equal(h.v.v, v, 'supporting never refuses somebody’s move')

  // Two windows of one person are one supporter, on the side chosen last.
  const tab = await client(f.url, b.cookie)
  await tab.cmd('spectate', { code: f.code, name: 'Luna', avatar: 1 })
  f.advance(1000)
  await tab.cmd('support', { a: mine })
  assert.deepEqual(await count(), [2, 0])
  tab.s.disconnect()
  assert.deepEqual(await count(), [1, 1])

  // The side ends with the connection. The page tells it again after a new one.
  b.s.disconnect()
  assert.deepEqual(await count(), [1, 0])
  const back = await client(f.url, b.cookie)
  const seen = await back.cmd('spectate', { code: f.code, name: 'Luna', avatar: 1 })
  assert.equal(seen.state!.fans!.seats[mine], 1, 'a spectator who enters sees the numbers at once')
  await back.cmd('support', { a: other })
  assert.deepEqual(await count(), [1, 1])
  assert.deepEqual((await h.cmd('sync')).state!.fans!.seats, last!.seats)
  await back.cmd('support')
  assert.deepEqual(await count(), [1, 0], 'nobody’s side')

  // Only a seat of this match counts, and players cannot support anybody.
  const empty = [0, 1, 2, 3].find((i) => i !== mine && i !== other)!
  assert.equal((await back.cmd('support', { a: empty })).error, 'stale')
  assert.equal((await back.cmd('support', { a: mine, id: randomUUID() })).error, 'stale')
  assert((await h.cmd('support', { a: mine })).error)
  assert.deepEqual(await count(), [1, 0])
  await a.cmd('unwatch', { code: f.code })
  assert.deepEqual(await count(), [0, 0])

  // The next match starts without sides.
  await back.cmd('support', { a: mine })
  await f.finish()
  await h.cmd('rematch')
  await p.cmd('rematch')
  await wait()
  assert.deepEqual((await h.cmd('sync')).state!.fans, { match: h.v.game!.id, seats: [0, 0, 0, 0] })
})

test('a short loss of connection keeps the place in line, a long one or leaving does not', async (t) => {
  const f = await table(t, 4)
  await f.players[0].cmd('start')
  const [a, b, c] = [await f.watch('Aria'), await f.watch('Luna'), await f.watch('Zed')]
  for (const w of [a, b, c]) await w.cmd('queue', { code: f.code, open: true })
  const order = () =>
    f
      .news()
      .people.filter((p) => p.next)
      .sort((x, y) => x.next! - y.next!)
      .map((p) => p.name)
  await wait()
  assert.deepEqual(order(), ['Aria', 'Luna', 'Zed'])
  a.s.disconnect()
  await wait()
  assert.deepEqual(order(), ['Luna', 'Zed'], 'an absent spectator is not shown')
  f.advance(20000)
  const back = await client(f.url, a.cookie)
  const seen = await back.cmd('spectate', { code: f.code, name: 'Aria', avatar: 1 })
  assert.equal(seen.state!.audience!.find((p) => p.name === 'Aria')!.next, 1, 'the old place is back')
  back.s.disconnect()
  await wait()
  f.advance(60001)
  const late = await client(f.url, a.cookie)
  const lost = await late.cmd('spectate', { code: f.code, name: 'Aria', avatar: 1 })
  assert.equal(lost.state!.audience!.find((p) => p.name === 'Aria')!.next, undefined, 'a minute is the limit')
  await b.cmd('unwatch', { code: f.code })
  await b.cmd('spectate', { code: f.code, name: 'Luna', avatar: 1 })
  await wait()
  assert.deepEqual(order(), ['Zed'], 'leaving gives the place up')
})

test('a free seat skips whoever is away and is taken when they return', async (t) => {
  const f = await table(t, 2)
  await f.players[0].cmd('start')
  const [a, b] = [await f.watch('Aria'), await f.watch('Luna')]
  for (const w of [a, b]) await w.cmd('queue', { code: f.code, open: true })
  await f.finish()
  a.s.disconnect()
  await wait()
  await f.players[0].cmd('leave')
  await f.players[1].cmd('sync')
  await f.players[1].cmd('leave')
  await b.cmd('queue', { code: f.code, open: true })
  assert.equal(b.v.game, null)
  const names = () => b.v.players.flatMap((p) => (p ? [p.name] : []))
  assert.deepEqual(names(), ['Luna'])
  const back = await client(f.url, a.cookie)
  await back.cmd('spectate', { code: f.code, name: 'Aria', avatar: 1 })
  await wait(80)
  assert.deepEqual(names().sort(), ['Aria', 'Luna'])
  const seated = (await back.cmd('sync')).state!
  assert(seated.me >= 0 && !seated.spectating)
})
