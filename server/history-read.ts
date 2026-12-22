import { type DatabaseSync, type SQLOutputValue } from 'node:sqlite'
import { week, type ArchivePage, type PastPlayer, type Round } from '../shared/history.ts'
import { placement } from '../shared/standings.ts'
import { z } from 'zod'
type Row = Record<string, SQLOutputValue>
export const key = z.coerce.number().int().positive().max(Number.MAX_SAFE_INTEGER)
export const query = z.strictObject({
  q: z.string().trim().max(80).optional(),
  mode: z.enum(['classic', 'sprint', 'teams']).optional(),
  state: z.enum(['playing', 'lobby', 'finished', 'closed']).optional(),
  days: z.coerce
    .number()
    .pipe(z.union([z.literal(1), z.literal(3), z.literal(7)]))
    .default(7),
  before: key.optional(),
  player: key.optional(),
})

type Search = z.infer<typeof query>
export type Job = { at: number } & (
  { kind: 'history'; data: Search } | { kind: 'chat'; before: number; q?: string; round?: number }
)
export type Result = ArchivePage | Row[]
// Historical rows may predate the Sprint option. The played game takes
// precedence over the lobby settings if both are present.
const sprintFlag = `CASE WHEN json_valid(h.detail) THEN
  coalesce(json_extract(h.detail,'$.game.rules.sprint'),json_extract(h.detail,'$.rules.sprint'),0) ELSE 0 END`
export function rowReader(db: DatabaseSync, clock: () => number) {
  const cutoff = () => clock() - week
  const roster = db.prepare(
    'SELECT id,seat,name,username,server,profile,joined,departed,reconnects FROM match_players WHERE parent=? AND (departed IS NULL OR departed>?) ORDER BY departed IS NOT NULL, seat, id',
  )
  const messages = db.prepare('SELECT COUNT(*) AS n FROM messages WHERE round_id=? AND stamp>?')
  function read(row: Row): Round {
    const id = Number(row.id)
    const ranks = JSON.parse(String(row.ranks ?? '[]'))
    const mode = row.mode as Round['mode']
    const winner = row.winner === null ? null : Number(row.winner)
    const players: PastPlayer[] = roster
      .all(id, cutoff())
      .map(({ profile, ...p }) => {
        const place =
          p.departed || !Array.isArray(ranks)
            ? 0
            : placement(mode, ranks, winner, row.status === 'finished', Number(p.seat))
        return { ...p, ...JSON.parse(String(profile)), place: place >= 1 && place <= 4 ? place : undefined }
      })
      .sort((a, b) => (a.place ?? 5) - (b.place ?? 5))
    return {
      id,
      code: String(row.code),
      status: row.status as Round['status'],
      mode,
      sprint: !!row.sprint,
      created: Number(row.created),
      updated: Number(row.updated),
      started: Number(row.started),
      ended: Number(row.ended),
      winner,
      awarded: !!row.awarded,
      players,
      messages: Number(messages.get(id, cutoff())!.n),
    }
  }
  const fields =
    `h.id,h.code,h.created,h.updated,h.started,h.ended,h.mode,h.status,h.winner,h.awarded,${sprintFlag} AS sprint,` +
    "CASE WHEN json_valid(h.detail) AND json_type(h.detail,'$.game.ranks')='array' THEN json_extract(h.detail,'$.game.ranks') END AS ranks"

  return { read, fields }
}
export function reader(db: DatabaseSync) {
  let now = 0
  const clock = () => now,
    cutoff = () => now - week
  const { read, fields } = rowReader(db, clock)
  const stats = db.prepare(
    `SELECT count(DISTINCT p.person) AS players FROM match_players p JOIN match_history h ON h.id=p.parent WHERE h.updated>? AND (p.departed IS NULL OR p.departed>?) AND json_extract(p.profile,'$.bot') IS NULL`,
  )
  const results = db.prepare(
    "SELECT COUNT(*) AS matches,COUNT(CASE WHEN status='finished' THEN 1 END) AS finished FROM match_history WHERE updated>? AND started>0",
  )
  const chatCount = db.prepare('SELECT COUNT(*) AS n FROM messages WHERE stamp>?')
  const version = db.prepare('PRAGMA data_version')
  const totalsMemo = new Map<number, { until: number; version: unknown; totals: ArchivePage['totals'] }>()
  const codeMatch = db.prepare('SELECT 1 FROM match_history WHERE code=? AND updated>? LIMIT 1')
  // Only combinations of fixed clauses are cached. Search strings, codes and
  // other user values remain bound parameters and never become cache keys.
  const queries = new Map<string, ReturnType<DatabaseSync['prepare']>>()
  function lookup(data: Search) {
    const { q, mode, state, before, days, player } = data
    const at = clock() - days * 86400000
    const criteria = ['h.updated>?', 'h.id<?']
    const params: (number | string)[] = [at, before ?? Number.MAX_SAFE_INTEGER]
    if (state) {
      criteria.push('h.status=?')
      params.push(state)
    }
    if (mode) {
      criteria.push('h.mode=?')
      params.push(mode === 'teams' ? 'teams' : 'classic')
      if (mode !== 'teams') {
        criteria.push(`(${sprintFlag})=?`)
        params.push(mode === 'sprint' ? 1 : 0)
      }
    }
    const code = q?.toUpperCase()
    if (code && /^[A-Z2-9]{6}$/.test(code) && codeMatch.get(code, at)) {
      criteria.push('h.code=?')
      params.push(code)
    } else if (q) {
      criteria.push(
        `(instr(lower(h.code),lower(?))>0 OR EXISTS (SELECT 1 FROM match_players p WHERE p.parent=h.id AND (p.departed IS NULL OR p.departed>?) AND instr(lower(p.name||' '||coalesce('@'||p.username,'')||' '||coalesce(p.server,'')||' '||coalesce(json_extract(p.profile,'$.arrival.source'),'')),lower(?))>0))`,
      )
      params.push(q, cutoff(), q)
    }
    if (player) {
      criteria.push(
        'EXISTS (SELECT 1 FROM match_players p WHERE p.parent=h.id AND (p.departed IS NULL OR p.departed>?) AND p.person=(SELECT x.person FROM match_players x JOIN match_history m ON x.parent=m.id WHERE x.id=? AND m.updated>? AND (x.departed IS NULL OR x.departed>?)))',
      )
      params.push(cutoff(), player, cutoff(), cutoff())
    }
    const clause = criteria.join(' AND ')
    let statement = queries.get(clause)
    if (!statement) {
      statement = db.prepare(
        'SELECT ' + fields + ' FROM match_history h WHERE ' + clause + ' ORDER BY h.id DESC LIMIT 21',
      )
      queries.set(clause, statement)
    }
    const rows = statement.all(...params)
    const rev = version.get()!.data_version
    let entry = totalsMemo.get(days)
    if (!db.location() || !entry || entry.version !== rev || entry.until <= clock()) {
      const totals = results.get(at)!
      entry = {
        version: rev,
        until: clock() + 1500,
        totals: {
          matches: Number(totals.matches),
          finished: Number(totals.finished),
          players: Number(stats.get(at, at)!.players),
          messages: Number(chatCount.get(at)!.n),
        },
      }
      totalsMemo.set(days, entry)
    }
    return { items: rows.slice(0, 20).map(read), more: rows.length > 20, totals: entry.totals }
  }
  const messagesWithUser = `SELECT m.id,m.channel,m.stamp,m.room_code,coalesce('@'||p.username,m.name) AS name,m.avatar,m.body,m.sender
    FROM messages m LEFT JOIN match_history h ON h.id=m.round_id AND h.updated>?
    LEFT JOIN match_players p ON p.parent=h.id AND p.sender=m.sender AND (p.departed IS NULL OR p.departed>?)
    WHERE m.stamp>? AND m.id<?`
  const latest = ' ORDER BY m.id DESC LIMIT 51'
  const archive = db.prepare(messagesWithUser + latest)
  const search = db.prepare(
    messagesWithUser +
      " AND instr(lower(coalesce(m.room_code,'')||' '||m.name||' '||coalesce('@'||p.username,'')||' '||m.body),lower(?))>0" +
      latest,
  )
  const matchMessages = db.prepare(
    messagesWithUser +
      " AND m.round_id=? AND h.id IS NOT NULL AND instr(lower(m.name||' '||coalesce('@'||p.username,'')||' '||m.body),lower(?))>0" +
      latest,
  )

  return (job: Job): Result => {
    now = job.at
    if (job.kind === 'history') return lookup(job.data)
    const { q, before, round } = job
    const at = cutoff()
    return round
      ? matchMessages.all(at, at, at, before, round, q ?? '')
      : q
        ? search.all(at, at, at, before, q)
        : archive.all(at, at, at, before)
  }
}
