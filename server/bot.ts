import { choose as best } from '../shared/ai.ts'
import type { Game } from '../shared/game.ts'

// Stands in for a disconnected or timed-out player. It plays the strongest level for that player's benefit.
// It uses the same public board and legal intents as a human and never looks ahead at dice.
export const choose = (g: Game) => best(g, 2)
