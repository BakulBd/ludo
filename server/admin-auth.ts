import express, { type Express } from 'express'
import { scrypt, timingSafeEqual, randomBytes } from 'node:crypto'
import { parseCookie, stringifySetCookie } from 'cookie'
import { resolve } from 'node:path'
import type { Role } from '../shared/protocol.ts'
type Session = { role: Role; expires: number; verified: number; reason: string }
export function adminAuth(
  app: Express,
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
  const admins = new Map<string, Session>()
  const active = (session: string) => (admins.get(session)?.expires ?? 0) > clock()
  const valid = (hash?: string) => !!hash && /^[^:]{1,128}:[a-f0-9]{64}$/.test(hash)
  app.get('/admin', (_req, res) => res.sendFile(resolve('web/dist/index.html')))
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
      if (!allow('login' + req.ip, 10)) return res.sendStatus(429)
      const account = step ? accounts[0] : accounts.find((a) => a.name === req.body?.username)
      if (!account || !valid(account.value) || typeof req.body?.password !== 'string')
        return res.sendStatus(401)
      const reason = req.body.reason
      if (step && !['recovery', 'testing', 'moderation', 'privacy', 'maintenance'].includes(reason))
        return res.sendStatus(400)
      const [salt, digest] = account.value!.split(':')
      scrypt(req.body.password, salt, 32, (err, key) => {
        if (err || !timingSafeEqual(key, Buffer.from(digest, 'hex'))) return res.sendStatus(401)
        if (step) {
          if (!active(session)) return res.sendStatus(401)
          user!.verified = clock() + 300000
          user!.reason = reason
          return res.json({ ok: true })
        }
        const value = randomBytes(32).toString('base64url')
        for (const [key, u] of admins)
          if (u.expires <= clock() || key === session) {
            admins.delete(key)
            logout(key)
          }
        admins.set(hash(value), { role: account.role, expires: clock() + 28800000, verified: 0, reason: '' })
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
      admins.delete(session)
      logout(session)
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
      (['/policy', '/match', '/defaults', '/erase', '/standings'].includes(path) ||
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
  return active
}
