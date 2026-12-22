import { legal, preview, moving, index, safe, ally, strength, canPass, type Game } from './game.ts'

// Shared opponent brain for computer seats and disconnected players.
// It sees only the public board and the current die. It never peeks at future rolls.
export type Level = 0 | 1 | 2
export const levels = ['Easy', 'Normal', 'Hard']
export const computerNames = ['Nova', 'Blaze', 'Pixel', 'Atlas']

const ring = (p: number) => p >= 0 && p <= 50
// Chance that an enemy exactly `d` cells behind lands on us next turn.
// One roll covers 1-6. A six followed by a bonus roll covers 7-12.
const hit = (d: number) => (d >= 1 && d <= 6 ? 1 / 6 : d >= 7 && d <= 12 ? 1 / 36 : 0)

type Board = number[][]
function cellOf(c: number, p: number) {
  return ring(p) ? index(c, p) : -1
}
// Allied pieces sharing one unsafe ring cell. Only an equally strong or larger side can take this group.
function stack(g: Game, pawns: Board, c: number, cell: number) {
  const out: [number, number][] = []
  g.order.forEach((d) => {
    if (ally(g, c, d))
      pawns[d].forEach((p, t) => {
        if (cellOf(d, p) === cell) out.push([d, t])
      })
  })
  return out
}
// Probability this cell is struck before our side moves again, counting every enemy piece behind it.
export function danger(g: Game, pawns: Board, c: number, cell: number) {
  if (cell < 0 || safe.includes(cell)) return 0
  const defenders = g.rules.pairs ? strength(g, pawns, c, cell) : 0
  let miss = 1
  g.order.forEach((d) => {
    if (ally(g, c, d) || g.ranks.includes(d)) return
    if (defenders > 1 && strength(g, pawns, d, cell) + 1 < defenders) return
    pawns[d].forEach((q) => {
      // Yard pieces enter on their start cell, which is always safe, so only ring pieces threaten.
      if (!ring(q)) return
      const dist = (cell - index(d, q) + 52) % 52
      if (!hit(dist) || q + dist > 50) return
      if (canPass(g, pawns, d, q, Math.min(6, dist)) && (dist <= 6 || canPass(g, pawns, d, q + 6, dist - 6)))
        miss *= 1 - hit(dist)
    })
  })
  return 1 - miss
}
// What a piece is worth to its owner: distance travelled, with a premium as it nears home.
const worth = (p: number) => (p < 0 ? 0 : p >= 51 ? 0 : 8 + p + (p > 38 ? (p - 38) * 0.6 : 0))

function exposure(g: Game, pawns: Board, side: number) {
  let loss = 0
  const seen = new Set<number>()
  g.order.forEach((c) => {
    if (!ally(g, side, c)) return
    pawns[c].forEach((p) => {
      const cell = cellOf(c, p)
      if (cell < 0 || seen.has(cell)) return
      seen.add(cell)
      const here = stack(g, pawns, c, cell)
      const value = here.reduce((s, [d, t]) => s + worth(pawns[d][t]), 0)
      loss += danger(g, pawns, c, cell) * value
    })
  })
  return loss
}
// Pressure we put on enemies: which rivals can be taken with one more roll.
function pressure(g: Game, pawns: Board, side: number) {
  let n = 0
  g.order.forEach((c) => {
    if (!ally(g, side, c)) return
    pawns[c].forEach((p) => {
      if (!ring(p)) return
      g.order.forEach((d) => {
        if (ally(g, c, d) || g.ranks.includes(d)) return
        pawns[d].forEach((q) => {
          if (!ring(q)) return
          const cell = index(d, q)
          if (safe.includes(cell)) return
          const dist = (cell - index(c, p) + 52) % 52
          if (dist < 1 || dist > 6 || p + dist > 50 || !canPass(g, pawns, c, p, dist)) return
          if (!g.rules.pairs || strength(g, pawns, c, cell) + 1 >= strength(g, pawns, d, cell))
            n += worth(q) / 30
        })
      })
    })
  })
  return n
}

const W = { exp: 1.15, pg: 2.2, pb: 1.2, cap: 40, capw: 1.4, lane: 26, deploy: 22, fin: 60, prog: 0.9 }
export function score(g: Game, t: number) {
  const { c, from, to, victims } = preview(g, t)
  const side = g.turn
  const before = g.pawns
  const after = before.map((row) => [...row])
  after[c][t] = to
  for (const [d, i] of victims) after[d][i] = -1
  let s = 0
  // Progress, finishing and getting into the private lane.
  s += (to - Math.max(from, 0)) * W.prog
  if (to === 56) s += W.fin
  else if (to >= 51 && from <= 50) s += W.lane
  if (from < 0) s += W.deploy + (before[c].filter((p) => p >= 0 && p < 56).length === 0 ? 18 : 0)
  // Captures. Sending back an advanced enemy is worth more, and a capture usually earns a roll.
  for (const [d, i] of victims) s += W.cap + worth(before[d][i]) * W.capw
  if (victims.length && g.rules.capture) s += 12
  // Expected losses before and after, for the whole side, including partners in Teams.
  s += (exposure(g, before, side) - exposure(g, after, side)) * W.exp
  s += pressure(g, after, side) * W.pg - pressure(g, before, side) * W.pb
  // Stars are havens. Leaving one for open ground is a mild cost already priced by exposure.
  const cell = cellOf(c, to)
  if (cell >= 0 && safe.includes(cell)) s += 4
  return s
}

export function choose(g: Game, level: Level = 2, random = Math.random) {
  const options = legal(g)
  if (options.length < 2) return options[0]
  const color = moving(g)
  // Identical positions are one decision. Keep the first token for stable play.
  const unique = options.filter(
    (t, i) => options.findIndex((u) => g.pawns[color][u] === g.pawns[color][t]) === i,
  )
  const ranked = unique.map((t) => ({ t, s: score(g, t) })).sort((a, b) => b.s - a.s)
  if (level === 2 || ranked.length < 2) return ranked[0].t
  if (level === 1) {
    // Normal: usually the best move, sometimes the runner-up.
    return ranked.length < 2 || random() < 0.85 || ranked[0].s - ranked[1].s > 25 ? ranked[0].t : ranked[1].t
  }
  // Easy: takes obvious captures and finishes, otherwise plays loosely.
  const obvious = ranked.find((m) => {
    const p = preview(g, m.t)
    return p.victims.length > 0 || p.to === 56
  })
  if (obvious && random() < 0.7) return obvious.t
  return ranked[Math.floor(random() * ranked.length)].t
}
