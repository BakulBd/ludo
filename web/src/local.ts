import { move, roll, start, seats, type Rules, type Mode } from '../../shared/game.ts'
import type { View, Player } from '../../shared/protocol.ts'

export const localKey = 'orbit.local.v1'
export const localCode = 'local'
export type Profile = Pick<Player, 'name' | 'avatar'>
export function randomBelow(size: number) {
  if (!Number.isInteger(size) || size < 1 || size > 256) throw Error('range')
  const bytes = new Uint8Array(1)
  const limit = 256 - (256 % size)
  do {
    crypto.getRandomValues(bytes)
  } while (bytes[0] >= limit)
  return bytes[0] % size
}
export function localStart(profiles: Profile[], mode: Mode, rules: Rules): View {
  const players = seats.map(() => null) as (Player | null)[]
  const order = [3, 1, 0, 2].slice(0, profiles.length)
  order.forEach((c, i) => {
    players[c] = {
      ...profiles[i],
      name: profiles[i].name.trim(),
      host: false,
      left: false,
      vote: false,
      online: true,
    }
  })
  const game = start(crypto.randomUUID(), mode, rules, order, order[randomBelow(order.length)], Date.now())
  return { code: localCode, v: 1, mode, rules, players, game, paused: 0, me: game.turn }
}
export function localStep(view: View, cmd: 'roll' | 'move' | 'rematch', token?: number, auto = false) {
  const r = structuredClone(view),
    g = r.game!
  if (cmd === 'rematch') {
    if (g.phase !== 'finished') throw Error('turn')
    r.game = start(
      crypto.randomUUID(),
      g.mode,
      g.rules,
      g.order,
      g.order[randomBelow(g.order.length)],
      Date.now(),
    )
  } else if (cmd === 'roll') roll(g, r.me, randomBelow(6) + 1, Date.now())
  else move(g, r.me, token!, Date.now(), auto)
  r.me = r.game!.turn
  r.v++
  return r
}
export function loadLocal(): View | undefined {
  try {
    const r: View = JSON.parse(localStorage.getItem(localKey) || 'null')
    const g = r?.game
    if (
      r?.code !== localCode ||
      !g ||
      !g.order.includes(g.turn) ||
      g.order.some((i) => !r.players[i]) ||
      !g.pawns.flat().every((p) => Number.isInteger(p) && p >= -1 && p <= 56)
    )
      return
    return r
  } catch {
    return
  }
}
