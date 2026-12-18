import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  start,
  roll,
  move,
  legal,
  moving,
  count,
  ally,
  index,
  defaults,
  type Game,
  type Rules,
} from '../shared/game.ts'
import { choose } from '../shared/ai.ts'

// Random full matches over every seat layout and rule switch. Each step must keep the engine
// consistent, and every match must finish: a match that cannot end is a stuck table.
function rng(seed: number) {
  return () => {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff
    return seed / 0x80000000
  }
}
const layouts: [Game['mode'], number[]][] = [
  ['classic', [0, 2]],
  ['classic', [1, 3]],
  ['classic', [0, 1, 2]],
  ['classic', [1, 2, 3]],
  ['classic', [0, 1, 2, 3]],
  ['teams', [0, 1, 2, 3]],
]
const keys = ['blockade', 'pairs', 'ranked', 'quick', 'one', 'capture', 'finish', 'penalty'] as const

function check(g: Game, now: number) {
  assert.ok(g.order.includes(g.turn), 'turn belongs to a player')
  if (g.phase === 'finished') {
    assert.equal(g.deadline, 0)
    assert.notEqual(g.winner, null)
    if (g.mode === 'teams') {
      assert.equal(count(g, g.winner!) + count(g, (g.winner! + 2) % 4), 8)
    } else {
      assert.equal(count(g, g.ranks[0]), 4)
      if (g.rules.ranked) assert.deepEqual([...g.ranks].sort(), [...g.order].sort())
    }
    return
  }
  assert.ok(!g.ranks.includes(g.turn), 'a finished player never gets a turn')
  assert.ok(g.ready >= now && g.deadline > g.ready, 'clock moves forward')
  if (g.phase === 'move') assert.ok(legal(g).length > 0, 'a move phase always has a legal move')
  for (const c of g.order)
    for (const p of g.pawns[c]) assert.ok(Number.isInteger(p) && p >= -1 && p <= 56, 'pawn in range')
  // Allies never sit on a cell together with a rival unless pairs protected them.
  if (!g.rules.pairs)
    for (const c of g.order)
      for (const d of g.order) {
        if (ally(g, c, d)) continue
        for (const p of g.pawns[c])
          for (const q of g.pawns[d])
            if (p >= 0 && p < 51 && q >= 0 && q < 51 && index(c, p) === index(d, q))
              assert.ok([0, 8, 13, 21, 26, 34, 39, 47].includes(index(c, p)), 'rivals only share safe cells')
      }
}

test('random matches on every layout and rule set always finish consistently', () => {
  let games = 0
  for (let mask = 0; mask < 2 ** keys.length; mask++) {
    const rules: Rules = { ...defaults }
    keys.forEach((k, i) => (rules[k] = !!(mask & (1 << i))))
    for (const [mode, order] of layouts) {
      const random = rng(mask * 31 + order.length * 7 + (mode === 'teams' ? 1 : 0))
      const g = start('fuzz', mode, rules, order, order[Math.floor(random() * order.length)], 0)
      let now = 0,
        steps = 0
      while (g.phase !== 'finished') {
        assert.ok(++steps < 20000, `match ends (${mode} ${order} rules ${mask})`)
        now = g.ready
        if (g.phase === 'roll') roll(g, g.turn, 1 + Math.floor(random() * 6), now)
        else {
          const options = legal(g)
          const t = random() < 0.5 ? choose(g, 2, random) : options[Math.floor(random() * options.length)]
          assert.ok(options.includes(t), 'AI picks a legal piece')
          const before = g.pawns[moving(g)][t]
          move(g, g.turn, t, now)
          assert.ok(g.last!.to! > before || before < 0, 'pieces only move forward')
        }
        check(g, now)
      }
      games++
    }
  }
  assert.equal(games, 2 ** keys.length * layouts.length)
})
