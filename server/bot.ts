import { legal, preview, moving, index, safe, type Game } from '../shared/game.ts'

// Uses the same public board and legal intents as a human. Never looks ahead at dice.
export function choose(g: Game) {
  const color = moving(g)
  const score = (t: number) => {
    const { to, from, star, victims } = preview(g, t)
    const pair = g.pawns[color].some((p, i) => i !== t && p === to)
    const leavesSafety = from >= 0 && from <= 50 && safe.includes(index(color, from))
    return (
      (to === 56 ? 150 : 0) +
      victims.length * 85 +
      (star ? 24 : 0) +
      (pair && g.rules.pairs ? 17 : 0) +
      (from < 0 ? 28 : 0) +
      (to >= 51 ? 30 : 0) +
      to * 0.24 -
      (leavesSafety ? 10 : 0)
    )
  }
  return legal(g).sort((a, b) => score(b) - score(a))[0]
}
