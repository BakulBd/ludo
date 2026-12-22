// Fixed choices only. Free text would let somebody send abuse through a report.
export const reasons = {
  chat: 'Rude or hurtful messages',
  name: 'Offensive name or photo',
  spoiling: 'Spoiling the game',
  other: 'Something else',
} as const
export type Reason = keyof typeof reasons
export const reasonKeys = Object.keys(reasons) as Reason[]
// Days a ban can last. Zero has no end.
export const banDays = [1, 7, 30, 0] as const
export type BanDays = (typeof banDays)[number]
export type BanNotice = { until: number; reason: Reason }
export type Ban = BanNotice & { id: number; name: string; created: number; player?: number }
export type Reported = {
  id: number
  name: string
  avatar: number
  // Archive record of the player, to open the page about them.
  player?: number
  people: number
  reasons: Partial<Record<Reason, number>>
  room: string
  last: number
}
export type AlertKind = 'server' | 'crash' | 'signin' | 'memory' | 'backup'
export type Alert = {
  id: number
  kind: AlertKind
  text: string
  first: number
  last: number
  n: number
}
export type Inbox = { reports: Reported[]; alerts: Alert[]; webhook: boolean }
