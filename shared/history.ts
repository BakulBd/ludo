import type { Action, Game, Mode, Rules } from './game.ts'
import type { PlayerStats } from './protocol.ts'
import type { Arrival } from './source.ts'

export const week = 7 * 86400000
export type RoundState = 'lobby' | 'playing' | 'finished' | 'closed'
export type PastPlayer = {
  id: number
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
export type ArchivePage = {
  items: Round[]
  more: boolean
  totals: { matches: number; finished: number; players: number; messages: number }
}
