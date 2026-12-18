import test from 'node:test'
import assert from 'node:assert/strict'
import {
  defaults,
  start,
  point,
  ring,
  safe,
  rotate,
  roll,
  move,
  moving,
  legal,
  seats,
  count,
  preview,
  type Game,
  type Point,
} from '../shared/game.ts'
const game = (order = [0, 2], teams = false) =>
  start('test', teams ? 'teams' : 'classic', { ...defaults, quick: false }, order, order[0], 0)
const die = (g: Game, n: number) => roll(g, g.turn, n, g.ready)
const play = (g: Game, i = 0) => move(g, g.turn, i, g.ready)
test('52 contiguous cells, four distinct entries, safe stars, private lanes', () => {
  assert.equal(new Set(ring.map(String)).size, 52)
  assert.deepEqual(safe, [0, 8, 13, 21, 26, 34, 39, 47])
  for (const c of seats) {
    const route = Array.from({ length: 57 }, (_, i) => point(c, i))
    assert.equal(new Set(route.map(String)).size, 57)
    assert.deepEqual(
      route[0],
      [
        [1, 6],
        [8, 1],
        [13, 8],
        [6, 13],
      ][c],
    )
    for (let i = 0; i < 55; i++) {
      const [x, y] = route[i],
        [a, b] = route[i + 1]
      assert.equal(Math.max(Math.abs(x - a), Math.abs(y - b)), 1)
      if (i < 51) assert.deepEqual(route[i], ring[(13 * c + i) % 52])
      else assert(!ring.some((p) => String(p) === String(route[i])))
    }
    assert.deepEqual(
      route.slice(50, 56),
      Array.from({ length: 6 }, (_, i) => rotate([i, 7] as Point, c)),
    )
  }
})
test('entry, stable choices, three sixes, streak resets and bonus cap', () => {
  const g = game()
  die(g, 6)
  play(g)
  assert.equal(g.pawns[0][0], 0)
  die(g, 6)
  assert.deepEqual(legal(g), seats)
  play(g)
  die(g, 6)
  assert.equal(g.last?.kind, 'third')
  assert.equal(g.turn, 2)
  assert.equal(g.pawns[0][0], 6)
  g.pawns[2] = [55, 56, 56, 56]
  die(g, 6)
  assert.equal(g.turn, 2)
  assert.equal(g.last?.kind, 'blocked')
  die(g, 4)
  assert.equal(g.turn, 0)
  assert.equal(g.sixes, 0)
  g.pawns[0][0] = 50
  die(g, 6)
  play(g)
  assert.equal(g.turn, 0)
  die(g, 2)
  assert.equal(g.turn, 2)
  die(g, 1)
  play(g)
  assert.equal(g.winner, 2)
  assert(!g.last?.bonus)
  assert.throws(() => play(g))
  assert.throws(() => die(g, 4))
})
test('safe and unsafe stacks, passing, capture + six, capture resets', () => {
  const g = game(seats)
  g.rules.pairs = false
  g.pawns[0][0] = 2
  g.pawns[1] = [47, 47, 48, 50]
  g.pawns[2][0] = 35
  die(g, 6)
  play(g)
  assert.equal(g.captures[0], 0)
  die(g, 1)
  assert.equal(preview(g, 0).victims.length, 2)
  play(g)
  assert.equal(g.sixes, 0)
  assert.equal(g.turn, 0)
  assert.equal(g.pawns[1][0], 47)
  g.pawns[2][1] = 41
  die(g, 6)
  play(g)
  assert.equal(g.captures[0], 3)
  die(g, 2)
  play(g)
  assert.equal(g.turn, 1)
})
test('all rule switches and clocks, illegal moves and invalid starts', () => {
  assert.throws(() => game([0, 1]))
  assert.throws(() => game([0, 2], true))
  for (const seconds of [15, 30, 60]) {
    const g = game()
    g.rules = {
      pairs: true,
      ranked: true,
      quick: false,
      seconds,
      one: true,
      capture: false,
      finish: false,
      penalty: false,
    }
    assert.throws(() => roll(g, 2, 6, 0))
    assert.throws(() => die(g, 7))
    die(g, 1)
    assert.equal(g.deadline - g.ready, seconds * 1000)
    assert.throws(() => die(g, 5))
    assert.throws(() => move(g, 0, 0, 3))
    assert.throws(() => move(g, 2, 0, g.ready))
    play(g)
    die(g, 2)
    for (let j = 0; j < 3; j++) {
      die(g, 6)
      play(g)
    }
    g.pawns[0][0] = 46
    die(g, 2)
    play(g)
    assert.equal(g.turn, 2)
    g.pawns[2][0] = 55
    die(g, 1)
    play(g)
    assert.equal(g.turn, 0)
    g.pawns[2][1] = 24
    die(g, 2)
    play(g)
    assert.equal(g.turn, 2)
    assert.equal(g.captures[0], 1)
  }
})
test('two and three seats skip open seats', () => {
  for (const order of [
    [0, 2],
    [0, 1, 3],
  ]) {
    const g = game(order)
    for (let i = 0; i < 9; i++) {
      assert.equal(g.turn, order[i % order.length])
      die(g, 2)
    }
  }
})
test('allied stacks, partner activation, correct lane, eighth wins', () => {
  const g = game(seats, true)
  g.pawns[0] = [1, 56, 56, 56]
  g.pawns[2] = [28, 56, 56, 56]
  die(g, 1)
  play(g)
  assert.equal(g.pawns[2][0], 28)
  die(g, 2)
  die(g, 6)
  play(g)
  die(g, 3)
  play(g)
  die(g, 3)
  g.pawns[0][0] = 55
  g.pawns[2][0] = 55
  die(g, 1)
  play(g)
  assert.equal(g.winner, null)
  assert.equal(moving(g), 2)
  die(g, 1)
  assert.deepEqual(preview(g, 0).path, [point(2, 56)])
  play(g)
  assert.equal(g.winner, 2)
  assert.equal(count(g, 0) + count(g, 2), 8)
})
test('deterministic full matches, transitions and progress invariants', () => {
  let seed = 20
  const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32
  for (let i = 0; i < 120; i++) {
    const g = game([[0, 2], [0, 1, 2], seats, seats][i % 4], i % 4 === 3)
    let turns = 0
    while (g.phase !== 'finished') {
      assert(++turns < 10000)
      die(g, 1 + Math.floor(random() * 6))
      const options = legal(g)
      if (options.length) {
        const c = moving(g),
          t = options[Math.floor(random() * options.length)],
          to = preview(g, t).to
        assert(c === g.turn || (g.mode === 'teams' && count(g, g.turn) === 4))
        play(g, t)
        assert.equal(g.pawns[c][t], to)
      }
      assert(g.pawns.flat().every((n) => Number.isInteger(n) && n >= -1 && n <= 56))
    }
    assert.equal(count(g, g.winner!), 4)
    assert.throws(() => die(g, 6))
  }
})
test('quick opening for each seat exactly once, natural six disables assistance', () => {
  const g = start('x', 'teams', defaults, seats, 0, 0)
  for (let i = 0; i < 8; i++) die(g, 2)
  for (let i = 0; i < 4; i++) {
    die(g, 3)
    assert.equal(g.die, 6)
    play(g)
    die(g, 1)
    play(g)
  }
  die(g, 3)
  assert.equal(g.die, 3)
  const h = start('x', 'classic', defaults, [0, 2], 0, 0)
  die(h, 6)
  play(h)
  die(h, 6)
  play(h)
  die(h, 1)
  assert.equal(h.die, 1)
})
test('blue can share the green pair on square 41 and the next blue captures both', () => {
  const g = game([3, 0, 1, 2])
  g.pawns[3] = [0, 0, -1, -1]
  g.pawns[2] = [15, 15, -1, -1]
  g.pawns[1][0] = 24
  die(g, 2)
  assert.deepEqual(legal(g), [0, 1])
  assert.equal(preview(g, 0).defended, 2)
  assert.deepEqual(preview(g, 0).victims, [])
  play(g)
  assert.deepEqual(point(3, g.pawns[3][0]), [6, 11])
  assert.deepEqual(point(2, g.pawns[2][0]), [6, 11])
  assert.equal(g.turn, 0)
  assert.equal(g.last?.bonus, false)
  assert.equal(g.captures[3], 0)
  assert.deepEqual(g.pawns[2], [15, 15, -1, -1])
  die(g, 1)
  die(g, 1)
  play(g)
  die(g, 6)
  play(g, 2)
  die(g, 2)
  play(g, 2)
  die(g, 2)
  assert.deepEqual(preview(g, 1).victims, [
    [2, 0],
    [2, 1],
  ])
  play(g, 1)
  assert.deepEqual(g.pawns[3], [2, 2, -1, -1])
  assert.deepEqual(g.pawns[2], [-1, -1, 2, -1])
  assert.equal(g.captures[3], 2)
  assert.equal(g.turn, 3)
  assert.equal(g.last?.bonus, true)
})
test('mixed partners defend and attack together, but allies never cut each other', () => {
  const g = game(seats, true)
  g.pawns[0] = [2, 1, -1, -1]
  g.pawns[1][0] = 44
  g.pawns[3][0] = 18
  die(g, 3)
  assert.deepEqual(legal(g), [0, 1])
  play(g)
  assert.equal(g.pawns[1][0], 44)
  assert.equal(g.pawns[3][0], 18)
  g.pawns[2][0] = 28
  die(g, 1)
  // A defender walks off without capturing anyone just by leaving.
  play(g)
  assert.equal(g.pawns[0][0], 5)
  die(g, 3)
  play(g)
  assert.equal(g.pawns[3][0], -1)
  assert.equal(g.pawns[0][0], 5)
  const h = game(seats, true)
  h.pawns[0][0] = 2
  h.pawns[2][0] = 31
  h.pawns[1][0] = 44
  h.pawns[3][0] = 18
  die(h, 3)
  assert.deepEqual(preview(h, 0).victims, [
    [1, 0],
    [3, 0],
  ])
  play(h)
  assert.equal(h.pawns[2][0], 31)
  assert.equal(h.captures[0], 2)
})
test('unrelated sides, larger stacks, safety and passing', () => {
  for (const n of [2, 3, 4]) {
    for (let support = 0; support < 4; support++) {
      const g = game(seats)
      g.pawns[0][0] = 2
      for (let i = 0; i < support; i++) g.pawns[0][i + 1] = 5
      g.pawns[2].fill(31, 0, n)
      g.pawns[3][0] = 18
      die(g, 3)
      play(g)
      assert.equal(g.pawns[3][0], -1)
      assert.equal(g.captures[0], 1 + (support + 1 >= n ? n : 0))
      assert.equal(g.pawns[2].filter((x) => x === 31).length, support + 1 >= n ? 0 : n)
    }
  }
  const h = game()
  h.pawns[0] = [2, 8, -1, -1]
  h.pawns[2] = [31, 31, 34, 34]
  die(h, 6)
  play(h)
  assert.deepEqual(h.pawns[2], [31, 31, 34, 34])
  assert.equal(h.captures[0], 0)
})
test('classic first place stays fixed and all other places play out', () => {
  const g = game(seats)
  for (const c of seats) g.pawns[c] = [55, 56, 56, 56]
  for (let i = 0; i < 3; i++) {
    assert.equal(g.turn, i)
    die(g, 1)
    play(g)
    assert.equal(g.winner, 0)
    assert.equal(g.phase, i < 2 ? 'roll' : 'finished')
  }
  assert.deepEqual(g.ranks, seats)
  const h = game(seats)
  h.rules.ranked = false
  h.pawns[0] = [55, 56, 56, 56]
  die(h, 1)
  play(h)
  assert.equal(h.phase, 'finished')
})
test('optional blockade stops crossing, permits landing, ignores allies, stars and private lanes', () => {
  for (const c of seats) {
    const d = (c + 2) % 4
    const at = (rollBy: number, blockAt = 5, at = 2) => {
      const g = game([c, d])
      g.rules.blockade = true
      g.pawns[c][0] = at
      const q = (blockAt + 26) % 52
      g.pawns[d] = [q, q, -1, -1]
      die(g, rollBy)
      return g
    }
    assert.equal(at(4).last!.kind, 'blocked')
    const land = at(3)
    assert.deepEqual(legal(land), [0])
    play(land)
    assert.equal(land.captures[c], 0)
    assert.equal(at(2, 5, 5).phase, 'move')
    assert.equal(at(6, 8, 5).phase, 'move')
    assert.equal(at(5, 1, 49).phase, 'move')
    assert.equal(at(3, 50, 48).last!.kind, 'blocked')
    const team = game([c, (c + 1) % 4, d, (c + 3) % 4], true)
    team.rules.blockade = true
    team.pawns[c][0] = 2
    team.pawns[d] = [31, 31, -1, -1]
    die(team, 4)
    assert.deepEqual(legal(team), [0])
  }
})
