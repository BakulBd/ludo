import type { Action, Game, Mode, Rules } from './game.ts'
import type { PlayerStats } from './protocol.ts'
import type { Arrival } from './source.ts'

export const week = 7 * 86400000
export type RoundState = 'lobby' | 'playing' | 'finished' | 'closed'
export type PastPlayer = {
  id: number
  // Skill of a computer that filled a seat.
  bot?: number
  seat: number
  name: string
  avatar: number
  arrival?: Arrival
  username?: string
  server?: string
  host: boolean
  joined: number
  departed?: number
  left: boolean
  reconnects: number
  place?: number
  stats?: PlayerStats
}
export type Round = {
  id: number
  code: string
  status: RoundState
  mode: Mode
  sprint?: boolean
  created: number
  started: number
  updated: number
  ended: number
  players: PastPlayer[]
  messages: number
  winner: number | null
  awarded: boolean
}
export type PastAction = { id: number; action: Action; name: string }
export type RoundDetail = {
  row: Round
  rules: Rules
  game: Game | null
  partial: boolean
  scored?: boolean
  actions: PastAction[]
  more: boolean
}
// One person across the matches of the last seven days. The id is a record
// number inside the archive, never an account or session.
export type Person = {
  id: number
  name: string
  username?: string
  server?: string
  avatar: number
  source?: string
  matches: number
  first: number
  last: number
  code?: string
}
export type PersonPage = { items: Person[]; more: boolean; total: number }
export type PersonDetail = Person & {
  names: string[]
  finished: number
  wins: number
  reconnects: number
  messages: number
  stats: PlayerStats
  seat?: number
  subject?: string
  dice?: boolean
  // People who reported this player during the last 30 days.
  reports: number
  ban?: import('./safety.ts').BanNotice & { id: number }
  ranking: { hidden: boolean; private: boolean; renamed?: string; points: number; id: number } | null
}
export type ArchivePage = {
  items: Round[]
  more: boolean
  totals: { matches: number; finished: number; players: number; messages: number }
}
