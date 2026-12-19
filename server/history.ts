import { type DatabaseSync, type SQLOutputValue } from 'node:sqlite'
import type { Express } from 'express'
import { z } from 'zod'
import type { RecordRoom } from './service.ts'
import type { Game } from '../shared/game.ts'
import type { DiscordSeat } from '../shared/protocol.ts'
import { week, type Round, type PastPlayer, type ArchivePage, type RoundDetail } from '../shared/history.ts'

type Row = Record<string, SQLOutputValue>
const key = z.coerce.number().int().positive().max(Number.MAX_SAFE_INTEGER)
const query = z.strictObject({
  q: z.string().trim().max(80).optional(),
  mode: z.enum(['classic', 'teams']).optional(),
  state: z.enum(['playing', 'lobby', 'finished', 'closed']).optional(),
  days: z.coerce
    .number()
    .pipe(z.union([z.literal(1), z.literal(3), z.literal(7)]))
    .default(7),
  before: key.optional(),
  player: key.optional(),
})

// Fixed-size snapshots, one row per participant, append-only resolved actions.
// Chat stays in messages so moderation never leaves a second copy behind.
export function matchHistory(
  app: Express,
  db: DatabaseSync,
  clock: () => number,
  hash: (s: string) => string,
) {
  if (
    !db
      .prepare('PRAGMA table_info(messages)')
      .all()
      .some((c) => c.name === 'round_id')
  )
    db.exec('ALTER TABLE messages ADD COLUMN round_id INTEGER')
  db.exec(`
 CREATE TABLE IF NOT EXISTS match_history(
  id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT NOT NULL, created INTEGER NOT NULL, updated INTEGER NOT NULL, started INTEGER NOT NULL DEFAULT 0, ended INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL,mode TEXT NOT NULL,winner INTEGER,awarded INTEGER NOT NULL DEFAULT 0,detail TEXT NOT NULL
 );
 CREATE INDEX IF NOT EXISTS history_time ON match_history(updated);
 CREATE INDEX IF NOT EXISTS message_round ON messages(round_id,id);
 CREATE TABLE IF NOT EXISTS match_players(
  id INTEGER PRIMARY KEY AUTOINCREMENT, parent INTEGER NOT NULL REFERENCES match_history(id) ON DELETE CASCADE,
  person TEXT NOT NULL, sender TEXT NOT NULL, name TEXT NOT NULL, username TEXT, server TEXT,
  seat INTEGER NOT NULL, joined INTEGER NOT NULL, departed INTEGER, reconnects INTEGER NOT NULL DEFAULT 0,
  profile TEXT NOT NULL, UNIQUE(parent,person)
 );
 CREATE INDEX IF NOT EXISTS player_history ON match_players(person,parent);
 CREATE INDEX IF NOT EXISTS player_sender ON match_players(parent,sender);
 CREATE TABLE IF NOT EXISTS match_actions(
  id INTEGER PRIMARY KEY AUTOINCREMENT, parent INTEGER NOT NULL REFERENCES match_history(id) ON DELETE CASCADE,
  stamp INTEGER NOT NULL, name TEXT NOT NULL, action TEXT NOT NULL
 );
 CREATE INDEX IF NOT EXISTS match_action_id ON match_actions(parent,id);
 CREATE INDEX IF NOT EXISTS action_age ON match_actions(stamp);
 CREATE INDEX IF NOT EXISTS departed_age ON match_players(departed);
 CREATE INDEX IF NOT EXISTS activity_age ON activity(stamp);
 `)
  const cutoff = () => clock() - week
  const purge = [
    'DELETE FROM match_history WHERE updated<=?',
    'DELETE FROM match_actions WHERE stamp<=?',
    'DELETE FROM match_players WHERE departed<=?',
    'DELETE FROM activity WHERE stamp<=?',
  ].map((sql) => db.prepare(sql))
  function clean() {
    const at = cutoff()
    for (const stmt of purge) stmt.run(at)
  }
  clean()
  const open = db.prepare(
    "INSERT INTO match_history(code,created,updated,mode,status,detail) VALUES (?,?,?,?,'lobby','{}')",
  )
  const exists = db.prepare('SELECT ended FROM match_history WHERE id=?')
  const update = db.prepare(
    'UPDATE match_history SET started=?,updated=?,ended=?,mode=?,status=?,winner=?,awarded=?,detail=? WHERE id=?',
  )
  const close = db.prepare(
    "UPDATE match_history SET updated=?,ended=?,status='closed' WHERE id=? AND ended=0",
  )
  const participant =
    db.prepare(`INSERT INTO match_players(parent,person,sender,seat,name,joined,profile) VALUES (?,?,?,?,?,?,?)
 ON CONFLICT(parent,person) DO UPDATE SET seat=excluded.seat,name=excluded.name,departed=NULL,
 profile=excluded.profile,reconnects=reconnects+?
 WHERE seat<>excluded.seat OR name<>excluded.name OR profile<>excluded.profile OR departed IS NOT NULL OR ?=1`)
  const leave = db.prepare(
    'UPDATE match_players SET departed=? WHERE parent=? AND person=? AND departed IS NULL',
  )
  const identity = db.prepare('UPDATE match_players SET username=?,server=? WHERE parent=? AND person=?')
  const step = db.prepare(`INSERT INTO match_actions(parent,stamp,name,action)
 SELECT ?,?,coalesce('@'||username,name),? FROM match_players WHERE parent=? AND person=?`)
  const person = (uid: string) => hash('history/' + uid)
  function save(r: RecordRoom, game: Game | null, prev?: RecordRoom, restarting = false) {
    const now = clock()
    const prior = prev?.game
    if (prior && prior.id !== game?.id) delete r.historyId
    const old = r.historyId ? exists.get(r.historyId) : undefined
    // Last-seen time must not move when somebody reopens or leaves a finished game.
    if (old?.ended) return
    const end = game?.ended || 0
    if (end && end <= cutoff()) return
    if (game && restarting && !old) r.partialStats = true
    if (!old) r.historyId = Number(open.run(r.code, now, now, r.mode).lastInsertRowid)
    const id = r.historyId!
    update.run(
      game?.started ?? 0,
      end || now,
      end,
      r.mode,
      end ? 'finished' : game ? 'playing' : 'lobby',
      game?.winner ?? null,
      Number(!!r.game?.controls?.awarded),
      JSON.stringify({ game, rules: r.rules, partial: !!r.partialStats }),
      id,
    )
    if (prev && prev.historyId === id)
      for (const p of prev.players) {
        if (p && !r.players.some((o) => o?.uid === p.uid)) leave.run(now, id, person(p.uid))
      }
    for (const [i, p] of r.players.entries()) {
      if (!p) continue
      const before = prev?.players.find((o) => o?.uid === p.uid)
      const reconnect = Number(!!before && !before.online && p.online)
      const discord = !!p.portrait || p.arrival?.source === 'Discord'
      participant.run(
        id,
        person(p.uid),
        hash(r.channel + p.uid),
        i,
        discord ? 'Discord player' : p.name,
        p.arrival?.joinedAt ?? now,
        JSON.stringify({
          host: p.host,
          avatar: p.avatar,
          arrival: p.arrival,
          left: p.left,
          stats: r.stats?.[i],
        }),
        reconnect,
        reconnect,
      )
    }
    const action = game?.last
    if (!restarting && action && action.at !== prior?.last?.at) {
      const actor = r.players[action.by]
      if (actor) step.run(id, action.at, JSON.stringify(action), id, person(actor.uid))
    }
  }
  function identify(id: number, uid: string, seat: DiscordSeat) {
    if (db.isOpen) identity.run(seat.username, seat.serverName ?? null, id, person(uid))
  }
  function finish(id?: number, expires?: number) {
    if (id) {
      const at = expires ? Math.min(clock(), expires) : clock()
      if (at <= cutoff()) {
        db.prepare('DELETE FROM match_history WHERE id=? AND ended=0').run(id)
        return
      }
      close.run(at, at, id)
    }
  }
  const roster = db.prepare(
    'SELECT id,seat,name,username,server,profile,joined,departed,reconnects FROM match_players WHERE parent=? AND (departed IS NULL OR departed>?) ORDER BY departed IS NOT NULL, seat, id',
  )
  const messages = db.prepare('SELECT COUNT(*) AS n FROM messages WHERE round_id=? AND stamp>?')
  function read(row: Row): Round {
    const id = Number(row.id)
    const players: PastPlayer[] = roster
      .all(id, cutoff())
      .map(({ profile, ...p }) => ({ ...p, ...JSON.parse(String(profile)) }))
    return {
      id,
      code: String(row.code),
      status: row.status as Round['status'],
      mode: row.mode as Round['mode'],
      created: Number(row.created),
      updated: Number(row.updated),
      started: Number(row.started),
      ended: Number(row.ended),
      winner: row.winner === null ? null : Number(row.winner),
      awarded: !!row.awarded,
      players,
      messages: Number(messages.get(id, cutoff())!.n),
    }
  }
  const fields = 'h.id,h.code,h.created,h.updated,h.started,h.ended,h.mode,h.status,h.winner,h.awarded'
  const stats = db.prepare(
    `SELECT count(DISTINCT p.person) AS players FROM match_players p JOIN match_history h ON h.id=p.parent WHERE h.updated>? AND (p.departed IS NULL OR p.departed>?)`,
  )
  const results = db.prepare(
    "SELECT COUNT(*) AS matches,COUNT(CASE WHEN status='finished' THEN 1 END) AS finished FROM match_history WHERE updated>? AND started>0",
  )
  const chatCount = db.prepare('SELECT COUNT(*) AS n FROM messages WHERE stamp>?')
  app.get('/api/admin/history', (req, res) => {
    const parsed = query.safeParse(req.query)
    if (!parsed.success) return res.sendStatus(400)
    const { q, mode, state, before, days, player } = parsed.data
    const at = clock() - days * 86400000
    const criteria = ['h.updated>?', 'h.id<?']
    const params: (number | string)[] = [at, before ?? Number.MAX_SAFE_INTEGER]
    if (state) {
      criteria.push('h.status=?')
      params.push(state)
    }
    if (mode) {
      criteria.push('h.mode=?')
      params.push(mode)
    }
    if (q) {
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
    const rows = db
      .prepare(
        'SELECT ' +
          fields +
          ' FROM match_history h WHERE ' +
          criteria.join(' AND ') +
          ' ORDER BY h.id DESC LIMIT 21',
      )
      .all(...params)
    const totals = results.get(at)!
    const page: ArchivePage = {
      items: rows.slice(0, 20).map(read),
      more: rows.length > 20,
      totals: {
        matches: Number(totals.matches),
        finished: Number(totals.finished),
        players: Number(stats.get(at, at)!.players),
        messages: Number(chatCount.get(at)!.n),
      },
    }
    res.json(page)
  })
  const one = db.prepare('SELECT ' + fields + ',h.detail FROM match_history h WHERE h.id=? AND h.updated>?')
  const actions = db.prepare(
    'SELECT id,name,action FROM match_actions WHERE parent=? AND stamp>? AND id<? ORDER BY id DESC LIMIT 51',
  )
  app.get('/api/admin/history/detail', (req, res) => {
    const parsed = z.strictObject({ id: key, before: key.optional() }).safeParse(req.query)
    if (!parsed.success) return res.sendStatus(400)
    const { id, before } = parsed.data
    const row = one.get(id, cutoff())
    if (!row) return res.sendStatus(404)
    const list = actions.all(id, cutoff(), before ?? Number.MAX_SAFE_INTEGER)
    const detail: RoundDetail = {
      ...JSON.parse(String(row.detail)),
      row: read(row),
      actions: list
        .slice(0, 50)
        .map((x) => ({ id: Number(x.id), name: String(x.name), action: JSON.parse(String(x.action)) })),
      more: list.length > 50,
    }
    res.json(detail)
  })
  return { save, finish, clean, identify }
}
