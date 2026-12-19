import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { tmpdir } from 'node:os'
import { DatabaseSync } from 'node:sqlite'
import { boot, client, group, wait, origin } from './client.ts'
import type { RecordRoom } from '../server/service.ts'
import { roll } from '../shared/game.ts'

for (const n of [2, 3, 4, 5])
  test(n === 5 ? '2v2' : n + ' player Classic', async (t) => {
    const { url, close } = await boot()
    t.after(close)
    const players = await group(url, Math.min(4, n), n === 5),
      h = players[0]
    await players[1].cmd('sync')
    assert.equal((await players[1].cmd('start')).error, 'host')
    if (n === 5) assert(!(await h.cmd('shuffle')).error)
    const { state } = await h.cmd('start')
    assert.equal(state!.game!.mode, n === 5 ? 'teams' : 'classic')
    assert.equal(state!.game!.order.length, players.length)
    await wait()
    const stranger = await client(url)
    assert.equal((await stranger.cmd('join', { code: h.v.code, name: 'Late' })).error, 'started')
    assert.equal((await stranger.cmd('roll', { code: h.v.code })).error, 'seat')
    assert.equal((await stranger.cmd('join', { code: 'ZZZZZZ', name: 'Ghost' })).error, 'expired')
    const player = players.find((p) => p.v.me === h.v.game!.turn)!
    const other = players.find((p) => p !== player)!
    assert.equal((await other.cmd('roll')).error, 'turn')
    const action = randomUUID(),
      v = player.v.v
    const [a, b] = await Promise.all([player.cmd('roll', { action }), player.cmd('roll', { action })])
    assert.deepEqual(a.state, b.state)
    assert.equal(a.state!.v, v + 1)
    assert.equal((await player.cmd('roll', { v })).error, 'stale')
    assert(!JSON.stringify(a).includes('uid'))
    const tab = await client(url, player.cookie)
    await tab.cmd('sync', { code: h.v.code })
    player.s.disconnect()
    await wait()
    assert(tab.v.players[tab.v.me]?.online)
    assert.deepEqual(tab.v.game?.last, a.state?.game?.last)
    assert.equal((await tab.cmd('roll', { v })).error, 'stale')
  })
test('race for final slot, full, host handover, isolated rooms, invalid origin', async (t) => {
  const { url, close } = await boot()
  t.after(close)
  assert.equal(
    (await fetch(url + '/api/session', { method: 'POST', headers: { origin: origin + 'x' } })).status,
    403,
  )
  const [h, p] = await group(url, 3)
  const [other] = await group(url, 2)
  const before = other.v.v
  const clients = await Promise.all([client(url), client(url)])
  const attempts = await Promise.all(clients.map((c) => c.cmd('join', { code: h.v.code, name: 'race' })))
  assert.equal(attempts.filter((a) => a.error === 'full').length, 1)
  await h.cmd('sync')
  await h.cmd('leave')
  await wait()
  assert(p.v.players[p.v.me]?.host)
  assert.equal(other.v.v, before)
  assert.equal((await other.cmd('rules', { rules: { ...other.v.rules, seconds: 17 } })).error, 'invalid')
})
test('pending die, reconnect, WAL restart, all offline, timeout collision and rematch reset', async (t) => {
  const dir = mkdtempSync(tmpdir() + '/orbit-'),
    file = dir + '/game.db'
  let server = await boot(file)
  t.after(async () => {
    await server.close()
    rmSync(dir, { recursive: true })
  })
  const [a, b] = await group(server.url, 2)
  await a.cmd('start')
  await wait()
  const code = a.v.code,
    id = a.v.game!.id
  await server.close()
  // Isolated persisted checkpoint, never a production command or RNG override.
  const db = new DatabaseSync(file)
  const edit = (fn: (r: RecordRoom) => void) => {
    const r: RecordRoom = JSON.parse(String(db.prepare('SELECT body FROM rooms').get()!.body))
    fn(r)
    db.prepare('UPDATE rooms SET body=?').run(JSON.stringify(r))
  }
  edit((r) => {
    const g = r.game!
    g.turn = a.v.me
    g.pawns[g.turn] = [55, 56, 56, 56]
    g.ready = Date.now() - 2000
    roll(g, g.turn, 1, g.ready)
    r.players[g.turn]!.pauseUsed = false
    r.leftMs = 1500
    r.held = ''
  })
  server = await boot(file)
  const guest = await client(server.url, b.cookie)
  await guest.cmd('sync', { code })
  assert(guest.v.paused > 0)
  const host = await client(server.url, a.cookie)
  await host.cmd('sync', { code })
  assert.equal(host.v.game?.die, 1)
  assert(!host.v.paused)
  host.s.disconnect()
  guest.s.disconnect()
  await wait(150)
  await server.close()
  await wait(1600)
  server = await boot(file)
  const h = await client(server.url, a.cookie),
    j = await client(server.url, b.cookie)
  await h.cmd('sync', { code })
  await j.cmd('sync', { code })
  await wait()
  assert.equal(h.v.game!.phase, 'move')
  assert(h.v.game!.deadline > Date.now() + 800)
  const v = h.v.v
  await wait(h.v.game!.deadline - Date.now())
  const decision = await h.cmd('move', { token: 0, v })
  assert.equal(decision.state?.game?.winner, h.v.me)
  await j.cmd('sync')
  assert.equal(h.v.game!.winner, h.v.me)
  assert.equal(h.v.v, v + 1)
  assert.equal(j.v.game!.winner, h.v.me)
  await j.cmd('rematch')
  await wait()
  assert.equal(h.v.game?.id, id)
  await h.cmd('rematch')
  assert.notEqual(h.v.game?.id, id)
  assert.equal(h.v.game!.winner, null)
  assert(!h.v.game!.last)
  assert(h.v.game!.pawns.flat().every((p) => p === -1))
  assert(!h.v.players.some((p) => p?.vote))
  db.close()
})
test('abandoned lobby deleted with receipts', async (t) => {
  const { url, close } = await boot(':memory:', 110)
  t.after(close)
  const [a, b] = await group(url, 2)
  const code = a.v.code
  a.s.disconnect()
  b.s.disconnect()
  await wait(250)
  assert.equal((await fetch(url + '/api/room/' + code)).status, 404)
})
test('admin authentication, guest isolation, statistics and lobby moderation', async (t) => {
  const { scryptSync } = await import('node:crypto')
  const password = randomUUID()
  process.env.ADMIN_HASH = 'salt:' + scryptSync(password, 'salt', 32).toString('hex')
  const { url, close } = await boot()
  delete process.env.ADMIN_HASH
  t.after(close)
  const [h, j] = await group(url, 2)
  const api = url + '/api/admin/'
  const post = (path: string, data: object, cookie = '') =>
    fetch(api + path, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin, cookie },
      body: JSON.stringify(data),
    })
  assert.equal((await fetch(api + 'report', { headers: { cookie: h.cookie } })).status, 401)
  assert.equal((await post('login', { username: 'Bakul', password: 'wrong' })).status, 401)
  const login = await post('login', { username: 'Bakul', password })
  const cookie = login.headers.get('set-cookie')!.split(';')[0]
  const report = await (await fetch(api + 'report', { headers: { cookie } })).json()
  assert.equal((await fetch(api + 'ping', { headers: { cookie: h.cookie } })).status, 401)
  const measured = await fetch(api + 'ping', { headers: { cookie } })
  assert.equal(measured.status, 204)
  assert.match(measured.headers.get('cache-control')!, /no-store/)
  assert.equal(report.online, 2)
  assert.equal(report.joins, 2)
  assert(!JSON.stringify(report).includes('uid'))
  const { code, v } = h.v
  assert.equal((await post('manage', { code, v, cmd: 'mode', a: 0, b: 0 }, cookie)).status, 200)
  await j.cmd('sync')
  assert.equal(j.v.mode, 'teams')
  assert.equal((await post('manage', { code, v, cmd: 'remove', a: j.v.me, b: 0 }, cookie)).status, 409)
  assert.equal((await post('manage', { code, v: j.v.v, cmd: 'remove', a: j.v.me, b: 0 }, cookie)).status, 200)
  await h.cmd('sync')
  assert.equal(h.v.players.filter(Boolean).length, 1)
  await post('logout', {}, cookie)
  assert.equal((await fetch(api + 'report', { headers: { cookie } })).status, 401)
})
test('bot takes over a departed seat, returns control to original guest and stops', async (t) => {
  const { url, close } = await boot()
  t.after(close)
  const pair = await group(url, 2)
  await pair[0].cmd('start')
  await wait()
  const h = pair.find((c) => c.v.me === c.v.game!.turn)!,
    j = pair.find((c) => c !== h)!
  const { code, me } = h.v
  await h.cmd('leave')
  await wait(1200)
  assert(j.v.game?.last?.auto)
  assert.equal(j.v.game!.last!.by, me)
  const back = await client(url, h.cookie)
  await back.cmd('sync', { code })
  assert.equal(back.v.me, me)
  assert(back.v.players[me]?.online)
  const version = back.v.v
  await wait(1900)
  assert.equal(back.v.v, version)
})
test('chat is private, idempotent, bounded, persists across restarts and expires', async (t) => {
  const dir = mkdtempSync(tmpdir() + '/orbit-'),
    file = dir + '/chat.db'
  let server = await boot(file)
  t.after(async () => {
    await server.close()
    rmSync(dir, { recursive: true })
  })
  const [a, b] = await group(server.url, 2),
    c = await client(server.url)
  const code = a.v.code,
    action = randomUUID(),
    body = 'হ্যালো <b>world</b> 🎉'
  assert.equal((await c.cmd('history', { code })).error, 'seat')
  assert.equal((await c.cmd('chat', { code, body })).error, 'seat')
  assert.equal((await a.cmd('chat', { body: 'x'.repeat(401) })).error, 'invalid')
  await a.cmd('chat', { body, action })
  await a.cmd('chat', { body, action })
  const other = (await b.cmd('history')).messages!
  assert.equal(other.length, 1)
  assert.equal(other[0].mine, false)
  assert.equal((await a.cmd('history')).messages?.[0].mine, true)
  assert(!('sender' in other[0]))
  await server.close()
  server = await boot(file)
  const user = await client(server.url, b.cookie)
  await user.cmd('sync', { code })
  assert.equal((await user.cmd('history')).messages?.[0].body, body)
  await server.close()
  const db = new DatabaseSync(file)
  db.exec('UPDATE messages SET stamp=0')
  server = await boot(file)
  assert.equal(db.prepare('SELECT COUNT(*) n FROM messages').get()!.n, 0)
  db.close()
})
test('interrupted turn pauses once, bot acts after reconnect window, player returns', async (t) => {
  const { url, close } = await boot()
  t.after(close)
  const pair = await group(url, 2)
  await pair[0].cmd('start')
  await wait()
  const away = pair.find((p) => p.v.me === p.v.game!.turn)!,
    present = pair.find((p) => p !== away)!
  const code = away.v.code,
    me = away.v.me
  away.s.disconnect()
  await wait(90)
  const until = present.v.paused
  assert(until > Date.now() && until <= Date.now() + 5000)
  await wait(6250)
  assert.equal(present.v.game!.last?.by, me)
  assert.equal(present.v.game!.last?.auto, true)
  assert.equal(present.v.paused, 0, 'a bonus or pending move must not restart the pause')
  const back = await client(url, away.cookie)
  await back.cmd('sync', { code })
  assert.equal(back.v.me, me)
  assert(!back.v.paused)
})
test('site policy, invite lock, chat moderation, profile changes and rule freeze', async (t) => {
  const { scryptSync } = await import('node:crypto')
  const password = randomUUID()
  process.env.ADMIN_HASH = 'salt:' + scryptSync(password, 'salt', 32).toString('hex')
  const { url, close } = await boot()
  delete process.env.ADMIN_HASH
  t.after(close)
  const post = (path: string, data: object, cookie = '') =>
    fetch(url + '/api/admin/' + path, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin, cookie },
      body: JSON.stringify(data),
    })
  const login = await post('login', { username: process.env.ADMIN_USERNAME || 'Bakul', password })
  const cookie = login.headers.get('set-cookie')!.split(';')[0]
  const [h, j] = await group(url, 2),
    s = await client(url)
  const code = h.v.code
  const action = async (cmd: string, rules?: object) => {
    const v = (await h.cmd('sync')).state!.v
    const res = await post('manage', { code, v, cmd, a: j.v.me, b: 0, rules }, cookie)
    await j.cmd('sync')
    return res.status
  }
  assert.equal((await post('reauth', { password, reason: 'testing' }, cookie)).status, 200)
  assert.equal((await post('policy', { accepting: false, notice: 'Test' }, cookie)).status, 200)
  assert.equal((await s.cmd('create', { name: 'New' })).error, 'maintenance')
  assert.equal(await action('lock'), 200)
  assert.equal((await s.cmd('join', { name: 'New', code })).error, 'locked')
  assert.equal(await action('rules', { ...j.v.rules, quick: false }), 200)
  assert(!j.v.rules.quick)
  assert.equal((await j.cmd('profile', { name: 'তারা', avatar: 6 })).state?.players[j.v.me]?.name, 'তারা')
  await j.cmd('chat', { body: 'hello' })
  assert.equal(await action('mute'), 200)
  assert.equal((await j.cmd('chat', { body: 'hello' })).error, 'muted')
  assert.equal((await j.cmd('react', { emoji: 0 })).error, 'muted')
  assert.equal(await action('clear'), 200)
  assert.deepEqual((await j.cmd('history')).messages, [])
  await h.cmd('sync')
  await h.cmd('start')
  assert.equal(await action('rules', { ...j.v.rules, quick: true }), 409)
  assert.equal(await action('mute'), 200)
  assert(!j.v.players[j.v.me]?.muted)
  assert(!j.v.game?.rules.quick)
  const stale = { cmd: 'mute', code, a: j.v.me, b: 0, muted: false, match: j.v.game!.id, v: j.v.v - 1 }
  assert.equal((await post('manage', { ...stale, match: randomUUID() }, cookie)).status, 409)
  assert.equal((await post('manage', stale, cookie)).status, 200)
  assert.equal((await post('manage', stale, cookie)).status, 409)
})

test('only the original guest sees recoverable seats, honoring lobby and suspended game deadlines', async (t) => {
  let now = Date.now()
  const { url, close } = await boot(':memory:', 900000, () => now)
  t.after(close)
  const [guest, other] = await group(url, 2)
  const { code, me } = guest.v
  const list = async (cookie: string) => {
    const response = await fetch(url + '/api/resume', { headers: { origin, cookie } })
    assert.equal(response.headers.get('cache-control'), 'no-store')
    assert.equal(response.status, 200)
    const { matches } = await response.json()
    assert(!JSON.stringify(matches).includes('uid'))
    return matches
  }
  assert.equal((await fetch(url + '/api/resume')).status, 401)
  await guest.cmd('start')
  await wait()
  const extra = await client(url, guest.cookie)
  const action = randomUUID()
  const lobby = (await extra.cmd('create', { action, name: 'Second' })).state!.code
  const outsider = await client(url)
  guest.s.disconnect()
  other.s.disconnect()
  extra.s.disconnect()
  await wait()
  assert.deepEqual(await list(outsider.cookie), [])
  assert.deepEqual(await list(guest.cookie), [
    { code: lobby, phase: 'lobby', mode: 'classic', names: ['Second'], seat: 3, expires: now + 60000 },
    {
      code,
      phase: 'playing',
      mode: 'classic',
      names: ['player1', 'player0'],
      seat: me,
      expires: now + 900000,
    },
  ])
  now += 60000
  assert.equal((await list(guest.cookie)).length, 1)
  const back = await client(url, guest.cookie)
  assert.equal((await back.cmd('create', { action, name: 'Second' })).error, 'seat')
  now += 840000
  assert.deepEqual(await list(guest.cookie), [])
  assert.equal((await back.cmd('sync', { code })).error, 'expired')
})
test('legacy seven-day history keeps text but does not misattribute old messages', async (t) => {
  const dir = mkdtempSync(tmpdir() + '/orbit-'),
    file = dir + '/old.sqlite'
  const init = new DatabaseSync(file)
  init.exec(
    'CREATE TABLE messages(id INTEGER PRIMARY KEY AUTOINCREMENT,channel TEXT,stamp INTEGER,receipt TEXT UNIQUE,name TEXT,avatar INTEGER,body TEXT)',
  )
  init.close()
  const app = await boot(file)
  const db = new DatabaseSync(file)
  t.after(async () => {
    db.close()
    await app.close()
    rmSync(dir, { recursive: true })
  })
  const [a, b] = await group(app.url, 2)
  const row = db.prepare('SELECT body FROM rooms WHERE code=?').get(a.v.code)!
  const r: RecordRoom = JSON.parse(String(row.body))
  db.prepare('INSERT INTO messages(channel,stamp,receipt,name,avatar,body) VALUES(?,?,?,?,?,?)').run(
    r.channel,
    Date.now(),
    randomUUID(),
    'player0',
    0,
    'old',
  )
  await a.cmd('chat', { body: 'new' })
  const messages = (await a.cmd('history')).messages!
  assert.deepEqual(
    messages.map((m) => [m.body, m.mine]),
    [
      ['old', false],
      ['new', true],
    ],
  )
  assert((await b.cmd('history')).messages!.every((m) => !m.mine))
})

test('rematch never waits for players who left or stayed away, and short tables return to the lobby', async (t) => {
  const dir = mkdtempSync(tmpdir() + '/orbit-'),
    file = dir + '/game.db'
  let shift = 0
  const clock = () => Date.now() + shift
  let server = await boot(file, undefined, clock)
  t.after(async () => {
    await server.close()
    rmSync(dir, { recursive: true })
  })
  // Finish a match directly in the persisted record (isolated checkpoint, never a production command).
  const finish = async (players: Awaited<ReturnType<typeof group>>) => {
    const code = players[0].v.code
    await server.close()
    const db = new DatabaseSync(file)
    for (const row of db.prepare('SELECT body FROM rooms').all()) {
      const r: RecordRoom = JSON.parse(String(row.body))
      if (r.code !== code) continue
      const g = r.game!
      Object.assign(g, {
        phase: 'finished',
        winner: g.order[0],
        ranks: r.mode === 'teams' ? [] : [...g.order],
      })
      Object.assign(g, { deadline: 0, die: 0, ended: clock() })
      db.prepare('UPDATE rooms SET body=? WHERE code=?').run(JSON.stringify(r), code)
    }
    db.close()
    server = await boot(file, undefined, clock)
    const back = []
    for (const p of players) {
      const c = await client(server.url, p.cookie)
      await c.cmd('sync', { code })
      back.push(c)
    }
    return back
  }

  // Classic, three players: one leaves, the other two get a new match on opposite seats.
  let [a, b, c] = await finish(await group(server.url, 3).then(async (p) => (await p[0].cmd('start'), p)))
  const first = a.v.game!.id
  assert.equal((await c.cmd('leave')).error, undefined)
  // Votes right after each other, without waiting for broadcasts, both count.
  assert.equal((await a.cmd('rematch')).error, undefined)
  assert.equal(a.v.game!.id, first)
  assert.equal((await b.cmd('rematch')).error, undefined)
  await wait()
  assert.notEqual(a.v.game!.id, first)
  assert.equal(a.v.game!.phase, 'roll')
  assert.equal(a.v.game!.order.length, 2)
  assert.equal(Math.abs(a.v.game!.order[0] - a.v.game!.order[1]), 2)
  assert.equal(a.v.players.filter(Boolean).length, 2)
  for (const p of [a, b, c]) p.s.disconnect()

  // A closed tab: everyone else votes, the match waits only for the reconnect window.
  ;[a, b, c] = await finish(await group(server.url, 3).then(async (p) => (await p[0].cmd('start'), p)))
  const second = a.v.game!.id
  c.s.disconnect()
  await wait(50)
  await a.cmd('rematch')
  await b.cmd('rematch')
  assert.equal(a.v.game!.id, second, 'still inside the reconnect window')
  // In production the room timer fires when the window closes. With a shifted clock, any
  // command runs the same reconciliation.
  shift += 61000
  assert.equal((await a.cmd('rematch')).error, undefined)
  await wait()
  assert.notEqual(a.v.game!.id, second)
  assert.deepEqual(a.v.game!.order.length, 2)
  for (const p of [a, b]) p.s.disconnect()

  // Teams cannot continue with three: the room returns to its lobby and admits a new player.
  const four = await group(server.url, 4, true)
  await four[0].cmd('start')
  const [w, x, y, z] = await finish(four)
  await z.cmd('leave')
  for (const p of [w, x, y]) await p.cmd('rematch')
  await wait()
  assert.equal(w.v.game, null)
  assert.equal(w.v.players.filter(Boolean).length, 3)
  assert(!w.v.players.some((p) => p?.vote))
  const fresh = await client(server.url)
  const joined = await fresh.cmd('join', { code: w.v.code, name: 'newcomer' })
  assert.equal(joined.error, undefined)
  assert.equal(fresh.v.players.filter(Boolean).length, 4)
  for (const p of [w, x, y, fresh]) p.s.disconnect()
})

test('shutdown drains an unresponsive WebSocket and preserves the room', async (t) => {
  const dir = mkdtempSync(tmpdir() + '/orbit-stop-')
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const file = dir + '/test.sqlite'
  const app = await boot(file)
  const [a, b] = await group(app.url, 2)
  await a.cmd('start')
  const { code, game } = a.v
  const ws = Reflect.get(a.s.io.engine.transport, 'ws')
  ws.pause()
  const fallback = setTimeout(() => ws.terminate(), 7000)
  const began = performance.now()
  try {
    await Promise.all([app.close(), app.close()])
    assert(performance.now() - began < 5000, 'stalled WebSocket delayed server shutdown')
  } finally {
    clearTimeout(fallback)
    ws.terminate()
    a.s.disconnect()
    b.s.disconnect()
  }
  const restored = await boot(file)
  try {
    const player = await client(restored.url, a.cookie)
    const result = await player.cmd('sync', { code })
    assert.equal(result.state?.game?.id, game!.id)
    assert.equal(result.state?.me, a.v.me)
    player.s.disconnect()
  } finally {
    await restored.close()
  }
})

test('an action exactly at the deadline observes one authoritative auto roll before the timer runs', async (t) => {
  let now = Date.now()
  const { url, close } = await boot(':memory:', 900000, () => now)
  t.after(close)
  const players = await group(url, 2)
  const host = players[0]
  await host.cmd('start')
  const turn = host.v.game!.turn
  for (const p of players) await p.cmd('sync')
  const actor = players.find((p) => p.v.me === turn)!
  const v = actor.v.v
  now = actor.v.game!.deadline
  const reply = await actor.cmd('roll', { v })
  assert.equal(reply.error, 'turn')
  assert.equal(reply.state?.v, v + 1)
  const last = reply.state.game!.last!
  assert.equal(last.at, now)
  assert.equal(last.by, turn)
  assert.equal(last.auto, true)
  assert.equal((await actor.cmd('roll', { v })).error, 'stale')
  for (const p of players) {
    const { state } = await p.cmd('sync')
    assert.equal(state?.v, v + 1)
    assert.deepEqual(state.game!.last, last)
  }
})
