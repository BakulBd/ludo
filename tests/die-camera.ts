import { view } from '../web/src/die-motion.ts'

const { away, room, above } = view
/** Where the camera of dice.tsx puts a point: -1 to 1 across the canvas, -1 to 1 up it, and the scale there. */
export function onCanvas(x: number, y: number, z: number) {
  const size = Math.hypot(0.427, 0.904),
    dy = y + 0.427 * away,
    dz = z - 0.5 - 0.904 * away
  const scale = size / (0.427 * dy - 0.904 * dz) / ((1.72 * room) / 2 / away)
  return [x * scale, ((0.904 * dy + 0.427 * dz) / size) * scale - (2 * above) / room, scale]
}
