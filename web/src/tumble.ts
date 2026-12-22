// The die beside the board on the home page. It floats in space, so it only turns and hops.
const beats = [0, 0.47, 0.766, 0.92, 1]
export function tumble(u: number) {
  const b = u < beats[1] ? 0 : u < beats[2] ? 1 : u < beats[3] ? 2 : 3
  const span = beats[b + 1] - beats[b]
  const t = (u - beats[b]) / span
  return {
    spin: 1 - (1 - u) ** 1.85,
    lean: b ? Math.sin(t * Math.PI) * span * (b % 2 ? -1 : 1) : 0,
    lift: 4 * t * (1 - t) * span * span,
  }
}
