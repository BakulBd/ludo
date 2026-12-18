import { defaults, move, roll, seats, start, type Game } from '../../shared/game.ts'

// A private, reproducible position for the cover. Nothing is sent to a room,
// written to storage or sampled from the live game's random number generator.
export function coverPosition() {
  const game = start('cover', 'classic', defaults, seats, 0, 0)
  game.opening.fill(3)
  game.pawns[0][3] = 0
  game.pawns[1][2] = 2
  game.pawns[2][0] = 30
  game.pawns[2][2] = 1
  game.pawns[3][1] = 4
  return game
}
export function coverStep(position: Game, at: number) {
  const game = structuredClone(position)
  if (game.phase === 'roll') roll(game, 0, 4, at)
  else move(game, 0, 3, at)
  return game
}
