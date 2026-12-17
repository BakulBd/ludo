// Impacts are fractions of the same authoritative roll duration as the sound.
export const contacts = [0, 0.47, 0.766, 0.92, 1]
export function tumble(u: number) {
  const b = u < contacts[1] ? 0 : u < contacts[2] ? 1 : u < contacts[3] ? 2 : 3
  const span = contacts[b + 1] - contacts[b]
  const t = (u - contacts[b]) / span
  const lift = 4 * t * (1 - t) * span * span
  const spin = 1 - (1 - u) ** 1.85
  const lean = b ? Math.sin(t * Math.PI) * span * (b % 2 ? -1 : 1) : 0
  return { spin, lean, lift, scale: 1 - 0.09 * Math.sin(u * Math.PI) - 0.34 * lift }
}
