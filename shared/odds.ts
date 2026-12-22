// Weights are relative. A null row retains an independent uniform draw.
export type MatchControls = {
  revision: number
  weights: (number[] | null)[]
  swaps: number
  awarded?: boolean
  // Set when the match only uses a setting saved before it began.
  saved?: true
}
export const totalWeight = (weights: number[]) => weights.reduce((sum, n) => sum + n, 0)
export function faceAt(weights: number[], ticket: number) {
  if (!Number.isInteger(ticket) || ticket < 0) throw Error('ticket')
  for (let i = 0; i < weights.length; ++i) {
    ticket -= weights[i]
    if (ticket < 0) return i + 1
  }
  throw Error('ticket')
}
export const chance = (n: number, weights: number[], digits = 1) => {
  const percent = (100 * n) / totalWeight(weights)
  return (Number.isFinite(percent) ? +percent.toFixed(digits) : 0) + '%'
}

// Keep every draw on an integer ticket range, including a 33% / 13.4% split.
export function splitChance(face: number, percent: number) {
  if (percent >= 1 && percent <= 95 && percent % 1 && +percent.toFixed(2) === percent)
    return nearChance(face, percent)
  if (
    !Number.isInteger(face) ||
    face < 1 ||
    face > 6 ||
    !Number.isInteger(percent) ||
    percent < 0 ||
    percent > 100
  )
    throw RangeError('face or percentage')
  return Array.from({ length: 6 }, (_, i) => (i + 1 === face ? percent : (100 - percent) / 5))
}
// A chance such as 22.67% needs more tickets than the weights allow. This is the closest split that
// fits them, never more than 0.012 of a percent away.
function nearChance(face: number, percent: number) {
  if (!Number.isInteger(face) || face < 1 || face > 6) throw RangeError('face')
  let best = Infinity,
    one = 0,
    rest = 0
  for (let b = 1; b <= 1000; b++) {
    const a = Math.round((b * 5 * percent) / (100 - percent))
    const off = Math.abs((100 * a) / (a + 5 * b) - percent)
    if (a >= 1 && a <= 1000 && off < best) [best, one, rest] = [off, a, b]
  }
  return Array.from({ length: 6 }, (_, i) => (i + 1 === face ? one : rest) / 10)
}
export const weightInput = (weights: number[]) =>
  weights.some((n) => n > 100) ? weights.map((n) => n / 10) : weights
export const weightPayload = (weights: number[] | null) =>
  !weights || weights.every(Number.isInteger) ? weights : { tenths: weights.map((n) => Math.round(n * 10)) }

// No face can be starved. Compare integer tickets without rounding displayed percentages.
export const playableWeights = (row: unknown): row is number[] =>
  Array.isArray(row) &&
  row.length === 6 &&
  row.every((n) => Number.isInteger(n) && n >= 1 && n <= 1000) &&
  row.every((n) => n * 100 >= totalWeight(row))
