import { defaults, start, roll, move, legal, moving } from '../shared/game.ts'
import { choose } from '../server/bot.ts'
import { forcedMoveMs } from '../shared/timing.ts'
import { faceAt, totalWeight } from '../shared/odds.ts'
import assert from 'node:assert/strict'
let x = 421921
function rnd() {
  x = (Math.imul(1664525, x) + 1013904223) >>> 0
  return x / 4294967296
}
const q = (v, p = 0.5) => v.toSorted((a, b) => a - b)[Math.ceil(v.length * p) - 1]
function play(mode, order, sprint, weights) {
  const g = start(
    'simulation',
    mode,
    { ...defaults, sprint },
    order,
    order[Math.floor(rnd() * order.length)],
    1000,
  )
  let first = 0,
    rolls = 0,
    dead = 0,
    longest = 0,
    run = 0,
    forced = 0,
    moves = 0,
    cuts = 0
  const last = Array(4).fill(0),
    intervals = []
  while (g.phase !== 'finished' && rolls < 2500) {
    if (g.phase === 'roll') {
      const c = g.turn
      if (last[c]) intervals.push(g.ready - last[c])
      last[c] = g.ready
      const die = weights
        ? faceAt(weights, Math.floor(rnd() * totalWeight(weights)))
        : 1 + Math.floor(rnd() * 6)
      roll(g, c, die, g.ready)
      rolls++
      if (g.phase !== 'move') {
        dead++
        run++
        longest = Math.max(run, longest)
      } else run = 0
    } else {
      const pos = new Set(legal(g).map((t) => g.pawns[moving(g)][t]))
      if (pos.size === 1) forced++
      move(g, g.turn, choose(g), g.ready)
      moves++
      cuts += g.last.victims?.length || 0
      if (g.ranks.length && !first) first = g.ready
    }
  }
  const ms = g.ready - g.started
  return {
    done: g.phase === 'finished',
    rolls,
    dead,
    longest,
    moves,
    cuts,
    forced,
    anim: ms,
    estimated: ms + forced * forcedMoveMs + 750 * (rolls + moves - forced),
    tail: first ? g.ready - first : 0,
    gap: q(intervals, 0.95),
    homes: g.pawns.flat().filter((p) => p === 56).length,
  }
}
for (const sprint of [false, true])
  for (const [mode, order] of [
    ['classic', [0, 2]],
    ['classic', [0, 1, 2]],
    ['classic', [0, 1, 2, 3]],
    ['teams', [0, 1, 2, 3]],
  ]) {
    const r = Array.from({ length: 500 }, () => play(mode, order, sprint))
    assert(r.every((s) => s.done))
    const rollCount = r.reduce((a, b) => a + b.rolls, 0)
    console.log(
      JSON.stringify({
        sprint,
        mode,
        seats: order.length,
        completed: r.length,
        deadPct: +((100 * r.reduce((a, b) => a + b.dead, 0)) / rollCount).toFixed(1),
        ...Object.fromEntries(
          ['rolls', 'moves', 'longest', 'cuts', 'forced', 'anim', 'estimated', 'tail', 'gap'].map((k) => [
            k,
            [
              q(r.map((z) => z[k])),
              q(
                r.map((z) => z[k]),
                0.9,
              ),
            ],
          ]),
        ),
      }),
    )
  }
