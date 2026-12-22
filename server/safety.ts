import express, { type Express } from 'express'
import { statSync } from 'node:fs'
import { dirname, join } from 'node:path'
import type { DatabaseSync } from 'node:sqlite'
import { z } from 'zod'
import { activityOrigin } from '../shared/discord.ts'
import {
  banDays,
  reasonKeys,
  type Alert,
  type AlertKind,
  type Ban,
  type BanNotice,
  type Inbox,
  type Reason,
  type Reported,
} from '../shared/safety.ts'

const hour = 3600000
const month = 30 * 24 * hour
export type Accused = { person: string; name: string; avatar: number; room: string; round: number }
const titles: Record<AlertKind | 'report', string> = {
  report: 'A player was reported',
  server: 'Something failed on the server',
  crash: 'The game crashed for a player',
  signin: 'Several staff sign-ins failed',
  memory: 'The server is almost out of memory',
  backup: 'No recent backup',
}
// Room codes, links and long numbers could point to a person or a private table.
export function plain(text: string, max = 200) {
  return text
    .replace(/[\p{Cc}\u202a-\u202e\u2066-\u2069]+/gu, ' ')
    .replace(/[a-z][a-z+.-]*:\/\/[^/\s)]*/gi, '')
    .replace(/[?#][^\s:)]*/g, '')
    .replace(/\/r\/\w+/g, '/r/…')
    .replace(/\b[A-Z2-9]{6}\b/g, '…')
    .replace(/[0-9a-f]{16,}|\d{7,}/gi, '…')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max)
}
export function webhookAddress(value = '') {
  return /^https:\/\/(?:ptb\.|canary\.)?discord(?:app)?\.com\/api\/webhooks\/\d+\/[\w-]+$/.test(value)
    ? value
    : ''
}
// Reports, bans and alerts. Tables hold one-way identifiers, never an account or an address.
export function safety(
  app: Express,
  db: DatabaseSync,
  file: string,
  origin: string,
  clock: () => number,
  hash: (s: string) => string,
  allow: (key: string, n: number, ms?: number) => boolean,
  post: typeof fetch = fetch,
) {
  db.exec(`CREATE TABLE IF NOT EXISTS reports(id INTEGER PRIMARY KEY AUTOINCREMENT, stamp INTEGER NOT NULL, reporter TEXT NOT NULL, person TEXT NOT NULL, name TEXT NOT NULL, avatar INTEGER NOT NULL, room TEXT NOT NULL, round INTEGER NOT NULL, reason TEXT NOT NULL, done INTEGER NOT NULL DEFAULT 0, UNIQUE(reporter,person,room,round));
 CREATE INDEX IF NOT EXISTS report_person ON reports(person);
 CREATE TABLE IF NOT EXISTS bans(id INTEGER PRIMARY KEY AUTOINCREMENT, person TEXT NOT NULL UNIQUE, name TEXT NOT NULL, until INTEGER NOT NULL, reason TEXT NOT NULL, created INTEGER NOT NULL);
 CREATE TABLE IF NOT EXISTS alerts(id INTEGER PRIMARY KEY AUTOINCREMENT, key TEXT NOT NULL UNIQUE, kind TEXT NOT NULL, text TEXT NOT NULL, first INTEGER NOT NULL, last INTEGER NOT NULL, n INTEGER NOT NULL, done INTEGER NOT NULL DEFAULT 0, posted INTEGER NOT NULL DEFAULT 0);`)
  db.prepare("INSERT OR IGNORE INTO configuration VALUES('backup-since',?)").run(String(clock()))
  const since = Number(db.prepare("SELECT value FROM configuration WHERE key='backup-since'").get()!.value)
  const webhook = webhookAddress(process.env.ADMIN_ALERT_WEBHOOK)
  if (process.env.ADMIN_ALERT_WEBHOOK && !webhook)
    console.error('ADMIN_ALERT_WEBHOOK is not a Discord webhook')
  const profile = db.prepare('SELECT id FROM match_players WHERE person=? ORDER BY id DESC LIMIT 1')
  const player = (person: unknown) => {
    const row = profile.get(String(person))
    return row ? Number(row.id) : undefined
  }

  // Bans are checked on every connection, so they are kept in memory too.
  const banned = new Map<string, BanNotice>()
  for (const row of db.prepare('SELECT person,until,reason FROM bans').all())
    banned.set(String(row.person), { until: Number(row.until), reason: row.reason as Reason })
  function ban(person: string): BanNotice | undefined {
    const found = banned.get(person)
    return found && (!found.until || found.until > clock()) ? found : undefined
  }

  const save =
    db.prepare(`INSERT INTO alerts(key,kind,text,first,last,n) VALUES(?1,?2,?3,?4,?4,1) ON CONFLICT(key) DO UPDATE SET
 text=excluded.text, last=excluded.last, first=iif(done,excluded.first,first), n=iif(done,1,n+1), done=0`)
  const known = db.prepare('SELECT last FROM alerts WHERE key=?')
  const trim = db.prepare(
    "DELETE FROM alerts WHERE last<=? OR (kind='crash' AND id NOT IN (SELECT id FROM alerts WHERE kind='crash' ORDER BY last DESC LIMIT 60))",
  )
  // A failure to write an alert must never become a second failure.
  function note(kind: AlertKind | 'report', key: string, text: string) {
    try {
      if (!db.isOpen) return
      save.run(kind + '/' + key, kind, text, clock())
      soon ??= setTimeout(() => void flush(), 2000).unref()
    } catch {
      console.error('Alert not saved')
    }
  }
  // A lasting condition is one alert, not one for every check.
  function state(kind: AlertKind, text: string, every = hour) {
    if (Number(known.get(kind + '/')?.last ?? -Infinity) + every <= clock()) note(kind, '', text)
  }
  // Where it happened tells repeats apart. Player words never go into the text.
  function fault(where: string, error: unknown) {
    const e = error instanceof Error ? error : Error('Unknown error')
    note('server', where, where + ' · ' + plain(e.name + ': ' + e.message))
  }

  let soon: NodeJS.Timeout | undefined
  let quiet = 0
  let sending = false
  const due = db.prepare(
    'SELECT id,kind,n FROM alerts WHERE done=0 AND last>posted AND posted<=? ORDER BY id',
  )
  const posted = db.prepare('UPDATE alerts SET posted=? WHERE id=?')
  // The table is the queue: an alert written just before a crash is sent after the restart.
  // Only fixed words and counts leave the server.
  async function flush() {
    clearTimeout(soon)
    soon = undefined
    if (!webhook || sending || !db.isOpen || clock() < quiet) return
    const rows = due.all(clock() - hour)
    if (!rows.length) return
    sending = true
    const at = clock()
    quiet = at + 60000
    try {
      const lines = Object.entries(titles).flatMap(([kind, title]) => {
        const n = rows.filter((r) => r.kind === kind).reduce((sum, r) => sum + Number(r.n), 0)
        return n ? ['• ' + title + (n > 1 ? ' (' + n + '×)' : '')] : []
      })
      const res = await post(webhook, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        redirect: 'error',
        signal: AbortSignal.timeout(8000),
        body: JSON.stringify({
          username: 'Orbit Ludo',
          content: '**Orbit Ludo needs attention**\n' + lines.join('\n') + '\n<' + origin + '/admin>',
          allowed_mentions: { parse: [] },
        }),
      })
      if (!res.ok) throw Error(String(res.status))
      if (db.isOpen) for (const row of rows) posted.run(at, row.id)
      if (db.isOpen) db.prepare("UPDATE alerts SET done=1 WHERE kind='report' AND last<=?").run(at)
    } catch {
      quiet = at + 300000
      console.error('Alert webhook unavailable')
    } finally {
      sending = false
    }
  }

  let high = 0
  const limit = process.constrainedMemory()
  const room = limit && limit < 8 * 2 ** 30 ? limit * 0.8 : 700 * 2 ** 20
  function sweep(failures: number, live: boolean) {
    const now = clock()
    db.prepare('DELETE FROM reports WHERE stamp<=?').run(now - month)
    for (const row of db.prepare('SELECT person FROM bans WHERE until>0 AND until<=?').all(now))
      banned.delete(String(row.person))
    db.prepare('DELETE FROM bans WHERE until>0 AND until<=?').run(now)
    trim.run(now - month)
    if (failures >= 5) state('signin', failures + ' staff sign-ins failed within 15 minutes')
    // A short peak is normal. Three checks in a row are not.
    high = process.memoryUsage().rss > room ? high + 1 : 0
    if (high >= 3) state('memory', 'Memory has been above ' + Math.round(room / 2 ** 20) + ' MB for minutes')
    if (live) {
      let last = since
      try {
        last = Math.max(last, statSync(join(dirname(file), 'backup.stamp')).mtimeMs)
      } catch {
        // No backup yet. The first one has the same time as any other.
      }
      if (now - last > 36 * hour)
        state(
          'backup',
          'The last backup is more than ' + Math.floor((now - last) / hour) + ' hours old',
          24 * hour,
        )
    }
    void flush()
  }

  // Before the /api origin check: inside Discord the page has Discord's own address.
  const crash = z.strictObject({
    text: z.string().trim().min(1).max(400),
    at: z.string().max(300).default(''),
  })
  app.post(
    '/api/oops',
    (req, res, next) => {
      res.set('Cache-Control', 'no-store')
      if (
        (req.headers.origin && ![activityOrigin, origin].includes(req.headers.origin)) ||
        req.headers['sec-fetch-site'] === 'cross-site' ||
        !req.is('application/json')
      )
        return res.sendStatus(403)
      if (!allow('oops' + req.ip, 5) || !allow('oops', 60)) return res.sendStatus(429)
      express.json({ limit: '2kb' })(req, res, (err?: unknown) => (err ? res.sendStatus(400) : next()))
    },
    (req, res) => {
      const parsed = crash.safeParse(req.body)
      if (!parsed.success) return res.sendStatus(400)
      const text = plain(parsed.data.text)
      const at = plain(parsed.data.at, 120)
      note('crash', hash(text + at).slice(0, 16), text + (at && ' · ' + at))
      res.sendStatus(204)
    },
  )

  const store = db.prepare(
    `INSERT INTO reports(stamp,reporter,person,name,avatar,room,round,reason) VALUES(?,?,?,?,?,?,?,?)
 ON CONFLICT(reporter,person,room,round) DO UPDATE SET reason=excluded.reason`,
  )
  const openReports = db.prepare('SELECT count(DISTINCT person) AS n FROM reports WHERE done=0')
  const openAlerts = db.prepare("SELECT count(*) AS n FROM alerts WHERE done=0 AND kind<>'report'")
  const everyReport = db.prepare('SELECT * FROM reports WHERE done=? ORDER BY id DESC LIMIT 400')
  const everyAlert = db.prepare(
    "SELECT id,kind,text,first,last,n FROM alerts WHERE done=? AND kind<>'report' ORDER BY last DESC LIMIT 100",
  )
  const about = db.prepare('SELECT count(DISTINCT reporter) AS n FROM reports WHERE person=?')
  const seal = db.prepare('SELECT id FROM bans WHERE person=?')
  return {
    ban,
    fault,
    sweep,
    flush,
    close: () => clearTimeout(soon),
    count: () => Number(openReports.get()!.n) + Number(openAlerts.get()!.n),
    // Again for the same match only corrects the reason.
    report(reporter: string, { person, name, avatar, room, round }: Accused, reason: Reason) {
      const before = db.prepare('SELECT max(id) AS id FROM reports').get()!.id
      store.run(clock(), reporter, person, name, avatar, room, round, reason)
      // The inbox lists reports themselves. This row only waits for the webhook.
      if (webhook && db.prepare('SELECT max(id) AS id FROM reports').get()!.id !== before)
        note('report', '', titles.report)
    },
    inbox(done: boolean): Inbox {
      const reports = new Map<string, Reported>()
      const people = new Map<string, Set<unknown>>()
      for (const row of everyReport.all(+done)) {
        const key = String(row.person)
        const reason = row.reason as Reason
        let r = reports.get(key)
        if (!r) {
          r = {
            id: Number(row.id),
            name: String(row.name),
            avatar: Number(row.avatar),
            player: player(key),
            people: 0,
            reasons: {},
            room: String(row.room),
            last: Number(row.stamp),
          }
          reports.set(key, r)
          people.set(key, new Set())
        }
        r.reasons[reason] = (r.reasons[reason] ?? 0) + 1
        r.people = people.get(key)!.add(row.reporter).size
      }
      return {
        reports: [...reports.values()],
        alerts: everyAlert.all(+done) as Alert[],
        webhook: !!webhook,
      }
    },
    // Only what the page showed: a report that arrives meanwhile stays open.
    settle(kind: 'report' | 'alert', id: number, last: number) {
      if (kind === 'alert')
        return !!db.prepare('UPDATE alerts SET done=1 WHERE id=? AND last<=? AND done=0').run(id, last)
          .changes
      return !!db
        .prepare(
          'UPDATE reports SET done=1 WHERE done=0 AND id<=?1 AND person=(SELECT person FROM reports WHERE id=?1)',
        )
        .run(id).changes
    },
    bans(): Ban[] {
      return db
        .prepare('SELECT * FROM bans WHERE until=0 OR until>? ORDER BY created DESC LIMIT 500')
        .all(clock())
        .map((row) => ({
          id: Number(row.id),
          name: String(row.name),
          until: Number(row.until),
          reason: row.reason as Reason,
          created: Number(row.created),
          player: player(row.person),
        }))
    },
    // For the page about a player.
    about(person: string) {
      const notice = ban(person)
      return {
        reports: Number(about.get(person)!.n),
        ban: notice && { ...notice, id: Number(seal.get(person)!.id) },
      }
    },
    block(person: string, name: string, days: number, reason: Reason) {
      const notice = { until: days ? clock() + days * 24 * hour : 0, reason }
      db.prepare(
        `INSERT INTO bans(person,name,until,reason,created) VALUES(?,?,?,?,?)
 ON CONFLICT(person) DO UPDATE SET name=excluded.name,until=excluded.until,reason=excluded.reason,created=excluded.created`,
      ).run(person, name, notice.until, reason, clock())
      banned.set(person, notice)
      db.prepare('UPDATE reports SET done=1 WHERE person=?').run(person)
      return notice
    },
    unblock(id: number) {
      const row = db.prepare('DELETE FROM bans WHERE id=? RETURNING person,name').get(id)
      if (!row) return
      banned.delete(String(row.person))
      return String(row.name)
    },
  }
}
export const banRequest = z.strictObject({
  player: z.int().positive(),
  days: z.union(banDays.map((n) => z.literal(n))),
  reason: z.enum(reasonKeys),
})
export const settleRequest = z.strictObject({
  kind: z.enum(['report', 'alert']),
  id: z.int().positive(),
  last: z.int().nonnegative(),
})
