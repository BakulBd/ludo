import type { archiveQueue } from './archive-queue.ts'
import type { Express, Response } from 'express'
import type { DatabaseSync } from 'node:sqlite'
import { z } from 'zod'
import type { RecordRoom } from './service.ts'
import type { AdminRoom, ChatEntry, WatchEvent } from '../shared/protocol.ts'

// Player senders are SHA-256 values, so no player can ever match this one.
export const staffSender = 'staff'
type Stream = { res: Response; session: string; channel: string }
type Options = {
  onDelete: (key: string) => void
  queue: ReturnType<typeof archiveQueue>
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
  { db, queue, onDelete, clock, retention, rooms, authorized, project, hash, removed, audit }: Options,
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
  const recent = db.prepare(
    'SELECT ' + fields + ' FROM messages WHERE stamp>? AND id<? AND channel=? ORDER BY id DESC LIMIT 51',
  )
  function read(before: number, room: RecordRoom) {
    return format(recent.all(clock() - retention, before, room.channel), room)
  }
  function seatOf(r: RecordRoom, sender: string) {
    const i = r.players.findIndex((p) => p && hash(r.channel + p.uid) === sender)
    return i < 0 ? undefined : i
  }
  function format(rows: ReturnType<typeof recent.all>, room?: RecordRoom, round?: number) {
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
        staff: row.sender === staffSender || undefined,
        player: row.player ? Number(row.player) : undefined,
        // Lets the live viewer mute the sender without looking up the seat by name.
        seat: room && row.sender ? seatOf(room, String(row.sender)) : undefined,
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
    player: z.coerce.number().int().positive().optional(),
    ...roomQuery.partial().shape,
  })
  app.get('/api/admin/chat', async (req, res) => {
    const parsed = page.safeParse(req.query)
    if (!parsed.success) return res.sendStatus(400)
    const { code, room, before = Number.MAX_SAFE_INTEGER, q, round, player } = parsed.data
    if ((round || player) && (code || room)) return res.sendStatus(400)
    if (!code && !room) {
      const rows = await queue.search({ kind: 'chat', at: clock(), before, q, round, player })
      if (!Array.isArray(rows)) return res.sendStatus(503)
      return res.json(format(rows, undefined, round))
    }
    const r = code && room && lookup({ code, room })
    if (!r) return res.sendStatus(404)
    res.json(read(before, r))
  })
  const byId = db.prepare('SELECT room_code, channel, receipt FROM messages WHERE id=? AND stamp>?')
  const erase = db.prepare('DELETE FROM messages WHERE id=?')
  app.post('/api/admin/delete-message', (req, res) => {
    const parsed = z.strictObject({ id: z.int().positive() }).safeParse(req.body)
    if (!parsed.success) return res.sendStatus(400)
    const { id } = parsed.data
    const row = byId.get(id, clock() - retention)
    if (!row) return res.sendStatus(404)
    const r = [...rooms.values()].find((candidate) => candidate.channel === row.channel)
    if (row.receipt) onDelete(String(row.receipt))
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
