import { type DatabaseSync, type SQLOutputValue } from 'node:sqlite'
import { week, type ArchivePage, type PastPlayer, type Person, type PersonDetail, type Round } from '../shared/history.ts'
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
  | { kind: 'history'; data: Search }
  | { kind: 'chat'; before: number; q?: string; round?: number; player?: number }
  | { kind: 'people'; page: number; q?: string; sort: 'last' | 'matches' }
  | { kind: 'person'; player: number }
)
export type PersonRecord = Omit<PersonDetail, 'ranking' | 'dice' | 'subject' | 'seat' | 'code' | 'reports' | 'ban'> & {
  person: string
}
export type People = { items: (Person & { person: string })[]; more: boolean; total: number }
export type Result = ArchivePage | Row[] | People | PersonRecord | null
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
  const messagesWithUser = `SELECT m.id,m.channel,m.stamp,m.room_code,coalesce('@'||p.username,m.name) AS name,m.avatar,m.body,m.sender,p.id AS player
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

  // Everything about one person is read through the same one-way identifier the
  // erasure uses, so a player without records has no page.
  const seen = `FROM match_players p JOIN match_history h ON h.id=p.parent
    WHERE h.updated>? AND (p.departed IS NULL OR p.departed>?) AND json_extract(p.profile,'$.bot') IS NULL`
  const wanted = `instr(lower(p.name||' '||coalesce('@'||p.username,'')||' '||coalesce(p.server,'')||' '||h.code),lower(?))>0`
  const people = (order: string) =>
    db.prepare(`SELECT g.*,m.name,m.username,m.server,m.profile,count(*) OVER() AS total FROM (
      SELECT p.person,max(p.id) AS id,count(DISTINCT CASE WHEN h.started>0 THEN h.id END) AS matches,
      min(p.joined) AS first,max(h.updated) AS last,max(${wanted}) AS hit ${seen} GROUP BY p.person) g
      JOIN match_players m ON m.id=g.id WHERE g.hit=1 ORDER BY ${order},g.id DESC LIMIT 25 OFFSET ?`)
  const directory = { last: people('g.last DESC'), matches: people('g.matches DESC,g.last DESC') }
  const byRecord = db.prepare('SELECT person FROM match_players WHERE id=?')
  const seats = db.prepare(
    `SELECT p.id,p.name,p.username,p.server,p.joined,p.reconnects,p.profile,p.seat,p.departed,h.id AS round,h.started,h.updated,h.status,h.mode,h.winner,h.awarded ${seen} AND p.person=? ORDER BY p.id DESC`,
  )
  const personChat = db.prepare(
    'SELECT count(*) AS n FROM messages m WHERE m.stamp>? AND m.sender IN (SELECT sender FROM match_players WHERE person=?)',
  )
  const personMessages = db.prepare(
    messagesWithUser +
      " AND m.sender IN (SELECT sender FROM match_players WHERE person=(SELECT person FROM match_players WHERE id=?)) AND instr(lower(coalesce(m.room_code,'')||' '||m.body),lower(?))>0" +
      latest,
  )
  const identity = (row: Row) => {
    const profile = JSON.parse(String(row.profile))
    return {
      id: Number(row.id),
      name: String(row.name),
      username: row.username === null ? undefined : String(row.username),
      server: row.server === null ? undefined : String(row.server),
      avatar: Number(profile.avatar ?? 0),
      source: profile.arrival?.source as string | undefined,
    }
  }
  function person(id: number): PersonRecord | null {
    const at = cutoff()
    const key = byRecord.get(id)?.person
    const rows = key ? seats.all(at, at, key) : []
    if (!rows.length) return null
    const stats = { faces: [0, 0, 0, 0, 0, 0], autoRolls: 0, blocked: 0, moves: 0, bonus: 0, captures: 0, homes: 0 }
    const names = new Set<string>()
    let finished = 0,
      wins = 0
    for (const row of rows) {
      names.add(row.username === null ? String(row.name) : '@' + String(row.username))
      const s = JSON.parse(String(row.profile)).stats
      if (s) {
        s.faces.forEach((n: number, i: number) => (stats.faces[i] += n))
        for (const k of ['autoRolls', 'blocked', 'moves', 'bonus', 'captures', 'homes'] as const)
          stats[k] += s[k] ?? 0
      }
      if (row.status !== 'finished' || row.departed) continue
      finished++
      const winner = Number(row.winner)
      if (row.mode === 'teams' ? Number(row.seat) % 2 === winner % 2 : Number(row.seat) === winner) wins++
    }
    return {
      ...identity(rows[0]),
      person: String(key),
      names: [...names].slice(0, 8),
      matches: new Set(rows.filter((r) => Number(r.started)).map((r) => r.round)).size,
      first: Math.min(...rows.map((r) => Number(r.joined))),
      last: Math.max(...rows.map((r) => Number(r.updated))),
      finished,
      wins,
      reconnects: rows.reduce((n, r) => n + Number(r.reconnects), 0),
      messages: Number(personChat.get(at, key!)!.n),
      stats,
    }
  }
  return (job: Job): Result => {
    now = job.at
    const at = cutoff()
    if (job.kind === 'history') return lookup(job.data)
    if (job.kind === 'person') return person(job.player)
    if (job.kind === 'people') {
      const rows = directory[job.sort].all(job.q ?? '', at, at, job.page * 24)
      return {
        items: rows.slice(0, 24).map((row) => ({
          ...identity(row),
          person: String(row.person),
          matches: Number(row.matches),
          first: Number(row.first),
          last: Number(row.last),
        })),
        more: rows.length > 24,
        total: Number(rows[0]?.total ?? 0),
      }
    }
    const { q, before, round, player } = job
    if (player) return personMessages.all(at, at, at, before, player, q ?? '')
    return round
      ? matchMessages.all(at, at, at, before, round, q ?? '')
      : q
        ? search.all(at, at, at, before, q)
        : archive.all(at, at, at, before)
  }
}
