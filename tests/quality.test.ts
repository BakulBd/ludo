import { strict as assert } from 'node:assert'
import test from 'node:test'
import { boardDensity, Governor, minute, Pacer, type Graphics } from '../web/src/quality.ts'

// Drive the controller the way the page does: once a second while time matters.
function device(graphics: Graphics = 'auto', fps = 60, best = 120) {
  const g = new Governor()
  let now = 1000
  g.best = best
  g.configure(graphics, fps, now)
  const show = () => [g.plan.fps, g.plan.effects, g.plan.scale < 1]
  return {
    g,
    show,
    get now() {
      return now
    },
    wait(seconds: number, still = true) {
      for (let i = 0; i < seconds; i++) g.update((now += 1000), still)
      return show()
    },
    heat(level: number, still = true) {
      g.heat(level, now)
      g.update(now, still)
      return show()
    },
    // Three quarters of a second of animation, repeated.
    play(windows: number, gap: number) {
      for (let i = 0; i < windows * 45; i++) g.frame(gap, (now += gap))
      g.update(now, true)
      return show()
    },
  }
}
const full = [60, true, false]

test('boards render at the resolution of the screen, bounded on large displays', () => {
  for (const edge of [156, 268, 384, 640, 1024, 1792, 3792])
    for (const dpr of [1, 1.5, 2, 3, 4]) {
      const whole = boardDensity(edge, dpr)
      assert(whole >= 1 && whole <= 3)
      assert(edge * whole <= Math.max(2048, edge))
      assert(boardDensity(edge, dpr, false, 0.72) <= whole)
      assert(boardDensity(edge, dpr, false, 0.72) >= 1)
      assert(boardDensity(edge, dpr, true) <= whole)
    }
  assert.equal(boardDensity(384, 1), 2)
  assert.equal(boardDensity(390, 3), 3)
})
test('Auto eases frame rate, then effects, then resolution, and returns in reverse', () => {
  const d = device('auto', 120)
  assert.deepEqual(d.show(), [120, true, false])
  assert.deepEqual(d.heat(1), [120, true, false])
  assert.deepEqual(d.heat(2), [60, true, false])
  assert.deepEqual(d.wait(29), [60, true, false])
  assert.deepEqual(d.wait(1), [30, true, false])
  assert.deepEqual(d.wait(59), [30, true, false])
  assert.deepEqual(d.wait(1), [30, false, false])
  assert.deepEqual(d.heat(3), [30, false, false])
  assert.equal(d.g.plan.why, 'critical')
  assert.deepEqual(d.wait(30), [30, false, true])
  assert.deepEqual(d.heat(0), [30, false, true])
  assert.deepEqual(d.wait(19), [30, false, true])
  assert.deepEqual(d.wait(2), [30, false, false])
  assert.deepEqual(d.wait(20), [30, true, false])
  assert.deepEqual(d.wait(20), [60, true, false])
  assert.deepEqual(d.wait(20), [120, true, false])
  assert.equal(d.g.plan.why, '')
  assert.equal(d.g.busy, false)
})
test('Ultra holds through a hot phone, eases off when critical and returns by itself', () => {
  const d = device('ultra', 90)
  d.heat(2)
  assert.deepEqual(d.wait(200), [90, true, false])
  assert.deepEqual(d.heat(3), [30, false, false])
  assert.deepEqual(d.wait(30), [30, false, true])
  // Still hot, but no longer critical.
  d.heat(2)
  assert.deepEqual(d.wait(81), [90, true, false])
  assert.equal(d.g.graphics, 'ultra')
})
test('Keep Ultra restores a hot phone at once, but not a critical one', () => {
  const d = device()
  d.heat(2)
  assert.deepEqual(d.wait(95), [30, false, false])
  d.g.configure('ultra', 60, d.now)
  assert.deepEqual(d.show(), full)
  const e = device()
  e.heat(3)
  e.g.configure('ultra', 60, e.now)
  assert.deepEqual(e.show(), [30, false, false])
})
test('a phone that heats up again waits longer before each return', () => {
  const d = device()
  const returns: number[] = []
  for (let i = 0; i < 3; i++) {
    d.heat(3)
    d.wait(5)
    d.heat(0)
    let seconds = 0
    while (!d.g.plan.effects) {
      d.wait(1)
      seconds++
    }
    returns.push(seconds)
  }
  assert(returns[0] < returns[1] && returns[1] < returns[2], String(returns))
})
test('unknown and missing heat reports never lock quality down', () => {
  const d = device()
  d.heat(3)
  assert.deepEqual(d.wait(31), [30, false, true])
  // The sensor became unreadable. That is not a cool phone.
  assert.deepEqual(d.heat(-1), [30, false, true])
  assert.equal(d.g.level, 3)
  d.wait(5 * 60)
  assert.equal(d.g.level, 2)
  assert.notDeepEqual(d.show(), full)
  assert.deepEqual(d.wait(5 * 60 + 90), full)
})
test('the canvas never changes size in the middle of a move', () => {
  const d = device()
  assert.deepEqual(d.heat(3, false), [30, true, false])
  assert.deepEqual(d.wait(2, false), [30, true, false])
  assert.deepEqual(d.wait(1), [30, false, false])
  // A move that never settles cannot block the change for ever.
  const e = device()
  e.heat(3, false)
  assert.deepEqual(e.wait(6, false), [30, false, false])
})
test('a slow device drops effects first, one that became slow drops frames first', () => {
  const slow = device()
  slow.play(3, 40)
  assert.deepEqual(slow.show(), [60, false, false])
  slow.play(3, 40)
  assert.deepEqual(slow.show(), [60, false, true])
  slow.play(1, 16.7)
  slow.wait((6 * minute) / 1000)
  slow.play(1, 16.7)
  slow.wait((6 * minute) / 1000)
  assert.deepEqual(slow.show(), full)
  const warm = device()
  warm.play(4, 16.7)
  warm.play(3, 40)
  assert.deepEqual(warm.wait(1), full)
  assert.deepEqual(warm.wait(30), [30, true, false])
  assert.equal(warm.g.plan.why, 'slow')
  warm.play(1, 33.3)
  assert.deepEqual(warm.wait(120), full)
  // Uneven frames never override a player who chose Ultra.
  const ultra = device('ultra')
  ultra.play(12, 40)
  assert.deepEqual(ultra.show(), full)
})
test('90 and 120 fps need a screen that proves it and a device that holds it', () => {
  assert.deepEqual(device('auto', 120, 60).show(), full)
  assert.deepEqual(device('auto', 120, 90).show(), [90, true, false])
  const d = device('auto', 120)
  d.play(3, 16.7)
  assert.deepEqual(d.show(), full)
  assert.equal(d.g.limit, 60)
})
test('a lost 3D view climbs back to the choice of the player', () => {
  const d = device('ultra', 120)
  d.g.drop(d.now)
  assert.deepEqual(d.wait(1), [30, false, true])
  assert.equal(d.g.plan.why, 'lost')
  assert.deepEqual(d.wait(81), [120, true, false])
  assert.equal(d.g.plan.why, '')
})
test('Battery saver is steady and ignores heat', () => {
  const d = device('saver', 120)
  for (const level of [0, 2, 3, 0]) assert.deepEqual(d.heat(level), [30, false, false])
  assert(d.g.plan.saver)
})
test('frame limiter averages the chosen rate on every screen', () => {
  for (const hz of [60, 90, 120, 144])
    for (const fps of [30, 60, 90, 120]) {
      const p = new Pacer()
      p.fps = fps
      const period = 1000 / hz
      let due = true
      const drawn: number[] = []
      for (let i = 0; i < hz * 5; i++) {
        // Real screens jitter slightly.
        const now = 1000 + i * period + (i % 3) * 0.2
        p.tick(now)
        if (due) {
          p.draw(now)
          drawn.push(now)
        }
        due = p.next(now)
      }
      const settled = drawn.filter((t) => t > 2000 && t <= 6000).length / 4
      const expected = Math.min(hz, fps)
      assert(Math.abs(settled - expected) <= expected * 0.04, `${fps} fps at ${hz} Hz: ${settled}`)
      assert.equal(p.rate, hz >= 120 ? 120 : hz)
      if (hz % fps === 0) {
        const late = drawn.filter((t) => t > 2000)
        const gaps = late.slice(1).map((t, i) => t - late[i])
        assert(Math.max(...gaps) - Math.min(...gaps) < 1, `even ${fps} fps at ${hz} Hz`)
      }
    }
})
