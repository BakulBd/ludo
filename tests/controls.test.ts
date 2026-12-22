import crypto from 'node:crypto'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID, scryptSync } from 'node:crypto'
import { io } from 'socket.io-client'
import { boot, group, origin, client } from './client.ts'
import {
  chance,
  faceAt,
  playableWeights,
  totalWeight,
  splitChance,
  weightPayload,
  weightInput,
} from '../shared/odds.ts'
import { defaults } from '../shared/game.ts'
import type { Report } from '../shared/protocol.ts'
test('every ticket maps to its exact face including empty ranges', () => {
  for (const row of [
    [0, 2, 0, 3, 0, 1],
    [100, 99, 100, 1, 10, 0],
    [1, 1, 1, 1, 1, 1],
  ]) {
    const actual = row.map(() => 0)
    for (let i = 0; i < totalWeight(row); i++) actual[faceAt(row, i) - 1]++
    assert.deepEqual(actual, row)
    assert.throws(() => faceAt(row, -1))
    assert.throws(() => faceAt(row, totalWeight(row)))
  }
})
test('every whole percentage on every face splits all remaining tickets evenly', () => {
  for (let face = 1; face <= 6; face++)
    for (let percent = 0; percent <= 100; percent++) {
      const split = splitChance(face, percent)
      const payload = weightPayload(split)!
      const row = Array.isArray(payload) ? payload : payload.tenths
      assert.deepEqual(weightInput(row), split)
      const total = totalWeight(row)
      const counts = Array(6).fill(0)
      for (let i = 0; i < total; i++) counts[faceAt(row, i) - 1]++
      assert.equal(counts[face - 1] * 100, percent * total)
      counts.forEach((n, i) => {
        if (i !== face - 1) assert.equal(n * 500, (100 - percent) * total)
      })
    }
  for (const [face, value] of [
    [0, 1],
    [7, 99],
    [1.5, 99],
    [6, -1],
    [6, 100.1],
    [6, 0.2],
    [7, 22.67],
    [6, 22.675],
    [6, 95.01],
  ])
    assert.throws(() => splitChance(face, value))
})
test('a chance with two decimals gets the closest weights that fit, with equal other faces', () => {
  for (let n = 100; n <= 9500; n++) {
    const split = splitChance(6, n / 100)
    const payload = weightPayload(split)!
    const row = Array.isArray(payload) ? payload : payload.tenths
    assert(playableWeights(row), String(n))
    assert(Math.abs((100 * row[5]) / totalWeight(row) - n / 100) < 0.012, String(n))
    assert.equal(new Set(row.slice(0, 5)).size, 1)
    assert.equal(chance(weightInput(row)[5], weightInput(row), 2), chance(row[5], row, 2))
  }
  for (const percent of [17.5, 22.67, 33.33, 1.25, 94.99])
    for (const face of [1, 6]) {
      const split = splitChance(face, percent)
      assert.equal(chance(split[face - 1], split, 2), percent + '%')
    }
})
test('browsers learn the dice setting for everyone, and never a personal or match setting', async (t) => {
  const password = randomUUID()
  process.env.ADMIN_HASH = 'salt:' + scryptSync(password, 'salt', 32).toString('hex')
  const { url, close } = await boot()
  delete process.env.ADMIN_HASH
  t.after(close)
  let cookie = ''
  const post = (path: string, body: object) =>
    fetch(url + '/api/admin/' + path, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin, cookie },
      body: JSON.stringify(body),
    })
  const login = await post('login', { username: process.env.ADMIN_USERNAME || 'Bakul', password })
  cookie = login.headers.get('set-cookie')!.split(';')[0]
  await post('reauth', { password, reason: 'testing' })
  const report = async (): Promise<Report> =>
    (await fetch(url + '/api/admin/report', { headers: { cookie } })).json()
  // What a browser hears when it connects.
  const greeting = async () => {
    const guest = io(url, {
      extraHeaders: { Cookie: a.cookie, Origin: origin },
      transports: ['websocket'],
      reconnection: false,
    })
    const row = await new Promise((ok) => guest.once('dice', ok))
    guest.close()
    return row
  }
  const [a, b] = await group(url, 2)
  const heard: unknown[] = []
  b.s.on('dice', (row) => heard.push(row))
  assert.equal(await greeting(), null)
  const weights = weightPayload(splitChance(6, 22.67))
  assert.equal((await post('defaults', { subject: 'global', id: null, weights })).status, 200)
  const saved = (await report()).diceDefaults[0]
  assert.equal(chance(saved.weights[5], saved.weights, 2), '22.67%')
  assert.deepEqual(await greeting(), saved.weights)
  assert.deepEqual(heard, [saved.weights])
  const personal = (await report()).rooms[0].subjects[a.v.me]!
  const own = { subject: personal, id: null, weights: [1, 1, 1, 1, 1, 95] }
  assert.equal((await post('defaults', own)).status, 200)
  await a.cmd('start')
  const live = { cmd: 'odds', code: a.v.code, match: a.v.game!.id, revision: 1, target: null }
  assert.equal((await post('match', { ...live, weights: [1, 1, 95, 1, 1, 1] })).status, 200)
  assert.deepEqual(await greeting(), saved.weights)
  assert.deepEqual(heard, [saved.weights])
  const equal = { subject: 'global', id: saved.id, weights: [10, 10, 10, 10, 10, 10] }
  assert.equal((await post('defaults', equal)).status, 200)
  assert.equal(await greeting(), null)
  const { id } = (await report()).diceDefaults.find((d) => d.subject === 'global')!
  assert.equal((await post('defaults', { subject: 'global', id, weights: null })).status, 200)
  assert.equal(await greeting(), null)
  assert.deepEqual(heard, [saved.weights, null, null])
})
for (const team of [false, true])
  test(
    'live odds, color exchange, adjudication and clean rematch · ' + (team ? 'teams' : 'classic'),
    async (t) => {
      const password = randomUUID()
      process.env.ADMIN_HASH = 'salt:' + scryptSync(password, 'salt', 32).toString('hex')
      let now = Date.now()
      const { url, close } = await boot(':memory:', 900000, () => now)
      delete process.env.ADMIN_HASH
      t.after(close)
      const players = await group(url, team ? 4 : 2, team)
      const h = players[0]
      const { code } = h.v
      await h.cmd('rules', { rules: { ...defaults, quick: false } })
      t.mock.method(crypto, 'randomInt', () => 50)
      await h.cmd('start')
      const g = h.v.game!
      assert(!('custom' in g))
      const received: string[] = []
      for (const p of players) p.s.on('state', (v) => received.push(JSON.stringify(v)))
      const api = url + '/api/admin/'
      let cookie = ''
      const post = (path: string, data: object) =>
        fetch(api + path, {
          method: 'POST',
          headers: { 'content-type': 'application/json', origin, cookie },
          body: JSON.stringify(data),
        })
      const send = async (revision: number, data: object) =>
        (await post('match', { code, match: g.id, revision, ...data })).status
      const odds = { cmd: 'odds', target: null, weights: [1, 1, 1, 1, 1, 95] }
      assert.equal(await send(0, odds), 401)
      assert.equal((await fetch(api + 'report')).status, 401)
      const adminReport = async (): Promise<Report> => {
        const response = await fetch(api + 'report', { headers: { cookie } })
        assert.match(response.headers.get('cache-control')!, /no-store/)
        return response.json()
      }
      const login = await post('login', { username: process.env.ADMIN_USERNAME || 'Bakul', password })
      cookie = login.headers.get('set-cookie')!.split(';')[0]
      assert.equal((await post('reauth', { password, reason: 'testing' })).status, 200)
      for (const weights of [
        [0, 0, 0, 0, 0, 1],
        [1, 1, 1, 1, 1, 0],
        [0, 1, 0, 1, 0, 1],
        [1, 1, 1, 1, 1, 96],
        [0, 0, 0, 0, 0, 0],
        [1, 2, 3],
        [-1, 0, 1, 2, 3, 4],
        [0, 1, 2, 3, 4, 101],
        [0, 1, 2, 3, 4, 0.5],
        { tenths: [0, 0, 0, 0, 0, 0] },
        { tenths: [0, 0, 0, 0, 0, 1001] },
        { tenths: [0, 0, 0, 0, 0, 0.1] },
        { tenths: [0, 0, 0, 0, 0, 500], extra: true },
      ])
        assert.equal(await send(0, { ...odds, weights }), 400)
      assert.equal(await send(0, { ...odds, match: randomUUID() }), 409)
      if (!team) assert.equal(await send(0, { cmd: 'award', target: 0 }), 409)
      const original = await h.cmd('sync')
      received.length = 0
      assert.equal(await send(0, odds), 200)
      assert.deepEqual((await h.cmd('sync')).state, original.state)
      assert.equal(received.length, 0)
      assert.equal(await send(0, odds), 409)
      const sync = async () => {
        for (const p of players) await p.cmd('sync')
      }
      await sync()
      const actor = players.find((p) => p.v.me === g.turn)!
      assert.equal((await actor.cmd('roll')).state!.game!.die, 6)
      assert.equal(await send(1, { ...odds, target: g.turn, weights: [1, 1, 1, 95, 1, 1] }), 200)
      await sync()
      assert.equal(actor.v.game!.die, 6, 'pending die survives')
      now = actor.v.game!.ready
      await actor.cmd('move', { token: 0 })
      now = actor.v.game!.ready
      assert.equal((await actor.cmd('roll')).state!.game!.die, 4)
      const opponent = players.find((p) => p !== actor)!
      const old = opponent.v.me
      assert.equal(await send(2, { cmd: 'exchange', a: g.turn, b: old }), 200)
      await sync()
      assert.equal(opponent.v.me, g.turn)
      assert.equal(actor.v.me, old)
      assert.equal(opponent.v.game!.die, 4)
      const swapped = (await adminReport()).rooms[0]
      assert.deepEqual(swapped.game?.controls?.weights[old], [1, 1, 1, 95, 1, 1])
      assert.deepEqual(swapped.game?.controls?.weights[g.turn], odds.weights)
      assert.deepEqual(swapped.stats?.[old].faces, [0, 0, 0, 1, 0, 1])
      assert.equal(swapped.stats?.[old].moves, 1)
      assert.equal(swapped.stats?.[g.turn].moves, 0)
      for (const p of players) {
        const reply = await p.cmd('sync')
        assert(!('custom' in reply.state!.game!))
        received.push(JSON.stringify(reply))
      }
      assert.equal(await send(3, { ...odds, weights: null }), 200)
      await sync()
      assert.deepEqual((await adminReport()).rooms[0].game!.controls?.weights, [null, null, null, null])
      assert.equal(await send(4, { cmd: 'award', target: old }), 200)
      await sync()
      for (const p of players) {
        assert.equal(p.v.game!.winner, old)
        assert.equal(p.v.game!.phase, 'finished')
        assert.equal(p.v.game!.deadline, 0)
        assert(!('awarded' in p.v.game!))
      }
      assert.equal(await send(5, { cmd: 'award', target: g.turn }), 409)
      const report: Report = await (await fetch(api + 'report', { headers: { cookie } })).json()
      assert.deepEqual(report.faces, [0, 0, 0, 1, 0, 1])
      assert.equal(report.moves, 1)
      assert.equal(report.finished, 1)
      assert.equal(report.custom, 1)
      assert.equal(report.awarded, 1)
      const standings = await players[0].s.timeout(3000).emitWithAck('standings', 'all')
      assert.equal(standings.total, 0)
      assert.equal(
        report.history.filter((e) => e.activity === 'admin' && !e.details.startsWith('owner ·')).length,
        5,
      )
      assert.equal(report.history.filter((e) => e.details === 'owner · match · testing').length, 5)
      assert.match(report.history.find((e) => e.activity === 'finished')!.details, /Admin/)
      for (const p of players) {
        await p.cmd('sync')
        assert(!(await p.cmd('rematch')).error)
      }
      await sync()
      assert.notEqual(g.id, h.v.game!.id)
      assert(!('custom' in h.v.game!))
      assert(received.length > players.length)
      for (const packet of received)
        assert.doesNotMatch(
          packet,
          /"(custom|awarded|watch|adminPause|subjects|diceDefaults|weights|stats|controls|revision|swaps|uid|faces|partialStats|links|health|sampledAt)":/,
        )
      const rematch = (await adminReport()).rooms[0]
      assert(!rematch.game?.controls)
      assert(rematch.stats?.every((p) => p.moves === 0 && totalWeight(p.faces) === 0))
      assert.equal(await send(0, odds), 409)
    },
  )
test('private defaults survive restarts, bind to guest sessions, and only change future matches', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'orbit-dice-'))
  const file = join(dir, 'test.sqlite')
  const password = randomUUID()
  const hash = 'salt:' + scryptSync(password, 'salt', 32).toString('hex')
  let now = Date.now()
  const open = async () => {
    process.env.ADMIN_HASH = hash
    try {
      return await boot(file, 900000, () => now)
    } finally {
      delete process.env.ADMIN_HASH
    }
  }
  let app = await open()
  t.after(async () => {
    await app.close()
    rmSync(dir, { force: true, recursive: true })
  })
  let cookie = ''
  const post = (path: string, body: object) =>
    fetch(app.url + '/api/admin/' + path, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin, cookie },
      body: JSON.stringify(body),
    })
  const login = async () => {
    const res = await post('login', { username: process.env.ADMIN_USERNAME || 'Bakul', password })
    cookie = res.headers.get('set-cookie')!.split(';')[0]
    assert.equal((await post('reauth', { password, reason: 'testing' })).status, 200)
  }
  const report = async (): Promise<Report> =>
    (await fetch(app.url + '/api/admin/report', { headers: { cookie } })).json()
  const [a, b] = await group(app.url, 2)
  const global = { subject: 'global', id: null, weights: [1, 1, 1, 1, 1, 95] }
  assert.equal((await post('defaults', global)).status, 401)
  await login()
  const subject = (await report()).rooms[0].subjects[a.v.me]!
  const personal = { subject, id: null, weights: [1, 1, 95, 1, 1, 1] }
  assert.equal((await post('defaults', { ...personal, subject: '0'.repeat(64) })).status, 409)
  assert.equal((await post('defaults', { ...personal, weights: [0, 0, 0, 0, 0, 0] })).status, 400)
  for (const entry of [global, personal]) {
    assert.equal((await post('defaults', entry)).status, 200)
    assert.equal((await post('defaults', entry)).status, 409)
  }
  t.mock.method(crypto, 'randomInt', () => 50)
  const start = await a.cmd('start')
  assert(!('custom' in start.state!.game!))
  assert.doesNotMatch(JSON.stringify(start), /subjects|weights|controls|diceDefaults|stats/)
  const active = await report()
  assert.deepEqual(active.rooms[0].game?.controls?.weights[a.v.me], personal.weights)
  assert.deepEqual(active.rooms[0].game?.controls?.weights[b.v.me], global.weights)
  assert.equal(active.custom, 1)
  const match = { cmd: 'odds', code: a.v.code, match: a.v.game!.id, target: null }
  const even = [1, 1, 1, 1, 1, 1]
  assert.equal((await post('match', { ...match, revision: 1, weights: even })).status, 200)
  assert.deepEqual((await report()).rooms[0].game!.controls!.weights, [null, null, null, null])
  assert.equal((await post('match', { ...match, revision: 2, target: a.v.me, weights: null })).status, 200)
  const oneReset = (await report()).rooms[0].game!.controls!.weights
  assert.deepEqual(oneReset[a.v.me], personal.weights)
  assert.equal(oneReset[b.v.me], null)
  assert.equal((await post('match', { ...match, revision: 3, weights: null })).status, 200)
  assert.deepEqual((await report()).rooms[0].game!.controls!.weights, active.rooms[0].game!.controls!.weights)
  const actor = a.v.game!.turn === a.v.me ? a : b
  await actor.cmd('sync')
  const action = randomUUID()
  assert.equal((await actor.cmd('roll', { action })).state?.game?.last?.die, actor === a ? 3 : 6)
  await actor.cmd('roll', { action })
  assert.equal(totalWeight((await report()).faces), 1)
  await app.close()
  app = await open()
  await login()
  const after = await report()
  assert.deepEqual(after.diceDefaults, active.diceDefaults)
  assert.equal(totalWeight(after.rooms[0].stats![actor.v.me].faces), 1)
  const same = await client(app.url, a.cookie)
  const other = await client(app.url)
  const room = (await same.cmd('create', { name: 'Guest' })).state!
  await other.cmd('join', { code: room.code, name: 'Guest' })
  await same.cmd('sync')
  assert(!(await same.cmd('start')).error)
  const fresh = (await report()).rooms.find((r) => r.code === room.code)!
  assert.deepEqual(fresh.game!.controls?.weights[same.v.me], personal.weights)
  assert.deepEqual(fresh.game!.controls?.weights[other.v.me], global.weights)
  assert(fresh.stats?.every((s) => !totalWeight(s.faces)))
  for (const { subject, id } of after.diceDefaults) {
    assert.equal((await post('defaults', { subject, id, weights: null })).status, 200)
    assert.equal((await post('defaults', { subject, id, weights: null })).status, 409)
  }
  const reset = await report()
  assert.equal(reset.diceDefaults.length, 0)
  assert.deepEqual(reset.rooms.find((r) => r.code === room.code)!.game!.controls, fresh.game!.controls)
  assert.equal((await post('defaults', personal)).status, 200)
  now += 31 * 86400000
  await login()
  assert.deepEqual((await report()).diceDefaults, [])
})
