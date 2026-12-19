import type { Express, Response } from 'express'
import type { DatabaseSync } from 'node:sqlite'
import { z } from 'zod'
import type { RecordRoom } from './service.ts'
import type { AdminRoom, ChatEntry, WatchEvent } from '../shared/protocol.ts'

type Stream = { res: Response; session: string; channel: string }
type Options = {
  db: DatabaseSync
  clock: () => number
  retention: number
  rooms: Map<string, RecordRoom>
  authorized: (session: string) => boolean
  project: (r: RecordRoom) => AdminRoom
  hash: (s: string) => string
  removed: (code: string, id: number) => void
  audit: (code: string, details: string) => void
}

// This route is mounted after admin authentication. Observers never join
// Socket.IO rooms, take seats, change turn deadlines or keep empty rooms alive.
export function adminWatch(
  app: Express,
  { db, clock, retention, rooms, authorized, project, hash, removed, audit }: Options,
) {
  const streams = new Set<Stream>()
  function close(s: Stream) {
    if (!streams.delete(s)) return
    s.res.end('data: {"kind":"end"}\n\n')
  }
  function send(s: Stream, data: string) {
    if (!authorized(s.session)) return close(s)
    if (s.res.writableLength > 256 * 1024) {
      streams.delete(s)
      s.res.destroy()
      return
    }
    s.res.write(data)
  }
  const ping = setInterval(() => {
    for (const s of streams) send(s, ': ping\n\n')
  }, 10000).unref()
  const frame = (event: WatchEvent) => 'data: ' + JSON.stringify(event) + '\n\n'
  function push(r: RecordRoom, event?: WatchEvent) {
    if (!streams.size) return
    let data: string | undefined
    for (const s of streams)
      if (s.channel === r.channel) {
        data ??= frame(event ?? { kind: 'state', room: project(r), time: clock() })
        send(s, data)
      }
  }
  const fields = 'id,channel,stamp,room_code,name,avatar,body,sender'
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
  const recent = db.prepare(
    'SELECT ' + fields + ' FROM messages WHERE stamp>? AND id<? AND channel=? ORDER BY id DESC LIMIT 51',
  )
  const matchMessages = db.prepare(
    messagesWithUser +
      " AND m.round_id=? AND h.id IS NOT NULL AND instr(lower(m.name||' '||coalesce('@'||p.username,'')||' '||m.body),lower(?))>0" +
      latest,
  )
  function read(before: number, room?: RecordRoom, query?: string, round?: number) {
    const cutoff = clock() - retention
    const rows = round
      ? matchMessages.all(cutoff, cutoff, cutoff, before, round, query ?? '')
      : room
        ? recent.all(cutoff, before, room.channel)
        : query
          ? search.all(cutoff, cutoff, cutoff, before, query)
          : archive.all(cutoff, cutoff, cutoff, before)
    const list: ChatEntry[] = rows.slice(0, 50).map((row) => {
      const code = String(row.room_code ?? room?.code ?? '')
      const candidate = room ?? rooms.get(code)
      const active = candidate?.channel === row.channel ? candidate : undefined
      const member = active?.players.find((p) => p?.portrait && hash(active.channel + p.uid) === row.sender)
      return {
        id: Number(row.id),
        stamp: Number(row.stamp),
        name: round ? String(row.name) : (member?.name ?? String(row.name)),
        avatar: Number(row.avatar),
        body: String(row.body),
        code,
      }
    })
    return { items: list, more: rows.length > 50 }
  }
  const roomQuery = z.object({ code: z.string().length(6), room: z.string().length(64) })
  function lookup(q: z.infer<typeof roomQuery>) {
    const r = rooms.get(q.code)
    return r && hash('watch/' + r.channel) === q.room ? r : undefined
  }
  app.get('/api/admin/watch', (req, res) => {
    const parsed = roomQuery.safeParse(req.query)
    if (!parsed.success) return res.sendStatus(400)
    const r = lookup(parsed.data)
    if (!r) return res.sendStatus(404)
    const session = String(res.locals.session)
    if ([...streams].filter((s) => s.session === session).length >= 4) return res.sendStatus(429)
    const data = frame({
      kind: 'state',
      room: project(r),
      time: clock(),
      initial: read(Number.MAX_SAFE_INTEGER, r),
    })
    res.set({
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'private, no-store, no-transform',
      'X-Accel-Buffering': 'no',
    })
    const stream = { res, session, channel: r.channel }
    streams.add(stream)
    res.once('close', () => streams.delete(stream))
    send(stream, data)
  })
  const page = z.strictObject({
    before: z.coerce.number().int().positive().optional(),
    q: z.string().trim().max(80).optional(),
    round: z.coerce.number().int().positive().optional(),
    ...roomQuery.partial().shape,
  })
  app.get('/api/admin/chat', (req, res) => {
    const parsed = page.safeParse(req.query)
    if (!parsed.success) return res.sendStatus(400)
    const { code, room, before = Number.MAX_SAFE_INTEGER, q } = parsed.data
    if (parsed.data.round && (code || room)) return res.sendStatus(400)
    if (!code && !room) return res.json(read(before, undefined, q, parsed.data.round))
    const r = code && room && lookup({ code, room })
    if (!r) return res.sendStatus(404)
    res.json(read(before, r))
  })
  const byId = db.prepare('SELECT room_code, channel FROM messages WHERE id=? AND stamp>?')
  const erase = db.prepare('DELETE FROM messages WHERE id=?')
  app.post('/api/admin/delete-message', (req, res) => {
    const parsed = z.strictObject({ id: z.int().positive() }).safeParse(req.body)
    if (!parsed.success) return res.sendStatus(400)
    const { id } = parsed.data
    const row = byId.get(id, clock() - retention)
    if (!row) return res.sendStatus(404)
    const r = [...rooms.values()].find((candidate) => candidate.channel === row.channel)
    erase.run(id)
    audit(r?.code ?? String(row.room_code ?? 'Orbit'), 'Delete message · #' + id)
    if (r) {
      removed(r.code, id)
      push(r, { kind: 'delete', id })
    }
    res.json({ ok: true })
  })
  return {
    push,
    end(r?: RecordRoom) {
      for (const s of streams) if (s.channel === r?.channel) close(s)
    },
    logout(session: string) {
      for (const s of streams) if (s.session === session) close(s)
    },
    stop() {
      clearInterval(ping)
      for (const s of streams) close(s)
    },
  }
}
