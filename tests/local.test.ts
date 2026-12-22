import test from 'node:test'
import assert from 'node:assert/strict'
import { defaults, progress, start } from '../shared/game.ts'
import type { View } from '../shared/protocol.ts'
import {
  decodeLocal,
  localStart,
  localStep,
  humans,
  loadRoster,
  saveRoster,
  rosterKey,
  diceKey,
  loadDice,
  saveDice,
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
// Runs with the storage of a browser. Blocked storage throws, as in a private window.
function stored(run: (store: Map<string, string>, block: (on: boolean) => void) => void) {
  const store = new Map<string, string>()
  const old = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  let blocked = false
  const open = () => {
    if (blocked) throw Error('blocked')
    return store
  }
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (k: string) => open().get(k) ?? null,
      setItem: (k: string, v: string) => open().set(k, v),
      removeItem: (k: string) => open().delete(k),
    },
  })
  try {
    run(store, (on) => (blocked = on))
  } finally {
    if (old) Object.defineProperty(globalThis, 'localStorage', old)
    else delete (globalThis as { localStorage?: unknown }).localStorage
  }
}
type Saved = View & { dice?: number[] }
const quiet = { ...defaults, quick: false }
test('people and computers on one device roll with the setting for everyone, ticket by ticket', (t) => {
  let ticket = 0
  t.mock.method(crypto, 'getRandomValues', (array: Uint16Array) => {
    array[0] = ticket
    return array
  })
  stored(() => {
    for (const row of [
      [58, 58, 58, 58, 58, 85],
      [1, 1, 1, 1, 1, 95],
      [999, 1000, 998, 1000, 997, 1000],
    ])
      for (const turn of [3, 1]) {
        saveDice(row)
        const view = localStart(people, 'classic', quiet)
        view.game!.turn = view.me = turn
        const faces = Array(6).fill(0)
        const total = row.reduce((a, b) => a + b)
        for (ticket = 0; ticket < total; ticket++) faces[localStep(view, 'roll').game!.last!.die - 1]++
        assert.deepEqual(faces, row)
        ticket = 0
      }
    saveDice(null)
    const view = localStart(people, 'classic', quiet)
    const faces = Array(6).fill(0)
    for (ticket = 0; ticket < 6; ticket++) faces[localStep(view, 'roll').game!.last!.die - 1]++
    assert.deepEqual(faces, Array(6).fill(1))
  })
})
test('a match keeps the setting of its first roll, and the rematch takes the newest one', () => {
  stored((store, block) => {
    const first = [10, 10, 10, 10, 10, 20],
      second = [10, 10, 10, 10, 10, 30]
    saveDice(first)
    assert.equal(store.get(diceKey), JSON.stringify(first))
    let view: Saved = localStart(people, 'classic', quiet)
    // A setting that arrives between Start game and the first roll still counts.
    saveDice(second)
    view = localStep(view, 'roll')
    assert.deepEqual(view.dice, second)
    saveDice(first)
    Object.assign(view.game!, { phase: 'roll', ready: 0 })
    view = localStep(view, 'roll')
    assert.deepEqual(view.dice, second)
    view.game!.phase = 'finished'
    view = localStep(localStep(view, 'rematch'), 'roll')
    assert.deepEqual(view.dice, first)
    // Saved games come back with their setting. A damaged one is dropped without losing the game.
    view.game!.phase = 'roll'
    assert.deepEqual((decodeLocal(JSON.stringify(view)) as Saved).dice, first)
    for (const dice of [null, [0, 0, 0, 0, 0, 1], [1, 2, 3], 'junk']) {
      const back = decodeLocal(JSON.stringify({ ...view, dice })) as Saved
      assert.equal(back.game!.id, view.game!.id)
      assert.equal('dice' in back, false)
    }
    // With blocked storage the setting still counts until the page closes.
    block(true)
    saveDice(second)
    assert.deepEqual(loadDice(), second)
    block(false)
    for (const junk of [undefined, null, 'x', [1, 1, 1, 1, 1, 1000], [1.5, 1, 1, 1, 1, 1]]) {
      saveDice(first)
      saveDice(junk)
      assert.equal(loadDice(), undefined)
      assert.equal(store.has(diceKey), false)
    }
  })
})
test('without a connection the last setting on this device is used, and damaged data means equal chances', async () => {
  // A fresh copy of the module is a freshly opened page that has not heard from the server.
  const fresh = (await import(new URL('../web/src/local.ts?opened', import.meta.url).href)) as {
    loadDice: typeof loadDice
  }
  stored((store, block) => {
    assert.equal(fresh.loadDice(), undefined)
    store.set(diceKey, '[10,10,10,10,10,20]')
    assert.deepEqual(fresh.loadDice(), [10, 10, 10, 10, 10, 20])
    for (const raw of ['{broken', '[1,1,1,1,1,0]', '"x"', '[1,1,1,1,1,1000]']) {
      store.set(diceKey, raw)
      assert.equal(fresh.loadDice(), undefined)
    }
    block(true)
    assert.equal(fresh.loadDice(), undefined)
  })
})
test('players on this device keep their names between games, and computers never overwrite them', () => {
  stored((store) => {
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
  })
})
