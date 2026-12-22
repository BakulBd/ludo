// The way the die moves on one screen: the shared throw, plus what happens around it here.
import { tumbleMs } from '../../shared/timing.ts'
import { faceUp, lowest, restYaw, times, toss, turn, type Pose, type Quat } from './throws.ts'

/** The camera is this far away. Its canvas is wider than the tray (.die > div in style.css), so the die can
 *  rise out of it, and it reaches higher above the tray than below, because a throw goes up. */
export const view = { away: 7.2, room: 1.8, above: 0.2 }
const lying: Pose = { x: 0, y: 0, z: 0.5, q: [0, 0, 0, 1] }
const smooth = (k: number) => k * k * (3 - 2 * k)
/** The turn that leads from b to a, the shorter way around. */
function apart(a: Quat, [x, y, z, w]: Quat): Quat {
  const q = times(a, [-x, -y, -z, w])
  return q[3] < 0 ? (q.map((n) => -n) as Quat) : q
}
/** What is left of a turn: all of it at 1, nothing at 0. */
function part([x, y, z, w]: Quat, k: number): Quat {
  const size = Math.hypot(x, y, z),
    half = Math.atan2(size, w) * k,
    s = size < 1e-9 ? 0 : Math.sin(half) / size
  return [x * s, y * s, z * s, Math.cos(half)]
}
/** The die in the hand, from the tap until the answer of the server. It rests again at zero. */
export function shaken(ms: number): Pose {
  const t = ms / 1000,
    grip = smooth(Math.min(1, t / 0.11))
  const sway = 2.1 * t
  const angle = grip * (0.34 * Math.sin(34 * t) + 5.2 * t)
  return {
    x: grip * 0.075 * Math.sin(47 * t),
    y: grip * 0.06 * Math.sin(39 * t + 1),
    z: 0.5 + grip * (0.42 + 0.05 * Math.sin(43 * t)),
    q: turn([0, 0, 0, 1], [Math.cos(sway), Math.sin(sway), 0.35], angle / Math.hypot(1, 0.35)),
  }
}
export type Roll = { at: number; face: number; shake: number }
export class DieMotion {
  private shown: Pose | undefined
  /** How far this screen was from the new movement when it began. This difference fades away. */
  private off: Pose | undefined
  private since = 0
  private span = 0
  private last: Roll | undefined
  /** The die at a moment. `server` is the time of the server and `here` the time of this device. */
  frame({ at, face, shake }: Roll, server: number, here: number) {
    const time = server - at,
      thrown = at > 0 && time < tumbleMs
    const goal = shake ? shaken(here - shake) : thrown ? toss(at, Math.max(0, time)) : lying
    let { x, y, z } = goal,
      q = times(goal.q, faceUp(face))
    const before = this.last
    if (!before || before.at !== at || before.shake !== shake || before.face !== face) {
      this.last = { at, face, shake }
      // Something new begins. Flow into it from what this screen shows.
      this.off = undefined
      const was = this.shown
      if (before && was && !shake && (thrown || before.shake)) {
        this.off = { x: was.x - x, y: was.y - y, z: was.z - z, q: apart(was.q, q) }
        this.since = here
        this.span = thrown ? Math.min(170, Math.max(1, (tumbleMs - Math.max(0, time)) / 2)) : 190
      }
    }
    const past = this.off ? (here - this.since) / this.span : 1
    if (this.off && past >= 0 && past < 1) {
      const left = 1 - smooth(past)
      q = times(part(this.off.q, left), q)
      x += this.off.x * left
      y += this.off.y * left
      z = Math.max(lowest(q), z + this.off.z * left)
    } else this.off = undefined
    this.shown = { x, y, z, q }
    return { x, y, z, q, lift: Math.max(0, z - lowest(q)), moving: !!shake || thrown || !!this.off }
  }
}
/** The face of a flat die: the number on top, and how far that side is turned. */
export function flatFace(q: Quat) {
  const [x, y, z, w] = q
  const up = [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]
  const k = up.reduce((best, v, i) => (Math.abs(v) > Math.abs(up[best]) ? i : best), 0)
  // Another edge of the same side, seen from above. A square looks the same after a quarter turn.
  const [a, b] =
    k === 0 ? [2 * (x * y - z * w), 1 - 2 * (x * x + z * z)] : [1 - 2 * (y * y + z * z), 2 * (x * y + z * w)]
  const quarter = Math.PI / 2
  const angle = Math.atan2(b, a) - restYaw
  return { side: k * 2 + +(up[k] < 0), turned: angle - quarter * Math.round(angle / quarter) + restYaw }
}
