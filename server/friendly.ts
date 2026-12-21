import type { DatabaseSync } from 'node:sqlite'
import { goal, seats, type Game } from '../shared/game.ts'
import { week } from '../shared/history.ts'
import type { PlayerStats } from '../shared/protocol.ts'
import { placeOf, pointsFor } from '../shared/standings.ts'

// Both the live commit and the one-time import use the final seat assignments.
// A lobby visitor may have occupied the same color before the match started.
type Participant = { id: number; seat: number; stats?: PlayerStats; left?: boolean }
export function friendlyResult(game: Game, players: Participant[]) {
  if (
    !game ||
    game.phase !== 'finished' ||
    !Number.isSafeInteger(game.ended) ||
    game.ended <= 0 ||
    !Number.isSafeInteger(game.started) ||
    game.started > game.ended ||
    !game.rules ||
    !['classic', 'teams'].includes(game.mode)
  )
    return false
  const { order, ranks, winner, captures, pawns, mode } = game
  if (
    !Array.isArray(order) ||
    !Array.isArray(ranks) ||
    !Array.isArray(captures) ||
    !Array.isArray(pawns) ||
    winner === null ||
    !order.includes(winner) ||
    order.length !== players.length ||
    order.length < (mode === 'teams' ? 4 : 2) ||
    order.length > 4 ||
    new Set(order).size !== order.length ||
    new Set(ranks).size !== ranks.length
  )
    return false
  const home = (c: number) => pawns[c].every((p) => p === 56)
  for (const c of order) {
    const p = players.find((x) => x.seat === c)
    if (
      !p ||
      !seats.includes(c) ||
      !Array.isArray(pawns[c]) ||
      pawns[c].length !== goal(game.rules) ||
      pawns[c].some((x) => !Number.isInteger(x) || x < -1 || x > 56) ||
      !Number.isSafeInteger(captures[c]) ||
      captures[c] < 0
    )
      return false
    // A timeout or a temporary substitute does not erase a game between friends.
    // Every seat has to have rolled in person, and cannot abandon an unfinished race.
    const stats = p.stats
    if (
      !stats ||
      !Array.isArray(stats.faces) ||
      stats.faces.length !== 6 ||
      stats.faces.some((n) => !Number.isSafeInteger(n) || n < 0) ||
      !Number.isSafeInteger(stats.autoRolls) ||
      stats.autoRolls < 0 ||
      stats.faces.reduce((a, b) => a + b, 0) <= stats.autoRolls ||
      (p.left && (mode === 'teams' || !ranks.includes(c) || !home(c)))
    )
      return false
  }
  if (mode === 'teams')
    return (
      ranks.length === 0 &&
      home(winner) &&
      home((winner + 2) % 4) &&
      !(home((winner + 1) % 4) && home((winner + 3) % 4))
    )
  if (ranks[0] !== winner || ranks.some((c) => !order.includes(c))) return false
  if (!game.rules.ranked) return ranks.length === 1 && home(winner) && order.filter(home).length === 1
  return ranks.length === order.length && ranks.slice(0, -1).every(home) && !home(ranks.at(-1)!)
}

export function friendlyScores(db: DatabaseSync, clock: () => number, enabled: () => boolean) {
  const participants = db.prepare(
    'SELECT id,seat,profile FROM match_players WHERE parent=? AND departed IS NULL',
  )
  const insert = db.prepare(
    'INSERT INTO podium(player,stamp,division,points,wins,captures) VALUES(?,?,?,?,?,?) ON CONFLICT(player) DO NOTHING',
  )
  function save(id: number, game: Game) {
    const players: Participant[] = []
    for (const row of participants.all(id)) {
      try {
        const { stats, left } = JSON.parse(String(row.profile))
        players.push({ id: Number(row.id), seat: Number(row.seat), stats, left })
      } catch {
        return
      }
    }
    if (!friendlyResult(game, players)) return
    const division = game.mode === 'teams' ? 'teams' : game.rules.sprint ? 'sprint' : 'classic'
    for (const { id: player, seat } of players)
      insert.run(
        player,
        game.ended,
        division,
        pointsFor(game, seat),
        Number(placeOf(game, seat) === 1),
        game.captures[seat],
      )
  }

  // Run after the deletion journal has been replayed. Never re-import matches
  // from a previous pause or reset, or rebuild excluded rows on each restart.
  const marked = db.prepare("SELECT 1 FROM configuration WHERE key='friendly-v1'")
  if (!marked.get()) {
    db.exec('BEGIN IMMEDIATE')
    try {
      const now = clock()
      const history = db.prepare(`SELECT id,ended,detail,mode,winner FROM match_history
        WHERE status='finished' AND awarded=0 AND updated>? AND ended>? AND ended<=?`)
      if (enabled())
        for (const row of history.iterate(now - week, now - week, now)) {
          let data
          try {
            data = JSON.parse(String(row.detail))
          } catch {
            continue
          }
          const game = data?.game
          if (
            !game ||
            data.partial ||
            data.qa ||
            game.ended !== row.ended ||
            game.mode !== row.mode ||
            game.winner !== row.winner
          )
            continue
          save(Number(row.id), game)
        }
      db.prepare("INSERT INTO configuration(key,value) VALUES ('friendly-v1',?)").run(String(now))
      db.exec('COMMIT')
    } catch (error) {
      db.exec('ROLLBACK')
      throw error
    }
  }
  return save
}
