// Weights are relative. A null row retains an independent uniform draw.
export type MatchControls = {
  revision: number
  weights: (number[] | null)[]
  swaps: number
  awarded?: boolean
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
export const chance = (n: number, weights: number[]) => {
  const percent = (100 * n) / totalWeight(weights)
  return (Number.isFinite(percent) ? +percent.toFixed(1) : 0) + '%'
}
