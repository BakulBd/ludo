import { friendlyScores } from './friendly.ts'
import { nickname, standings } from './standings.ts'
import { outcomes, cohort, type Cohort } from './outcomes.ts'
import { erasure } from './erasure.ts'
import { banRequest, safety, settleRequest } from './safety.ts'
import { reasonKeys } from '../shared/safety.ts'
import { adminAuth } from './admin-auth.ts'
import crypto from 'node:crypto'
import { spectators, type Waiting } from './spectators.ts'
import { matchHistory } from './history.ts'
import { week, type PersonDetail, type PersonPage } from '../shared/history.ts'
import { adminWatch, staffSender } from './admin-watch.ts'
import { webSource, type Arrival } from '../shared/source.ts'
import { monitor } from './monitor.ts'
import { diceDefaults, subject, uniform } from './dice-defaults.ts'
import { publicPages } from './pages.ts'
import { assets, built, files } from './assets.ts'
import { choose } from './bot.ts'
import { choose as best, computerNames } from '../shared/ai.ts'
import { activityOrigin } from '../shared/discord.ts'
import { discordRoutes, type DiscordConfig } from './discord.ts'
import express from 'express'
import { createServer } from 'node:http'
import type { Socket } from 'node:net'
import { DatabaseSync } from 'node:sqlite'
import { randomInt, randomBytes, randomUUID, createHash } from 'node:crypto'
import { mkdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { parseCookie, stringifySetCookie } from 'cookie'
import { Server } from 'socket.io'
import { z } from 'zod'
import { playableWeights, chance, faceAt, totalWeight } from '../shared/odds.ts'
import { colors, seats, start, defaults, move, roll, legal, moving } from '../shared/game.ts'
import {
  alphabet,
  type Policy,
  type Player,
  type ResumeMatch,
  type Request,
  type Reply,
  type Room,
  type View,
  type ManagedGame,
  staffName,
  type AdminRoom,
  type Cheer,
  type PlayerStats,
  type Activity,
  reportParts,
  roomsOpen,
  type ReportPart,
} from '../shared/protocol.ts'
const diceSummary = (row: number[]) => row.map((n) => chance(n, row)).join(' / ')
const slot = z.int().min(0).max(3)
const roomCode = z
  .string()
  .regex(/^[A-Z2-9]{6}$/)
  .optional()
const schema = z.strictObject({
  body: z
    .string()
    .trim()
    .min(1)
    .max(400)
    .regex(/^[^\p{Cc}\u202a-\u202e\u2066-\u2069]+$/u)
    .optional(),
  before: z.int().positive().optional(),
  open: z.boolean().optional(),
  cmd: z.enum([
    'spectate',
    'unwatch',
    'audience',
    'queue',
    'support',
    'computer',
    'dismiss',
    'report',
    'activity',
    'profile',
    'chat',
    'history',
    'create',
    'join',
    'sync',
    'mode',
    'rules',
    'swap',
    'shuffle',
    'start',
    'roll',
    'move',
    'react',
    'leave',
    'rematch',
  ]),
  action: z.uuid(),
  code: roomCode,
  fromCode: roomCode,
  newTable: z.literal(true).optional(),
  resumeId: z.uuid().optional(),
  activitySeat: z
    .string()
    .regex(/^[a-f0-9]{64}$/)
    .optional(),
  v: z.int().optional(),
  id: z.uuid().optional(),
  quiet: z.boolean().optional(),
  watcher: z
    .string()
    .regex(/^[a-f0-9]{16}$/)
    .optional(),
  who: z
    .string()
    .regex(/^[a-f0-9]{12}$/)
    .optional(),
  reason: z.enum(reasonKeys).optional(),
  avatar: z.int().min(0).max(7).optional(),
  name: nickname.optional(),
  rules: z
    .strictObject({
      sprint: z.boolean().optional(),
      pairs: z.boolean(),
      blockade: z.boolean().optional(),
      ranked: z.boolean(),
      quick: z.boolean(),
      one: z.boolean(),
      capture: z.boolean(),
      finish: z.boolean(),
      penalty: z.boolean(),
      seconds: z.union([z.literal(15), z.literal(30), z.literal(60)]),
    })
    .optional(),
  mode: z.enum(['classic', 'teams']).optional(),
  a: slot.optional(),
  b: slot.optional(),
  token: slot.optional(),
  emoji: z.int().min(0).max(11).optional(),
  level: z.union([z.literal(0), z.literal(1), z.literal(2)]).optional(),
  auto: z.boolean().optional(),
})
type Guest = Player & {
  arrival?: Arrival
  uid: string
  until: number
  since: number
  pauseUsed?: boolean
  portrait?: string
}
export type RecordRoom = Omit<Room, 'players' | 'game'> & {
  game: ManagedGame | null
  adminPause?: boolean
  historyId?: number
  cohort?: Cohort
  stats?: PlayerStats[]
  partialStats?: boolean
  instance?: string
  activityCreation?: string
  players: (Guest | null)[]
  channel: string
  autoAt?: number
  expires: number
  leftMs: number
  held: string
  // When a rematch goes ahead without whoever has not answered.
  voteBy?: number
  // Spectators waiting for a seat, in order. Never stored.
  queue?: Waiting[]
  // Room-scoped marks of removed spectators.
  removed?: string[]
  // Room-scoped marks of players staff muted, so leaving and joining again does not end it.
  hushed?: string[]
}
const hash = (s: string) => createHash('sha256').update(s).digest('hex')
const plateSchema = z.strictObject({
  show: z.boolean().optional(),
  name: nickname.optional(),
  avatar: z.int().min(0).max(7).optional(),
})
const grace = 60000
const fail = (s: string): never => {
  throw Error(s)
}
// A computer fills a seat, but it never hosts, votes, keeps a room open or counts as company.
const human = (p: Guest | null) => !!p && p.bot === undefined
const active = (r: RecordRoom) => seats.filter((i) => r.players[i]?.online)
const locate = (r: RecordRoom, uid: string) => r.players.findIndex((p) => p?.uid === uid && !p.left)
// Discord display names and CDN paths stay in memory. A re-authenticated
// player restores their profile after a restart, even in a live match.
const archivedName = (p: Guest) => (p.portrait ? 'Discord player' : p.name)
function snapshot(r: RecordRoom) {
  if (!r.queue && !r.players.some((p) => p?.portrait)) return JSON.stringify(r)
  return JSON.stringify({
    ...r,
    queue: undefined,
    players: r.players.map((p) => (p?.portrait ? { ...p, name: archivedName(p), portrait: undefined } : p)),
  })
}
// An opaque hint scoped to the table, verified player and Discord instance.
// Possession alone can neither claim a seat nor reveal a room code.
const activitySeat = (r: RecordRoom, uid: string, instance: string) => hash(r.channel + uid + instance)
// Names the same person in seats and chat, in this room only.
const whoSent = (sender: string) => hash('who/' + sender).slice(0, 12)
const who = (r: RecordRoom, uid: string) => whoSent(hash(r.channel + uid))
function newStats(): PlayerStats[] {
  return seats.map(() => ({
    faces: [0, 0, 0, 0, 0, 0],
    autoRolls: 0,
    blocked: 0,
    moves: 0,
    bonus: 0,
    captures: 0,
    homes: 0,
  }))
}
// All socket acknowledgements and broadcasts pass through this projection.
function publicGame(game: ManagedGame | null) {
  if (!game) return null
  // Do not let newly added private fields become public through a spread.
  const {
    id,
    mode,
    rules,
    order,
    started,
    ended,
    turn,
    phase,
    ranks,
    opening,
    pawns,
    captures,
    die,
    sixes,
    winner,
    last,
    previous,
    ready,
    deadline,
  } = game
  return {
    id,
    mode,
    rules,
    order,
    started,
    ended,
    turn,
    phase,
    ranks,
    opening,
    pawns,
    captures,
    die,
    sixes,
    winner,
    last,
    previous,
    ready,
    deadline,
  }
}
function view(r: RecordRoom, uid: string, photo: (path: string) => string, instance?: string): View {
  const { code, v, mode, rules, paused, game } = r
  return {
    code,
    v,
    mode,
    rules,
    paused,
    voteBy: r.voteBy,
    clockPaused: r.adminPause || undefined,
    noSpectators: r.noSpectators || undefined,
    viewingLocked: r.viewingLocked || undefined,
    quietAudience: r.quietAudience || undefined,
    quietLocked: r.quietLocked || undefined,
    game: publicGame(game),
    me: locate(r, uid),
    activityRoom: instance ? r.instance === instance : undefined,
    activitySeat: instance && r.instance !== instance ? activitySeat(r, uid, instance) : undefined,
    locked: !!r.locked,
    players: r.players.map(
      (p) =>
        p && {
          bot: p.bot,
          who: human(p) ? who(r, p.uid) : undefined,
          avatar: p.avatar ?? 0,
          photo: p.portrait ? photo(p.portrait) : undefined,
          muted: !!p.muted,
          name: p.name,
          online: p.online,
          host: p.host,
          left: p.left,
          vote: p.vote,
        },
    ),
  }
}
// The seat a new person gets: across from the first player when it is free, then any free
// seat, then the seat of a computer.
function openSeat(r: RecordRoom, side?: number) {
  const fits = (i: number) => side === undefined || i % 2 === side
  const first = r.players.findIndex(human)
  if (first < 0 && !r.players.some(Boolean)) return side === undefined ? 3 : seats.find(fits)!
  const order = [...new Set([(first + 2) % 4, ...seats])].filter((i) => i !== first && fits(i))
  return order.find((i) => !r.players[i]) ?? order.find((i) => !human(r.players[i])) ?? -1
}
// Waiting spectators come in the order they asked, never someone already seated.
function seatWaiting(r: RecordRoom, now: number) {
  r.queue = r.queue?.filter((w) => !w.away || w.away > now)
  while (!r.locked) {
    const next = r.queue?.find((w) => !w.away)
    const i = next ? openSeat(r) : -1
    if (!next || i < 0) return
    r.queue = r.queue!.filter((w) => w !== next)
    if (r.players.some((p) => p?.uid === next.uid)) continue
    r.players[i] = {
      uid: next.uid,
      name: next.name,
      avatar: next.avatar,
      portrait: next.portrait,
      muted: r.hushed?.includes(who(r, next.uid)) || undefined,
      arrival: next.arrival && { ...next.arrival, joinedAt: now },
      host: false,
      vote: false,
      online: true,
      left: false,
      since: r.v + 1,
      until: 0,
    }
  }
}
// The host fills one seat or every free seat, changes the skill, or clears computers again.
function seatComputers(r: RecordRoom, q: Request) {
  const chosen = q.a === undefined ? seats : [q.a]
  if (q.a !== undefined && human(r.players[q.a])) fail('invalid')
  if (q.open === false) {
    for (const i of chosen) if (!human(r.players[i])) r.players[i] = null
    return
  }
  const level = q.level ?? fail('invalid')
  for (const p of r.players) if (p?.bot !== undefined) p.bot = level
  if (!q.open) return
  for (const i of chosen) {
    if (r.players[i]) continue
    const taken = r.players.map((p) => p?.name)
    const n = computerNames.findIndex((name) => !taken.includes(name))
    r.players[i] = {
      uid: 'computer/' + randomUUID(),
      bot: level,
      name: computerNames[n],
      avatar: spareAvatar(r),
      host: false,
      vote: false,
      online: true,
      left: false,
      since: r.v + 1,
      until: 0,
    }
  }
}
function spareAvatar(r: RecordRoom) {
  const taken = r.players.map((p) => p?.avatar)
  return [5, 1, 6, 3, 0, 2, 4, 7].find((a) => !taken.includes(a))!
}
function toLobby(r: RecordRoom) {
  r.game = null
  delete r.voteBy
  delete r.stats
  delete r.partialStats
  r.held = ''
  delete r.adminPause
  r.paused = 0
  r.autoAt = 0
  r.players.forEach((p) => {
    if (p) p.vote = false
  })
}
// Whoever has been here longest hosts when nobody does.
function appoint(r: RecordRoom) {
  if (r.players.some((p) => p?.host)) return
  const [next] = active(r)
    .filter((i) => human(r.players[i]))
    .sort((a, b) => r.players[a]!.since - r.players[b]!.since)
  if (next !== undefined) r.players[next]!.host = true
}
function reconcile(r: RecordRoom, now: number, retention: number) {
  const g = r.game
  const due = r.autoAt || 0
  r.autoAt = 0
  for (const i of seats) {
    const p = r.players[i]
    if (p && !p.online && p.until <= now) {
      if (!g) r.players[i] = null
      else {
        p.until = 0
        p.host = false
      }
    }
  }
  if (r.queue?.some((w) => !w.away)) {
    // Everyone left a finished match: the waiting spectators keep the room.
    if (r.game?.phase === 'finished' && !present(r, now).length) {
      r.players = [null, null, null, null]
      toLobby(r)
    }
    if (!r.game) seatWaiting(r, now)
  }
  const connected = active(r).filter((i) => human(r.players[i]))
  appoint(r)
  if (!connected.length) {
    if (!r.expires) {
      r.expires = now + retention
      if (g && !r.paused) r.leftMs = Math.max(0, g.deadline - Math.max(now, g.ready))
      if (!r.adminPause) r.paused = 0
    }
    return
  }
  if (r.expires) {
    if (g && g.phase !== 'finished') {
      g.ready = Math.max(g.ready, now)
      g.deadline = Math.max(g.ready, r.paused) + r.leftMs
    }
    r.expires = 0
  }
  if (!g || !r.game) return
  if (g.phase === 'finished') {
    rematch(r, now)
    // The new match may begin with a computer, which needs its timer right away.
    if (r.game && r.game !== g) reconcile(r, now, retention)
    return
  }
  const current = r.players[g.turn]!
  if (r.adminPause) {
    if (now < r.paused) return
    delete r.adminPause
    g.deadline = Math.max(g.ready, r.paused) + r.leftMs
    r.paused = 0
  }
  if (r.paused && (current.online || current.left || now >= r.paused)) {
    g.deadline = Math.max(g.ready, Math.min(now, r.paused)) + r.leftMs
    r.paused = 0
  }
  const key = g.id + '-' + g.ready
  if (!r.paused && !current.online && !current.pauseUsed && current.until > now && r.held !== key) {
    current.pauseUsed = true
    r.held = key
    r.paused = Math.min(current.until, now + 5000)
    r.leftMs = Math.max(0, g.deadline - Math.max(g.ready, now))
    g.deadline = r.paused + r.leftMs
  }
  if ((!current.online || !human(current)) && !r.paused) {
    r.autoAt = due && due >= g.ready ? due : Math.max(g.ready, now) + (g.phase === 'roll' ? 950 : 750)
  }
}
// After a match, only players still at the table decide. Anyone who left, or stayed away past the
// reconnect window, gives up the seat so the others are never stuck waiting for them. Computers
// always play again. With enough players for the mode a new match starts; otherwise the room
// returns to its lobby, where the same link admits new players and the host can change the mode.
function present(r: RecordRoom, now: number) {
  return seats.filter((i) => {
    const p = r.players[i]
    return p && human(p) && !p.left && (p.online || p.until > now)
  })
}
// Once half the table wants to go on, the rest have a limited time to answer.
const answerMs = [20000, 40000]
function rematch(r: RecordRoom, now: number) {
  let staying = present(r, now)
  if (!staying.length) return
  const waiting = staying.filter((i) => !r.players[i]!.online || !r.players[i]!.vote)
  if (waiting.length) {
    const votes = staying.length - waiting.length
    if (!votes || votes < waiting.length) {
      delete r.voteBy
      return
    }
    r.voteBy = Math.min(r.voteBy ?? Infinity, now + answerMs[waiting.length > 1 ? 1 : 0])
    if (now < r.voteBy) return
    staying = staying.filter((i) => !waiting.includes(i))
  }
  delete r.voteBy
  for (const i of seats) if (human(r.players[i]) && !staying.includes(i)) r.players[i] = null
  appoint(r)
  seatWaiting(r, now)
  const playing = active(r)
  if (r.mode === 'teams' ? playing.length === 4 : playing.length >= 2) {
    // Two players always sit opposite each other, as at the first start.
    if (playing.length === 2 && playing[1] - playing[0] !== 2) {
      r.players[(playing[0] + 2) % 4] = r.players[playing[1]]
      r.players[playing[1]] = null
    }
    return begin(r, now)
  }
  toLobby(r)
}
function begin(r: RecordRoom, now: number) {
  const order = active(r)
  if (order.length !== r.players.filter(Boolean).length) fail('offline')
  r.stats = newStats()
  delete r.partialStats
  r.game = start(randomUUID(), r.mode, r.rules, order, order[randomInt(order.length)], now)
  r.players.forEach((p) => {
    if (p) p.vote = false
  })
  r.held = ''
  delete r.adminPause
  r.paused = 0
}
function draw(g: ManagedGame) {
  const row = g.controls?.weights[g.turn]
  return row ? faceAt(row, crypto.randomInt(totalWeight(row))) : randomInt(1, 7)
}
function apply(r: RecordRoom, i: number, q: Request, now: number) {
  const g = r.game
  // Decisions made from what the player saw (a roll, a piece, lobby settings) must match the
  // current table. A rematch vote or leaving means the same in any version of this match, so a
  // simultaneous vote or a reconnect by someone else never turns them into a "try again".
  const versioned = !['rematch', 'leave'].includes(q.cmd)
  if ((versioned && q.v !== r.v) || (g && q.cmd !== 'leave' && q.id !== g.id)) fail('stale')
  if (q.cmd === 'audience') {
    if (!r.players[i]!.host) fail('host')
    if (r.viewingLocked && q.quiet === undefined) fail('private')
    if (r.locked || (q.open === undefined) === (q.quiet === undefined)) fail('invalid')
    if (q.quiet !== undefined) {
      if (r.quietLocked) fail('private')
      r.quietAudience = q.quiet
    } else r.noSpectators = !q.open
    return
  }
  if (q.cmd === 'leave') {
    if (!g) r.players[i] = null
    else Object.assign(r.players[i]!, { left: true, online: false, host: false, until: 0, vote: false })
    return
  }
  if (g) {
    if (q.cmd === 'rematch' && g.phase === 'finished') {
      // reconcile() starts the match once every player still at the table has voted.
      r.players[i]!.vote = q.open !== false
      return
    }
    if (g.turn !== i || r.paused || now >= g.deadline) fail('turn')
    if (q.cmd === 'roll') roll(g, i, draw(g), now)
    else if (q.cmd === 'move' && q.token !== undefined) {
      if (q.auto && new Set(legal(g).map((t) => g.pawns[moving(g)][t])).size !== 1) fail('illegal')
      move(g, i, q.token, now, q.auto)
    } else fail('started')
    return
  }
  if (q.cmd === 'profile' && q.name && q.avatar !== undefined) {
    Object.assign(r.players[i]!, { name: q.name, avatar: q.avatar })
    return
  }
  if (!r.players[i]!.host) fail('host')
  if (q.cmd === 'mode' && q.mode) r.mode = q.mode
  else if (q.cmd === 'rules' && q.rules) r.rules = q.rules
  else if (q.cmd === 'swap' && q.a !== undefined && q.b !== undefined) {
    const { a, b } = q
    ;[r.players[a], r.players[b]] = [r.players[b], r.players[a]]
  } else if (q.cmd === 'computer') seatComputers(r, q)
  else if (q.cmd === 'shuffle' && r.mode === 'teams') {
    if (active(r).length !== 4) fail('players')
    const j = randomInt(2) * 2 + 1
    ;[r.players[2], r.players[j]] = [r.players[j], r.players[2]]
  } else if (q.cmd === 'start') {
    // One tap for a host who is alone: computers take the free seats and the match begins.
    // A friend who came in at the same moment changed the version, so this never locks them out.
    if (q.level !== undefined) {
      if (r.players.filter(human).length > 1) fail('invalid')
      seatComputers(r, { ...q, open: true, a: undefined })
    }
    const order = active(r)
    if (order.length === 2 && r.mode === 'classic' && order[1] - order[0] !== 2) {
      const h = i,
        other = order.find((x) => x !== h)!
      if (r.players.filter(Boolean).length > 2) fail('offline')
      r.players[(h + 2) % 4] = r.players[other]
      r.players[other] = null
    }
    begin(r, now)
  } else fail('invalid')
}
export function service(
  file: string,
  origin: string,
  retention = 900000,
  proxy = false,
  clock: () => number = Date.now,
  discordConfig?: DiscordConfig,
) {
  mkdirSync(dirname(file), { recursive: true })
  const db = new DatabaseSync(file)
  db.exec(`PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=3000;
 CREATE TABLE IF NOT EXISTS rooms(code TEXT PRIMARY KEY, body TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS receipts(uid TEXT, action TEXT, code TEXT REFERENCES rooms(code) ON DELETE CASCADE, PRIMARY KEY(uid,action));
 CREATE TABLE IF NOT EXISTS guests(uid TEXT PRIMARY KEY, expires INTEGER);`)
  db.exec(`CREATE TABLE IF NOT EXISTS messages(id INTEGER PRIMARY KEY AUTOINCREMENT,channel TEXT,stamp INTEGER,receipt TEXT UNIQUE,name TEXT,avatar INTEGER,body TEXT,sender TEXT);
 CREATE INDEX IF NOT EXISTS message_channel ON messages(channel,id);
 CREATE INDEX IF NOT EXISTS message_age ON messages(stamp);`)
  // Keep chat attribution stable through profile edits and color changes.
  // Existing rows have no sender, so never guess ownership from a name.
  if (
    !db
      .prepare('PRAGMA table_info(messages)')
      .all()
      .some((col) => col.name === 'sender')
  )
    db.exec('ALTER TABLE messages ADD COLUMN sender TEXT')
  if (
    !db
      .prepare('PRAGMA table_info(messages)')
      .all()
      .some((col) => col.name === 'room_code')
  ) {
    db.exec('ALTER TABLE messages ADD COLUMN room_code TEXT')
    const label = db.prepare('UPDATE messages SET room_code=? WHERE channel=?')
    for (const row of db.prepare('SELECT code,body FROM rooms').all())
      label.run(row.code, JSON.parse(String(row.body)).channel)
  }
  const retentionChat = week
  const cleanChat = db.prepare('DELETE FROM messages WHERE stamp<=?')
  cleanChat.run(clock() - retentionChat)
  const history = db.prepare(
    'SELECT id,stamp,name,avatar,body,sender,sender=? AS mine FROM messages WHERE channel=? AND stamp>? AND id<? ORDER BY id DESC LIMIT 60',
  )
  db.exec('CREATE TABLE IF NOT EXISTS configuration(key TEXT PRIMARY KEY, value TEXT NOT NULL)')
  const profiles = diceDefaults(db, clock)
  const readPolicy = db.prepare("SELECT value FROM configuration WHERE key='policy'").get()
  let policy: Policy = readPolicy ? JSON.parse(String(readPolicy.value)) : { accepting: true, notice: '' }
  const getGuest = db.prepare('SELECT 1 FROM guests WHERE uid=? AND expires>?')
  const app = express(),
    http = createServer(app)
  // HTTP closeAllConnections does not cover sockets upgraded to WebSocket.
  const connections = new Set<Socket>()
  http.on('connection', (socket) => {
    connections.add(socket)
    socket.once('close', () => connections.delete(socket))
  })
  if (proxy) app.set('trust proxy', 1)
  const instances = new Map<string, string>()
  const rooms = new Map<string, RecordRoom>(),
    timers = new Map<string, NodeJS.Timeout>()
  const limits = new Map<string, { n: number; end: number }>()
  function allow(key: string, n: number, ms = 60000) {
    let l = limits.get(key)
    if (!l || clock() >= l.end) {
      l = { n: 0, end: clock() + ms }
      limits.set(key, l)
    }
    return ++l.n <= n
  }
  const personOf = (uid: string) => hash('history/' + uid)
  const day = () => Math.floor(clock() / 86400000)
  const counts = outcomes(db, day)
  db.exec('CREATE TABLE IF NOT EXISTS traffic(day INTEGER,source TEXT,n INTEGER,PRIMARY KEY(day,source))')
  const track = db.prepare('INSERT INTO traffic VALUES(?,?,1) ON CONFLICT(day,source) DO UPDATE SET n=n+1')
  const recentTraffic = db.prepare('SELECT * FROM traffic WHERE day>=? AND day<=? ORDER BY day DESC,n DESC')
  const trimTraffic = db.prepare('DELETE FROM traffic WHERE day<?')
  trimTraffic.run(day() - 29)
  const sweep = setInterval(() => {
    discord.sweep()
    trimTraffic.run(day() - 29)
    profiles.clean()
    cleanChat.run(clock() - retentionChat)
    archive.clean()
    ladder.clean()
    erased.clean()
    counts.clean()
    staff.clean()
    guard.sweep(staff.failures(900000), revision !== 'local')
    for (const [key, l] of limits) if (clock() >= l.end) limits.delete(key)
    db.prepare('DELETE FROM guests WHERE expires<=?').run(clock())
  }, 60000)
  const guest = (cookie = '') => hash(parseCookie(cookie).orbit || '')
  app.disable('x-powered-by')
  app.use((req, res, next) => {
    const frame = req.path === '/' && req.query.frame_id && req.query.instance_id && req.query.platform
    res.set({
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': frame ? 'no-referrer' : 'same-origin',
    })
    if (frame)
      res.set({
        'Cache-Control': 'no-store',
        'X-Robots-Tag': 'noindex, nofollow',
        'Content-Security-Policy':
          'frame-ancestors https://discord.com https://*.discord.com https://discordapp.com https://*.discordapp.com https://staging.discord.co',
      })
    else res.set('X-Frame-Options', 'DENY')
    next()
  })
  app.use(['/api', '/admin', '/r', '/health'], (_req, res, next) => {
    res.set('X-Robots-Tag', 'noindex, nofollow')
    next()
  })
  const revision = /^[a-f0-9]{40}$/.test(process.env.REVISION ?? '') ? process.env.REVISION : 'local'
  app.get('/health', (_req, res) => {
    res.set('Cache-Control', 'no-store').json({ ok: !!db.prepare('SELECT 1').get(), revision })
  })
  publicPages(app)
  const discord = discordRoutes(app, origin, clock, allow, discordConfig)
  app.use('/api', (req, res, next) => {
    res.set('Cache-Control', 'no-store')
    // Has its own checks, because Discord's address may send to it.
    if (req.path === '/oops') return next()
    if (
      (req.headers.origin && req.headers.origin !== origin) ||
      req.headers['sec-fetch-site'] === 'cross-site'
    )
      return res.sendStatus(403)
    if (!allow('api' + req.ip, 150)) return res.sendStatus(429)
    next()
  })
  function resumable(uid: string) {
    const matches: ResumeMatch[] = []
    const now = clock()
    for (const r of rooms.values()) {
      const seat = r.players.findIndex((p) => p?.uid === uid)
      const player = r.players[seat]
      if (!player || (player.left && (!r.game || r.game.phase === 'finished'))) continue
      const expires = !r.game && !player.online ? player.until : r.expires
      if ((expires && expires <= now) || (r.expires && r.expires <= now)) continue
      matches.push({
        code: r.code,
        mode: r.mode,
        phase: !r.game ? 'lobby' : r.game.phase === 'finished' ? 'finished' : 'playing',
        names: r.players.flatMap((p) => (p ? [p.name] : [])),
        seat,
        expires,
      })
    }
    return matches.reverse()
  }
  app.get('/api/resume', (req, res) => {
    const uid = guest(req.headers.cookie)
    if (!getGuest.get(uid, clock())) return res.sendStatus(401)
    res.json({ matches: resumable(uid), time: clock() })
  })
  app.post('/api/session', (req, res) => {
    let uid = guest(req.headers.cookie)
    if (!getGuest.get(uid, clock())) {
      const value = randomBytes(32).toString('base64url')
      uid = hash(value)
      db.prepare('INSERT INTO guests VALUES(?,?)').run(uid, clock() + 2592000000)
      res.set(
        'Set-Cookie',
        stringifySetCookie({
          name: 'orbit',
          value,
          path: '/',
          sameSite: 'lax',
          httpOnly: true,
          secure: origin.startsWith('https:'),
          maxAge: 2592000,
        }),
      )
    }
    const matches = resumable(uid)
    res.json({ matches, time: clock(), codes: matches.map((m) => m.code).reverse() })
  })
  app.get('/api/room/:code', (req, res) => {
    if (!allow('look' + req.ip, 35)) return res.sendStatus(429)
    const r = rooms.get(req.params.code)
    if (!r) return res.sendStatus(404)
    res.json({ mode: r.mode, size: r.players.filter(human).length, started: !!r.game })
  })
  // Vite fingerprints these files. HTML and the service worker must still revalidate.
  const cache = { immutable: true, maxAge: '1y' }
  app.get('/assets/*file', (req, res, next) => {
    const name = req.path.slice('/assets/'.length)
    if (!/^[\w-]+\.(js|css)$/.test(name) || !files.has(name)) return next()
    res.vary('Accept-Encoding')
    const encoding = req.acceptsEncodings('br', 'gzip', 'identity')
    if (!encoding) return res.sendStatus(406)
    if (encoding === 'identity' || req.headers.range) return next()
    const encoded = name + (encoding === 'br' ? '.br' : '.gz')
    if (!files.has(encoded)) return next()
    res.type(name.endsWith('.js') ? 'js' : 'css').set('Content-Encoding', encoding)
    res.sendFile(resolve(assets, encoded), cache)
  })
  app.use('/assets', express.static(assets, cache))
  // Links to the former Bangla page still open the game.
  app.get(['/bn', '/bn.html'], (_req, res) => res.redirect(301, '/'))
  // The picture on the home page starts to load together with the code. Discord has no such page.
  const early = [
    [640, 'max-width: 600px'],
    [1280, 'min-width: 600.1px'],
  ].flatMap(([width, screen]) => {
    const file = built('board-' + width, 'webp')
    return file ? [`<${file}>; rel=preload; as=image; media="(${screen})"`] : []
  })
  app.get('/', (req, res, next) => {
    if (early.length && !req.query.frame_id) res.append('Link', early)
    next()
  })
  app.use(express.static(resolve('web/dist')))
  app.get('/r/:code', (_req, res) => res.sendFile(resolve('web/dist/index.html')))
  const io = new Server(http, {
    maxHttpBufferSize: 4096,
    transports: ['websocket'],
    allowRequest: (req, cb) => {
      const ip = proxy ? String(req.headers['x-forwarded-for']).split(',').at(-1) : req.socket.remoteAddress
      const source = req.headers.origin
      cb(
        null,
        (source === origin || (discord.enabled && (!source || source === activityOrigin))) &&
          allow('ws' + ip, 180),
      )
    },
  })
  const audience = spectators(
    io,
    clock,
    (r) => view(r, '', discord.photo),
    (code) => rooms.get(code),
    hash,
    discord.photo,
    (r) => watch.push(r),
  )
  const seatedView = (r: RecordRoom, uid: string, instance?: string): View => ({
    ...view(r, uid, discord.photo, instance),
    viewers: audience.count(r.code),
  })
  const metrics = monitor(io)
  io.use((s, next) => {
    if (s.handshake.auth?.ticket !== undefined || s.handshake.headers.origin !== origin) {
      const identity = discord.lookup(s.handshake.auth?.ticket)
      if (!identity) return next(Error('discord'))
      s.data.activity = identity
      s.data.uid = identity.uid
    } else {
      const uid = guest(s.handshake.headers.cookie)
      if (!getGuest.get(uid, clock())) return next(Error('session'))
      s.data.uid = uid
    }
    const ban = guard.ban(personOf(s.data.uid))
    if (ban) return next(Object.assign(Error('banned'), { data: ban }))
    s.data.ip = proxy ? String(s.handshake.headers['x-forwarded-for']).split(',').at(-1) : s.handshake.address
    next()
  })
  // Historical statistics contain display names only, never session credentials.
  db.exec(`CREATE TABLE IF NOT EXISTS activity(stamp INTEGER,code TEXT,activity TEXT,details TEXT);
 CREATE TABLE IF NOT EXISTS totals(key TEXT PRIMARY KEY,n INTEGER);`)
  const add = db.prepare('INSERT INTO totals VALUES(?,?) ON CONFLICT(key) DO UPDATE SET n=n+excluded.n')
  const addActivity = db.prepare('INSERT INTO activity VALUES(?,?,?,?)')
  function record(r: RecordRoom, old?: RecordRoom) {
    const event = (key: string, details: string) => {
      add.run(key, 1)
      addActivity.run(clock(), r.code, key, details)
      db.exec('DELETE FROM activity WHERE rowid <= (SELECT MAX(rowid)-2000 FROM activity)')
    }
    if (!old) event('created', r.mode)
    for (const p of r.players)
      if (p && human(p) && !old?.players.some((o) => o?.uid === p.uid)) {
        event('joins', archivedName(p))
        if (p.arrival) track.run(day(), p.arrival.source)
      }
    const g = r.game
    if (!g) return
    const prior = old?.game?.id === g.id ? old.game : null
    if (!prior) {
      profiles.initialize(g, r.players)
      event('matches', r.mode + ' · ' + g.order.map((i) => archivedName(r.players[i]!)).join(', '))
      if (r.mode === 'teams') add.run('teams', 1)
    }
    const action = g.last
    // Count resolved actions once, in the same transaction as the room snapshot.
    // A teammate can move another color's pawn. Credit the player taking the turn.
    if (action && prior?.last?.at !== action.at) {
      if (!r.stats) {
        r.stats = newStats()
        r.partialStats = true
      }
      const player = r.stats[action.by]
      const count = (key: Exclude<keyof PlayerStats, 'faces'>, n = 1) => {
        if (!n) return
        player[key] += n
        add.run(key, n)
      }
      if (action.kind === 'move') {
        count('moves')
        count('captures', action.victims?.length ?? 0)
        if (action.to === 56) count('homes')
        if (action.bonus) count('bonus')
      } else {
        player.faces[action.die - 1]++
        add.run('face' + action.die, 1)
        if (action.auto) count('autoRolls')
        if (action.kind !== 'roll') count('blocked')
      }
    }
    if (g.controls && prior?.controls?.revision !== g.controls.revision) {
      const ctl = g.controls
      const audit = ctl.awarded
        ? 'Awarded · ' + colors[g.winner!] + ' · ' + archivedName(r.players[g.winner!]!)
        : ctl.swaps !== (prior?.controls?.swaps ?? 0)
          ? 'Colors · ' + g.order.map((c) => colors[c] + ' ' + archivedName(r.players[c]!)).join(', ')
          : 'Dice 1–6 · ' +
            g.order
              .map((c) => {
                const row = ctl.weights[c]
                return colors[c] + ' ' + (row ? diceSummary(row) : 'standard')
              })
              .join(', ')
      adminEvent(r.code, audit)
      if (ctl.revision === 1) add.run('custom', 1)
      if (ctl.awarded) add.run('awarded', 1)
    }
    if (g.phase === 'finished' && old?.game?.phase !== 'finished')
      event(
        'finished',
        g.order
          .filter((i) => i === g.winner || (g.mode === 'teams' && i % 2 === g.winner! % 2))
          .map((i) => archivedName(r.players[i]!))
          .join(' + ') + (g.controls?.awarded ? ' · Admin' : g.controls ? ' · Custom' : ''),
      )
  }
  const staff = adminAuth(app, db, origin, clock, hash, allow, (session) => watch.logout(session), adminEvent)
  const authorized = staff.active
  function adminEvent(code: string, details: string) {
    addActivity.run(clock(), code, 'admin', details)
    db.exec('DELETE FROM activity WHERE rowid <= (SELECT MAX(rowid)-2000 FROM activity)')
  }
  function adminRoom(r: RecordRoom): AdminRoom {
    return {
      watch: hash('watch/' + r.channel),
      adminPause: r.adminPause,
      arrivals: r.players.map((p) => p?.arrival ?? null),
      expires: r.expires,
      autoAt: r.autoAt || 0,
      links: r.players.map((p) => (p?.online && !p.left ? metrics.seat(r.code, p.uid) : null)),
      subjects: r.players.map((p) => (p && human(p) ? subject(p.uid) : null)),
      ...seatedView(r, ''),
      audience: audience.people(r),
      game: r.game,
      stats: r.stats,
      partialStats: r.partialStats,
      discord: !!r.instance || r.cohort?.platform === 'Discord',
    }
  }
  const archive = matchHistory(app, db, clock, hash)
  let stale: NodeJS.Timeout | undefined
  // Open leaderboards reload once for a burst of changes.
  const refreshLadder = () => {
    stale ??= setTimeout(() => {
      stale = undefined
      io.emit('standings')
    }, 150)
  }
  const ladder = standings(app, db, clock, hash, adminEvent, discord.picture, allow, refreshLadder)
  const guard = safety(app, db, file, origin, clock, hash, allow)
  const erased = erasure(app, db, clock, hash, rooms)
  // Legacy snapshots did not store the collection state. Limit the upgrade to
  // installations without any earlier owner changes to collection or resets.
  const score = friendlyScores(db, clock, () => ladder.config().revision === 0 && ladder.config().enabled)
  const chat = db.prepare(
    'INSERT OR IGNORE INTO messages(channel,stamp,receipt,name,avatar,body,sender,room_code,round_id) VALUES(?,?,?,?,?,?,?,?,?)',
  )
  const watch = adminWatch(app, {
    queue: archive.queue,
    onDelete: erased.message,
    db,
    clock,
    retention: retentionChat,
    rooms,
    hash,
    authorized,
    project: adminRoom,
    audit: adminEvent,
    removed: (code, id) => io.to(code).emit('removeChat', { code, id }),
  })
  app.post('/api/admin/policy', (req, res) => {
    const result = z
      .strictObject({
        accepting: z.boolean(),
        notice: z.string().trim().max(140),
        until: z.int().positive().optional(),
        maintenance: z
          .strictObject({ at: z.int().positive(), end: z.int().positive() })
          .refine(({ at, end }) => end > at && end - at <= 86400000 && at < clock() + week)
          .optional(),
        rules: schema.shape.rules,
      })
      .safeParse(req.body)
    if (!result.success) return res.sendStatus(400)
    db.prepare("INSERT OR REPLACE INTO configuration VALUES('policy',?)").run(JSON.stringify(result.data))
    const before = policy.maintenance?.at
    policy = result.data
    adminEvent('Orbit', policy.accepting ? 'Open for new rooms' : 'New rooms on hold')
    if (policy.maintenance?.at !== before)
      adminEvent(
        'Orbit',
        policy.maintenance
          ? 'Maintenance planned · ' + new Date(policy.maintenance.at).toISOString().slice(0, 16) + ' UTC'
          : 'Maintenance cancelled',
      )
    io.emit('policy', policy, clock())
    res.json({ ok: true })
  })
  app.get('/api/admin/outcomes', (_req, res) => res.json(counts.report()))
  app.get('/api/admin/ping', (_req, res) => res.status(204).end())
  function seatedNow() {
    const seated = new Map<string, { r: RecordRoom; i: number }>()
    for (const r of rooms.values())
      r.players.forEach((p, i) => {
        if (!p || !human(p) || p.left) return
        const key = personOf(p.uid)
        if (p.online || !seated.has(key)) seated.set(key, { r, i })
      })
    return seated
  }
  app.get('/api/admin/players', async (req, res) => {
    const parsed = z
      .strictObject({
        q: z.string().trim().max(80).optional(),
        page: z.coerce.number().int().min(0).max(400).default(0),
        sort: z.enum(['last', 'matches']).default('last'),
      })
      .safeParse(req.query)
    if (!parsed.success) return res.sendStatus(400)
    const found = await archive.queue.search({ kind: 'people', at: clock(), ...parsed.data })
    if (!found || !('items' in found) || !('total' in found)) return res.sendStatus(503)
    const seated = seatedNow()
    res.json({
      ...found,
      items: found.items.map(({ person, ...p }) => {
        const seat = seated.get(person)
        return { ...p, code: seat?.r.players[seat.i]!.online ? seat.r.code : undefined }
      }),
    } satisfies PersonPage)
  })
  // A page is opened from an archive record or straight from a live seat.
  app.get('/api/admin/player', async (req, res) => {
    const parsed = z
      .union([
        z.strictObject({ id: z.coerce.number().int().positive() }),
        z.strictObject({ code: z.string().length(6), seat: z.coerce.number().int().min(0).max(3) }),
      ])
      .safeParse(req.query)
    if (!parsed.success) return res.sendStatus(400)
    let id: number
    if ('id' in parsed.data) id = parsed.data.id
    else {
      const r = rooms.get(parsed.data.code)
      const p = r?.players[parsed.data.seat]
      const row =
        r?.historyId &&
        p &&
        db
          .prepare('SELECT id FROM match_players WHERE parent=? AND person=?')
          .get(r.historyId, personOf(p.uid))
      if (!row) return res.sendStatus(404)
      id = Number(row.id)
    }
    const found = await archive.queue.search({ kind: 'person', at: clock(), player: id })
    if (found === undefined) return res.sendStatus(503)
    if (!found || !('names' in found)) return res.sendStatus(404)
    const { person, ...rest } = found
    const seat = seatedNow().get(person)
    const key = seat && subject(seat.r.players[seat.i]!.uid)
    res.json({
      ...rest,
      code: seat?.r.code,
      seat: seat?.i,
      subject: key,
      dice: !!key && profiles.list().some((d) => d.subject === key),
      ranking: ladder.about(person),
      ...guard.about(person),
    } satisfies PersonDetail)
  })
  app.get('/api/admin/inbox', (req, res) => res.json(guard.inbox(req.query.done === '1')))
  app.post('/api/admin/inbox', (req, res) => {
    const parsed = settleRequest.safeParse(req.body)
    if (!parsed.success) return res.sendStatus(400)
    const { kind, id, last } = parsed.data
    if (!guard.settle(kind, id, last)) return res.sendStatus(409)
    res.json({ ok: true })
  })
  app.get('/api/admin/bans', (_req, res) => res.json({ items: guard.bans() }))
  // A ban ends every connection of the person and gives up their seats.
  app.post('/api/admin/ban', (req, res) => {
    const parsed = banRequest.safeParse(req.body)
    if (!parsed.success) return res.sendStatus(400)
    const { player, days, reason } = parsed.data
    const row = db.prepare('SELECT person,username,name FROM match_players WHERE id=?').get(player)
    if (!row) return res.sendStatus(404)
    const person = String(row.person)
    const name = String(row.username ?? row.name)
    const notice = guard.block(person, name, days, reason)
    for (const s of io.sockets.sockets.values()) {
      if (personOf(s.data.uid) !== person) continue
      s.emit('banned', notice)
      s.disconnect(true)
    }
    for (const live of [...rooms.values()]) {
      const line = live.queue?.filter((w) => personOf(w.uid) !== person)
      if (line?.length !== live.queue?.length) live.queue = line
      const i = live.players.findIndex((p) => p && !p.left && human(p) && personOf(p.uid) === person)
      if (i < 0) continue
      const r = structuredClone(live)
      apply(r, i, { cmd: 'leave', action: randomUUID() }, clock())
      reconcile(r, clock(), retention)
      commit(r)
    }
    adminEvent('Orbit', 'Banned · ' + name + ' · ' + (days ? days + ' days' : 'permanent'))
    res.json({ ok: true })
  })
  app.post('/api/admin/unban', (req, res) => {
    const parsed = z.strictObject({ id: z.int().positive() }).safeParse(req.body)
    if (!parsed.success) return res.sendStatus(400)
    const name = guard.unblock(parsed.data.id)
    if (name === undefined) return res.sendStatus(404)
    adminEvent('Orbit', 'Ban lifted' + (name && ' · ' + name))
    res.json({ ok: true })
  })
  app.get('/api/admin/activity', (req, res) => {
    const parsed = z
      .strictObject({
        q: z.string().trim().max(80).default(''),
        kind: z.enum(['', 'admin', 'created', 'joins', 'matches', 'finished']).default(''),
        before: z.coerce.number().int().positive().default(Number.MAX_SAFE_INTEGER),
        all: z.literal('1').optional(),
      })
      .safeParse(req.query)
    if (!parsed.success) return res.sendStatus(400)
    const { q, kind, before, all } = parsed.data
    const limit = all ? 2000 : 50
    const items = db
      .prepare(
        `SELECT rowid AS id,stamp,code,activity,details FROM activity WHERE stamp>? AND rowid<?
         AND (?='' OR activity=?) AND instr(lower(code||' '||details),lower(?))>0 ORDER BY rowid DESC LIMIT ?`,
      )
      .all(clock() - week, before, kind, kind, q, limit + 1) as Activity[]
    res.json({ items: items.slice(0, limit), more: items.length > limit })
  })
  app.get('/api/admin/report', (req, res) => {
    // Each page of the panel asks only for what it shows. Without a list, everything.
    const parts = z
      .string()
      .transform((v) => v.split(',').filter(Boolean))
      .pipe(z.array(z.enum(reportParts)))
      .safeParse(req.query.parts ?? reportParts.join(','))
    if (!parts.success) return res.sendStatus(400)
    const wants = (part: ReportPart) => parts.data.includes(part)
    const totals = !wants('totals')
      ? {}
      : Object.fromEntries(
          db
            .prepare('SELECT * FROM totals')
            .all()
            .map((a) => [a.key, a.n]),
        )
    const all = [...rooms.values()]
    const role = res.locals.role
    const owner = role === 'owner'
    res.json({
      role,
      created: 0,
      joins: 0,
      teams: 0,
      matches: 0,
      finished: 0,
      custom: 0,
      awarded: 0,
      captures: 0,
      homes: 0,
      moves: 0,
      autoRolls: 0,
      blocked: 0,
      bonus: 0,
      ...totals,
      faces: Array.from({ length: 6 }, (_, i) => totals['face' + (i + 1)] ?? 0),
      policy,
      uptime: Math.floor(process.uptime()),
      health: metrics.health(),
      traffic: wants('totals') ? recentTraffic.all(day() - 29, day()) : [],
      connections: io.sockets.sockets.size,
      archivedMessages: wants('totals')
        ? db.prepare('SELECT COUNT(*) AS n FROM messages WHERE stamp>?').get(clock() - retentionChat)!.n
        : 0,
      guests: wants('totals') ? db.prepare('SELECT COUNT(*) AS n FROM guests').get()!.n : 0,
      diceDefaults: owner && wants('dice') ? profiles.list() : [],
      failedSignIns: owner ? staff.failures() : 0,
      inbox: owner ? guard.count() : 0,
      tables: {
        open: all.length,
        playing: all.filter((r) => r.game && r.game.phase !== 'finished').length,
        paused: all.filter((r) => r.paused).length,
      },
      rooms: !wants('rooms')
        ? []
        : owner
          ? all.map(adminRoom)
          : role === 'moderator'
            ? all.map((r) => ({
                ...seatedView(r, ''),
                subjects: [],
                arrivals: [],
                links: [],
                watch: '',
                expires: r.expires,
                autoAt: 0,
                discord: !!r.instance || r.cohort?.platform === 'Discord',
              }))
            : [],
      online: new Set(all.flatMap((r) => r.players.filter((p) => p?.online && human(p)).map((p) => p!.uid)))
        .size,
      history:
        !owner || !wants('activity')
          ? []
          : db
              .prepare('SELECT * FROM activity WHERE stamp>? ORDER BY rowid DESC LIMIT 200')
              .all(clock() - week),
    })
  })
  // Revisions track only interventions. Ordinary rolls don't invalidate a form,
  // but an earlier admin edit or a rematch always does.
  const matchKey = {
    code: z.string().length(6),
    match: z.uuid(),
    revision: z.int().nonnegative(),
  }
  const weights = z
    .union([
      z.array(z.int().min(0).max(100)).length(6),
      z.strictObject({ tenths: z.array(z.int().min(0).max(1000)).length(6) }).transform((w) => w.tenths),
    ])
    .refine(playableWeights)
  const defaultEdit = z.strictObject({
    subject: z.union([z.literal('global'), z.string().regex(/^[0-9a-f]{64}$/)]),
    id: z.uuid().nullable(),
    weights: weights.nullable(),
  })
  app.post('/api/admin/defaults', (req, res) => {
    const parsed = defaultEdit.safeParse(req.body)
    if (!parsed.success) return res.sendStatus(400)
    const { subject: key, id, weights: row } = parsed.data
    const person =
      key === 'global'
        ? undefined
        : [...rooms.values()].flatMap((r) => r.players).find((p) => p && subject(p.uid) === key)
    db.exec('BEGIN IMMEDIATE')
    try {
      if (!profiles.save(key, id, row, person ?? undefined)) {
        db.exec('ROLLBACK')
        return res.sendStatus(409)
      }
      adminEvent(
        'Orbit',
        'Future dice · ' +
          (key === 'global' ? 'Everyone' : key.slice(0, 8)) +
          ' · ' +
          (row ? diceSummary(row) : 'Reset'),
      )
      db.exec('COMMIT')
    } catch (error) {
      db.exec('ROLLBACK')
      throw error
    }
    res.json({ ok: true })
  })
  const control = z.discriminatedUnion('cmd', [
    z.strictObject({
      ...matchKey,
      cmd: z.literal('odds'),
      target: slot.nullable(),
      weights: weights.nullable(),
    }),
    z.strictObject({ ...matchKey, cmd: z.literal('award'), target: slot }),
    z.strictObject({ ...matchKey, cmd: z.literal('exchange'), a: slot, b: slot }),
  ])
  app.post('/api/admin/match', (req, res) => {
    const parsed = control.safeParse(req.body)
    if (!parsed.success) return res.sendStatus(400)
    const q = parsed.data
    const r = structuredClone(rooms.get(q.code))
    const g = r?.game
    if (!r || !g || g.id !== q.match || g.phase === 'finished' || (g.controls?.revision ?? 0) !== q.revision)
      return res.sendStatus(409)
    // Restoring an already standard room is a no-op, not an intervention.
    if (
      q.cmd === 'odds' &&
      q.weights === null &&
      !g.controls &&
      (q.target === null || g.order.includes(q.target)) &&
      g.order.every((c) => (q.target !== null && q.target !== c) || !profiles.resolve(r.players[c]!.uid))
    )
      return res.json({ ok: true })
    const ctl = (g.controls ??= { revision: 0, weights: seats.map(() => null), swaps: 0 })
    delete ctl.saved
    if (q.cmd === 'exchange') {
      const { a, b } = q
      if (a === b || !r.players[a]?.online || !r.players[b]?.online || g.ranks.length)
        return res.sendStatus(409)
      ;[r.players[a], r.players[b]] = [r.players[b], r.players[a]]
      ;[ctl.weights[a], ctl.weights[b]] = [ctl.weights[b], ctl.weights[a]]
      if (r.stats) {
        const stats = r.stats
        ;[stats[a], stats[b]] = [stats[b], stats[a]]
      }
      ctl.swaps++
    } else {
      if (q.target !== null && !g.order.includes(q.target)) return res.sendStatus(409)
      if (q.cmd === 'odds') {
        // Reset follows the player's effective default even after an exchange.
        // An explicit set of equal weights is a separate, temporary override.
        for (const c of g.order)
          if (q.target === null || c === q.target)
            ctl.weights[c] = q.weights === null ? profiles.resolve(r.players[c]!.uid) : uniform(q.weights)
      } else {
        g.winner = q.target
        g.ranks = g.mode === 'teams' ? [] : [q.target]
        g.phase = 'finished'
        g.ended = clock()
        g.ready = Math.max(g.ready, g.ended)
        g.die = 0
        g.deadline = 0
        delete r.adminPause
        r.autoAt = r.paused = 0
        ctl.awarded = true
      }
    }
    ctl.revision++
    // A private configuration edit is not a new turn. Preserve the public
    // version so a concurrent, valid player command is still accepted.
    if (q.cmd === 'odds') {
      db.exec('BEGIN IMMEDIATE')
      try {
        persist(r)
        db.exec('COMMIT')
      } catch (error) {
        db.exec('ROLLBACK')
        throw error
      }
      rooms.set(r.code, r)
      watch.push(r)
    } else commit(r)
    return res.json({ ok: true })
  })
  function hush(r: RecordRoom, p: Guest, muted: boolean) {
    const mark = who(r, p.uid)
    p.muted = muted
    r.hushed = [...(r.hushed ?? []).filter((x) => x !== mark), ...(muted ? [mark] : [])].slice(-64)
  }
  app.post('/api/admin/manage', (req, res) => {
    const result = z
      .strictObject({
        code: z.string().length(6),
        v: z.int(),
        cmd: z.enum([
          'enableSpectators',
          'disableSpectators',
          'quietAudience',
          'allowAudience',
          'dismiss',
          'close',
          'start',
          'pause',
          'resume',
          'resetClock',
          'muteAll',
          'unmuteAll',
          'remove',
          'swap',
          'host',
          'mode',
          'revoke',
          'lock',
          'mute',
          'clear',
          'rules',
          'shuffle',
        ]),
        match: z.uuid().optional(),
        watcher: schema.shape.watcher,
        muted: z.boolean().optional(),
        swaps: z.int().nonnegative().optional(),
        rules: schema.shape.rules,
        a: slot,
        b: slot,
      })
      .safeParse(req.body)
    if (!result.success) return res.sendStatus(400)
    const { code, cmd, a, b, v } = result.data,
      r = structuredClone(rooms.get(code))
    if (!r) return res.sendStatus(409)
    // Moves do not change seat ownership. Bind live chat moderation to this match
    // and expected mute state, so a concurrent roll needn't block moderation.
    const liveChat =
      r.game &&
      result.data.match === r.game.id &&
      (result.data.swaps ?? 0) === (r.game.controls?.swaps ?? 0) &&
      (cmd === 'clear' ||
        cmd === 'quietAudience' ||
        cmd === 'allowAudience' ||
        cmd === 'dismiss' ||
        (cmd === 'mute' && result.data.muted === !!r.players[a]?.muted))
    if (result.data.match && result.data.match !== r.game?.id) return res.sendStatus(409)
    if (r.v !== v && !liveChat) return res.sendStatus(409)
    if (cmd === 'dismiss') {
      const live = rooms.get(code)!
      const target = audience.people(live).find((p) => p.id === result.data.watcher)
      if (!target || !audience.dismiss(live, target.id)) return res.sendStatus(409)
      upsert.run(code, snapshot(live))
      adminEvent(code, 'dismiss spectator')
      return res.json({ ok: true })
    }
    const targetName = r.players[a] ? archivedName(r.players[a]!) : undefined
    if (cmd === 'enableSpectators' || cmd === 'disableSpectators') {
      if (r.locked) return res.sendStatus(409)
      r.noSpectators = cmd === 'disableSpectators'
      r.viewingLocked = r.noSpectators
      commit(r)
    } else if (cmd === 'quietAudience' || cmd === 'allowAudience') {
      r.quietAudience = cmd === 'quietAudience'
      r.quietLocked = r.quietAudience
      commit(r)
    } else if (cmd === 'start') {
      const host = r.players.findIndex((p) => p?.online && p.host)
      const n = active(r).length
      if (
        r.game ||
        host < 0 ||
        n < 2 ||
        n !== r.players.filter(Boolean).length ||
        (r.mode === 'teams' && n !== 4)
      )
        return res.sendStatus(409)
      const now = clock()
      apply(r, host, { cmd: 'start', v, action: randomUUID() }, now)
      reconcile(r, now, retention)
      commit(r)
    } else if (cmd === 'pause' || cmd === 'resume' || cmd === 'resetClock') {
      const g = r.game,
        now = clock()
      if (!g || g.phase === 'finished' || result.data.match !== g.id || r.expires) return res.sendStatus(409)
      if (cmd === 'resume') {
        if (!r.adminPause || r.paused <= now) return res.sendStatus(409)
        g.deadline = Math.max(g.ready, now) + r.leftMs
        delete r.adminPause
        r.paused = 0
      } else {
        if (r.paused || now >= g.deadline || (r.autoAt && r.autoAt <= now)) return res.sendStatus(409)
        if (cmd === 'pause') {
          r.adminPause = true
          r.paused = now + 60000
          r.leftMs = g.deadline - Math.max(now, g.ready)
          g.deadline = Math.max(g.ready, r.paused) + r.leftMs
        } else {
          if (!r.players[g.turn]?.online || now < g.ready) return res.sendStatus(409)
          g.deadline = now + g.rules.seconds * 1000
        }
      }
      reconcile(r, now, retention)
      commit(r)
    } else if (cmd === 'muteAll' || cmd === 'unmuteAll') {
      for (const p of r.players) if (p && human(p)) hush(r, p, cmd === 'muteAll')
      if (cmd === 'unmuteAll') delete r.hushed
      commit(r)
    } else if (cmd === 'close') {
      io.to(code).emit('gone', code, 'closed')
      io.in(code).socketsLeave(code)
      remove(code)
    } else if (cmd === 'clear') {
      erased.clear(r.channel)
      io.to(code).emit('clearChat', code)
      watch.push(r, { kind: 'clear' })
    } else if (cmd === 'mute') {
      const p = r.players[a]
      if (!p || !human(p)) return res.sendStatus(409)
      hush(r, p, !p.muted)
      commit(r)
    } else {
      if (r.game) return res.sendStatus(409)
      if (cmd === 'lock') r.locked = !r.locked
      else if (cmd === 'rules') {
        if (!result.data.rules) return res.sendStatus(400)
        r.rules = result.data.rules
      } else if (cmd === 'shuffle') {
        if (r.mode !== 'teams' || active(r).length !== 4) return res.sendStatus(409)
        const j = randomInt(2) * 2 + 1
        ;[r.players[2], r.players[j]] = [r.players[j], r.players[2]]
      } else if (cmd === 'mode') r.mode = r.mode === 'teams' ? 'classic' : 'teams'
      else if (cmd === 'swap') [r.players[a], r.players[b]] = [r.players[b], r.players[a]]
      else {
        const p = r.players[a]
        if (!p) return res.sendStatus(409)
        if (cmd === 'host') {
          if (!p.online || !human(p)) return res.sendStatus(409)
          r.players.forEach((o) => {
            if (o) o.host = o === p
          })
        } else {
          r.players[a] = null
          for (const id of io.sockets.adapter.rooms.get(code) ?? []) {
            const s = io.sockets.sockets.get(id)
            if (s?.data.uid === p.uid) s.emit('gone', code, 'removed')
          }
          if (cmd === 'revoke') {
            db.prepare('DELETE FROM guests WHERE uid=?').run(p.uid)
            profiles.forget(p.uid)
            discord.revoke(p.uid)
            for (const sock of io.sockets.sockets.values()) if (sock.data.uid === p.uid) sock.disconnect(true)
          }
        }
      }
      reconcile(r, clock(), retention)
      commit(r)
    }
    adminEvent(
      code,
      cmd + (['mute', 'remove', 'revoke', 'host', 'swap'].includes(cmd) ? ' · ' + (targetName || a) : ''),
    )
    res.json({ ok: true })
  })
  function cheer(r: RecordRoom, from: Cheer['from'], emoji: number, now: number, name?: string) {
    watch.push(r, { kind: 'cheer', from, emoji, name, at: now })
    audience.cheer(r.code, { from, emoji, name, at: now + 150 })
  }
  // The viewer names the exact room it is showing. A reused code never receives
  // words meant for an earlier table.
  const staffTarget = { code: z.string().length(6), room: z.string().length(64) }
  function staffRoom(q: { code: string; room: string }) {
    const r = rooms.get(q.code)
    return r && hash('watch/' + r.channel) === q.room ? r : undefined
  }
  app.post('/api/admin/say', (req, res) => {
    const parsed = z
      .strictObject({ ...staffTarget, action: z.uuid(), body: schema.shape.body.unwrap() })
      .safeParse(req.body)
    if (!parsed.success) return res.sendStatus(400)
    const { body, action } = parsed.data
    const r = staffRoom(parsed.data)
    if (!r) return res.sendStatus(409)
    if (!allow('say' + res.locals.session, 8, 10000)) return res.sendStatus(429)
    const now = clock()
    const key = hash(r.channel + 'staff' + action)
    if (erased.blocked(key)) return res.json({ ok: true })
    const inserted = chat.run(
      r.channel,
      now,
      key,
      staffName,
      0,
      body,
      staffSender,
      r.code,
      r.historyId ?? null,
    )
    // A retry after a lost reply must not post the same words twice.
    if (inserted.changes) {
      const id = Number(inserted.lastInsertRowid)
      const message = { id, stamp: now, name: staffName, avatar: 0, body, staff: true as const }
      watch.push(r, { kind: 'message', message: { ...message, code: r.code } })
      for (const socket of io.sockets.adapter.rooms.get(r.code) || []) {
        const peer = io.sockets.sockets.get(socket)
        if (peer && locate(r, peer.data.uid) >= 0)
          peer.emit('message', { code: r.code, message: { ...message, mine: false } })
      }
      adminEvent(r.code, 'Staff message · #' + id)
    }
    res.json({ ok: true })
  })
  app.post('/api/admin/cheer', (req, res) => {
    const parsed = z.strictObject({ ...staffTarget, emoji: schema.shape.emoji.unwrap() }).safeParse(req.body)
    if (!parsed.success) return res.sendStatus(400)
    const r = staffRoom(parsed.data)
    if (!r?.game) return res.sendStatus(409)
    if (!allow('staff-cheer' + res.locals.session, 3, 4000)) return res.sendStatus(429)
    cheer(r, 'staff', parsed.data.emoji, clock())
    res.json({ ok: true })
  })
  const upsert = db.prepare(
    'INSERT INTO rooms VALUES(?,?) ON CONFLICT(code) DO UPDATE SET body=excluded.body',
  )
  const receipt = db.prepare('INSERT INTO receipts VALUES(?,?,?)')
  const seen = db.prepare('SELECT code FROM receipts WHERE uid=? AND action=?')
  function remove(code: string, record = rooms.get(code)) {
    db.exec('BEGIN IMMEDIATE')
    try {
      archive.finish(record?.historyId, record?.expires)
      db.prepare('DELETE FROM rooms WHERE code=?').run(code)
      db.exec('COMMIT')
    } catch (e) {
      db.exec('ROLLBACK')
      throw e
    }
    clearTimeout(timers.get(code))
    timers.delete(code)
    const instance = rooms.get(code)?.instance
    if (instance) instances.delete(instance)
    counts.closed(record)
    audience.close(code)
    watch.end(rooms.get(code))
    rooms.delete(code)
  }
  function schedule(r: RecordRoom) {
    const g = r.game
    const due = Math.min(
      r.expires || Infinity,
      r.autoAt || Infinity,
      ...r.players.map((p) => p?.until || Infinity),
      (!r.expires && r.voteBy) || Infinity,
      !r.expires && g?.deadline ? r.paused || g.deadline : Infinity,
    )
    clearTimeout(timers.get(r.code))
    timers.delete(r.code)
    if (!Number.isFinite(due)) return
    const timer = setTimeout(
      () => {
        // A command can supersede a queued timer. An early wake must not
        // publish a phantom version and invalidate a player's legal move.
        if (timers.get(r.code) !== timer) return
        if (clock() < due) return schedule(r)
        tick(r.code)
      },
      Math.max(1, due - clock()),
    )
    timers.set(r.code, timer)
  }
  // No awaits between lookup, validation and commit. Publish only after durable commit.
  function persist(r: RecordRoom, restart = false) {
    if (!restart) {
      record(r, rooms.get(r.code))
      counts.record(r, rooms.get(r.code))
    }
    archive.save(r, publicGame(r.game), rooms.get(r.code), restart)
    const previous = rooms.get(r.code)?.game
    const g = r.game
    if (
      !restart &&
      r.historyId &&
      g?.phase === 'finished' &&
      previous?.id === g.id &&
      previous.phase !== 'finished' &&
      !g.controls?.awarded &&
      !r.partialStats &&
      !r.cohort?.qa &&
      ladder.config().enabled &&
      g.order.every((c) => r.players[c] && r.players[c]!.bot === undefined)
    ) {
      score(r.historyId, g)
      ladder.sign(r.historyId, (seat) => {
        const { uid, name, avatar, portrait } = r.players[seat]!
        return { name: discord.display(uid) ?? name, avatar, portrait }
      })
      refreshLadder()
    }
    upsert.run(r.code, snapshot(r))
  }
  function commit(
    r: RecordRoom,
    uid?: string,
    action?: string,
    restart = false,
    transfer?: { previous: RecordRoom; detach: () => void },
  ) {
    r.v++
    db.exec('BEGIN IMMEDIATE')
    try {
      if (transfer) {
        const previous = transfer.previous
        previous.v++
        persist(previous)
      }
      persist(r, restart)
      if (uid && action) receipt.run(uid, action, r.code)
      db.exec('COMMIT')
    } catch (e) {
      db.exec('ROLLBACK')
      throw e
    }
    if (transfer) {
      transfer.detach()
      publish(transfer.previous)
    }
    publish(r)
  }
  // A lobby, or a finished match everyone left, has a seat for the line right now.
  function seatNow(live: RecordRoom, now: number) {
    if (live.game && !(live.game.phase === 'finished' && !present(live, now).length)) return
    const r = structuredClone(live)
    const taken = () => r.players.filter(Boolean).map((p) => p!.uid)
    const before = taken()
    reconcile(r, now, retention)
    if (taken().some((uid) => !before.includes(uid))) {
      commit(r)
      return r.code
    }
  }
  function publish(r: RecordRoom) {
    if (r.instance) instances.set(r.instance, r.code)
    const old = rooms.get(r.code)?.game
    // Seats are only given up without a word when the table went on after a match.
    const wentOn = old?.phase === 'finished' && old.id !== r.game?.id
    rooms.set(r.code, r)
    schedule(r)
    const seated = audience.seat(r)
    audience.publish(r)
    watch.push(r)
    for (const id of io.sockets.adapter.rooms.get(r.code) || []) {
      const s = io.sockets.sockets.get(id)
      if (!s) continue
      if (locate(r, s.data.uid) < 0) {
        s.leave(r.code)
        s.emit('gone', r.code, wentOn ? 'freed' : undefined)
      } else {
        const identity: ReturnType<typeof discord.lookup> = s.data.activity
        const id = r.historyId
        if (identity && id && s.data.loggedRound !== id) {
          s.data.loggedRound = id
          const update = () => archive.identify(id, identity.uid, identity.seat)
          try {
            update()
          } catch {
            console.error('Player archive unavailable')
          }
          if (identity.resolved && identity.seat.serverStatus === 'pending')
            void identity.resolved.then(update).catch(() => console.error('Server name unavailable'))
        }
        s.emit('state', {
          state: seatedView(r, s.data.uid, s.data.activity?.instance),
          time: clock(),
        })
      }
    }
    // After the new seats, so a new player still learns who watches.
    if (seated) audience.notify(r.code)
    if (!r.players.some((p) => human(p) && !p!.left) && (!r.game || r.game.phase === 'finished'))
      remove(r.code)
  }
  function tick(code: string, now = clock()) {
    try {
      const r = structuredClone(rooms.get(code))
      if (!r) return
      if (r.expires && now >= r.expires) return remove(code)
      reconcile(r, now, retention)
      const g = r.game
      const bot = !!r.autoAt && now >= r.autoAt
      if (g && g.deadline && !r.expires && !r.paused && (bot || now >= g.deadline)) {
        r.autoAt = 0
        // A computer plays its own turn. For a person who is away, the move is marked as automatic.
        const level = r.players[g.turn]?.bot
        const auto = level === undefined
        if (g.phase === 'roll') roll(g, g.turn, draw(g), now, auto)
        else move(g, g.turn, auto ? choose(g) : best(g, level), now, auto)
        reconcile(r, now, retention)
      }
      commit(r)
    } catch (e) {
      guard.fault('Room timer', e)
      // Timers run outside any request. A failure must never stop the process or freeze the room:
      // keep the last committed state and try again shortly.
      console.error('Room timer failed')
      if (rooms.has(code)) {
        clearTimeout(timers.get(code))
        timers.set(
          code,
          setTimeout(() => tick(code), 1000),
        )
      }
    }
  }
  for (const row of db.prepare('SELECT body FROM rooms').all()) {
    const r: RecordRoom = JSON.parse(String(row.body)),
      now = clock()
    if (r.expires && r.expires <= now) {
      remove(r.code, r)
      continue
    }
    r.channel ??= randomUUID()
    r.rules.quick ??= false
    r.rules.pairs ??= false
    r.rules.ranked ??= defaults.ranked
    if (r.game) {
      r.game.ranks ??= []
      if (r.game.phase === 'finished') r.game.deadline = 0
      if (
        r.game.controls &&
        r.game.phase !== 'finished' &&
        r.game.controls.weights.some((w) => w && !playableWeights(w))
      ) {
        delete r.game.controls
        adminEvent(r.code, 'Restored playable dice')
      }
      r.game.rules.pairs ??= false
      r.game.rules.ranked ??= r.rules.ranked
      r.game.opening ??= [3, 3, 3, 3]
      r.game.rules.quick ??= false
    }
    r.players.forEach((p) => {
      if (p?.online && human(p)) {
        p.online = false
        p.pauseUsed = false
        p.until = now + grace
      }
    })
    if (!r.expires && r.game && r.game.phase !== 'finished' && !r.paused)
      r.game.deadline = Math.max(r.game.deadline, now + 15000)
    reconcile(r, now, retention)
    commit(r, undefined, undefined, true)
  }
  guard.sweep(0, false)
  io.on('connection', (s) => {
    metrics.connect(s)
    s.emit('policy', policy, clock())
    const { uid, ip } = s.data
    const anotherTab = (code: string) =>
      Array.from(io.sockets.adapter.rooms.get(code) || []).some(
        (id) => id !== s.id && io.sockets.sockets.get(id)?.data.uid === uid,
      )
    const identity: ReturnType<typeof discord.lookup> = s.data.activity
    const landing = s.handshake.auth?.landing
    const source = webSource(landing)
    if (identity) {
      const expiry = setTimeout(
        () => {
          s.emit('discord-expired')
          s.disconnect(true)
        },
        Math.max(1, identity.expires - clock()),
      )
      s.once('disconnect', () => clearTimeout(expiry))
      try {
        ladder.greet(uid, identity.display, identity.portrait)
      } catch (e) {
        guard.fault('Leaderboard name', e)
      }
    }
    s.on('invitation', (code: unknown) => {
      if (typeof code !== 'string' || !s.rooms.has(code) || !allow('invitation' + uid, 10)) return
      const r = rooms.get(code)
      if (!r?.cohort || r.cohort.invite || locate(r, uid) < 0 || r.game) return
      const copy = structuredClone(r)
      copy.cohort!.invite = true
      db.exec('BEGIN IMMEDIATE')
      try {
        counts.invite(copy.cohort!)
        upsert.run(code, snapshot(copy))
        db.exec('COMMIT')
        r.cohort.invite = true
      } catch {
        db.exec('ROLLBACK')
      }
    })
    // Private to the signed-in Discord user. A new client or instance need not have
    // the old tab's seat hint. Never publish other rooms in a shared room snapshot.
    s.on('activityMatches', (ack: (list: ResumeMatch[]) => void) => {
      if (typeof ack !== 'function') return
      if (!identity || identity.expires <= clock() || !allow('activity-list:' + uid, 12, 10000))
        return ack([])
      ack(
        resumable(uid)
          // Return to Activity already reclaims the native table on the exit screen.
          .filter(
            (m) =>
              m.phase === 'playing' &&
              !s.rooms.has(m.code) &&
              (s.rooms.size > 1 || m.code !== instances.get(identity.instance)),
          )
          .map((m) => ({ ...m, resumeId: rooms.get(m.code)!.game!.id })),
      )
    })
    s.on('standings', (division: unknown, ack: (v: unknown) => void) => {
      if (typeof ack !== 'function') return
      if (
        !allow('ladder' + uid, 12, 10000) ||
        !allow('rank-ip' + ip, 600) ||
        (identity ? identity.expires <= clock() : !getGuest.get(uid, clock()))
      )
        return ack(null)
      try {
        ack(ladder.list(uid, division))
        ladder.capture(uid, identity?.portrait)
      } catch {
        ack(null)
      }
    })
    // The player's own switch. Without a choice this only reads it.
    s.on('nameplate', (data: unknown, ack: (v: unknown) => void) => {
      if (typeof ack !== 'function') return
      const q = plateSchema.safeParse(data)
      if (
        !q.success ||
        !allow('plate' + uid, 12) ||
        (identity ? identity.expires <= clock() : !getGuest.get(uid, clock()))
      )
        return ack(null)
      try {
        const { show, name, avatar } = q.data
        if (show !== undefined) {
          ladder.choose(uid, show, identity ? { name: identity.display } : { name, avatar })
          if (show) ladder.capture(uid, identity?.portrait)
        }
        ack({ shown: ladder.shown(uid) })
      } catch {
        ack(null)
      }
    })
    s.on('command', (data: unknown, ack: (r: Reply) => void) => {
      if (typeof ack !== 'function') return
      let code = ''
      const entering =
        typeof data === 'object' &&
        !!data &&
        'cmd' in data &&
        ['create', 'join', 'sync', 'activity'].includes(String(data.cmd))
      const reply = (error?: string) => {
        const r = rooms.get(code)
        const state = r && locate(r, uid) >= 0 ? seatedView(r, uid, identity?.instance) : undefined
        if (state && entering)
          Object.assign(state, { audience: audience.people(r!), fans: audience.fans(r!) })
        ack({ time: clock(), error, state })
      }
      if (!allow('cmd' + uid, 30, 5000) || !allow('ip' + ip, 1200)) return reply('slow')
      if (identity ? identity.expires <= clock() : !getGuest.get(uid, clock())) {
        if (identity) s.emit('discord-expired')
        s.disconnect(true)
        return
      }
      const valid = schema.safeParse(data)
      if (!valid.success) return reply('invalid')
      const q = valid.data,
        now = clock()
      try {
        if (q.resumeId && (q.cmd !== 'activity' || !q.code || q.activitySeat)) return reply('invalid')
        if (q.newTable && (q.cmd !== 'activity' || q.code || q.fromCode || q.activitySeat))
          return reply('invalid')
        if (q.cmd === 'unwatch') {
          if (q.code === s.data.spectating) audience.leave(s)
          return reply()
        }
        if (q.cmd === 'spectate') {
          if (!allow('watch:' + uid, 30) || !allow('search' + ip, 180)) return reply('slow')
          let target = q.code || (identity ? instances.get(identity.instance) : undefined)
          if (identity && q.activitySeat && !q.code) {
            target = undefined
            for (const r of rooms.values())
              if (activitySeat(r, uid, identity.instance) === q.activitySeat) {
                target = r.code
                break
              }
          }
          const r = target ? rooms.get(target) : undefined
          if (!r || (r.expires && r.expires <= now)) return reply(allow('bad' + ip, 30) ? 'expired' : 'slow')
          const err = audience.allowed(r, s)
          if (err) return reply(err)
          if (locate(r, uid) >= 0) return reply('playing')
          // Switching from a Discord lobby is explicit. Never surrender a
          // live seat, or detach on a failed or out-of-order request.
          if (!s.data.spectating && s.rooms.size > 1) {
            const previous = q.fromCode && identity && rooms.get(q.fromCode)
            if (!previous || !s.rooms.has(previous.code) || s.rooms.size !== 2 || locate(previous, uid) < 0)
              return reply('seat')
            if (previous.game) return reply('started')
            const source = structuredClone(previous)
            if (!anotherTab(source.code)) {
              source.players[locate(source, uid)] = null
              reconcile(source, now, retention)
              s.leave(source.code)
              try {
                commit(source)
              } catch (error) {
                s.join(source.code)
                throw error
              }
            } else s.leave(source.code)
          }
          const state = audience.enter(s, r, {
            uid,
            name: identity?.name ?? q.name ?? 'Guest',
            avatar: identity ? parseInt(uid.slice(0, 2), 16) % 8 : (q.avatar ?? 0),
            portrait: identity?.portrait,
          })
          if (identity) state.activitySeat = activitySeat(r, uid, identity.instance)
          ack({ time: clock(), state })
          // Somebody in line came back after a seat became free.
          if (r.queue?.some((w) => w.uid === uid)) seatNow(r, now)
          return
        }
        // Spectators can cheer. Their share of the room is capped so a full
        // audience cannot drown out the players.
        if (q.cmd === 'react' && s.data.spectating && q.code === s.data.spectating) {
          const r = rooms.get(s.data.spectating)
          if (!r?.game || q.emoji === undefined) return reply('invalid')
          if (r.quietAudience) return reply('quiet')
          if (!allow('emoji' + uid, 3, 4000)) return reply('slow')
          if (!allow('cheer' + r.channel, 8, 4000)) return reply('crowd')
          cheer(r, 'audience', q.emoji, now, s.data.visitor.name)
          return reply()
        }
        // Which player's side a spectator watches from. The players only learn how many do.
        if (q.cmd === 'support' && s.data.spectating && q.code === s.data.spectating) {
          if (!allow('support' + uid, 40)) return reply('slow')
          const live = rooms.get(s.data.spectating)
          return reply(live && audience.support(s, live, q.id, q.a) ? undefined : 'stale')
        }
        // Ask for a seat in the next match, or give the place up. The match being
        // watched keeps its version, so nobody's move is refused because of this.
        if (q.cmd === 'queue' && s.data.spectating && q.code === s.data.spectating) {
          if (!allow('queue' + uid, 12)) return reply('slow')
          const live = rooms.get(s.data.spectating)
          if (!live) return reply('expired')
          const others = (live.queue ?? []).filter((w) => w.uid !== uid)
          if (q.open === false) {
            live.queue = others
            audience.notify(live.code)
            return reply()
          }
          if (!live.queue?.some((w) => w.uid === uid)) {
            live.queue = [
              ...others,
              {
                ...s.data.visitor,
                arrival: {
                  ...(identity ? { source: 'Discord' as const, method: 'activity' as const } : source),
                  joinedAt: now,
                  entry: 'join' as const,
                },
              },
            ]
            audience.notify(live.code)
          }
          code = seatNow(live, now) ?? code
          return reply()
        }
        // Players and spectators may report anybody seated here, also somebody who just left.
        if (q.cmd === 'report') {
          const r = q.code && (s.rooms.has(q.code) || s.data.spectating === q.code) && rooms.get(q.code)
          const target = r && r.players.find((p) => p && human(p) && who(r, p.uid) === q.who)
          if (!r || !target || !q.reason || target.uid === uid) return reply('invalid')
          if (!allow('report' + uid, 5, 600000) || !allow('reports' + ip, 30, 600000)) return reply('slow')
          const person = personOf(target.uid)
          const row = db
            .prepare('SELECT username,name FROM match_players WHERE parent=? AND person=?')
            .get(r.historyId ?? 0, person)
          guard.report(
            personOf(uid),
            {
              person,
              name: String(row?.username ?? row?.name ?? archivedName(target)),
              avatar: target.avatar,
              room: r.code,
              round: r.historyId ?? 0,
            },
            q.reason,
          )
          return ack({ time: now })
        }
        if (s.data.spectating) return reply('observer')
        let previous: RecordRoom | undefined
        let abandoned: RecordRoom | undefined
        let bindInstance = true
        const old = seen.get(uid, q.action)
        const creation = q.newTable && identity ? hash(identity.instance + '/' + q.action) : undefined
        if ((q.fromCode || q.activitySeat) && q.cmd !== 'activity') return reply('invalid')
        if (q.cmd === 'activity') {
          if (!identity) return reply('session')
          if (!allow('activity:' + uid, 24)) return reply('slow')
          // A stale recovery button must never join a replacement lobby or
          // remove the user from their current lobby on failure.
          if (q.resumeId) {
            const target = rooms.get(q.code!)
            if (
              !target?.game ||
              target.game.id !== q.resumeId ||
              target.game.phase === 'finished' ||
              (target.expires && target.expires <= now) ||
              !target.players.some((p) => p?.uid === uid)
            )
              return reply('expired')
          }
          // Resolve and claim a seat synchronously in the same turn as commit.
          // An explicit browser invite is personal and never remaps the Activity.
          let mapped = rooms.get(instances.get(identity.instance) || '')
          if (mapped?.expires && mapped.expires <= now) {
            remove(mapped.code)
            mapped = undefined
          }
          // An occupied Activity remains the destination for native invitations.
          // A second table uses personal seat recovery and code/link invitations.
          if (q.newTable) {
            if (old) {
              const created = rooms.get(String(old.code))
              if (!created) return reply('expired')
              if (created.activityCreation !== creation || locate(created, uid) < 0) return reply('seat')
              q.code = created.code
            } else if (mapped) {
              // A temporary disconnect must never redirect a friend's invite.
              // Only move the native entry point when everyone explicitly left.
              if (mapped.players.some((p) => human(p) && !p!.left)) bindInstance = false
              else abandoned = { ...mapped, instance: undefined }
            }
            mapped = undefined
          }
          if (q.activitySeat && !q.code && !q.fromCode && s.rooms.size === 1) {
            for (const room of rooms.values()) {
              if (room.expires && room.expires <= now) continue
              const seat = room.players[locate(room, uid)]
              if (!seat || (!room.game && !seat.online && seat.until <= now)) continue
              if (activitySeat(room, uid, identity.instance) === q.activitySeat) {
                q.code = room.code
                break
              }
            }
          }
          const seated = Array.from(s.rooms).find((room) => room !== s.id)
          if (seated && seated !== (q.code || mapped?.code)) {
            if (!q.code || q.fromCode !== seated) return reply('seat')
            previous = rooms.get(seated)
            if (!previous || locate(previous, uid) < 0) return reply('seat')
            if (previous.game) return reply('started')
          }
          q.code = q.code || mapped?.code
          q.cmd = q.code ? 'join' : 'create'
          q.name = identity.name
          q.avatar = parseInt(uid.slice(0, 2), 16) % 8
        } else if (
          identity &&
          (['create', 'join', 'profile'].includes(q.cmd) || !q.code || !s.rooms.has(q.code))
        )
          return reply('seat')
        if (['join', 'sync'].includes(q.cmd) && !allow('search' + ip, 180)) return reply('slow')
        code = String(old?.code || q.code || '')
        if (old) {
          const cached = rooms.get(code)
          if (
            identity &&
            (previous ||
              (q.code && q.code !== code) ||
              (cached?.instance !== identity.instance && q.code !== code))
          ) {
            code = ''
            return reply('seat')
          }
          if (!cached) return reply('expired')
          if (cached.expires && cached.expires <= now) {
            remove(code)
            return reply('expired')
          }
          const original = cached.players[locate(cached, uid)]
          if (!cached.game && original && !original.online && original.until <= now) return reply('seat')
          if (original && !s.rooms.has(code)) {
            const restored = structuredClone(cached),
              seat = restored.players[locate(restored, uid)]!
            s.join(code)
            if (!seat.online) {
              seat.online = true
              seat.until = 0
              seat.since = restored.v + 1
              reconcile(restored, now, retention)
              commit(restored)
            }
          }
          return reply()
        }
        if (q.cmd === 'create') {
          if (!roomsOpen(policy, now)) return reply('maintenance')
          if (
            !allow('new' + ip, 40) ||
            Array.from(rooms.values()).filter((r) => locate(r, uid) >= 0).length >= 8
          )
            return reply('slow')
          do {
            code = Array.from({ length: 6 }, () => alphabet[randomInt(alphabet.length)]).join('')
          } while (rooms.has(code))
        }
        const fresh = q.cmd === 'create'
        const r: RecordRoom | undefined = fresh
          ? {
              code,
              instance: bindInstance ? identity?.instance : undefined,
              activityCreation: creation,
              cohort: cohort(day(), !!identity, s.handshake.auth?.context),
              channel: randomUUID(),
              v: 0,
              mode: 'classic',
              rules: { ...defaults, ...policy.rules },
              players: [null, null, null, null],
              game: null,
              expires: 0,
              leftMs: 0,
              paused: 0,
              held: '',
            }
          : structuredClone(rooms.get(code))
        if (!r) return reply(allow('bad' + ip, 30) ? 'expired' : 'slow')
        if (r.expires && r.expires <= now) {
          remove(code)
          return reply('expired')
        }
        let i = locate(r, uid)
        if (i < 0 && r.removed?.includes(audience.badge(r, uid))) {
          code = ''
          return reply('removed')
        }
        if (i >= 0 && !r.game && !r.players[i]?.online && r.players[i]!.until <= now) {
          reconcile(r, now, retention)
          commit(r)
          return reply('seat')
        }
        if (fresh || q.cmd === 'join' || q.cmd === 'sync') {
          if (i < 0 && r.game && r.game.phase !== 'finished') {
            i = r.players.findIndex((p) => p?.uid === uid)
            if (i >= 0) r.players[i]!.left = false
          }
          if (i < 0) {
            if (q.cmd === 'sync') return reply('seat')
            if (!allow('join' + ip, 100) || !allow('join' + uid, 16)) return reply('slow')
            if (!q.name) return reply('name')
            if (r.locked) return reply('locked')
            if (r.game) return reply('started')
            const side = r.mode === 'teams' ? q.a : undefined
            i = openSeat(r, side)
            if (i < 0) return reply(side === undefined ? 'full' : 'teamFull')
            r.players[i] = {
              arrival: {
                ...(identity ? { source: 'Discord' as const, method: 'activity' as const } : source),
                joinedAt: now,
                entry:
                  identity && r.instance === identity.instance
                    ? 'activity'
                    : fresh
                      ? 'create'
                      : !identity && landing?.invite === true
                        ? 'invite'
                        : 'join',
              },
              name: q.name,
              portrait: identity?.portrait,
              avatar: q.avatar ?? 0,
              uid,
              host: fresh,
              vote: false,
              online: false,
              left: false,
              since: now,
              until: 0,
            }
            if (r.hushed?.includes(who(r, uid))) r.players[i]!.muted = true
          }
          const p = r.players[i]!
          const updated = identity && (p.name !== identity.name || p.portrait !== identity.portrait)
          if (identity) {
            p.name = identity.name
            p.portrait = identity.portrait
          }
          if (!previous && !abandoned) s.join(code)
          if (p.online && !previous) {
            if (updated) commit(r)
            return reply()
          }
          if (!p.online) {
            p.online = true
            p.until = 0
            p.since = r.v + 1
          }
        } else {
          if (i < 0 || !s.rooms.has(code)) return reply('seat')
          if (q.cmd === 'history') {
            if (!allow('hist' + uid, 15, 10000)) return reply('slow')
            const members = new Map(
              r.players.flatMap((p) => (p?.portrait ? [[hash(r.channel + p.uid), p] as const] : [])),
            )
            return ack({
              time: now,
              messages: history
                .all(
                  hash(r.channel + uid),
                  r.channel,
                  now - retentionChat,
                  q.before || Number.MAX_SAFE_INTEGER,
                )
                .map(({ sender, ...m }) => {
                  const member = members.get(String(sender))
                  return {
                    ...m,
                    mine: !!m.mine,
                    staff: sender === staffSender || undefined,
                    who: sender && sender !== staffSender ? whoSent(String(sender)) : undefined,
                    name: member?.name ?? m.name,
                    photo: member?.portrait ? discord.photo(member.portrait) : undefined,
                  }
                })
                .reverse() as unknown as Reply['messages'],
            })
          }
          if (q.cmd === 'dismiss') {
            if (!r.players[i]!.host) return reply('host')
            if (!q.watcher) return reply('invalid')
            // Like a chat message, this never changes the version of the match.
            const live = rooms.get(code)!
            if (audience.dismiss(live, q.watcher)) upsert.run(code, snapshot(live))
            return reply()
          }
          if (r.players[i]?.muted && (q.cmd === 'chat' || q.cmd === 'react')) return reply('muted')
          if (q.cmd === 'chat') {
            if (!q.body) return reply('invalid')
            if (!allow('chat' + uid, 7, 6000)) return reply('slow')
            const { avatar, name, portrait } = r.players[i]!,
              body = q.body
            const key = hash(r.channel + uid + q.action)
            if (erased.blocked(key)) return ack({ time: now })
            const inserted = chat.run(
              r.channel,
              now,
              key,
              archivedName(r.players[i]!),
              avatar,
              body,
              hash(r.channel + uid),
              code,
              r.historyId ?? null,
            )
            if (inserted.changes) {
              watch.push(r, {
                kind: 'message',
                message: {
                  code,
                  id: Number(inserted.lastInsertRowid),
                  stamp: now,
                  name,
                  avatar,
                  body,
                  seat: i,
                },
              })
              for (const id of io.sockets.adapter.rooms.get(code) || []) {
                const peer = io.sockets.sockets.get(id)
                if (!peer || locate(r, peer.data.uid) < 0) continue
                peer.emit('message', {
                  code,
                  message: {
                    id: Number(inserted.lastInsertRowid),
                    stamp: now,
                    name,
                    photo: portrait ? discord.photo(portrait) : undefined,
                    avatar,
                    body,
                    seat: i,
                    who: who(r, uid),
                    mine: peer.data.uid === uid,
                  },
                })
              }
            }
            return ack({ time: now })
          }
          if (q.cmd === 'react') {
            if (q.emoji === undefined || !allow('emoji' + uid, 3, 4000)) return reply('slow')
            watch.push(r, { kind: 'reaction', i, emoji: q.emoji, at: now })
            audience.react(code, i, q.emoji, now + 150)
            io.to(code).emit('reaction', { code, i, emoji: q.emoji, at: now + 150 })
            return reply()
          }
          // The poll phase can deliver the player's input before a due timer.
          // Resolve the timeout synchronously so even the rejection carries
          // the new board. The commit replaces the timer for this decision.
          if (
            (q.cmd === 'roll' || q.cmd === 'move') &&
            r.game?.deadline &&
            !r.expires &&
            !r.paused &&
            q.id === r.game.id &&
            q.v === r.v &&
            now >= r.game.deadline
          ) {
            tick(code, now)
            return reply('turn')
          }
          apply(r, i, q, now)
        }
        reconcile(r, now, retention)
        if (abandoned) {
          // Change both persisted rooms atomically. The old match stays
          // resumable by code until its normal expiry.
          commit(r, uid, q.action, false, {
            previous: abandoned,
            detach: () => {
              instances.delete(identity!.instance)
              s.join(code)
            },
          })
        } else if (previous) {
          // Only surrender the old seat after all destination checks succeed.
          // A second window still in the old lobby keeps its own subscription.
          const source = structuredClone(previous)
          if (!anotherTab(source.code)) source.players[locate(source, uid)] = null
          reconcile(source, now, retention)
          commit(r, uid, q.action, false, {
            previous: source,
            detach: () => {
              s.leave(source.code)
              s.join(code)
            },
          })
        } else commit(r, uid, q.action)
        reply()
      } catch (e) {
        const reason = e instanceof Error ? e.message : ''
        if (
          [
            'players',
            'offline',
            'stale',
            'turn',
            'illegal',
            'started',
            'host',
            'invalid',
            'private',
          ].includes(reason)
        )
          reply(reason)
        else {
          console.error('Room transaction failed')
          guard.fault('Command ' + q.cmd, e)
          reply('server')
        }
      }
    })
    s.on('disconnecting', () => {
      audience.leave(s, true)
      for (const code of s.rooms) {
        const r = structuredClone(rooms.get(code))
        if (!r || anotherTab(code)) continue
        const p = r.players[locate(r, uid)]
        if (p) {
          p.online = false
          p.pauseUsed = false
          p.until = clock() + grace
          try {
            reconcile(r, clock(), retention)
            commit(r)
          } catch (e) {
            console.error('Room transaction failed')
            guard.fault('Disconnect', e)
          }
        }
      }
    })
  })
  app.use((err: unknown, req: express.Request, res: express.Response, next: express.NextFunction) => {
    const status = err instanceof Error && 'status' in err ? Number(err.status) : 500
    if (!(status >= 400 && status < 500)) {
      console.error('Request failed')
      guard.fault('Request ' + (req.route?.path ?? 'unknown'), err)
    }
    if (res.headersSent) return next(err)
    res.sendStatus(status >= 400 && status < 600 ? status : 500)
  })
  // Written before the process ends. It is sent after the restart.
  const crashed = (error: Error) => guard.fault('Server stopped', error)
  process.on('uncaughtExceptionMonitor', crashed)
  let closing: Promise<void> | undefined
  async function shutdown() {
    // Socket.IO persists the disconnects before starting the closing handshake.
    // A suspended phone may never reply. Drain before Docker's stop deadline.
    const drain = setTimeout(() => {
      for (const socket of connections) socket.destroy()
    }, 1800).unref()
    clearInterval(sweep)
    clearTimeout(stale)
    guard.close()
    process.off('uncaughtExceptionMonitor', crashed)
    watch.stop()
    metrics.close()
    try {
      await io.close()
      await archive.queue.close()
    } finally {
      clearTimeout(drain)
      timers.forEach(clearTimeout)
      erased.close()
      db.close()
    }
  }
  return { http, close: () => (closing ??= shutdown()) }
}
