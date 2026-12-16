import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID, scryptSync } from 'node:crypto'
import { boot, group, origin } from './client.ts'
import { faceAt, totalWeight } from '../shared/odds.ts'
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
      await h.cmd('start')
      const g = h.v.game!
      assert(!g.controls)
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
      const odds = { cmd: 'odds', target: null, weights: [0, 0, 0, 0, 0, 1] }
      assert.equal(await send(0, odds), 401)
      const login = await post('login', { username: process.env.ADMIN_USERNAME || 'Bakul', password })
      cookie = login.headers.get('set-cookie')!.split(';')[0]
      for (const weights of [
        [0, 0, 0, 0, 0, 0],
        [1, 2, 3],
        [-1, 0, 1, 2, 3, 4],
        [0, 1, 2, 3, 4, 101],
        [0, 1, 2, 3, 4, 0.5],
      ])
        assert.equal(await send(0, { ...odds, weights }), 400)
      assert.equal(await send(0, { ...odds, match: randomUUID() }), 409)
      if (!team) assert.equal(await send(0, { cmd: 'award', target: 0 }), 409)
      assert.equal(await send(0, odds), 200)
      assert.equal(await send(0, odds), 409)
      const sync = async () => {
        for (const p of players) await p.cmd('sync')
      }
      await sync()
      const actor = players.find((p) => p.v.me === g.turn)!
      assert.equal((await actor.cmd('roll')).state!.game!.die, 6)
      assert.equal(await send(1, { ...odds, target: g.turn, weights: [0, 0, 0, 1, 0, 0] }), 200)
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
      assert.equal(await send(3, { ...odds, weights: null }), 200)
      await sync()
      assert.deepEqual(h.v.game!.controls?.weights, [null, null, null, null])
      assert.equal(await send(4, { cmd: 'award', target: old }), 200)
      await sync()
      for (const p of players) {
        assert.equal(p.v.game!.winner, old)
        assert.equal(p.v.game!.phase, 'finished')
        assert.equal(p.v.game!.deadline, 0)
        assert.equal(p.v.game!.controls?.awarded, true)
      }
      assert.equal(await send(5, { cmd: 'award', target: g.turn }), 409)
      const report: Report = await (await fetch(api + 'report', { headers: { cookie } })).json()
      assert.equal(report.finished, 1)
      assert.equal(report.custom, 1)
      assert.equal(report.awarded, 1)
      assert.equal(report.history.filter((e) => e.activity === 'admin').length, 5)
      assert.match(report.history.find((e) => e.activity === 'finished')!.details, /Admin/)
      for (const p of players) {
        await p.cmd('sync')
        assert(!(await p.cmd('rematch')).error)
      }
      await sync()
      assert.notEqual(g.id, h.v.game!.id)
      assert(!h.v.game!.controls)
      assert.equal(await send(0, odds), 409)
    },
  )
