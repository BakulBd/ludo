import { type Game } from './game.ts'

export const divisions = ['all', 'classic', 'sprint', 'teams'] as const
export type Division = (typeof divisions)[number]
export function divisionFor(game: Pick<Game, 'mode' | 'rules'>): Exclude<Division, 'all'> {
  return game.mode === 'teams' ? 'teams' : game.rules.sprint ? 'sprint' : 'classic'
}
export type RankingRules = {
  enabled: boolean
  minimum: number
  order: 'points' | 'wins'
  cutoff: number
  revision: number
}
export type Standing = {
  // Stable for one shown identity, so a row can move when ranks change.
  key: string
  name: string
  // Only made-up names carry a tag. It tells two of them apart.
  tag?: string
  avatar: number
  photo?: string
  place: number
  points: number
  wins: number
  games: number
  captures: number
  self: boolean
  tied: boolean
}
export type Standings = {
  enabled: boolean
  minimum: number
  order: RankingRules['order']
  since: number
  rows: Standing[]
  total: number
  // The caller's own choice to appear with a name and photo.
  shown: boolean
  me?: Standing
  qualifyingGames?: number
}
export type RankingAdmin = {
  rules: RankingRules
  division: Division
  ranked: number
  games: number
  players: number
  hidden: number
  total: number
  rows: (Omit<Standing, 'self' | 'place'> & {
    id: number
    label: string
    hidden: boolean
    private: boolean
    renamed?: string
    place?: number
  })[]
}
export function placement(
  mode: Game['mode'],
  ranks: number[],
  winner: number | null,
  complete: boolean,
  c: number,
) {
  if (mode === 'teams') return complete && winner !== null ? (c % 2 === winner % 2 ? 1 : 2) : 0
  return ranks.indexOf(c) + 1
}
export function placeOf(g: Game, c: number) {
  return g.order.includes(c) ? placement(g.mode, g.ranks, g.winner, g.phase === 'finished', c) : 0
}
export function placeLabel(n: number) {
  return ['', '1st', '2nd', '3rd', '4th'][n]
}
export function pointsFor(g: Game, c: number) {
  const place = placeOf(g, c)
  return place === 1 ? 3 : !place || g.mode === 'teams' ? 0 : g.order.length - place
}
