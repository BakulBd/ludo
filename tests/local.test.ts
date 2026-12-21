import test from 'node:test'
import assert from 'node:assert/strict'
import { defaults, progress, start } from '../shared/game.ts'
import {
  decodeLocal,
  localStart,
  localStep,
  humans,
  loadRoster,
  saveRoster,
  rosterKey,
} from '../web/src/local.ts'
const people = [
  { name: 'Bakul', avatar: 0 },
  { name: 'CPU Nova', avatar: 1, bot: 2 as const },
  { name: 'CPU Blaze', avatar: 2, bot: 0 as const },
  { name: 'CPU Pixel', avatar: 3, bot: 1 as const },
]
test('resuming a private board rejects duplicate placements and an already finished turn', () => {
  const room = localStart(people, 'classic', defaults)
  const g = room.game!
  const other = g.order.find((c) => c !== g.turn)!
  assert(decodeLocal(JSON.stringify(room)))
  for (const ranks of [[other, other], [g.turn], g.order.filter((c) => c !== g.turn)]) {
    g.ranks = ranks
    assert.equal(decodeLocal(JSON.stringify(room)), undefined)
  }
})
test('computer seats keep their skill and people are seated first', () => {
  const view = localStart(people, 'classic', defaults)
  assert.deepEqual(
    [3, 1, 0, 2].map((i) => view.players[i]!.bot),
    [undefined, 2, 0, 1],
  )
  assert.equal('bot' in view.players[3]!, false)
  assert.deepEqual(humans(view), [3])
})
test('a device game ends once every person has finished, ranking computers by progress', () => {
  const view = localStart(people, 'classic', { ...defaults, ranked: true })
  const g = view.game!
  g.pawns = [
    [10, -1, -1, -1],
    [56, 56, 20, -1],
    [40, 40, -1, -1],
    [55, 56, 56, 56],
  ]
  Object.assign(g, { turn: 3, phase: 'move', die: 1, ready: 0 })
  view.me = 3
  const done = localStep(view, 'move', 0)
  assert.equal(done.game!.phase, 'finished')
  assert.deepEqual(done.game!.ranks, [3, 1, 2, 0])
  assert.equal(done.game!.winner, 3)
})
test('computers play on while a person is still racing', () => {
  const view = localStart(people, 'classic', { ...defaults, ranked: true })
  const g = view.game!
  g.pawns = [
    [55, 56, 56, 56],
    [-1, -1, -1, -1],
    [-1, -1, -1, -1],
    [-1, -1, -1, -1],
  ]
  Object.assign(g, { turn: 0, phase: 'move', die: 1, ready: 0 })
  view.me = 0
  const next = localStep(view, 'move', 0)
  assert.equal(next.game!.phase, 'roll')
  assert.deepEqual(next.game!.ranks, [0])
  assert.notEqual(next.game!.turn, 0)
})

test('recover valid local saves only, including a pending decision', () => {
  const original = localStart(people, 'classic', defaults)
  const decode = (r: typeof original) => decodeLocal(JSON.stringify(r))
  assert.deepEqual(decode(original), original)
  const g = original.game!
  g.die = 6
  g.phase = 'move'
  assert.deepEqual(decode(original), original)
  for (const invalid of [{ die: 0 }, { pawns: [] }, { ranks: null }, { order: [g.turn, g.turn] }]) {
    assert.equal(decode({ ...original, game: { ...g, ...invalid } } as typeof original), undefined)
  }
  assert.equal(decode({ ...original, me: -1 }), undefined)
  assert.equal(decodeLocal('{"game":'), undefined)
})

test('progress orders unfinished players by pieces home, then distance travelled', () => {
  const g = start('p', 'classic', defaults, [0, 1, 2, 3], 0, 0)
  g.pawns[0] = [56, -1, -1, -1]
  g.pawns[1] = [50, 50, 50, -1]
  g.pawns[2] = [56, 1, -1, -1]
  g.pawns[3] = [-1, -1, -1, -1]
  assert.equal(progress(g, 3), 0)
  assert.equal(progress(g, 1), 150)
  assert.deepEqual(
    [0, 1, 2, 3].sort((a, b) => progress(g, b) - progress(g, a)),
    [2, 0, 1, 3],
  )
})
test('players on this device keep their names between games, and computers never overwrite them', () => {
  const store = new Map<string, string>()
  const old = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => store.set(k, v),
    },
  })
  try {
    assert.deepEqual(loadRoster(), [])
    saveRoster([
      { name: ' Bakul ', avatar: 0 },
      { name: 'Rina', avatar: 3 },
      { name: 'Sumi', avatar: 5 },
    ])
    // A later game against two computers keeps Sumi's name for the next table of people.
    saveRoster([
      { name: 'Bakul', avatar: 1 },
      { name: 'CPU Nova', avatar: 2, bot: 1 },
      { name: 'CPU Blaze', avatar: 4, bot: 2 },
    ])
    assert.deepEqual(loadRoster(), [
      { name: 'Bakul', avatar: 1 },
      { name: 'Rina', avatar: 3 },
      { name: 'Sumi', avatar: 5 },
      undefined,
    ])
    store.set(
      rosterKey,
      JSON.stringify([{ name: 'x'.repeat(40), avatar: 1 }, { name: 'Ok', avatar: 9 }, 'junk']),
    )
    assert.deepEqual(loadRoster(), [undefined, undefined, undefined])
    store.set(rosterKey, '{broken')
    assert.deepEqual(loadRoster(), [])
  } finally {
    if (old) Object.defineProperty(globalThis, 'localStorage', old)
    else delete (globalThis as { localStorage?: unknown }).localStorage
  }
})
