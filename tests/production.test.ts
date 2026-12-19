import { strict as assert } from 'node:assert'
import { test, type TestContext } from 'node:test'
import { DatabaseSync, backup } from 'node:sqlite'
import { randomUUID, scryptSync } from 'node:crypto'
import { copyFileSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { defaults, goal, legal, move, moving, roll } from '../shared/game.ts'
import { type Report } from '../shared/protocol.ts'
import { interval, totals, type Funnel } from '../shared/metrics.ts'
import { playableWeights } from '../shared/odds.ts'
import { week, type ArchivePage } from '../shared/history.ts'
import { decodeLocal, localStart } from '../web/src/local.ts'
import { client, group, boot, origin, wait } from './client.ts'
const temp = (t: TestContext) => {
  const dir = mkdtempSync(join(tmpdir(), 'orbit-qa-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  return join(dir, 'test.sqlite')
}
async function server(t: TestContext, file = ':memory:', initial = Date.now()) {
  const passwords = { owner: randomUUID(), moderator: randomUUID(), viewer: randomUUID() }
  const hash = (password: string) => 'salt:' + scryptSync(password, 'salt', 32).toString('hex')
  process.env.ADMIN_HASH = hash(passwords.owner)
  process.env.ADMIN_VIEWER_HASH = hash(passwords.viewer)
  process.env.ADMIN_MODERATOR_HASH = hash(passwords.moderator)
  let now = initial
  const { url, close } = await boot(file, 900000, () => now)
  delete process.env.ADMIN_HASH
  delete process.env.ADMIN_VIEWER_HASH
  delete process.env.ADMIN_MODERATOR_HASH
  t.after(close)
  async function login(role: keyof typeof passwords) {
    let cookie = ''
    const api = (path: string, body?: object) =>
      fetch(url + '/api/admin/' + path, {
        method: body ? 'POST' : 'GET',
        headers: { origin, cookie, 'content-type': 'application/json' },
        body: body && JSON.stringify(body),
      })
    const res = await api('login', {
      username: role === 'owner' ? process.env.ADMIN_USERNAME || 'Bakul' : role,
      password: passwords[role],
    })
    assert.equal(res.status, 200)
    cookie = res.headers.get('set-cookie')!.split(';')[0]
    const report = async (): Promise<Report> => (await api('report')).json()
    const verify = async () =>
      assert.equal((await api('reauth', { password: passwords[role], reason: 'testing' })).status, 200)
    return { api, report, verify }
  }
  return { login, url, close, now: () => now, advance: (ms: number) => (now += ms) }
}
test('archive and control capabilities are scoped by role and expire after sign-out or the five-minute confirmation window', async (t) => {
  const f = await server(t)
  const [p] = await group(f.url, 2)
  await p.cmd('chat', { body: 'private sample' })
  for (const role of ['viewer', 'moderator', 'owner'] as const) {
    const { api, report, verify } = await f.login(role)
    const state = await report()
    assert.equal(state.role, role)
    assert.equal((await api('ping')).status, 204)
    assert(!JSON.stringify(state).includes('private sample'))
    if (role !== 'owner') {
      assert.equal(state.history.length, 0)
      assert.equal(state.rooms.length, Number(role === 'moderator'))
      assert.deepEqual(state.diceDefaults, [])
      for (const path of ['watch', 'history', 'history/detail', 'outcomes'])
        assert.equal((await api(path)).status, 403, path)
      for (const path of ['match', 'defaults', 'policy', 'erase', 'reauth'])
        assert.equal((await api(path, {})).status, 403, path)
      for (const cmd of [
        'rules',
        'start',
        'clear',
        'close',
        'revoke',
        'remove',
        'host',
        'swap',
        'pause',
        'resetClock',
        'enableSpectators',
        'disableSpectators',
      ])
        assert.equal((await api('manage', { cmd })).status, 403, cmd)
      const mod = role === 'moderator'
      assert.equal((await api('chat')).status, mod ? 200 : 403)
      assert.equal((await api('delete-message', { id: 999 })).status, mod ? 404 : 403)
      const mute = { cmd: 'mute', a: p.v.me, b: 0, v: p.v.v, code: p.v.code }
      assert.equal((await api('manage', mute)).status, mod ? 200 : 403)
    } else {
      assert.equal((await api('policy', {})).status, 428)
      assert.equal((await api('reauth', { password: 'bad', reason: 'testing' })).status, 401)
      await verify()
      assert.equal((await api('policy', {})).status, 400)
      f.advance(300000)
      assert.equal((await api('match', {})).status, 428)
    }
    assert.equal((await api('logout', {})).status, 200)
    assert.equal((await api('report')).status, 401)
  }
})
test('deleted messages and an erased player stay absent after restoring an earlier backup', async (t) => {
  const file = temp(t),
    snapshot = file + '.saved'
  const f = await server(t, file)
  const { api, verify, report } = await f.login('owner')
  await verify()
  const [a, b] = await group(f.url, 2)
  const key = (await report()).rooms[0].subjects[a.v.me]
  assert.equal(
    (await api('defaults', { subject: key, id: null, weights: [10, 10, 10, 10, 10, 50] })).status,
    200,
  )
  const action = randomUUID()
  await a.cmd('chat', { body: 'remove me', action })
  await a.cmd('chat', { body: 'erase with identity' })
  await b.cmd('chat', { body: 'other person' })
  const read = async (): Promise<ArchivePage> => (await api('history')).json()
  const player = (await read()).items[0].players.find((p) => p.name === 'player0')!
  const mid = (await (await api('chat?q=remove')).json()).items[0].id
  const old = new DatabaseSync(file, { readOnly: true })
  await backup(old, snapshot)
  old.close()
  const statuses = await Promise.all([api('delete-message', { id: mid }), api('delete-message', { id: mid })])
  assert.deepEqual(statuses.map((x) => x.status).sort(), [200, 404])
  await a.cmd('chat', { body: 'remove me', action })
  assert.equal((await report()).archivedMessages, 2)
  const r = (await report()).rooms[0]
  assert.equal((await api('manage', { cmd: 'close', a: 0, b: 0, v: r.v, code: r.code })).status, 200)
  assert.equal((await api('erase', { id: player.id })).status, 200)
  assert.equal((await api('erase', { id: player.id })).status, 404)
  assert.equal((await report()).archivedMessages, 1)
  await f.close()
  copyFileSync(snapshot, file)
  const next = await server(t, file, f.now() + 1)
  const owner = await next.login('owner')
  assert.deepEqual((await owner.report()).rooms, [])
  assert.deepEqual((await owner.report()).diceDefaults, [])
  const messages = await (await owner.api('chat')).json()
  assert.equal(messages.items.length, 1)
  assert.equal(messages.items[0].body, 'other person')
  assert(!JSON.stringify(await (await owner.api('history')).json()).includes('player0'))
  await next.close()
  const end = await server(t, file, f.now() + week)
  assert.equal((await (await end.login('owner')).report()).archivedMessages, 0)
  const journal = new DatabaseSync(file + '.deletions', { readOnly: true })
  assert.equal(journal.prepare('SELECT COUNT(*) AS n FROM removed').get()!.n, 0)
  journal.close()
})
test('legacy impossible dice configurations are discarded on boot without abandoning the room', async (t) => {
  for (const weights of [
    [1, 1, 1, 1, 1, 0],
    [0, 0, 0, 0, 0, 1],
    [0, 1, 0, 1, 0, 1],
    [1, 1, 1, 1, 1, 96],
    null,
  ])
    assert.equal(playableWeights(weights), false)
  const file = temp(t),
    f = await server(t, file)
  const [p] = await group(f.url, 2)
  await p.cmd('start')
  const match = p.v.game!.id
  await f.close()
  const db = new DatabaseSync(file)
  const row = db.prepare('SELECT body FROM rooms').get()!
  const room = JSON.parse(String(row.body))
  room.game.controls = { revision: 1, weights: Array(4).fill([0, 0, 0, 0, 0, 1]), swaps: 0 }
  db.prepare('UPDATE rooms SET body=?').run(JSON.stringify(room))
  db.prepare("INSERT INTO dice_defaults VALUES ('global',?,?,0,?)").run(
    randomUUID(),
    '[0,0,0,0,0,1]',
    f.now(),
  )
  db.close()
  const next = await server(t, file, f.now() + 10)
  const owner = await next.login('owner')
  const state = await owner.report()
  assert.equal(state.rooms[0].game!.id, match)
  assert.equal(state.rooms[0].game!.controls, undefined)
  assert.deepEqual(state.diceDefaults, [])
})
test('sprint handles two through four seats, partner handoff and legacy local saves', () => {
  for (const n of [2, 3, 4, 5]) {
    const profiles = Array.from({ length: Math.min(n, 4) }, (_, avatar) => ({
      avatar,
      name: 'Test ' + avatar,
    }))
    for (const rules of [defaults, { ...defaults, sprint: true }]) {
      const room = localStart(profiles, n === 5 ? 'teams' : 'classic', rules)
      const g = room.game!,
        by = g.turn
      assert(decodeLocal(JSON.stringify(room)))
      assert.equal(g.pawns[by].length, goal(rules))
      if (n === 5) g.pawns[by].fill(56)
      const c = moving(g)
      if (n === 5) assert.equal(c, (by + 2) % 4)
      g.pawns[c].fill(56)
      g.pawns[c][0] = 55
      roll(g, by, 1, g.ready)
      assert.deepEqual(legal(g), [0])
      move(g, by, 0, g.ready)
      if (n === 5) assert.equal(g.winner, c)
      else assert.equal(g.ranks[0], by)
      if (n === 2 || n === 5) assert.equal(g.phase, 'finished')
      else assert(!g.ranks.includes(g.turn))
    }
  }
})
test('invites and rematch votes are idempotent, and private outcomes exclude assisted results', async (t) => {
  const f = await server(t)
  const owner = await f.login('owner')
  await owner.verify()
  const [a, b] = await group(f.url, 2)
  a.s.emit('invitation', a.v.code)
  a.s.emit('invitation', a.v.code)
  await a.cmd('rules', { rules: { ...defaults, sprint: true } })
  await a.cmd('start')
  const first = a.v.game!
  const watch = await client(f.url)
  await watch.cmd('spectate', { code: a.v.code })
  const award = { code: a.v.code, match: first.id, cmd: 'award', target: a.v.me, revision: 0 }
  assert.equal((await owner.api('match', award)).status, 200)
  await a.cmd('sync')
  await a.cmd('rematch', { open: true })
  await a.cmd('rematch', { open: false })
  await b.cmd('sync')
  await b.cmd('rematch', { open: true })
  await a.cmd('sync')
  assert.equal(a.v.game?.id, first.id)
  assert(!a.v.players[a.v.me]!.vote)
  await a.cmd('rematch', { open: true })
  await wait()
  assert.notEqual(a.v.game?.id, first.id)
  assert.equal(a.v.game?.pawns[0].length, 2)
  assert.doesNotMatch(JSON.stringify(watch.v), /cohort|controls|managed|weights/)
  const metrics: Funnel = await (await owner.api('outcomes')).json()
  const count = totals(metrics, 0, 'Web', '', '', '')
  assert.equal(count.rooms, 1)
  assert.equal(count.invites, 1)
  assert.equal(count.pair, 1)
  assert.equal(count.starts, 2)
  assert.equal(count.managed, 1)
  assert.equal(count.organic, undefined)
  assert.equal(count.again, undefined)
  assert.equal(interval(0, 0), '—')
  assert.doesNotMatch(JSON.stringify(metrics), /player0|player1|uid|channel|name|chat/)
})
