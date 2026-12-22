import type { Game, Mode, Rules } from './game.ts'
export type Player = {
  // A computer plays this seat: 0 easy, 1 normal, 2 hard.
  bot?: 0 | 1 | 2
  // The same person in this room's seats and chat. Means nothing in another room.
  who?: string
  muted?: boolean
  avatar: number
  photo?: string
  name: string
  online: boolean
  host: boolean
  left: boolean
  vote: boolean
}
export type Room = {
  locked?: boolean
  code: string
  v: number
  mode: Mode
  rules: Rules
  players: (Player | null)[]
  game: Game | null
  paused: number
  // A rematch goes ahead at this time without whoever has not answered.
  voteBy?: number
  clockPaused?: boolean
  noSpectators?: boolean
  // A moderator can quiet spectator reactions without closing the audience.
  quietAudience?: boolean
  viewingLocked?: boolean
  // Quieted by an administrator, so the host cannot turn emojis back on.
  quietLocked?: boolean
}
// A spectator as others in the room see them. The id is only valid in this room.
export type Watcher = {
  id: string
  name: string
  avatar: number
  photo?: string
  // Place in line for a free seat in the next match, from 1.
  next?: number
}
// How many spectators watch this match from each player's side. Numbers only, never who.
export type Fans = { match: string; seats: number[] }
export type ResumeMatch = {
  resumeId?: string
  code: string
  mode: Mode
  phase: 'lobby' | 'playing' | 'finished'
  names: string[]
  seat: number
  expires: number
}
export type View = Room & {
  me: number
  spectating?: boolean
  viewers?: number
  // Sent when somebody enters. Later changes arrive as their own event.
  audience?: Watcher[]
  fans?: Fans
  watchId?: string
  activityRoom?: boolean
  activitySeat?: string
}
export type Message = {
  photo?: string
  mine: boolean
  id: number
  stamp: number
  avatar: number
  name: string
  body: string
  // Live messages only: the sender's seat, so the board can show the message at that corner.
  seat?: number
  who?: string
  // Sent by the game's staff from the admin panel, never by a player.
  staff?: true
}
export type Cmd =
  | 'spectate'
  | 'unwatch'
  | 'audience'
  | 'queue'
  | 'support'
  | 'computer'
  | 'dismiss'
  | 'report'
  | 'activity'
  | 'profile'
  | 'chat'
  | 'history'
  | 'create'
  | 'join'
  | 'sync'
  | 'mode'
  | 'rules'
  | 'swap'
  | 'shuffle'
  | 'start'
  | 'roll'
  | 'move'
  | 'react'
  | 'leave'
  | 'rematch'
export type Request = {
  cmd: Cmd
  action: string
  code?: string
  fromCode?: string
  newTable?: true
  resumeId?: string
  open?: boolean
  quiet?: boolean
  watcher?: string
  who?: string
  reason?: import('./safety.ts').Reason
  activitySeat?: string
  v?: number
  id?: string
  name?: string
  avatar?: number
  rules?: Rules
  mode?: Mode
  a?: number
  b?: number
  token?: number
  emoji?: number
  level?: 0 | 1 | 2
  auto?: boolean
  body?: string
  before?: number
}
export type Reply = { messages?: Message[]; error?: string; state?: View; time: number }
export const reactions = ['😂', '🔥', '👏', '😱', '💔', '🎉', '😎', '🤯', '😭', '❤️', '😜', '👑']
export const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
export function normalize(s: string) {
  return s.trim().split(/[?#]/)[0].replace(/\/$/, '').split('/').pop()!.replace(/[\s-]/g, '').toUpperCase()
}
export type Policy = {
  accepting: boolean
  notice: string
  // The announcement disappears at this time.
  until?: number
  // New rooms are paused between these times. Open rooms go on.
  maintenance?: { at: number; end: number }
  rules?: Rules
}
export const roomsOpen = ({ accepting, maintenance: m }: Policy, now: number) =>
  accepting && !(m && now >= m.at && now < m.end)
export type ManagedGame = Game & { controls?: import('./odds.ts').MatchControls }
export type PlayerStats = {
  faces: number[]
  autoRolls: number
  blocked: number
  moves: number
  bonus: number
  captures: number
  homes: number
}
export type DiceDefault = { subject: string; id: string; weights: number[]; expires: number; updated: number }
export const slowPingMs = 180
export type DiscordSeat = {
  username: string
  userId: string
  serverId?: string
  serverName?: string
  serverStatus: 'outside' | 'pending' | 'verified' | 'unavailable' | 'permission'
}
export type PlayerLink = {
  platform: 'Discord' | 'Web'
  connectedAt: number
  discord?: DiscordSeat
  sessions: number
  ms: number | null
  average: number | null
  jitter: number | null
  timeouts: number
  samples: (number | null)[]
  sampledAt: number | null
}
export type ServerHealth = {
  at: number
  peakConnections: number
  discordConnections: number
  cpu: number | null
  loop: number | null
  rss: number
  heap: number
  median: number | null
  p95: number | null
  measured: number
  slow: number
  timeouts: number
}
// Reactions from people without a seat. They never look like a player's own reaction, so a spectator's name comes with the eye badge.
export type Cheer = { from: 'audience' | 'staff'; emoji: number; at: number; name?: string }
export type ChatEntry = Pick<Message, 'id' | 'stamp' | 'avatar' | 'name' | 'body' | 'staff' | 'seat'> & {
  code: string
  // Archive record of the sender, to open the page about them.
  player?: number
}
export type ChatPage = { items: ChatEntry[]; more: boolean }
export type WatchEvent =
  | { kind: 'state'; room: AdminRoom; time: number; initial?: ChatPage }
  | { kind: 'reaction'; i: number; emoji: number; at: number }
  | ({ kind: 'cheer' } & Cheer)
  | { kind: 'message'; message: ChatEntry }
  | { kind: 'delete'; id: number }
  | { kind: 'clear' | 'end' }
export type AdminRoom = Omit<View, 'game'> & {
  watch: string
  adminPause?: boolean
  game: ManagedGame | null
  stats?: PlayerStats[]
  partialStats?: boolean
  discord: boolean
  subjects: (string | null)[]
  links: (PlayerLink | null)[]
  arrivals: (import('./source.ts').Arrival | null)[]
  expires: number
  autoAt: number
}
export const staffName = 'Orbit staff'
export type Role = 'viewer' | 'moderator' | 'owner'
export type SignIns = {
  sessions: {
    id: string
    role: Role
    started: number
    expires: number
    device: string
    network: string
    current: boolean
  }[]
  log: {
    id: number
    stamp: number
    role: Role | null
    result: 'ok' | 'failed' | 'blocked' | 'confirmed'
    device: string
    network: string
  }[]
}
export type Activity = { id: number; stamp: number; code: string; activity: string; details: string }
export const reportParts = ['rooms', 'totals', 'activity', 'dice'] as const
export type ReportPart = (typeof reportParts)[number]
export type Report = {
  role: Role
  health: ServerHealth
  traffic: { day: number; source: import('./source.ts').Source; n: number }[]
  policy: Policy
  uptime: number
  archivedMessages: number
  connections: number

  // Staff sign-ins that failed during the last day.
  failedSignIns: number
  // Open reports and alerts.
  inbox: number
  tables: { open: number; playing: number; paused: number }
  rooms: AdminRoom[]
  diceDefaults: DiceDefault[]
  faces: number[]
  moves: number
  autoRolls: number
  blocked: number
  bonus: number
  online: number
  guests: number
  joins: number
  created: number
  matches: number
  custom: number
  awarded: number
  finished: number
  teams: number
  captures: number
  homes: number
  history: { stamp: number; code: string; activity: string; details: string }[]
}
