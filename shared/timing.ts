// Milliseconds from the authoritative move timestamp. Same beats for the decision
// clock, both renderers, audio and haptics. No dependency on frame rate.
export const tumbleMs = 880
export const rollReadyMs = tumbleMs + 80
export const blockedMs = tumbleMs + 610
export const forcedMoveMs = 680
export const stepMs = 164
export const releaseMs = 440
export const kickMs = 245
export const finishMs = 410
export const flightMs = 1040
export const reboundMs = 228
export const settleMs = 128
export const captureMs = flightMs + reboundMs + settleMs
export function travelMs(from: number, to: number, capture: boolean) {
  if (from < 0) return releaseMs
  return (to - from) * stepMs + (capture ? kickMs - stepMs : 0)
}
export function moveMs(from: number, to: number, capture: boolean) {
  return travelMs(from, to, capture) + (capture ? captureMs : to === 56 ? finishMs : 130)
}
export function kickStyle(steps: number, victims: number) {
  return victims > 1 ? 'scatter' : steps >= 4 ? 'flip' : 'bump'
}
