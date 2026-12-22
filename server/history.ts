import { subject } from './dice-defaults.ts'
import { type DatabaseSync } from 'node:sqlite'
import type { Express } from 'express'
import { z } from 'zod'
import type { RecordRoom } from './service.ts'
import type { Game } from '../shared/game.ts'
import type { DiscordSeat } from '../shared/protocol.ts'
import { week, type RoundDetail } from '../shared/history.ts'

import { key, query, rowReader } from './history-read.ts'
import { archiveQueue } from './archive-queue.ts'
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
 CREATE INDEX IF NOT EXISTS history_code ON match_history(code,id);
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
  // The private profile key enables erasure of a Discord default after its
  // live seat and OAuth session have expired. Never project it into an archive row.
  if (
    !db
      .prepare('PRAGMA table_info(match_players)')
      .all()
      .some((col) => col.name === 'profile_key')
  )
    db.exec('ALTER TABLE match_players ADD COLUMN profile_key TEXT')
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
    db.prepare(`INSERT INTO match_players(parent,person,sender,seat,name,joined,profile,profile_key) VALUES (?,?,?,?,?,?,?,?)
 ON CONFLICT(parent,person) DO UPDATE SET seat=excluded.seat,name=excluded.name,departed=NULL,
 profile=excluded.profile,profile_key=excluded.profile_key,reconnects=reconnects+?
 WHERE profile_key IS NULL OR seat<>excluded.seat OR name<>excluded.name OR profile<>excluded.profile OR departed IS NOT NULL OR ?=1`)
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
      JSON.stringify({ game, rules: r.rules, partial: !!r.partialStats, qa: r.cohort?.qa || undefined }),
      id,
    )
    if (prev && prev.historyId === id)
      for (const p of prev.players) {
        if (p && !r.players.some((o) => o?.uid === p.uid)) leave.run(now, id, person(p.uid))
      }
    for (const [i, p] of r.players.entries()) {
      // Computers are part of a match, but not of a lobby that never started.
      if (!p || (p.bot !== undefined && !game)) continue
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
          bot: p.bot,
          avatar: p.avatar,
          arrival: p.arrival,
          left: p.left,
          stats: r.stats?.[i],
        }),
        subject(p.uid),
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
  const { read, fields } = rowReader(db, clock)
  const queue = archiveQueue(db)
  app.get('/api/admin/history', async (req, res) => {
    const parsed = query.safeParse(req.query)
    if (!parsed.success) return res.sendStatus(400)
    const page = await queue.search({ kind: 'history', at: clock(), data: parsed.data })
    if (!page) return res.sendStatus(503)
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
      scored:
        row.status === 'finished'
          ? !!db
              .prepare(
                `SELECT 1 FROM match_players m JOIN podium p ON m.id=p.player
        WHERE m.parent=? AND p.stamp>? LIMIT 1`,
              )
              .get(id, cutoff())
          : undefined,
      actions: list
        .slice(0, 50)
        .map((x) => ({ id: Number(x.id), name: String(x.name), action: JSON.parse(String(x.action)) })),
      more: list.length > 50,
    }
    res.json(detail)
  })
  return { save, finish, clean, identify, queue }
}
