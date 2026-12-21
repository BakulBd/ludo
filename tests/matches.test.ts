import test from 'node:test'
import assert from 'node:assert/strict'
import { placeOf, pointsFor, type Standings } from '../shared/standings.ts'
import { boot, group } from './client.ts'
import { count, defaults, legal, seats, type Game } from '../shared/game.ts'
import { choose } from '../server/bot.ts'
import { localStart, localStep, randomBelow } from '../web/src/local.ts'
function winner(g: Game) {
  assert.equal(g.phase, 'finished')
  assert.equal(count(g, g.winner!), 4)
  if (g.mode === 'teams') assert.equal(count(g, (g.winner! + 2) % 4), 4)
  else {
    assert.equal(g.ranks[0], g.winner)
    assert.deepEqual([...g.ranks].sort(), g.order)
    for (const i of g.ranks.slice(0, -1)) assert.equal(count(g, i), 4)
  }
}
for (const [n, mode] of [
  [2, 'classic'],
  [3, 'classic'],
  [4, 'classic'],
  [4, 'teams'],
] as const) {
  test('complete online match and rematch · ' + n + ' ' + mode, async (t) => {
    // Only advance wall time between real Socket.IO commands. All rolls use the production generator.
    let now = Date.now()
    const server = await boot(':memory:', undefined, () => now)
    t.after(server.close)
    const all = await group(server.url, n, mode === 'teams')
    let view = (await all[0].cmd('start')).state!
    const match = view.game!.id
    let steps = 0
    while (view.game!.phase !== 'finished') {
      assert(++steps < 10000)
      const g = view.game!
      now = g.ready + 20
      const client = all.find((p) => p.v.me === g.turn)!
      const msg = { id: g.id, v: view.v }
      const response =
        g.phase === 'roll'
          ? await client.cmd('roll', msg)
          : await client.cmd('move', { ...msg, token: choose(g) })
      assert(!response.error, response.error)
      assert.equal(response.state!.v, view.v + 1)
      const after = response.state!.game!
      assert.deepEqual(after.ranks.slice(0, g.ranks.length), g.ranks)
      assert.equal(new Set(after.ranks).size, after.ranks.length)
      if (mode === 'classic' && after.phase !== 'finished') {
        assert.equal(after.winner, after.ranks[0] ?? null)
        assert.equal(after.ended, 0)
        assert(!after.ranks.includes(after.turn))
        if (after.ranks.length > g.ranks.length) {
          assert.equal(after.ranks.at(-1), g.turn)
          assert.equal(count(after, g.turn), 4)
          assert.equal((await client.s.timeout(3000).emitWithAck('standings', 'all')).total, 0)
        }
      }
      view = response.state!
    }
    winner(view.game!)
    const final = view.game!
    for (const rival of all) {
      const board = (await rival.s.timeout(3000).emitWithAck('standings', mode)) as Standings
      assert.equal(board.total, n)
      assert(board.rows.every((x) => x.tied === (mode === 'teams')))
      assert.equal(board.me?.points, pointsFor(final, rival.v.me))
      assert.equal(board.me?.wins, Number(placeOf(final, rival.v.me) === 1))
      assert.equal(board.me?.captures, final.captures[rival.v.me])
      assert.equal(board.rows.filter((x) => x.self).length, 1)
      assert.equal(board.rows.filter((x) => x.place === 1).length, mode === 'teams' ? 2 : 1)
      assert.doesNotMatch(JSON.stringify(board), /player[0-3]|username|subject|discord|arrival|cookie|uid/)
    }
    for (const c of all) assert.deepEqual((await c.cmd('sync')).state?.game, view.game)
    for (const c of all) view = (await c.cmd('rematch', { v: view.v, id: match })).state!
    assert.notEqual(view.game!.id, match)
    const after = (await all[0].s.timeout(3000).emitWithAck('standings', 'all')) as Standings
    assert.equal(after.total, n)
    assert(after.rows.every((x) => x.games === 1))
    assert(!view.game!.ranks.length)
    assert(view.game!.opening.every((v) => !v))
    assert(view.game!.pawns.flat().every((p) => p === -1))
    t.diagnostic(steps + ' accepted gameplay commands')
  })
  test('shared phone, serialization after every move · ' + n + ' ' + mode, (t) => {
    t.mock.timers.enable({ apis: ['Date'], now: Date.now() })
    const profiles = seats.slice(0, n).map((i) => ({ name: 'Guest ' + i, avatar: i }))
    for (const quick of [true, false]) {
      let room = localStart(profiles, mode, { ...defaults, quick })
      let steps = 0
      const match = room.game!.id
      while (room.game!.phase !== 'finished') {
        assert(++steps < 10000)
        const g = room.game!
        t.mock.timers.setTime(g.ready)
        assert.equal(room.me, g.turn)
        assert(!g.ranks.includes(g.turn))
        const next =
          g.phase === 'roll'
            ? localStep(room, 'roll')
            : localStep(room, 'move', legal(g)[randomBelow(legal(g).length)])
        assert.equal(next.v, room.v + 1)
        room = JSON.parse(JSON.stringify(next))
      }
      winner(room.game!)
      assert.notEqual(localStep(room, 'rematch').game!.id, match)
    }
  })
}
