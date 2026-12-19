import { moveMs, blockedMs, rollReadyMs } from './timing.ts'
export type Point = [number, number]
export const colors = ['Red', 'Yellow', 'Green', 'Blue']
export const marks = ['◆', '▲', '✚', '●']
export const seats = [0, 1, 2, 3]
export function rotate([x, y]: Point, n: number): Point {
  for (let i = 0; i < (n + 4) % 4; i++) [x, y] = [14 - y, x]
  return [x, y]
}
const quadrant: Point[] = [
  [1, 6],
  [2, 6],
  [3, 6],
  [4, 6],
  [5, 6],
  [6, 5],
  [6, 4],
  [6, 3],
  [6, 2],
  [6, 1],
  [6, 0],
  [7, 0],
  [8, 0],
]
export const ring = seats.flatMap((c) => quadrant.map((p) => rotate(p, c)))
export const safe = [0, 8, 13, 21, 26, 34, 39, 47]
export const index = (c: number, p: number) => (13 * c + p) % 52
export const yard = (c: number, t: number, sprint = false) =>
  sprint ? rotate([1.1 + 2.8 * t, 2.5], c) : rotate([1.25 + 2.5 * (t % 2), 1.25 + 2.5 * Math.floor(t / 2)], c)
export function point(c: number, p: number, t = 0, sprint = false): Point {
  if (p < 0) return yard(c, t, sprint)
  if (p < 51) return ring[index(c, p)]
  return rotate([p === 56 ? 6.07 : p - 50, 7], c)
}
export const defaults = {
  pairs: true,
  ranked: true,
  quick: true,
  one: false,
  capture: true,
  finish: true,
  penalty: true,
  seconds: 30,
}
export type Rules = typeof defaults & { blockade?: boolean; sprint?: boolean }
export const goal = (rules: Rules) => (rules.sprint ? 2 : 4)
export type Mode = 'classic' | 'teams'
export type Action = {
  at: number
  auto: boolean
  by: number
  color: number
  die: number
  kind: 'roll' | 'blocked' | 'third' | 'move'
  token?: number
  from?: number
  to?: number
  victims?: [number, number][]
  bonus?: boolean
}
export type Game = {
  id: string
  mode: Mode
  rules: Rules
  order: number[]
  started: number
  ended: number
  turn: number
  phase: 'roll' | 'move' | 'finished'
  ranks: number[]
  opening: number[]
  pawns: number[][]
  captures: number[]
  die: number
  sixes: number
  winner: number | null
  last?: Action
  previous?: Action
  ready: number
  deadline: number
}
export function start(
  id: string,
  mode: Mode,
  rules: Rules,
  order: number[],
  first: number,
  now: number,
): Game {
  if (
    new Set(order).size !== order.length ||
    order.length < (mode === 'teams' ? 4 : 2) ||
    order.some((c) => !seats.includes(c)) ||
    !order.includes(first) ||
    (order.length === 2 && Math.abs(order[0] - order[1]) !== 2)
  )
    throw Error('players')
  return {
    id,
    mode,
    rules: { ...rules },
    order: [...order].sort(),
    turn: first,
    started: now,
    ended: 0,
    phase: 'roll',
    ranks: [],
    opening: [0, 0, 0, 0],
    pawns: seats.map(() => seats.slice(0, goal(rules)).map(() => -1)),
    captures: [0, 0, 0, 0],
    die: 0,
    sixes: 0,
    winner: null,
    ready: now,
    deadline: now + rules.seconds * 1000,
  }
}
export const count = (g: Game, c: number) => g.pawns[c].filter((p) => p === 56).length
// How far a color got: pieces home first, then distance travelled. Orders unfinished players.
export const progress = (g: Game, c: number) =>
  count(g, c) * 1000 + g.pawns[c].reduce((s, p) => s + Math.max(p, 0), 0)
export const ally = (g: Game, c: number, d: number) => c === d || (g.mode === 'teams' && c % 2 === d % 2)
export const moving = (g: Game) =>
  g.mode === 'teams' && count(g, g.turn) === goal(g.rules) ? (g.turn + 2) % 4 : g.turn
// A blockade affects only intermediate ring cells. Landing, leaving a shared
// cell and walking into a private lane are separate decisions.
export function canPass(g: Game, pawns: number[][], color: number, from: number, steps: number) {
  if (!g.rules.blockade || steps < 2 || from < 0 || from >= 50) return true
  for (let p = from + 1; p < from + steps && p < 51; p++) {
    const cell = index(color, p)
    if (safe.includes(cell)) continue
    for (const rival of g.order) {
      if (ally(g, color, rival)) continue
      const distance = (cell - 13 * rival + 52) % 52
      if (distance >= 51) continue
      let n = 0
      for (const q of pawns[rival]) if (q === distance && ++n === 2) return false
    }
  }
  return true
}
export const legal = (g: Game) =>
  g.phase !== 'move'
    ? []
    : seats.slice(0, goal(g.rules)).filter((t) => {
        const c = moving(g),
          p = g.pawns[c][t]
        if (p < 0) return g.die === 6 || (g.rules.one && g.die === 1)
        return p + g.die <= 56 && canPass(g, g.pawns, c, p, g.die)
      })
// An occupied destination never blocks landing. Only the arriving side attacks,
// and only its pieces already on that square count as reinforcements.
export function strength(g: Game, pawns: number[][], side: number, cell: number) {
  let n = 0
  for (const c of g.order)
    if (ally(g, side, c)) {
      for (const p of pawns[c]) if (p >= 0 && p < 51 && index(c, p) === cell) n++
    }
  return n
}
function landing(g: Game, c: number, cell: number) {
  const victims: [number, number][] = []
  const attack = 1 + strength(g, g.pawns, c, cell)
  let defended = 0
  // Compare each rival separately. Two unrelated players in Classic
  // cannot protect each other. Partners in Teams share their strength.
  for (const d of g.order) {
    if (ally(g, c, d)) continue
    const guards = g.rules.pairs ? strength(g, g.pawns, d, cell) : 0
    if (guards > attack) {
      defended = Math.max(defended, guards)
      continue
    }
    g.pawns[d].forEach((p, t) => {
      if (p >= 0 && p < 51 && index(d, p) === cell) victims.push([d, t])
    })
  }
  return { victims, defended }
}
export function preview(g: Game, t: number) {
  if (!legal(g).includes(t)) throw Error('illegal')
  const c = moving(g),
    from = g.pawns[c][t],
    to = from < 0 ? 0 : from + g.die
  const path = Array.from({ length: to - from }, (_, i) => point(c, from + i + 1, t))
  const cell = index(c, to),
    star = to < 51 && safe.includes(cell)
  const hit = to < 51 && !star ? landing(g, c, cell) : { victims: [] as [number, number][], defended: 0 }
  return { c, from, to, path, star, ...hit }
}
function next(g: Game, bonus: boolean) {
  g.die = 0
  g.phase = 'roll'
  if (!bonus) {
    g.sixes = 0
    do {
      g.turn = g.order[(g.order.indexOf(g.turn) + 1) % g.order.length]
    } while (g.ranks.includes(g.turn))
  }
}
function clock(g: Game, now: number, delay: number) {
  g.ready = now + delay
  g.deadline = g.phase === 'finished' ? 0 : g.ready + g.rules.seconds * 1000
}
function guard(g: Game, phase: Game['phase'], by: number, now: number) {
  if (g.turn !== by || g.phase !== phase || now < g.ready) throw Error('turn')
}
export function roll(g: Game, by: number, die: number, now: number, auto = false) {
  guard(g, 'roll', by, now)
  if (!Number.isInteger(die) || die < 1 || die > 6) throw Error('illegal')
  if (g.rules.quick && g.opening[by] === 2) die = 6
  g.opening[by] = die === 6 ? 3 : Math.min(3, g.opening[by] + 1)
  g.sixes = die === 6 ? g.sixes + 1 : 0
  g.die = die
  g.phase = 'move'
  const third = g.rules.penalty && g.sixes === 3
  const kind = third ? 'third' : legal(g).length ? 'roll' : 'blocked'
  g.last = { at: now, by, color: moving(g), auto, kind, die }
  if (kind !== 'roll') next(g, !third && die === 6)
  clock(g, now, kind === 'roll' ? rollReadyMs : blockedMs)
}
export function move(g: Game, by: number, t: number, now: number, auto = false) {
  guard(g, 'move', by, now)
  const { c, from, to, victims } = preview(g, t)
  g.pawns[c][t] = to
  for (const [d, i] of victims) g.pawns[d][i] = -1
  g.captures[by] += victims.length
  const win =
    count(g, c) === goal(g.rules) && (g.mode === 'classic' || count(g, (c + 2) % 4) === goal(g.rules))
  if (win) {
    g.winner ??= c
    if (g.mode === 'classic') g.ranks.push(c)
  }
  const end = win && (g.mode === 'teams' || !g.rules.ranked || g.ranks.length === g.order.length - 1)
  if (end && g.mode === 'classic' && g.rules.ranked) g.ranks.push(g.order.find((i) => !g.ranks.includes(i))!)
  const bonus =
    !win && (g.die === 6 || (victims.length > 0 && g.rules.capture) || (to === 56 && g.rules.finish))
  g.previous = g.last = {
    at: now,
    kind: 'move',
    by,
    color: c,
    auto,
    die: g.die,
    token: t,
    from,
    to,
    victims,
    bonus,
  }
  if (end) {
    g.phase = 'finished'
    g.ended = now
    g.die = 0
  } else next(g, bonus)
  clock(g, now, moveMs(from, to, !!victims.length))
}
