import assert from 'node:assert/strict'
import test from 'node:test'
import { defaults, move, point, roll, start, yard, safe, index, seats, type Action } from '../shared/game.ts'
import {
  flightMs,
  reboundMs,
  releaseMs,
  stepMs,
  tumbleMs,
  rollReadyMs,
  blockedMs,
  finishMs,
} from '../shared/timing.ts'
import { flight, movement, pose } from '../web/src/motion.ts'
import { contacts, tumble } from '../web/src/tumble.ts'
import { buzz, score } from '../web/src/soundtrack.ts'

test('all colors and all six distances use the same collision, sound and deadline clock', () => {
  for (const c of seats)
    for (let die = 1; die <= 6; die++) {
      const d = (c + 2) % 4
      const g = start('test', 'classic', defaults, [c, d], c, 0)
      g.pawns[c][1] = 7 - die
      g.pawns[d][2] = 33
      roll(g, c, die, 0)
      move(g, c, 1, g.ready)
      const action = g.last!,
        m = movement(action)!
      assert.equal(m.style, die >= 4 ? 'flip' : 'bump')
      assert.deepEqual(m.victims, [[d, 2]])
      assert.equal(g.pawns[d][2], -1)
      assert.equal(g.ready, action.at + m.end)
      assert.equal(g.deadline, g.ready + 30000)
      assert.equal(g.turn, c)
      const p = { c, t: 1, x: m.x, y: m.y, size: 1 }
      const startPos = pose(p, m, 0)
      assert.deepEqual([startPos.x, startPos.y], point(c, 7 - die))
      const before = flight(m, 0, -1)
      assert.deepEqual([before.x, before.y, before.z, before.size], [m.x, m.y, 0, 1])
      assert(flight(m, 0, flightMs / 2).z > 2.6)
      assert(flight(m, 0, flightMs + reboundMs / 2).z > 0.4)
      const sound = score(action)
      for (const delay of [0, flightMs, flightMs + reboundMs]) {
        const pos = flight(m, 0, delay)
        assert.equal(pos.z, 0)
        assert(sound.some(([, ms]) => ms === m.hit + delay))
        if (delay) assert.deepEqual([pos.x, pos.y], yard(d, 2))
      }
      assert.equal(pose(p, m, Infinity).z, 0)
      assert.equal(pose(p, m, m.end).tilt, 0)
    }
})
test('scatter splits return paths and every pawn settles in its original socket', () => {
  for (const color of seats) {
    const victim = (color + 1) % 4
    for (let to = 1; to < 51; to++) {
      if (safe.includes(index(color, to))) continue
      const a: Action = {
        by: color,
        at: 0,
        color,
        token: 0,
        kind: 'move',
        auto: false,
        die: 1,
        from: to - 1,
        to,
        victims: seats.map((i) => [victim, i]),
      }
      const m = movement(a)!
      assert.equal(m.style, 'scatter')
      const mids = new Set()
      for (const i of seats) {
        for (let ms = 0; ms < flightMs; ms += 15) {
          const { x, y, z } = flight(m, i, ms)
          assert(x >= 0 && x <= 14 && y >= 0 && y <= 14 && z >= 0)
        }
        const { x, y } = flight(m, i, flightMs / 2)
        mids.add(x + ',' + y)
        const end = flight(m, i, m.end - m.hit)
        assert.deepEqual([end.x, end.y, end.z, end.size], [...yard(victim, i), 0, 1.35])
      }
      assert.equal(mids.size, 4)
    }
  }
})
test('release uses a longer hop and isolated timing, ordinary moves have no kick', () => {
  const g = start('test', 'classic', defaults, [0, 2], 0, 0)
  roll(g, 0, 6, 0)
  move(g, 0, 0, g.ready)
  assert.equal(movement(g.last)!.hit, releaseMs)
  assert.equal(score(g.last!)[0][1], releaseMs)
  roll(g, 0, 4, g.ready)
  move(g, 0, 0, g.ready)
  assert.deepEqual(
    score(g.last!).map((t) => t[1]),
    [1, 2, 3, 4].map((n) => n * stepMs),
  )
  assert.equal(g.ready, g.last!.at + 4 * stepMs + 130)
})

test('dice landing, available moves and no-move notice share one clock', () => {
  for (let die = 1; die <= 6; die++) {
    const g = start('timing', 'classic', defaults, [0, 2], 0, 0)
    roll(g, 0, die, 0)
    assert.equal(g.ready, die === 6 ? rollReadyMs : blockedMs)
    assert(tumbleMs < g.ready)
    const hits = score(g.last!)
    assert(hits.some(([, at]) => at === tumbleMs))
    assert(hits.every(([, at]) => at >= 0 && at < blockedMs))
  }
})
test('a finisher completes the last hop before shrinking into the center', () => {
  const g = start('home', 'classic', defaults, [0, 2], 0, 0)
  g.pawns[0][0] = 53
  roll(g, 0, 3, 0)
  move(g, 0, 0, g.ready)
  const m = movement(g.last)!
  const p = { c: 0, t: 0, x: m.x, y: m.y, size: 1 }
  assert.equal(m.end, m.hit + finishMs)
  assert(pose(p, m, m.hit - 40).z > 0)
  assert.equal(pose(p, m, m.hit).size, 1)
  assert(pose(p, m, m.hit + 94).size < 1)
  assert.equal(pose(p, m, m.end).size, 0)
  assert(score(g.last!).some(([, ms]) => ms === m.hit))
})
test('every vibration starts on the beat of a sound and follows the piece it describes', () => {
  // Die landing, a six, a plain step, a capture and a finish: each buzz shares a note's start time.
  for (let die = 1; die <= 6; die++) {
    const g = start('buzz', 'classic', defaults, [0, 2], 0, 0)
    roll(g, 0, die, 0)
    const [at, pattern] = buzz(g.last!)
    assert.equal(at, tumbleMs)
    assert.equal(pattern.length, die === 6 ? 3 : 1)
    assert(score(g.last!).some(([, ms]) => ms === at))
  }
  const g = start('buzz', 'classic', defaults, [0, 2], 0, 0)
  g.pawns[0][1] = 4
  g.pawns[2][2] = 33
  roll(g, 0, 3, 0)
  move(g, 0, 1, g.ready)
  const m = movement(g.last)!
  const [at, pattern] = buzz(g.last!)
  assert.equal(at, m.hit)
  assert(score(g.last!).some(([, ms]) => ms === at))
  assert.deepEqual(g.last!.victims, [[2, 2]])
  // The second pulse lands with the captured piece back in its yard.
  assert.equal(at + pattern[0] + pattern[1], m.hit + flightMs)
  assert(score(g.last!).some(([, ms]) => ms === m.hit + flightMs))
  const h = start('buzz', 'classic', defaults, [0, 2], 0, 0)
  h.pawns[0][0] = 53
  roll(h, 0, 3, 0)
  move(h, 0, 0, h.ready)
  assert.deepEqual(buzz(h.last!), [movement(h.last)!.hit, [14, 60, 24]])
})

test('each diminishing die bounce hits the sound timeline and settles without drift', () => {
  const g = start('die', 'classic', defaults, [0, 2], 0, 0)
  roll(g, 0, 6, 0)
  const notes = score(g.last!)
  let peak = Infinity
  for (const [i, u] of contacts.entries()) {
    assert.equal(tumble(u).lift, 0)
    assert(notes.some(([, at]) => at === Math.round(u * tumbleMs)))
    if (i) {
      const { lift } = tumble((contacts[i - 1] + u) / 2)
      assert(lift > 0 && lift < peak)
      peak = lift
    }
  }
  assert.equal(tumble(1).spin, 1)
  assert.equal(tumble(1).scale, 1)
})
