// How a die moves from the roll until it lies still. The throws are simulated beforehand by
// scripts/throws.ts and saved as a few numbers each. Between two contacts the die follows an exact
// parabola and turns at a constant speed, so it looks the same at every frame rate and on every screen.
import { tumbleMs } from '../../shared/timing.ts'
import { data } from './throws-data.ts'

/** One leg: ms, speed across the table (x y), spin (x y z), strength of the knock at its end. */
export type Saved = { gravity: number; legs: number[][] }
export type Quat = [x: number, y: number, z: number, w: number]
export const radius = 0.135
export const edge = 0.5 - radius
/** The die lies a little turned, as if somebody threw it. */
export const restYaw = -0.19
export const times = ([a, b, c, d]: Quat, [x, y, z, w]: Quat): Quat => [
  d * x + a * w + b * z - c * y,
  d * y - a * z + b * w + c * x,
  d * z + a * y - b * x + c * w,
  d * w - a * x - b * y - c * z,
]
/** Turns q about a fixed axis, at a speed in radians per second. */
export function turn(q: Quat, [x, y, z]: ArrayLike<number> & Iterable<number>, seconds: number): Quat {
  const speed = Math.hypot(x, y, z),
    half = (speed * seconds) / 2,
    s = speed ? Math.sin(half) / speed : 0
  return times([x * s, y * s, z * s, Math.cos(half)], q)
}
/** Height of the center when the lowest corner touches the floor. */
export function lowest([x, y, z, w]: Quat) {
  const a = Math.abs(2 * (x * z - y * w)) + Math.abs(2 * (y * z + x * w)) + Math.abs(1 - 2 * (x * x + y * y))
  return edge * a + radius
}
const flat = turn([0, 0, 0, 1], [0, 0, 1], restYaw)
type Leg = {
  from: number
  to: number
  x: number
  y: number
  z: number
  vx: number
  vy: number
  vz: number
  q: Quat
  w: number[]
  hit: number
}
type Throw = { gravity: number; legs: Leg[] }
/** Plays a saved throw backwards from its end, which is always the same: flat, in the middle. */
export function unfold({ gravity, legs }: Saved, mirror: boolean, quarter: number): Throw {
  // The mirror image of a throw is a throw too. So is the same throw from another side of the table.
  const angle = (quarter * Math.PI) / 2 + (mirror ? 2 * restYaw : 0),
    c = Math.cos(angle),
    s = Math.sin(angle)
  const around = (x: number, y: number) => [c * x - s * y, s * x + c * y]
  let to = tumbleMs / 1000,
    x = 0,
    y = 0,
    z = 0.5,
    q: Quat = [0, 0, 0, 1]
  const done: Leg[] = []
  for (const [ms, a, b, i, j, k, hit] of legs.toReversed()) {
    const from = done.length === legs.length - 1 ? 0 : to - ms / 1000,
      t = to - from
    const [vx, vy] = around(mirror ? -a : a, b),
      [wx, wy] = around(i, mirror ? -j : j)
    const w = [wx, wy, mirror ? -k : k]
    const start = turn(q, w, -t),
      low = lowest(times(start, flat))
    // The speed that takes it from one contact to the next.
    done.unshift({ from, to, x, y, z, vx, vy, vz: (z - low) / t - (gravity * t) / 2, q, w, hit })
    x -= vx * t
    y -= vy * t
    z = low
    q = start
    to = from
  }
  return { gravity, legs: done }
}
const made = new Map<number, Throw>()
/** The time of the roll alone picks the throw. It is the same on every screen and says nothing about the number. */
function thrown(at: number) {
  let n = Math.imul((at % 2 ** 31) ^ 0x9e3779b9, 0x85ebca6b)
  n = Math.imul(n ^ (n >>> 13), 0xc2b2ae35)
  const pick = ((n ^ (n >>> 16)) >>> 0) % (data.length * 8)
  if (!made.has(pick)) made.set(pick, unfold(data[pick >> 3], !!(pick & 1), (pick >> 1) & 3))
  return made.get(pick)!
}
export type Pose = { x: number; y: number; z: number; q: Quat }
/** Where the die is, and how far it is turned from the way it will lie. */
export const toss = (at: number, ms: number) => play(thrown(at), ms)
export function play({ gravity, legs }: Throw, ms: number): Pose {
  const time = Math.max(0, ms) / 1000
  const leg = legs.find((l) => time < l.to)
  if (!leg) return { x: 0, y: 0, z: 0.5, q: [0, 0, 0, 1] }
  const t = leg.to - time,
    q = turn(leg.q, leg.w, -t)
  return {
    x: leg.x - leg.vx * t,
    y: leg.y - leg.vy * t,
    z: Math.max(leg.z - leg.vz * t - (gravity * t * t) / 2, lowest(times(q, flat))),
    q,
  }
}
/** Every knock of the die on the table: [ms after the roll, strength from 0 to 1]. The last one is the landing. */
export function knocks(at: number) {
  const heard: [ms: number, strength: number][] = []
  for (const { to, hit } of thrown(at).legs) {
    const ms = Math.round(to * 1000),
      last = heard.at(-1)
    // Two corners a moment apart sound like one knock.
    if (last && ms - last[0] < 40) heard[heard.length - 1] = [ms, Math.max(last[1], hit)]
    else heard.push([ms, hit])
  }
  return heard
}
// Which number is on which side of the die: +x, -x, +y, -y, +z, -z.
export const sides = [2, 5, 3, 4, 1, 6]
const h = Math.SQRT1_2
export const lying: Quat[] = [
  [0, -h, 0, h],
  [0, h, 0, h],
  [h, 0, 0, h],
  [-h, 0, 0, h],
  [0, 0, 0, 1],
  [0, 1, 0, 0],
]
/** How the die lies with this number on top. */
export const faceUp = (n: number) => times(flat, lying[sides.indexOf(n)])
/** The number that is on top at this moment, for a die that will show n. */
export function onTop(q: Quat, n: number) {
  const [x, y, z, w] = times(q, faceUp(n))
  const up = [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]
  const k = up.reduce((best, v, i) => (Math.abs(v) > Math.abs(up[best]) ? i : best), 0)
  return sides[k * 2 + +(up[k] < 0)]
}
