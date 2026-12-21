// The render target follows the board itself, not a fixed resolution left over
// from a docked Activity. Keep small pips and silhouettes clear on 1x displays.
export function boardDensity(edge: number, deviceScale: number, economy = false, heat = 0) {
  const width = Math.max(1, edge)
  const critical = heat === 3
  const light = economy || critical
  const cap = critical ? 896 : light ? 1152 : heat === 2 ? 1408 : 2048
  const floor = critical ? 1 : light ? 1.25 : heat === 2 ? 1.45 : Math.max(1.45, Math.min(2, 768 / width))
  const peak = critical ? 1.25 : light ? 1.5 : heat === 2 ? 1.8 : 2.5
  return Math.max(1, Math.min(peak, cap / width, Math.max(floor, deviceScale || 1)))
}
