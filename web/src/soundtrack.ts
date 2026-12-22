import { contacts } from './tumble.ts'
import type { Action } from '../../shared/game.ts'
import { tumbleMs, flightMs, kickStyle, reboundMs, stepMs, travelMs } from '../../shared/timing.ts'
// Vibration for an action, on the same beat as its loudest sound: [ms after the action, pattern].
export function buzz(a: Action, ending?: Ending): [number, number[]] {
  // The die lands at the end of its tumble. A six gets a second tap.
  if (a.kind !== 'move') return [tumbleMs, a.kind === 'roll' && a.die === 6 ? [16, 70, 16] : [14]]
  const hits = a.victims?.length || 0
  const hit = travelMs(a.from!, a.to!, !!hits)
  // The knock, then the captured piece landing back in its yard.
  if (hits) {
    const strike = hits > 1 ? 36 : 28
    return [hit, [strike, flightMs - strike, 14, reboundMs - 14, 8]]
  }
  if (ending === 'won') return [hit, [22, 70, 22, 70, 60]]
  return [hit, a.to === 56 ? [14, 60, 24] : [14]]
}

// Times are relative to the move, not to receipt of a network packet.
export type Tone = [
  hz: number,
  ms: number,
  length: number,
  endHz: number,
  volume: number,
  // 'tap' and 'clink' are recordings of ceramic. Their pitch is hz / 1000.
  type: OscillatorType | 'tap' | 'clink',
]
// How the match ended for the person who listens. A shared phone hears 'won'.
export type Ending = 'won' | 'lost' | undefined
export function score(a: Action, ending?: Ending) {
  const notes: Tone[] = []
  const play = (hz: number, at: number, length: number, end = hz, volume = 0.055, wave: Tone[5] = 'sine') => {
    notes.push([hz, at, length, end, volume, wave])
  }
  if (a.kind !== 'move') {
    // A ceramic corner on felt: a short bright tap with a dull, quick thud below it.
    // After launch, each audible contact corresponds to the next smaller bounce.
    contacts.forEach((fraction, i) => {
      const at = Math.round(fraction * tumbleMs)
      const strength = [0.62, 1.12, 0.87, 0.64, 0.8][i]
      play(840 - 34 * i + 60 * (i % 2), at, 130, 1000, 0.3 * strength, 'tap')
      play(168 + 9 * i, at, 62, 74, 0.13 * strength)
      play(1290 - 60 * i, at, 24, 420, 0.022 * strength, 'triangle')
    })
    if (a.kind === 'roll' && a.die === 6)
      [784, 988, 1319].forEach((hz, i) => play(hz, tumbleMs + 62 * i, 220, hz, 0.05, 'triangle'))
    return notes
  }
  const hits = a.victims?.length || 0
  const hit = travelMs(a.from!, a.to!, !!hits)
  const steps = a.from === -1 ? 1 : a.die
  // Each step is a glazed foot on a tile, a little higher every time, over a
  // soft thud. Both start together and end before the next step.
  const tap = (at: number, index: number, final: boolean) => {
    play(930 + index * 42, at, 110, 1000, final ? 0.34 : 0.24, 'tap')
    play(188 + index * 7, at, final ? 82 : 58, 88, final ? 0.1 : 0.066)
    play(410 + index * 22, at, final ? 64 : 44, 190, final ? 0.05 : 0.034, 'triangle')
  }
  for (let i = 1; i < steps; i++) tap(i * stepMs, i, false)
  if (hits) {
    const style = kickStyle(steps, hits)
    // Wind-up, ceramic knock and a pitched spring, followed by a falling whistle.
    play(175, hit - 182, 175, 540, 0.041, 'triangle')
    play(230, hit, 143, 61, 0.185)
    play(900, hit, 290, 1000, 0.52, 'clink')
    play(1370, hit, 48, 330, 0.07, 'triangle')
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
    play(800, land, 150, 1000, 0.36, 'tap')
    play(230, land, 90, 84, 0.12)
    play(1010, land + reboundMs, 110, 1000, 0.17, 'tap')
    play(210, land + reboundMs, 60, 96, 0.05)
  } else {
    tap(hit, steps, true)
    if (ending === 'won') {
      // A rising call, then a full chord that stays.
      ;[523, 659, 784, 1047, 784, 1047].forEach((n, i) => {
        play(n, hit + 95 * i, 260, n, 0.06, 'triangle')
        play(n * 2, hit + 95 * i, 170, n * 2, 0.014)
      })
      for (const n of [523, 659, 784, 1047, 1319]) play(n, hit + 610, 1150, n, 0.042, 'triangle')
      play(262, hit + 610, 1000, 262, 0.07)
    } else if (ending === 'lost') {
      // Warm and calm. It thanks the other players and never sounds like a failure.
      ;[587, 659, 740, 587, 659, 494].forEach((n, i) => play(n, hit + 170 * i, 420, n, 0.042))
      for (const n of [294, 370, 440, 587]) play(n, hit + 1020, 1000, n, 0.036)
    } else if (a.to === 56)
      [659, 784, 1047].forEach((n, i) => {
        play(n, hit + 90 * i, 480)
        play(n * 2, hit + 90 * i, 240, n * 2, 0.016)
      })
  }
  return notes
}
