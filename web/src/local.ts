import { goal, legal, move, roll, start, seats, progress, type Rules, type Mode } from '../../shared/game.ts'
import type { View, Player } from '../../shared/protocol.ts'
import { faceAt, playableWeights, totalWeight } from '../../shared/odds.ts'

export const localKey = 'orbit.local.v1'
export const localCode = 'local'
export type Profile = Pick<Player, 'name' | 'avatar' | 'bot'>
export function randomBelow(size: number) {
  if (!Number.isInteger(size) || size < 1 || size > 65536) throw Error('range')
  const draw = new Uint16Array(1)
  const limit = 65536 - (65536 % size)
  do {
    crypto.getRandomValues(draw)
  } while (draw[0] >= limit)
  return draw[0] % size
}
// The dice setting for everybody comes from the server and stays on this device, so a game without a
// connection uses the last one. As online, a match keeps the setting it started with.
export const diceKey = 'orbit.dice.v1'
type LocalView = View & { dice?: number[] }
let told: number[] | null | undefined
export function saveDice(row: unknown) {
  told = playableWeights(row) ? row : null
  try {
    if (told) localStorage.setItem(diceKey, JSON.stringify(told))
    else localStorage.removeItem(diceKey)
  } catch {
    /* Storage can be blocked. The setting still counts until the page closes. */
  }
}
export function loadDice() {
  if (told !== undefined) return told ?? undefined
  try {
    const row: unknown = JSON.parse(localStorage.getItem(diceKey) || 'null')
    return playableWeights(row) ? row : undefined
  } catch {
    return
  }
}
export function localStart(profiles: Profile[], mode: Mode, rules: Rules): View {
  const players = seats.map(() => null) as (Player | null)[]
  const order = [3, 1, 0, 2].slice(0, profiles.length)
  order.forEach((c, i) => {
    const { bot, ...profile } = profiles[i]
    players[c] = {
      ...profile,
      ...(bot === undefined ? {} : { bot }),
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
  const r: LocalView = structuredClone(view),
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
  } else if (cmd === 'roll') {
    if (!g.last) r.dice = loadDice()
    const die = r.dice ? faceAt(r.dice, randomBelow(totalWeight(r.dice))) : randomBelow(6) + 1
    roll(g, r.me, die, Date.now())
  } else {
    move(g, r.me, token!, Date.now(), auto)
    settle(r)
  }
  r.me = r.game!.turn
  r.v++
  return r
}
export function loadLocal(): View | undefined {
  try {
    return decodeLocal(localStorage.getItem(localKey))
  } catch {
    return
  }
}
export function decodeLocal(raw: string | null): View | undefined {
  if (!raw) return
  try {
    const r: LocalView = JSON.parse(raw)
    const g = r?.game
    if (
      r?.code !== localCode ||
      !g ||
      !g.id ||
      !g.rules ||
      !r.rules ||
      !Number.isSafeInteger(r.v) ||
      r.v < 1 ||
      !['teams', 'classic'].includes(g.mode) ||
      g.mode !== r.mode ||
      !['roll', 'move', 'finished'].includes(g.phase) ||
      !Number.isFinite(g.ready) ||
      !Array.isArray(g.order) ||
      g.order.length < (g.mode === 'teams' ? 4 : 2) ||
      new Set(g.order).size !== g.order.length ||
      !g.order.includes(g.turn) ||
      r.me !== g.turn ||
      !Array.isArray(r.players) ||
      r.players.length !== 4 ||
      g.order.some((i) => !seats.includes(i) || !r.players[i]) ||
      !Array.isArray(g.ranks) ||
      g.ranks.some((i) => !g.order.includes(i)) ||
      new Set(g.ranks).size !== g.ranks.length ||
      (g.phase !== 'finished' && (g.ranks.includes(g.turn) || g.ranks.length >= g.order.length - 1)) ||
      ![g.pawns, g.captures, g.opening].every((a) => Array.isArray(a) && a.length === 4) ||
      !g.pawns.every(
        (row) =>
          Array.isArray(row) &&
          row.length === goal(g.rules) &&
          !!g.rules.sprint === !!r.rules.sprint &&
          row.every((p) => Number.isInteger(p) && p >= -1 && p <= 56),
      ) ||
      r.players.some(
        (p) =>
          p &&
          (typeof p.name !== 'string' ||
            !Number.isInteger(p.avatar) ||
            p.avatar < 0 ||
            p.avatar > 7 ||
            (p.bot !== undefined && ![0, 1, 2].includes(p.bot))),
      ) ||
      !humans(r).length ||
      (g.phase === 'move' && (!Number.isInteger(g.die) || g.die < 1 || g.die > 6 || !legal(g).length))
    )
      return
    if (!playableWeights(r.dice)) delete r.dice
    return r
  } catch {
    return
  }
}
// Seats a person plays on this device. Everyone else at the table is a computer.
export const humans = (view: View) =>
  view.game ? view.game.order.filter((i) => view.players[i] && view.players[i]!.bot === undefined) : []
// Once every person at the table has finished, computers do not play on for the remaining places.
// They are ranked by pieces home, then by distance travelled.
function settle(r: View) {
  const g = r.game!,
    people = humans(r)
  if (g.phase === 'finished' || !people.length || !people.every((i) => g.ranks.includes(i))) return
  g.ranks.push(...g.order.filter((i) => !g.ranks.includes(i)).sort((a, b) => progress(g, b) - progress(g, a)))
  g.phase = 'finished'
  g.ended = g.last!.at
  g.die = 0
  g.deadline = 0
}
// Names and avatars of the people who play on this device, by setup position. Kept apart from the
// saved game, so they survive a game against the computer, a smaller table and a finished match.
export const rosterKey = 'orbit.players.v1'
export type Seat = { name: string; avatar: number }
export function loadRoster(): (Seat | undefined)[] {
  try {
    const list: unknown = JSON.parse(localStorage.getItem(rosterKey) || '[]')
    if (!Array.isArray(list)) return []
    return list
      .slice(0, 4)
      .map((p) =>
        p &&
        typeof p.name === 'string' &&
        p.name.trim() &&
        p.name.length <= 24 &&
        Number.isInteger(p.avatar) &&
        p.avatar >= 0 &&
        p.avatar < 8
          ? { name: p.name.trim(), avatar: p.avatar }
          : undefined,
      )
  } catch {
    return []
  }
}
// Positions that are not people in this game keep their earlier names.
export function saveRoster(players: Profile[]) {
  const list = loadRoster()
  players.forEach((p, i) => {
    if (p.bot === undefined && p.name.trim()) list[i] = { name: p.name.trim(), avatar: p.avatar }
  })
  try {
    localStorage.setItem(rosterKey, JSON.stringify(Array.from({ length: 4 }, (_, i) => list[i] ?? null)))
  } catch {
    /* Storage can be blocked. The game still starts. */
  }
}
