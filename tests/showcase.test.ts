import test from 'node:test'
import assert from 'node:assert/strict'
import { point, legal } from '../shared/game.ts'
import { rollReadyMs } from '../shared/timing.ts'
import { movement, flight } from '../web/src/motion.ts'
import { coverPosition, coverStep } from '../web/src/showcase.ts'

test('Cover rolls a legal four, lands on the defender, then returns it to the correct yard', () => {
  const initial = coverPosition()
  const at = 10000
  const rolled = coverStep(initial, at)
  assert.equal(initial.phase, 'roll')
  assert.equal(rolled.ready, at + rollReadyMs)
  assert.deepEqual(legal(rolled), [3])
  assert.throws(() => coverStep(rolled, rolled.ready - 1), /turn/)
  const moved = coverStep(rolled, rolled.ready)
  const m = movement(moved.last)!
  assert.equal(m.to - m.from, rolled.die)
  assert.deepEqual(m.victims, [[2, 0]])
  assert.deepEqual(point(0, m.to), point(2, initial.pawns[2][0]))
  assert.equal(moved.pawns[2][0], -1)
  const end = flight(m, 0, m.end - m.hit)
  assert.deepEqual([end.x, end.y], point(2, -1, 0))
  assert.equal(moved.ready, rolled.ready + m.end)
  assert(moved.ready - at < 4500)
  assert.deepEqual(initial, coverPosition())
})
