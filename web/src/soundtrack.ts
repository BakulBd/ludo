import { knocks } from './throws.ts'
import { index, safe, type Action } from '../../shared/game.ts'
import { tumbleMs, flightMs, kickStyle, reboundMs, releaseMs, stepMs, travelMs } from '../../shared/timing.ts'
// Vibration for an action, on the same beat as its loudest sound: [ms after the action, pattern].
export function buzz(a: Action, ending?: Ending): [number, number[]] {
  if (a.kind !== 'move') {
    // The last two bounces of the die, then its landing. A six gets one more tap.
    const taps: [start: number, length: number][] = [[tumbleMs, 14]]
    for (const [ms, force] of knocks(a.at).toReversed()) {
      const length = force > 0.5 ? 9 : 7
      // Closer together, a hand feels only one.
      if (taps.length < 3 && force > 0.1 && ms + length + 30 <= taps[0][0]) taps.unshift([ms, length])
    }
    const pattern = taps.flatMap(([ms, length], i) =>
      i ? [ms - taps[i - 1][0] - taps[i - 1][1], length] : [length],
    )
    if (a.kind === 'roll' && a.die === 6) pattern.push(70, 16)
    return [taps[0][0], pattern]
  }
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
  // Recordings of ceramic and of a die on felt. Their pitch is hz / 1000.
  type: OscillatorType | 'tap' | 'clink' | 'die',
]
// How the match ended for the person who listens. A shared phone hears 'won'.
export type Ending = 'won' | 'lost' | undefined
export function score(a: Action, ending?: Ending) {
  const notes: Tone[] = []
  const play = (hz: number, at: number, length: number, end = hz, volume = 0.055, wave: Tone[5] = 'sine') => {
    notes.push([hz, at, length, end, volume, wave])
  }
  if (a.kind !== 'move') {
    // Leaving the hand, then every knock of this very throw: a corner on felt with a bright click on top.
    play(1040, 0, 90, 1000, 0.11, 'die')
    knocks(a.at).forEach(([at, force], i) => {
      const landing = at === tumbleMs
      // A die that rolls over its edge makes no sound.
      if (force < 0.05 && !landing) return
      const strength = landing ? Math.max(0.55, force) : force
      play(1000 + [0, 70, -40, 110, -80][i % 5], at, 120, 1000, 0.1 + 0.34 * strength, 'die')
      play(860 + [40, -30, 70, 0, -60][i % 5], at, 130, 1000, 0.05 + 0.2 * strength, 'tap')
      play(176, at, 62, 74, 0.13 * strength)
    })
    const land = tumbleMs + 40
    if (a.kind === 'third') {
      // Three sixes: the turn is gone. Two soft falling notes.
      play(523, land, 170, 494, 0.045, 'triangle')
      play(392, land + 150, 260, 349, 0.045, 'triangle')
    } else if (a.kind === 'blocked') {
      // No piece can move: a quiet double knock.
      play(294, land + 40, 80, 262, 0.05)
      play(262, land + 160, 110, 233, 0.04)
    } else if (a.die === 6)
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
    else if (a.from === -1) {
      // Coming out of the yard: a rising pop when it jumps, a small bright note when it lands.
      play(320, hit - releaseMs + 90, 150, 690, 0.04)
      play(1047, hit + 30, 170, 1047, 0.026, 'triangle')
    } else if (a.to! < 51 && safe.includes(index(a.color, a.to!))) {
      // On a star nobody can touch the piece.
      play(1568, hit + 40, 260, 1568, 0.022)
      play(2349, hit + 85, 240, 2349, 0.011)
    }
  }
  return notes
}
