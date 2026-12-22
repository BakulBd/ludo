import { createHash, createHmac, createPublicKey, randomBytes, verify } from 'node:crypto'
import type { IncomingHttpHeaders } from 'node:http'
import type { Express } from 'express'
import express from 'express'
import type { DiscordSeat } from '../shared/protocol.ts'
import { z } from 'zod'
import { activityOrigin, activityScopes, applicationId, type ActivityAccess } from '../shared/discord.ts'

const hash = (s: string) => createHash('sha256').update(s).digest('hex')
const snowflake = z.string().regex(/^\d{1,20}$/)
const launch = z.strictObject({
  code: z.string().min(1).max(512),
  verifier: z.string().regex(/^[A-Za-z0-9_-]{43}$/),
  instance: z.string().regex(/^[a-zA-Z0-9_-]{1,256}$/),
  channel: snowflake.nullable(),
})
const proof = z.object({
  application_id: z.literal(applicationId),
  user_id: snowflake,
  channel_id: snowflake.nullish(),
  guild_id: snowflake.nullish(),
  created_at: z.int().positive(),
  expires_at: z.int().positive(),
})
const auth = z.object({
  application: z.object({ id: z.literal(applicationId) }),
  scopes: z.array(z.string()),
  expires: z.iso.datetime({ offset: true }),
  user: z.object({
    id: snowflake,
    username: z.string().min(1),
    global_name: z.string().nullish(),
    avatar: z
      .string()
      .regex(/^(a_)?[0-9a-f]{32}$/)
      .nullish(),
    discriminator: z
      .string()
      .regex(/^\d{1,4}$/)
      .optional(),
  }),
})
const tokens = z.object({
  access_token: z.string().min(1),
  expires_in: z.int().positive(),
  token_type: z.string().regex(/^Bearer$/i),
})
const instanceSchema = z.object({
  application_id: z.literal(applicationId),
  instance_id: z.string(),
  users: z.array(snowflake),
  location: z.object({ channel_id: snowflake.nullish(), guild_id: snowflake.nullish() }).nullish(),
})
type Identity = {
  resolved?: Promise<void>
  seat: DiscordSeat
  uid: string
  instance: string
  name: string
  // The display name in full. The game itself has room for sixteen letters.
  display: string
  portrait: string
  expires: number
}
export type DiscordConfig = {
  secret?: string
  key?: string
  idKey?: string
  bot?: string
  request?: typeof fetch
}
const api = 'https://discord.com/api/v10'
class Denied extends Error {
  status: number
  constructor(status: number) {
    super('Discord request rejected')
    this.status = status
  }
}

export function discordRoutes(
  app: Express,
  origin: string,
  clock: () => number,
  allow: (key: string, n: number, ms?: number) => boolean,
  config: DiscordConfig = {
    secret:
      process.env.DISCORD_CLIENT_ID && process.env.DISCORD_CLIENT_ID !== applicationId
        ? undefined
        : process.env.DISCORD_CLIENT_SECRET,
    idKey: process.env.DISCORD_ID_KEY,
    key: process.env.DISCORD_PUBLIC_KEY,
    bot: process.env.DISCORD_BOT_TOKEN,
  },
) {
  const { secret, key, bot, request = fetch } = config
  const publicKey =
    key && /^[0-9a-f]{64}$/i.test(key)
      ? createPublicKey({
          format: 'der',
          type: 'spki',
          key: Buffer.from('302a300506032b6570032100' + key, 'hex'),
        })
      : undefined
  const enabled = Boolean(secret && (publicKey || bot))
  // Server-only one-way identifiers survive restarts without saving Discord profiles.
  const pseudonym = (value: string) =>
    createHmac('sha256', config.idKey || secret!)
      .update(value)
      .digest('hex')
  const sessions = new Map<string, Identity>()
  function signed(headers: IncomingHttpHeaders) {
    const payload = headers['x-discord-proxy-payload'],
      signature = headers['x-signature-ed25519']
    if (!payload && !signature && !headers['x-signature-timestamp'] && bot) return
    if (
      !publicKey ||
      typeof payload !== 'string' ||
      typeof signature !== 'string' ||
      payload.length > 4096 ||
      signature.length > 100
    )
      throw new Denied(401)
    const bytes = Buffer.from(payload, 'base64')
    if (!verify(null, bytes, publicKey, Buffer.from(signature, 'base64'))) throw new Denied(401)
    const p = proof.safeParse(JSON.parse(bytes.toString('utf8')))
    if (
      !p.success ||
      String(p.data.created_at) !== headers['x-signature-timestamp'] ||
      p.data.created_at * 1000 > clock() + 30000 ||
      p.data.expires_at * 1000 <= clock() ||
      p.data.expires_at <= p.data.created_at ||
      p.data.expires_at - p.data.created_at > 43200
    )
      throw new Denied(401)
    return p.data
  }
  // Only query the signed launch guild. A missing grant or a slow guild lookup
  // must never hold up sign-in or trip the OAuth rate-limit circuit.
  async function resolveServer(seat: DiscordSeat, id: string, access: string) {
    try {
      const after = BigInt(id) - 1n
      const response = await request(api + '/users/@me/guilds?after=' + after + '&limit=1', {
        headers: { Authorization: 'Bearer ' + access },
        redirect: 'error',
        signal: AbortSignal.timeout(3000),
      })
      if (response.ok) {
        const guilds = z
          .array(z.object({ id: snowflake, name: z.string() }))
          .length(1)
          .parse(await response.json())
        const [guild] = guilds
        if (guild.id === id) {
          const name = Array.from(guild.name.replace(/[\p{Cc}\p{Bidi_Control}]/gu, '').trim())
            .slice(0, 100)
            .join('')
          if (name) {
            seat.serverName = name
            seat.serverId = id
            seat.serverStatus = 'verified'
            return
          }
        }
      }
    } catch {
      /* Optional display metadata. Do not log tokens or upstream data. */
    }
    seat.serverStatus = 'unavailable'
  }
  let retryAt = 0
  async function remote(path: string, init: RequestInit) {
    if (clock() < retryAt) throw new Denied(429)
    const result = await request(api + path, {
      ...init,
      redirect: 'error',
      signal: AbortSignal.timeout(7000),
    })
    if (result.status === 429) {
      retryAt = clock() + Math.min(300, Math.max(1, Number(result.headers.get('retry-after')) || 5)) * 1000
      throw new Denied(429)
    }
    if (!result.ok) throw new Denied(result.status >= 500 ? 502 : 401)
    return result.json()
  }
  app.post(
    '/api/discord/exchange',
    (req, res, next) => {
      res.set({ 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' })
      if (!enabled) return res.sendStatus(503)
      if (
        (req.headers.origin && ![activityOrigin, origin].includes(req.headers.origin)) ||
        req.headers['sec-fetch-site'] === 'cross-site' ||
        !req.is('application/json')
      )
        return res.sendStatus(403)
      if (!allow('discord:' + req.ip, 100)) return res.sendStatus(429)
      express.json({ limit: '2kb' })(req, res, (err?: unknown) => (err ? res.sendStatus(400) : next()))
    },
    async (req, res) => {
      const parsed = launch.safeParse(req.body)
      if (!parsed.success) return res.sendStatus(400)
      try {
        const { code, verifier, instance, channel } = parsed.data
        const signedUser = signed(req.headers)
        if (signedUser && (signedUser.channel_id ?? null) !== channel) throw new Denied(403)
        // The proxy signs the channel, not a client-selected instance ID. Namespace
        // each mapping by the verified channel. Bot mode also checks exact membership.
        if (!bot && !signedUser?.channel_id) throw new Denied(403)
        if (signedUser && !allow('oauth:' + signedUser.user_id, 12)) throw new Denied(429)
        const token = tokens.parse(
          await remote('/oauth2/token', {
            method: 'POST',
            body: new URLSearchParams({
              client_id: applicationId,
              client_secret: secret!,
              grant_type: 'authorization_code',
              code,
              code_verifier: verifier,
            }),
          }),
        )
        const {
          scopes,
          user,
          expires: oauthExpiry,
        } = auth.parse(
          await remote('/oauth2/@me', { headers: { Authorization: 'Bearer ' + token.access_token } }),
        )
        if (
          !activityScopes.every((s) => scopes.includes(s)) ||
          (signedUser && signedUser.user_id !== user.id)
        )
          throw new Denied(403)
        let guild = signedUser?.guild_id
        if (bot) {
          const live = instanceSchema.parse(
            await remote(
              '/applications/' + applicationId + '/activity-instances/' + encodeURIComponent(instance),
              { headers: { Authorization: 'Bot ' + bot } },
            ),
          )
          if (
            live.instance_id !== instance ||
            (live.location?.channel_id ?? null) !== channel ||
            (guild && live.location?.guild_id && guild !== live.location.guild_id) ||
            !live.users.includes(user.id)
          )
            throw new Denied(403)
          guild ??= live.location?.guild_id
        }
        const uid = pseudonym('discord/' + applicationId + '/' + user.id)
        const now = clock(),
          proxyExpiry = signedUser && signedUser.expires_at * 1000
        // End the game ticket before the signed cookie expires so the already
        // authenticated SDK can refresh that cookie during reauthorization.
        const refreshAt = proxyExpiry ? proxyExpiry - Math.min(60000, (proxyExpiry - now) * 0.2) : Infinity
        const expires = Math.min(
          Date.parse(oauthExpiry),
          now + token.expires_in * 1000,
          refreshAt,
          now + (bot ? 1800 : 3600) * 1000,
        )
        if (!Number.isFinite(expires) || expires - now < 10000) throw new Denied(401)
        const letters = Array.from(
          (user.global_name || user.username).replace(/[\p{Cc}\u202a-\u202e\u2066-\u2069]/gu, '').trim(),
        )
        const name = letters.slice(0, 16).join('') || 'Player'
        const index = Number(user.discriminator)
          ? Number(user.discriminator) % 5
          : Number((BigInt(user.id) >> 22n) % 6n)
        const portrait = user.avatar
          ? 'avatars/' + user.id + '/' + user.avatar + '.png'
          : 'embed/avatars/' + index + '.png'
        const ticket = randomBytes(32).toString('base64url')
        const seat: DiscordSeat = {
          userId: user.id,
          username: Array.from(user.username.replace(/[\p{Cc}\p{Cf}]/gu, '').trim())
            .slice(0, 64)
            .join(''),
          serverStatus: !guild ? 'outside' : scopes.includes('guilds') ? 'pending' : 'permission',
        }
        const resolved =
          guild && seat.serverStatus === 'pending'
            ? resolveServer(seat, guild, token.access_token)
            : undefined
        sessions.set(hash(ticket), {
          resolved,
          seat,
          uid,
          instance: pseudonym(JSON.stringify([applicationId, channel, instance])),
          name,
          display: letters.slice(0, 32).join('') || name,
          portrait,
          expires,
        })
        // Only the SDK needs the access token. Socket.IO gets a separate opaque
        // expiring ticket. No OAuth, refresh or proxy tokens go into storage.
        const result: ActivityAccess = {
          ticket,
          userId: user.id,
          accessToken: token.access_token,
          lifetime: expires - now,
          proxyLifetime: proxyExpiry && proxyExpiry - now,
          website: origin,
        }
        res.json(result)
      } catch (e) {
        if (e instanceof Denied && e.status === 429)
          res.set('Retry-After', String(Math.max(1, Math.ceil((retryAt - clock()) / 1000))))
        res.sendStatus(e instanceof Denied ? e.status : 502)
      }
    },
  )
  // Only validated CDN paths from live seats are reachable. Do not expose
  // Discord IDs, external resource URLs or visitor IPs to other players.
  const portraits = new Map<string, { path: string; until: number }>()
  function photo(path: string) {
    const id = hash('portrait/' + path)
    portraits.set(id, { path, until: clock() + 3600000 })
    return id
  }
  async function picture(path: string) {
    const result = await request('https://cdn.discordapp.com/' + path + '?size=128', {
      redirect: 'error',
      signal: AbortSignal.timeout(5000),
    })
    if (!result.ok || !result.headers.get('content-type')?.startsWith('image/png')) return
    const bytes = Buffer.from(await result.arrayBuffer())
    if (bytes.length <= 256000) return bytes
  }
  app.get('/portraits/:id', async (req, res, next) => {
    const entry = portraits.get(req.params.id)
    // The leaderboard keeps its own pictures under the same address.
    if (!entry || entry.until <= clock()) return next()
    if (!allow('portrait:' + req.ip, 300)) return res.sendStatus(404)
    try {
      const bytes = await picture(entry.path)
      if (!bytes) return res.sendStatus(404)
      res.set({ 'Cache-Control': 'private, max-age=3600', 'Content-Type': 'image/png' }).send(bytes)
    } catch {
      res.sendStatus(502)
    }
  })
  return {
    enabled,
    photo,
    picture,
    revoke(uid: string) {
      for (const [id, s] of sessions) if (s.uid === uid) sessions.delete(id)
    },
    /** The display name of a player whose Activity is open now. */
    display(uid: string) {
      let name: string | undefined
      for (const s of sessions.values()) if (s.uid === uid && s.expires > clock()) name = s.display
      return name
    },
    lookup(ticket: unknown) {
      if (typeof ticket !== 'string' || ticket.length !== 43) return
      const s = sessions.get(hash(ticket))
      if (s && s.expires > clock()) return s
    },
    sweep() {
      for (const [id, s] of sessions) if (s.expires <= clock()) sessions.delete(id)
      for (const [id, p] of portraits) if (p.until <= clock()) portraits.delete(id)
    },
  }
}
