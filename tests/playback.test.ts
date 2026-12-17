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
