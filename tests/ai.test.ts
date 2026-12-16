import test from 'node:test'
import assert from 'node:assert/strict'
import { start, roll, move, legal, defaults, type Game } from '../shared/game.ts'
import { choose, danger } from '../shared/ai.ts'
const seeded = (n: number) => () => (n = (n * 1103515245 + 12345) & 0x7fffffff) / 0x80000000
const fresh = (rules = {}) => start('ai', 'classic', { ...defaults, quick: false, ...rules }, [0, 2], 0, 0)
const at = (g: Game, die: number) => {
  roll(g, g.turn, die, g.ready)
  return g
}
test('takes a capture, finishes, and escapes a threat', () => {
  // Red at 10 can hit the lone green piece four cells ahead.
  let g = fresh()
  g.pawns[0] = [10, 30, -1, -1]
  g.pawns[2] = [-1, -1, -1, 0]
  g.pawns[2][0] = (0 + 14 - 26 + 52) % 52 // ring index 14 relative to green
  at(g, 4)
  assert.equal(choose(g), 0)
  // Exact finish beats ordinary progress.
  g = fresh()
  g.pawns[0] = [52, 20, -1, -1]
  at(g, 4)
  assert.equal(choose(g), 0)
  // Red at 20 sits two cells ahead of a green hunter; red at 40 is alone and safe from it.
  g = fresh()
  g.pawns[0] = [20, 40, -1, -1]
  g.pawns[2] = [(18 - 26 + 52) % 52, -1, -1, -1]
  assert(danger(g, g.pawns, 0, 20) > 0.15)
  at(g, 1)
  assert.equal(choose(g), 0)
})
test('never chooses an illegal piece and plays deterministic hard moves', () => {
  const rnd = seeded(11)
  for (let m = 0; m < 60; m++) {
    const order = m % 3 === 0 ? [0, 1, 2, 3] : [1, 3]
    const teams = m % 6 === 0
    const g = start('x', teams ? 'teams' : 'classic', { ...defaults, pairs: m % 2 === 0 }, order, order[0], 0)
    let steps = 0
    while (g.phase !== 'finished' && steps++ < 4000) {
      if (g.phase === 'roll') roll(g, g.turn, 1 + Math.floor(rnd() * 6), g.ready)
      else {
        const level = (m % 3) as 0 | 1 | 2
        const t = choose(g, level, rnd)
        assert(legal(g).includes(t))
        if (level === 2) assert.equal(choose(g, 2), t)
        move(g, g.turn, t, g.ready)
      }
    }
    assert.equal(g.phase, 'finished')
  }
})
test('hard computer clearly outplays a random mover', () => {
  const rnd = seeded(5)
  let wins = 0
  const N = 300
  for (let i = 0; i < N; i++) {
    const smart = i % 2 ? 0 : 2
    const g = start(
      'x',
      'classic',
      { ...defaults, ranked: false, quick: false },
      [0, 2],
      i % 4 < 2 ? 0 : 2,
      0,
    )
    while (g.phase !== 'finished') {
      if (g.phase === 'roll') roll(g, g.turn, 1 + Math.floor(rnd() * 6), g.ready)
      else {
        const l = legal(g)
        move(g, g.turn, g.turn === smart ? choose(g, 2) : l[Math.floor(rnd() * l.length)], g.ready)
      }
    }
    if (g.winner === smart) wins++
  }
  assert(wins / N > 0.8, 'win rate ' + wins / N)
})
test('a reinforcement changes both the risk of a pair and the best capture', () => {
  const g = fresh()
  g.pawns[0] = [10, 30, -1, -1]
  g.pawns[2] = [40, 40, -1, -1]
  at(g, 4)
  assert.equal(danger(g, g.pawns, 2, 14), 0)
  g.pawns[0][2] = 14
  assert(danger(g, g.pawns, 2, 14) > 0)
  assert.equal(choose(g, 2), 0)
})
