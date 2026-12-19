import { point, rotate, yard, type Action } from '../../shared/game.ts'
import { moveMs, flightMs, kickMs, kickStyle, reboundMs, stepMs, travelMs } from '../../shared/timing.ts'
// The central 3×3 square has four triangular bays. A token owns its socket
// for the whole game, regardless of finish order, camera or reconnects.
export const homeScale = 0.54
export function homeSlot(color: number, token: number, sprint = false) {
  if (sprint) return rotate([5.98, 7 + (token === 0 ? -0.41 : 0.41)], color)
  return rotate([token === 3 ? 6.38 : 5.82, 7 + [0, -0.63, 0.63, 0][token]], color)
}
const pi = Math.PI
export const clamp = (n: number) => Math.min(1, Math.max(0, n))
const smooth = (u: number) => u * u * (3 - 2 * u)
const arc = (u: number) => 4 * u * (1 - u)
type Placement = { x: number; y: number; size: number }
export type Piece = Placement & { c: number; t: number; prior?: Placement }
export function movement(a?: Action, sprint = false) {
  if (a?.kind !== 'move') return
  const from = a.from!,
    to = a.to!,
    c = a.color
  const victims = a.victims || []
  const hit = travelMs(from, to, !!victims.length)
  const [x, y] = point(c, to),
    [px, py] = point(c, to - 1, a.token, sprint)
  return {
    from,
    to,
    c,
    t: a.token!,
    sprint,
    victims,
    style: kickStyle(a.die, victims.length),
    hit,
    x,
    y,
    dx: x - px,
    dy: y - py,
    end: moveMs(from, to, !!victims.length),
  }
}
export type Movement = NonNullable<ReturnType<typeof movement>>
// A short reflection from the brass foot on contact. Never mark a future
// square. A capture and a home finish already have their own final effect.
export function contact(m: Movement, time: number) {
  const last = time >= m.hit
  if (last && (m.victims.length || m.to === 56)) return
  const steps = Math.min(m.to - m.from - 1, Math.floor(time / stepMs))
  if (!last && steps < 1) return
  const progress = (time - (last ? m.hit : steps * stepMs)) / 128
  if (progress < 0 || progress >= 1) return
  const [x, y] = point(m.c, last ? m.to : m.from + steps)
  return { x, y, radius: 0.38 + 0.22 * (1 - (1 - progress) ** 2), opacity: 0.78 * (1 - progress) ** 2 }
}
// Fan stacked pawns out in stable seat/token order, including just before a cut.
export function spacing(k: number, i: number) {
  const angle = (2 * pi * i) / k,
    d = k > 1 ? Math.min(0.39, 0.2 + 0.035 * k) : 0
  return {
    ox: d * Math.cos(angle),
    oy: d * Math.sin(angle),
    scale: k > 1 ? Math.max(0.27, 0.85 - Math.min(k, 8) * 0.07) : 1,
  }
}
// A short push along the incoming direction, then bank toward the correct
// socket. The bank is visible even looking straight down at the board.
export function flight(m: Movement, i: number, age: number, prior?: Placement) {
  const [c, t] = m.victims[i],
    [tx, ty] = yard(c, t, m.sprint),
    initial = spacing(m.victims.length, i),
    ox = prior ? prior.x - m.x : initial.ox,
    oy = prior ? prior.y - m.y : initial.oy,
    scale = prior?.size ?? initial.scale
  const u = clamp(age / flightMs),
    v = clamp((age - flightMs) / reboundMs),
    h = arc(u)
  const dx = tx - m.x,
    dy = ty - m.y,
    dist = Math.hypot(dx, dy)
  const side = dx * (7 - m.y) - dy * (7 - m.x) < 0 ? -1 : 1
  const spread = m.style === 'scatter' ? (i % 2 ? -1 : 1) * (0.85 + 0.45 * Math.floor(i / 2)) : 1
  const bank = (side * spread * (m.style === 'flip' ? 1.38 : 0.97) * h) / dist
  const push = 0.9 * Math.sin(pi * clamp(u * 2.6)) * (1 - u) ** 2
  const w = 0.45 * u + 0.55 * smooth(u)
  // Taper outward momentum near the rim so tall tumbling pieces stay in view.
  const bound = (a: number) => Math.max(0, Math.min(14, a))
  const x = bound(m.x + ox * (1 - w) + dx * w + m.dx * push - dy * bank)
  const y = bound(m.y + oy * (1 - w) + dy * w + m.dy * push + dx * bank)
  const z = h * ((m.style === 'flip' ? 3.6 : 2.72) + 0.27 * (i % 3)) + 0.81 * arc(v)
  const squash =
    0.33 * Math.sin(pi * clamp((age - flightMs) / 74)) +
    0.11 * Math.sin(pi * clamp((age - flightMs - reboundMs) / 85))
  const size = scale + (1.35 - scale) * smooth(u) + 0.29 * h
  const tilt =
    side *
    (m.style === 'scatter' && i % 2 ? -1 : 1) *
    ((m.style === 'flip' ? 4 : 2) * pi * (u + 0.09 * Math.sin(2 * pi * u)) + 0.51 * Math.sin(v * pi * 2))
  return { x, y, z, size, tilt, axis: Math.atan2(dx, dy), squash }
}
export function pose(p: Piece, m: Movement | undefined, time: number, reduce = false) {
  let { x, y, size } = p
  let z = 0,
    tilt = 0,
    axis = 0,
    squash = 0
  if (m && time < m.end) {
    const age = time - m.hit
    const i = m.victims.findIndex(([c, t]) => c === p.c && t === p.t)
    if (i >= 0) {
      if (!reduce) return flight(m, i, age, p.prior)
      // Keep the origin and destination legible without a flip or rebound.
      const from = p.prior ?? { x: m.x, y: m.y, size: 1 }
      const w = 1 - smooth(clamp(age / flightMs))
      x += (from.x - x) * w
      y += (from.y - y) * w
      size += (from.size - size) * w
      return { x, y, z, size, tilt, axis, squash }
    }
    if (p.prior && (p.c !== m.c || p.t !== m.t)) {
      const inTarget = Math.abs(p.x - m.x) < 0.5 && Math.abs(p.y - m.y) < 0.5
      const u = smooth(clamp(inTarget ? (age + 95) / 215 : time / 145))
      x = p.prior.x + (p.x - p.prior.x) * u
      y = p.prior.y + (p.y - p.prior.y) * u
      size = p.prior.size + (p.size - p.prior.size) * u
    }
    if (p.c === m.c && p.t === m.t) {
      if (!reduce && m.victims.length && age >= -kickMs) {
        const u = clamp(1 + age / kickMs),
          r = clamp(age / 184)
        const wind = Math.sin(pi * u),
          spring = Math.sin(pi * r)
        const advance = 0.42 * u ** 3 - 0.235 * wind + 0.58 * (1 - (1 - r) ** 3)
        x = m.x - m.dx * (1 - advance) + (p.x - m.x) * smooth(r)
        y = m.y - m.dy * (1 - advance) + (p.y - m.y) * smooth(r)
        size = 1 + (p.size - 1) * smooth(r)
        z = 0.16 * wind + 0.21 * spring
        axis = Math.atan2(m.dx, m.dy)
        tilt = 0.6 * u ** 3 * (1 - r) - 0.32 * wind - 0.17 * spring
        squash = 0.27 * wind + 0.13 * Math.sin(pi * clamp((age - 184) / 83))
      } else if (age < 0) {
        // The last step can be longer than a normal hop. Never overshoot
        // the destination while a reduced-motion capture is approaching.
        const step = Math.min(m.to - m.from - 1, Math.floor(time / stepMs))
        const a = point(p.c, m.from + step, p.t, m.sprint),
          b = point(p.c, m.from + step + 1, p.t, m.sprint)
        const landing = m.from + step + 1 === m.to
        const u = (time - step * stepMs) / (landing ? m.hit - step * stepMs : stepMs)
        // Ease through each cell centre, with a short compression at footfall.
        // The clock still hits every corner and audio cue at an exact step boundary.
        const progress = reduce || m.from < 0 ? smooth(u) : 0.4 * u + 0.6 * smooth(u)
        x = a[0] + ((landing ? p.x : b[0]) - a[0]) * progress
        y = a[1] + ((landing ? p.y : b[1]) - a[1]) * progress
        const launchScale = m.from < 0 ? 1.35 : 1
        size = landing ? launchScale + (size - launchScale) * smooth(u) : launchScale
        if (!reduce) {
          const diagonal = a[0] !== b[0] && a[1] !== b[1]
          z = arc(u) * (m.from < 0 ? 1.62 : diagonal ? 0.77 : 0.58)
          if (step > 0) squash = 0.083 * Math.sin(pi * clamp(u / 0.26))
          tilt = (m.from < 0 ? 0.17 : 0.106) * Math.sin(2 * pi * u)
          axis = Math.atan2(b[0] - a[0], b[1] - a[1])
        }
      } else if (!reduce) {
        squash = 0.095 * Math.sin(pi * clamp(age / 130))
        if (m.to === 56) {
          // Settle into the gold rim, then give the newly arrived pawn one soft bounce.
          const u = clamp(age / 315)
          z = 0.22 * arc(u)
          size *= 1 + 0.15 * Math.sin(pi * u)
          squash = 0.12 * Math.sin(pi * clamp((age - 315) / 95))
        }
      }
      if (p.prior && m.from >= 0 && time < stepMs) {
        const w = 1 - smooth(time / stepMs)
        const [sx, sy] = point(m.c, m.from)
        x += (p.prior.x - sx) * w
        y += (p.prior.y - sy) * w
        size += (p.prior.size - 1) * w
      }
    }
  }
  return { x, y, z, size, tilt, axis, squash }
}
