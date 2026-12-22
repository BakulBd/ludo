// Simulates throws of a real die and saves the best sixteen for web/src/throws.ts.
// A cube has the same inertia around every axis. Between two contacts its center follows a parabola
// and it turns at a constant speed, so a whole throw is only a few numbers and exact at any frame rate.
//   node scripts/throws.ts          takes about a minute, always finds the same throws
import { writeFileSync } from 'node:fs'
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads'
import {
  edge,
  lowest,
  radius,
  lying,
  play,
  restYaw,
  times,
  turn,
  unfold,
  type Quat,
  type Saved,
} from '../web/src/throws.ts'

const gravity = 60 // Edges of the die per second². Only the look: a longer throw is the same throw in slow motion.
const inertia = 1 / 6
const bounciness = 0.5
const friction = 0.15
const landMs = 940
const workers = 8
const each = 70_000

// A small generator with a fixed seed, so the same script always finds the same throws.
let seed: number = isMainThread ? 0 : workerData
const random = () => {
  seed = (seed + 0x6d2b79f5) | 0
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}
const range = (a: number, b: number) => a + (b - a) * random()
type Vec = [number, number, number]
type State = { p: Vec; v: Vec; q: Quat; w: Vec }
const sizes = [-1, 1]
const corners: Vec[] = sizes.flatMap((x) => sizes.flatMap((y) => sizes.map((z): Vec => [x, y, z])))
const rotate = ([x, y, z, w]: Quat, [a, b, c]: Vec): Vec => {
  const i = w * a + y * c - z * b,
    j = w * b + z * a - x * c,
    k = w * c + x * b - y * a,
    l = -x * a - y * b - z * c
  return [i * w - l * x - j * z + k * y, j * w - l * y - k * x + i * z, k * w - l * z - i * y + j * x]
}
const cross = (a: Vec, b: Vec): Vec => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
]
// The tray: a floor and four walls. A row of the rotation says how far the die reaches that way.
const wall = 0.86
const reach = ([x, y, z, w]: Quat, k: number) =>
  radius +
  edge *
    (k === 0
      ? Math.abs(1 - 2 * (y * y + z * z)) + Math.abs(2 * (x * y - z * w)) + Math.abs(2 * (x * z + y * w))
      : Math.abs(2 * (x * y + z * w)) + Math.abs(1 - 2 * (x * x + z * z)) + Math.abs(2 * (y * z - x * w)))
const planes: { k: 0 | 1 | 2; sign: 1 | -1 }[] = [
  { k: 2, sign: 1 },
  { k: 0, sign: 1 },
  { k: 0, sign: -1 },
  { k: 1, sign: 1 },
  { k: 1, sign: -1 },
]
const room = (p: Vec, q: Quat) =>
  Math.min(p[2] - lowest(q), wall - Math.abs(p[0]) - reach(q, 0), wall - Math.abs(p[1]) - reach(q, 1))
const place = (s: State, t: number): Vec => [
  s.p[0] + s.v[0] * t,
  s.p[1] + s.v[1] * t,
  s.p[2] + s.v[2] * t - (gravity * t * t) / 2,
]
const copy = (s: State): State => ({ p: [...s.p], v: [...s.v], q: s.q, w: [...s.w] })
const basis: Vec[] = [
  [1, 0, 0],
  [0, 1, 0],
  [0, 0, 1],
]
const dot3 = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
// Every touching corner is pushed back, all together, at least as hard as its own bounce needs.
function contact(s: State) {
  const near: { r: Vec; n: Vec; sides: Vec[]; bounce: number; push: number; rub: number[] }[] = []
  const points = corners.map((corner) => rotate(s.q, [corner[0] * edge, corner[1] * edge, corner[2] * edge]))
  const speed = (r: Vec, n: Vec) => dot3(s.v, n) + dot3(cross(s.w, r), n)
  for (const { k, sign } of planes) {
    const n = basis[k].map((x) => x * sign) as Vec
    const side = k === 2 ? s.p[2] : wall + sign * s.p[k]
    if (side > 1.1) continue
    for (const point of points) {
      if (side + sign * point[k] - radius > 0.012) continue
      const r = point.map((x, i) => x - n[i] * radius) as Vec
      const into = speed(r, n)
      // Felt swallows a slow knock.
      const bounce = into < -1.6 ? -into * (k === 2 ? bounciness : bounciness - 0.1) : 0
      near.push({ r, n, sides: basis.filter((_, i) => i !== k), bounce, push: 0, rub: [0, 0] })
    }
  }
  let total = 0
  const shove = (r: Vec, n: Vec, j: number) => {
    const spin = cross(r, n)
    for (let k = 0; k < 3; k++) {
      s.v[k] += n[k] * j
      s.w[k] += (spin[k] * j) / inertia
    }
  }
  const mass = (r: Vec, n: Vec) => {
    const c = cross(r, n)
    return 1 / (1 + dot3(c, c) / inertia)
  }
  for (let round = 0; round < 14; round++)
    for (const c of near) {
      const before = c.push
      c.push = Math.max(0, before + (c.bounce - speed(c.r, c.n)) * mass(c.r, c.n))
      shove(c.r, c.n, c.push - before)
      total += c.push - before
      c.sides.forEach((n, i) => {
        const old = c.rub[i],
          most = friction * c.push * Math.SQRT1_2
        c.rub[i] = Math.max(-most, Math.min(most, old - speed(c.r, n) * mass(c.r, n)))
        shove(c.r, n, c.rub[i] - old)
      })
    }
  return total
}
// How far the die leans from its nearest face, and which side of it is on top.
const lean = ([x, y, z, w]: Quat) => {
  const a = 2 * (x * z - y * w),
    b = 2 * (y * z + x * w),
    c = 1 - 2 * (x * x + y * y)
  const most = Math.max(Math.abs(a), Math.abs(b), Math.abs(c))
  const side = most === Math.abs(a) ? (a > 0 ? 0 : 1) : most === Math.abs(b) ? (b > 0 ? 2 : 3) : c > 0 ? 4 : 5
  return { side, angle: Math.acos(Math.min(1, most)) }
}
type Leg = { since: number; ms: number; from: State; end: State; hit: number; w: Vec }
const inverse = ([x, y, z, w]: Quat): Quat => [-x, -y, -z, w]
function toss() {
  const axis = range(0, 2 * Math.PI),
    speed = range(9, 24)
  // Start from a flat face that is turned any way.
  const q = turn([0, 0, 0, 1], [0, 0, 1], range(0, 2 * Math.PI))
  let s: State = {
    p: [range(-0.12, 0.12), range(-0.12, 0.12), lowest(q)],
    v: [range(-1.6, 1.6), range(-1.6, 1.6), range(9.5, 13)],
    q,
    w: [Math.cos(axis) * speed, Math.sin(axis) * speed, range(-7, 7)],
  }
  const legs: Leg[] = []
  let time = 0,
    changed = 0,
    side = -1,
    high = 0,
    floor = 0,
    from = copy(s),
    since = 0,
    knock = 0,
    single = true
  const dt = 0.004
  for (let step = 0; step < 300; step++) {
    // Fly until a corner touches something. A die that rolls over an edge touches the floor all the time.
    let t = 0
    for (;;) {
      const q = turn(s.q, s.w, t + dt),
        p = place(s, t + dt)
      if (room(p, q) < -1e-6 && (step || t)) {
        let a = t,
          b = t + dt
        for (let i = 0; i < 12; i++) {
          const m = (a + b) / 2
          if (room(place(s, m), turn(s.q, s.w, m)) < 0) b = m
          else a = m
        }
        t = Math.max(a, 0.002)
        break
      }
      high = Math.max(high, p[2])
      const top = lean(q)
      if (top.side !== side) {
        side = top.side
        changed = time + t + dt
      }
      t += dt
      if (t > 0.6) return
    }
    s = { p: place(s, t), v: [s.v[0], s.v[1], s.v[2] - gravity * t], q: turn(s.q, s.w, t), w: [...s.w] }
    s.p[2] = Math.max(s.p[2], lowest(s.q))
    time += t
    if (time > 1.4) return
    if (!floor && s.p[2] - lowest(s.q) < 0.01) floor = time
    const end = copy(s)
    knock = Math.max(knock, contact(s))
    // Flat, or so nearly flat that nobody can tell. A die on felt stops here.
    const still =
      legs.length > 2 &&
      lean(s.q).angle < 0.16 &&
      s.p[2] < 0.6 &&
      Math.hypot(...s.w) * 0.4 + Math.hypot(...s.v) < 6
    if (time - since >= 0.02 || still) {
      const before = legs.at(-1)
      // The last tip onto a side can be too short to see. It belongs to the movement before it.
      if (before && time - since < 0.012) {
        const ms = time - before.since,
          part = before.ms / ms
        end.v = end.v.map((n, i) => before.end.v[i] * part + n * (1 - part)) as Vec
        const w = between(before.from, end, ms)
        legs[legs.length - 1] = { ...before, ms, end, hit: Math.max(before.hit, knock), w }
        return { legs, time, changed, high, floor }
      }
      legs.push({
        since,
        ms: time - since,
        from,
        end,
        hit: knock,
        w: single ? from.w : between(from, end, time - since),
      })
      from = copy(s)
      since = time
      knock = 0
      single = true
    } else single = false
    if (still) return { legs, time, changed, high, floor }
    if (legs.length > 14) return
  }
}
// The constant turn that leads from one pose to another, close to the speed it had at the start.
function between(from: State, end: State, seconds: number, goal = end.q) {
  const [x, y, z, r] = times(goal, inverse(from.q)),
    size = Math.hypot(x, y, z) || 1e-9,
    half = Math.atan2(size, r)
  const ways = [half - Math.PI, half, half + Math.PI].map(
    (a) => [x, y, z].map((n) => (n / size) * ((2 * a) / seconds)) as Vec,
  )
  const off = (v: Vec) => Math.hypot(...v.map((n, i) => n - from.w[i]))
  return ways.reduce((best, v) => (off(v) < off(best) ? v : best))
}
type Found = NonNullable<ReturnType<typeof toss>>
type Good = { saved: Saved; score: number; mark: number[] }
const round = (n: number, digits: number) => +n.toFixed(digits)
// What the game keeps of a throw.
function pack(t: Found): Saved {
  const scale = landMs / 1000 / t.time
  // It has to end flat and turned by restYaw. Look for the flat pose next to where the simulation stopped.
  const last = t.legs.at(-1)!
  const stop = last.end.q
  const flats = lying.flatMap((side) =>
    [0, 1, 2, 3].map((k) => times(turn([0, 0, 0, 1], [0, 0, 1], (k * Math.PI) / 2), side)),
  )
  // The yaw of the stopped die, modulo a quarter turn.
  const axes = [rotate(stop, [1, 0, 0]), rotate(stop, [0, 1, 0]), rotate(stop, [0, 0, 1])]
  const lyingAxis = axes.reduce((best, a) => (Math.abs(a[2]) < Math.abs(best[2]) ? a : best))
  const yaw = Math.atan2(lyingAxis[1], lyingAxis[0])
  const spin = (angle: number) => turn([0, 0, 0, 1], [0, 0, 1], angle)
  const dot = (a: Quat, b: Quat) => Math.abs(a.reduce((sum, n, i) => sum + n * b[i], 0))
  const end = flats
    .map((f) => times(spin(yaw), f))
    .reduce((best, f) => (dot(f, stop) > dot(best, stop) ? f : best))
  // Turn the whole table so that the die ends at restYaw.
  const angle = restYaw - yaw,
    c = Math.cos(angle),
    s = Math.sin(angle)
  const around = ([x, y, z]: Vec): Vec => [c * x - s * y, s * x + c * y, z]
  const strongest = Math.max(...t.legs.map((l) => l.hit))
  return {
    gravity: round(gravity / scale ** 2, 3),
    legs: t.legs.map((l) => {
      // Spread the last few degrees over the last flight.
      const w = l === last ? between(l.from, l.end, l.ms, end) : l.w
      return [
        round(l.ms * scale * 1000, 1),
        ...around(l.end.v)
          .slice(0, 2)
          .map((n) => round(n / scale, 3)),
        ...around(w).map((n) => round(n / scale, 3)),
        round(l.hit / strongest, 2),
      ]
    }),
  }
}
// Judge the throw the way the game will show it.
function judge(saved: Saved) {
  const shown = unfold(saved, false, 0)
  let open = 0,
    changed = 0,
    far = 0,
    top = -1
  const fast = Math.max(...saved.legs.map((l) => Math.hypot(l[3], l[4], l[5])))
  const rest = turn([0, 0, 0, 1], [0, 0, 1], restYaw)
  for (let ms = 0; ms < landMs; ms += 5) {
    const p = play(shown, ms)
    const { angle, side } = lean(times(p.q, rest))
    if (angle > 0.6) open = ms
    if (side !== top) {
      top = side
      changed = ms
    }
    far = Math.max(far, Math.abs(p.x), Math.abs(p.y))
  }
  return { open, changed, far, fast }
}
function search() {
  const good: Good[] = []
  for (let i = 0; i < each; i++) {
    const t = toss()
    if (!t) continue
    const scale = landMs / t.time,
      open = t.changed * scale
    const fast = (Math.max(...t.legs.map((l) => Math.hypot(...l.w))) / scale) * 1000
    const first = t.floor * scale
    if (open < 700 || open > 870 || fast > 24 || t.high > 1.72 || t.high < 1.36) continue
    if (first < 260 || first > 460) continue
    // The landing can be heard, and it is not stronger than the first knocks.
    const hits = t.legs.map((l) => l.hit)
    const loud = Math.max(...hits)
    if (Math.max(...hits.slice(-2)) < 0.22 * loud || hits.filter((h) => h < 0.05 * loud).length > 5) continue
    if (hits.at(-1)! > 1.2 * Math.max(...hits.slice(0, 3))) continue
    const saved = pack(t),
      shown = judge(saved)
    if (shown.changed < 730 || shown.open < 770 || shown.open > 880 || shown.far > 0.44 || shown.fast > 24)
      continue
    const turns = t.legs.reduce((sum, l) => sum + (Math.hypot(...l.w) * l.ms) / 2 / Math.PI, 0)
    good.push({
      saved,
      score: turns - 0.8 * shown.far,
      mark: [
        ...t.legs[0].from.w.map((n) => n / 9),
        ...t.legs.slice(0, 4).map((l) => (l.ms * scale) / 60),
        t.legs.length,
      ],
    })
  }
  return good
}
if (!isMainThread) {
  parentPort!.postMessage(search())
  process.exit()
}
const good: Good[] = (
  await Promise.all(
    Array.from(
      { length: workers },
      (_, i) =>
        new Promise<Good[]>((done, fail) => {
          const worker = new Worker(new URL(import.meta.url), { workerData: 1000 + i })
          worker.once('message', done)
          worker.once('error', fail)
        }),
    ),
  )
).flat()
console.log(`${workers * each} throws simulated, ${good.length} good ones`)
if (good.length < 16) throw Error('Search longer')
// Sixteen that differ as much as possible, best ones first.
const distance = (a: Good, b: Good) => Math.hypot(...a.mark.map((n, i) => n - b.mark[i]))
good.sort((a, b) => b.score - a.score)
const chosen = [good[0]]
while (chosen.length < 16)
  chosen.push(
    good.reduce((best, x) =>
      Math.min(...chosen.map((c) => distance(c, x))) > Math.min(...chosen.map((c) => distance(c, best)))
        ? x
        : best,
    ),
  )
const saved = chosen.map((t) => t.saved)
for (const t of saved)
  console.log(t.legs.length, 'contacts', t.legs.map((l) => l[0] + '×' + l[6]).join(' '), 'gravity', t.gravity)
if (!process.env.DRY)
  writeFileSync(
    new URL('../web/src/throws-data.ts', import.meta.url),
    `import type { Saved } from './throws.ts'
// Written by scripts/throws.ts
// prettier-ignore
export const data: Saved[] = ${JSON.stringify(saved).replaceAll('},{', '},\n{')}
`,
  )
