import test from 'node:test'
import assert from 'node:assert/strict'
import { defaults, move, roll } from '../shared/game.ts'
import { localStart } from '../web/src/local.ts'
import { Playback } from '../web/src/playback.ts'
import { rollReadyMs, moveMs } from '../shared/timing.ts'

function snapshots() {
  const state = localStart(
    [
      { name: 'Anna', avatar: 0 },
      { name: 'Mira', avatar: 1 },
    ],
    'classic',
    defaults,
  )
  const g = state.game!
  const by = g.turn
  g.ready = 0
  g.pawns[by][0] = 0
  const initial = structuredClone(state)
  roll(g, by, 6, 10000)
  state.v++
  const first = structuredClone(state)
  move(g, by, 0, g.ready)
  state.v++
  const second = structuredClone(state)
  roll(g, by, 1, g.ready)
  state.v++
  return { initial, first, second, third: state }
}
test('a burst plays each die and hop once and leaves the server deadline alone', (t) => {
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: 50000 })
  const shown: number[][] = []
  const playback = new Playback((v, motion, server) =>
    shown.push([v.v, Date.now() + motion, Date.now() + server]),
  )
  const { initial, first, second, third } = snapshots()
  playback.receive(initial, 9900, true)
  playback.receive(first, 10002)
  playback.receive(first, 10400)
  const last = second.game!.last!
  playback.receive(second, last.at + 3)
  playback.receive(first, 10401)
  playback.receive(third, third.game!.last!.at)
  assert(playback.pending)
  assert.deepEqual(shown, [
    [1, 9900, 9900],
    [2, 10000, 10002],
  ])
  t.mock.timers.tick(rollReadyMs)
  assert.deepEqual(shown[2], [3, last.at, last.at + 3 + rollReadyMs])
  t.mock.timers.tick(moveMs(0, 6, false))
  assert.equal(shown[3][0], 4)
  assert.equal(playback.pending, false)
  assert.equal(second.game!.deadline, last.at + moveMs(0, 6, false) + 30000)
})
test('resync, leaving and a newer match discard buffered moves', (t) => {
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: 50000 })
  for (const mode of ['sync', 'leave', 'rematch']) {
    const { initial, first, second, third } = snapshots()
    const shown: number[] = []
    const playback = new Playback((v) => shown.push(v.v))
    playback.receive(initial, 9900, true)
    playback.receive(first, 10000)
    playback.receive(second, second.game!.last!.at)
    assert(playback.pending)
    if (mode === 'leave') playback.reset()
    else {
      if (mode === 'rematch') third.game!.id = 'next'
      playback.receive(third, 15000, mode === 'sync')
    }
    t.mock.timers.tick(10000)
    assert.deepEqual(shown, mode === 'leave' ? [1, 2] : [1, 2, 4])
    assert(!playback.pending)
  }
})

test('a stalled phone starts on its first paint, preserves deadlines and cancels stale frames', (t) => {
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: 40000 })
  const { initial, first, second, third } = snapshots()
  const shown: number[][] = []
  const paints = new Set<() => void>()
  const playback = new Playback(
    (s, motion, clock) => {
      shown.push([s.v, Date.now() + motion, Date.now() + clock])
    },
    (cb) => {
      paints.add(cb)
      return () => paints.delete(cb)
    },
  )
  function paint() {
    const callbacks = [...paints]
    paints.clear()
    for (const cb of callbacks) cb()
  }
  playback.receive(initial, 9800, true)
  playback.receive(first, 10002)
  playback.receive(first, 10005)
  t.mock.timers.tick(1250)
  playback.receive(second, second.game!.last!.at + 10)
  assert.equal(paints.size, 1)
  assert.equal(shown.length, 1)
  paint()
  assert.deepEqual(shown[1], [first.v, 10000, 11252])
  t.mock.timers.tick(rollReadyMs)
  t.mock.timers.tick(590)
  const moveAt = second.game!.last!.at
  paint()
  assert.deepEqual(shown[2], [second.v, moveAt, moveAt + 10 + rollReadyMs + 590])
  t.mock.timers.tick(moveMs(0, 6, false))
  playback.receive(third, third.game!.last!.at)
  assert.equal(paints.size, 1)
  playback.reset()
  assert.equal(paints.size, 0)
  paint()
  assert.equal(shown.length, 3)
  assert.equal(playback.pending, false)
})

test('remote movement profiles animate 100 punctual moves each and classify snapshots without recording identity', (t) => {
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: 10000 })
  for (const delay of [0, 80, 320]) {
    const { initial, second } = snapshots()
    const pb = new Playback(() => {})
    for (let i = 0; i < 100; i++) {
      pb.reset()
      pb.receive(initial, 10000, true)
      pb.receive(second, second.game!.last!.at + delay)
      pb.receive(second, second.game!.last!.at + delay)
      t.mock.timers.tick(2000)
    }
    const stats = pb.stats.summary()
    assert.equal(stats.animated, 100)
    assert.equal(stats.actionAgeP95, delay)
    pb.reset()
    pb.receive(initial, 10000, true)
    pb.receive(second, second.game!.ready + 100)
    assert.equal(pb.stats.animated, 101)
    pb.reset()
    pb.receive(initial, 10000, true)
    pb.receive(second, second.game!.ready + 1000)
    assert.equal(pb.stats.stale, 1)
    pb.receive(second, second.game!.ready, true, true)
    assert.equal(pb.stats.hidden, 1)
  }
})
