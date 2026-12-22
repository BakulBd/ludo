import express, { type Express } from 'express'
import { scrypt, timingSafeEqual, randomBytes } from 'node:crypto'
import type { DatabaseSync } from 'node:sqlite'
import { z } from 'zod'
import { parseCookie, stringifySetCookie } from 'cookie'
import { resolve } from 'node:path'
import type { Role, SignIns } from '../shared/protocol.ts'
type Session = { role: Role; started: number; expires: number; verified: number; reason: string }
const shift = 28800000
const month = 30 * 86400000
// Enough to recognize your own sign-ins, and nothing that identifies a person.
export function deviceName(agent = '') {
  const browser = /Edg\//.test(agent)
    ? 'Edge'
    : /OPR\//.test(agent)
      ? 'Opera'
      : /Firefox\/|FxiOS/.test(agent)
        ? 'Firefox'
        : /Chrome\/|CriOS/.test(agent)
          ? 'Chrome'
          : /Safari\//.test(agent)
            ? 'Safari'
            : 'Unknown browser'
  const system = /iPhone|iPad/.test(agent)
    ? 'iPhone or iPad'
    : /Android/.test(agent)
      ? 'Android'
      : /Windows/.test(agent)
        ? 'Windows'
        : /Mac OS/.test(agent)
          ? 'Mac'
          : /Linux/.test(agent)
            ? 'Linux'
            : ''
  return browser + (system && ' on ' + system)
}
export function adminAuth(
  app: Express,
  db: DatabaseSync,
  origin: string,
  clock: () => number,
  hash: (s: string) => string,
  allow: (key: string, n: number) => boolean,
  logout: (s: string) => void,
  audit: (code: string, details: string) => void,
) {
  const accounts = [
    { role: 'owner', name: process.env.ADMIN_USERNAME || 'Bakul', value: process.env.ADMIN_HASH },
    { role: 'moderator', name: 'moderator', value: process.env.ADMIN_MODERATOR_HASH },
    { role: 'viewer', name: 'viewer', value: process.env.ADMIN_VIEWER_HASH },
  ] as const
  db.exec(`CREATE TABLE IF NOT EXISTS admin_sessions(key TEXT PRIMARY KEY, role TEXT NOT NULL, seal TEXT NOT NULL, started INTEGER NOT NULL, expires INTEGER NOT NULL, device TEXT NOT NULL, network TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS admin_signins(id INTEGER PRIMARY KEY AUTOINCREMENT, stamp INTEGER NOT NULL, role TEXT, result TEXT NOT NULL, device TEXT NOT NULL, network TEXT NOT NULL);`)
  // Networks are shown as a short code. A secret kept in this database goes into
  // it, so the code cannot be turned back into an address.
  db.prepare("INSERT OR IGNORE INTO configuration VALUES('network-salt',?)").run(
    randomBytes(24).toString('hex'),
  )
  const salt = String(db.prepare("SELECT value FROM configuration WHERE key='network-salt'").get()!.value)
  const network = (ip = '') =>
    hash(salt + ip)
      .slice(0, 4)
      .toUpperCase()
  const keep = db.prepare('INSERT INTO admin_sessions VALUES(?,?,?,?,?,?,?)')
  const drop = db.prepare('DELETE FROM admin_sessions WHERE key=?')
  const note = db.prepare('INSERT INTO admin_signins(stamp,role,result,device,network) VALUES(?,?,?,?,?)')
  // A changed password ends every session that was opened with the old one.
  const seal = (role: Role) => hash('seal/' + accounts.find((a) => a.role === role)?.value)
  const admins = new Map<string, Session>()
  function clean() {
    db.prepare('DELETE FROM admin_sessions WHERE expires<=?').run(clock())
    db.prepare(
      'DELETE FROM admin_signins WHERE stamp<=? OR id<=(SELECT max(id)-1000 FROM admin_signins)',
    ).run(clock() - month)
  }
  clean()
  for (const row of db.prepare('SELECT * FROM admin_sessions').all()) {
    const role = row.role as Role
    if (row.seal !== seal(role)) drop.run(row.key)
    else
      admins.set(String(row.key), {
        role,
        started: Number(row.started),
        expires: Number(row.expires),
        verified: 0,
        reason: '',
      })
  }
  function end(key: string) {
    admins.delete(key)
    drop.run(key)
    logout(key)
  }
  const active = (session: string) => (admins.get(session)?.expires ?? 0) > clock()
  const valid = (hash?: string) => !!hash && /^[^:]{1,128}:[a-f0-9]{64}$/.test(hash)
  app.get(['/admin', '/admin/*page'], (_req, res) => res.sendFile(resolve('web/dist/index.html')))
  app.use('/api/admin', express.json({ limit: '2kb' }), (req, res, next) => {
    res.set('Cache-Control', 'private, no-store')
    if (!valid(accounts[0].value)) return res.sendStatus(503)
    if (!['GET', 'POST'].includes(req.method)) return res.sendStatus(405)
    const write = req.method === 'POST'
    if (write && req.headers.origin !== origin) return res.sendStatus(403)
    const session = hash(parseCookie(req.headers.cookie || '').orbit_admin || '')
    const user = admins.get(session)
    const path = req.path.toLowerCase().replace(/\/+$/, '')
    if ((path === '/login' || path === '/reauth') && write) {
      const step = path === '/reauth'
      if (step && (!user || !active(session) || user.role !== 'owner')) return res.sendStatus(403)
      // The typed name is never kept. People sometimes type a password there.
      const report = (result: 'ok' | 'failed' | 'blocked' | 'confirmed', role: Role | null = null) =>
        void note.run(clock(), role, result, deviceName(req.headers['user-agent']), network(req.ip))
      if (!allow('login' + req.ip, 10)) {
        if (allow('blocked' + req.ip, 1)) report('blocked')
        return res.sendStatus(429)
      }
      const account = step ? accounts[0] : accounts.find((a) => a.name === req.body?.username)
      if (!account || !valid(account.value) || typeof req.body?.password !== 'string') {
        report('failed')
        return res.sendStatus(401)
      }
      const reason = req.body.reason
      if (step && !['recovery', 'testing', 'moderation', 'privacy', 'maintenance'].includes(reason))
        return res.sendStatus(400)
      const [salt, digest] = account.value!.split(':')
      scrypt(req.body.password, salt, 32, (err, key) => {
        if (!db.isOpen) return res.sendStatus(503)
        if (err || !timingSafeEqual(key, Buffer.from(digest, 'hex'))) {
          report('failed', account.role)
          return res.sendStatus(401)
        }
        report(step ? 'confirmed' : 'ok', account.role)
        if (step) {
          if (!active(session)) return res.sendStatus(401)
          user!.verified = clock() + 300000
          user!.reason = reason
          return res.json({ ok: true })
        }
        const value = randomBytes(32).toString('base64url')
        for (const [key, u] of admins) if (u.expires <= clock() || key === session) end(key)
        const started = clock(),
          expires = started + shift
        admins.set(hash(value), { role: account.role, started, expires, verified: 0, reason: '' })
        keep.run(
          hash(value),
          account.role,
          seal(account.role),
          started,
          expires,
          deviceName(req.headers['user-agent']),
          network(req.ip),
        )
        res.set(
          'Set-Cookie',
          stringifySetCookie({
            name: 'orbit_admin',
            value,
            path: '/api/admin',
            sameSite: 'strict',
            httpOnly: true,
            secure: origin.startsWith('https:'),
            maxAge: 28800,
          }),
        )
        res.json({ ok: true })
      })
      return
    }
    if (path === '/status') return res.json({ authenticated: active(session) })
    if (!user || !active(session)) return res.sendStatus(401)
    if (path === '/logout' && write) {
      end(session)
      res.clearCookie('orbit_admin', { path: '/api/admin' })
      return res.json({ ok: true })
    }
    const mod = user.role === 'moderator'
    const cmd = req.body?.cmd
    const moderate =
      mod &&
      (write
        ? path === '/delete-message' ||
          (path === '/manage' && ['mute', 'muteAll', 'unmuteAll', 'dismiss'].includes(cmd))
        : path === '/chat')
    if (user.role !== 'owner' && !moderate && (write || !['/report', '/ping'].includes(path)))
      return res.sendStatus(403)
    const risky =
      write &&
      (['/policy', '/match', '/defaults', '/erase', '/standings', '/ban', '/unban'].includes(path) ||
        (path === '/manage' && ['revoke', 'clear', 'close'].includes(cmd)))
    if (risky && user.verified <= clock()) return res.sendStatus(428)
    if (write && (risky || moderate)) {
      const code = /^[A-Z2-9]{6}$/.test(req.body?.code) ? String(req.body.code) : 'Orbit'
      const reason = moderate ? 'moderation' : user.reason
      res.once('finish', () => {
        if (res.statusCode < 300) audit(code, user.role + ' · ' + path.slice(1) + ' · ' + reason)
      })
    }
    res.locals.session = session
    res.locals.role = user.role
    next()
  })
  const id = (key: string) => key.slice(0, 16)
  app.get('/api/admin/signins', (_req, res) => {
    clean()
    res.json({
      sessions: db
        .prepare('SELECT * FROM admin_sessions ORDER BY started DESC')
        .all()
        .filter((s) => active(String(s.key)))
        .map((s) => ({
          id: id(String(s.key)),
          role: s.role as Role,
          started: Number(s.started),
          expires: Number(s.expires),
          device: String(s.device),
          network: String(s.network),
          current: s.key === res.locals.session,
        })),
      log: db
        .prepare('SELECT id,stamp,role,result,device,network FROM admin_signins ORDER BY id DESC LIMIT 200')
        .all() as SignIns['log'],
    } satisfies SignIns)
  })
  // Ends one session, or all of them including the one that asks.
  app.post('/api/admin/signout', (req, res) => {
    const parsed = z.strictObject({ id: z.string().length(16).optional() }).safeParse(req.body)
    if (!parsed.success) return res.sendStatus(400)
    const keys = [...admins.keys()].filter((key) => !parsed.data.id || id(key) === parsed.data.id)
    if (!keys.length) return res.sendStatus(404)
    for (const key of keys) end(key)
    audit('Orbit', parsed.data.id ? 'Signed out one staff session' : 'Signed out everywhere')
    if (keys.includes(res.locals.session)) res.clearCookie('orbit_admin', { path: '/api/admin' })
    res.json({ ok: true })
  })
  const failed = db.prepare(
    "SELECT count(*) AS n FROM admin_signins WHERE stamp>? AND result<>'ok' AND result<>'confirmed'",
  )
  return { active, clean, failures: (ms = 86400000) => Number(failed.get(clock() - ms)!.n) }
}
