import { contacts } from './tumble.ts'
import type { Action } from '../../shared/game.ts'
import { tumbleMs, flightMs, kickStyle, reboundMs, stepMs, travelMs } from '../../shared/timing.ts'
// Vibration for an action, on the same beat as its loudest sound: [ms after the action, pattern].
export function buzz(a: Action, win = false): [number, number[]] {
  // The die lands at the end of its tumble. A six gets a second tap.
  if (a.kind !== 'move') return [tumbleMs, a.kind === 'roll' && a.die === 6 ? [16, 70, 16] : [14]]
  const hits = a.victims?.length || 0
  const hit = travelMs(a.from!, a.to!, !!hits)
  // The knock, then the captured piece landing back in its yard.
  if (hits) {
    const strike = hits > 1 ? 36 : 28
    return [hit, [strike, flightMs - strike, 14, reboundMs - 14, 8]]
  }
  if (win) return [hit, [22, 70, 22, 70, 60]]
  return [hit, a.to === 56 ? [14, 60, 24] : [14]]
}

// Times are relative to the move, not to receipt of a network packet.
export type Tone = [
  hz: number,
  ms: number,
  length: number,
  endHz: number,
  volume: number,
  type: OscillatorType,
]
export function score(a: Action, win = false) {
  const notes: Tone[] = []
  const play = (
    hz: number,
    at: number,
    length: number,
    end = hz,
    volume = 0.055,
    wave: OscillatorType = 'sine',
  ) => {
    notes.push([hz, at, length, end, volume, wave])
  }
  if (a.kind !== 'move') {
    // A corner hitting wood excites a short bright click and a lower resonance.
    // After launch, each audible contact corresponds to the next smaller bounce.
    contacts.forEach((fraction, i) => {
      const at = Math.round(fraction * tumbleMs)
      const strength = [0.62, 1.12, 0.87, 0.64, 0.8][i]
      play(1770 - 125 * i, at, 37, 390, 0.055 * strength, 'triangle')
      play(246 + 13 * i, at, 102, 89, 0.112 * strength)
      play(824 + 42 * i, at + 3, 64, 672, 0.027 * strength)
      play(2860 - 116 * i, at + 1, 26, 1160, 0.017 * strength)
    })
    if (a.kind === 'roll' && a.die === 6)
      [784, 988, 1319].forEach((hz, i) => play(hz, tumbleMs + 62 * i, 220, hz, 0.05, 'triangle'))
    return notes
  }
  const hits = a.victims?.length || 0
  const hit = travelMs(a.from!, a.to!, !!hits)
  const steps = a.from === -1 ? 1 : a.die
  // The little ceramic click and the lower resonance share one onset.
  // Keep the attack short enough for a phone speaker to separate adjacent steps.
  const tap = (at: number, index: number, final: boolean) => {
    play((final ? 440 : 415) + index * 24, at, final ? 95 : 81, 164, final ? 0.09 : 0.074, 'triangle')
    play(1810 + 70 * (index % 3), at, 32, 790, final ? 0.029 : 0.019)
    play(242 + index * 6, at, final ? 115 : 94, 125, final ? 0.054 : 0.034)
  }
  for (let i = 1; i < steps; i++) tap(i * stepMs, i, false)
  if (hits) {
    const style = kickStyle(steps, hits)
    // Wind-up, ceramic knock and a pitched spring, followed by a falling whistle.
    play(175, hit - 182, 175, 540, 0.041, 'triangle')
    play(230, hit, 143, 61, 0.185)
    play(1370, hit, 58, 330, 0.113, 'triangle')
    play(2590, hit + 6, 42, 1610, 0.037)
    const peak = style === 'flip' ? 1420 : style === 'scatter' ? 1260 : 1030
    play(365, hit + 29, 229, peak, 0.084, 'triangle')
    play(peak, hit + 245, flightMs - 245, 246, 0.057)
    if (style === 'scatter') play(1080, hit + 228, 249, 325, 0.036)
    if (style === 'flip') {
      play(960, hit + 304, 136, 1530, 0.032)
      play(835, hit + 542, 164, 1320, 0.027)
    }
    // First contact in the socket, then the much softer second landing.
    const land = hit + flightMs
    play(213, land + 22, 112, 519, 0.051, 'triangle')
    play(416, land, 110, 89, 0.125, 'triangle')
    play(1397, land, 114, 1140, 0.04)
    play(630, land + reboundMs, 84, 230, 0.064, 'triangle')
    play(1760, land + reboundMs, 151, 1760, 0.028)
  } else {
    tap(hit, steps, true)
    const harmony = win ? [523, 659, 784, 1047, 988, 1047, 1319, 1568] : a.to === 56 ? [659, 784, 1047] : []
    harmony.forEach((n, i) => {
      play(n, hit + 90 * i, 480)
      play(n * 2, hit + 90 * i, 240, n * 2, 0.016)
    })
  }
  return notes
}
