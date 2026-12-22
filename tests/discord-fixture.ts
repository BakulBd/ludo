import assert from 'node:assert/strict'
import { generateKeyPairSync, randomUUID, sign } from 'node:crypto'
import type { DiscordConfig } from '../server/discord.ts'
import { activityScopes, applicationId } from '../shared/discord.ts'

const idKey = randomUUID()

// Only the upstream services are substituted. Exercise the real OAuth routes,
// public key verification, ticket checks, SDK, game server and database.
export function fixture(clock = Date.now, portraits = new Map<string, Uint8Array>()) {
  const { publicKey, privateKey } = generateKeyPairSync('ed25519')
  const key = publicKey.export({ format: 'der', type: 'spki' }).subarray(-32).toString('hex')
  const secret = randomUUID()
  const redeemed = new Set<string>()
  // Display names by account. A player can change theirs in Discord at any time.
  const names = new Map([
    ['101', 'Sofia'],
    ['102', 'Arif'],
    ['103', 'Nora'],
    ['104', 'Leo'],
  ])
  const config: DiscordConfig = {
    key,
    secret,
    idKey,
    request: async (input, init) => {
      const url = String(input)
      const base = 'https://discord.com/api/v10'
      assert.equal(init?.redirect, 'error')
      const bearer = new Headers(init?.headers).get('authorization')
      if (url === base + '/oauth2/token') {
        const p = init?.body as URLSearchParams
        assert.equal(p.get('client_secret'), secret)
        assert.equal(p.get('client_id'), applicationId)
        assert.equal(p.get('grant_type'), 'authorization_code')
        assert.equal(p.get('code_verifier')?.length, 43)
        assert.equal(init?.method, 'POST')
        const code = p.get('code')!
        if (redeemed.has(code)) return new Response(null, { status: 400 })
        redeemed.add(code)
        if (code === 'limit') return new Response(null, { status: 429, headers: { 'Retry-After': '3' } })
        return Response.json({
          access_token: 'fixture-' + code.split('.')[0],
          token_type: 'Bearer',
          expires_in: 3600,
        })
      }
      if (url === base + '/oauth2/@me') {
        assert(bearer?.startsWith('Bearer fixture-'))
        const id = bearer!.slice('Bearer fixture-'.length)
        return Response.json({
          user: {
            id,
            username: 'Player ' + id,
            global_name: names.get(id),
            avatar: id === '102' ? null : 'a'.repeat(32),
            discriminator: '0',
          },
          scopes: id === '401' ? ['identify'] : id === '107' ? activityScopes : [...activityScopes, 'guilds'],
          application: { id: id === '402' ? '0' : applicationId },
          expires: new Date(clock() + (id === '403' ? -1000 : id === '404' ? 24000 : 3600000)).toISOString(),
        })
      }
      if (url === base + '/users/@me/guilds?after=9&limit=1') {
        if (bearer === 'Bearer fixture-109') return new Response(null, { status: 429 })
        return Response.json([
          { id: bearer === 'Bearer fixture-108' ? '11' : '10', name: '  Ludo\u202e Club  ' },
        ])
      }
      if (url === base + '/applications/' + applicationId + '/activity-instances/i-game') {
        assert.equal(bearer, 'Bot ' + config.bot)
        return Response.json({
          users: ['101'],
          application_id: applicationId,
          instance_id: 'i-game',
          location: { channel_id: '42', guild_id: '10' },
        })
      }
      if (url.startsWith('https://cdn.discordapp.com/')) {
        assert.match(url, /\/(avatars\/\d+\/[a-f0-9]{32}|embed\/avatars\/[0-5])\.png\?size=128$/)
        const path = new URL(url).pathname.split('/').slice(1, 3).join('/')
        if (portraits.has(path))
          return new Response(Buffer.from(portraits.get(path)!), { headers: { 'Content-Type': 'image/png' } })
        return new Response(
          Buffer.from(
            'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=',
            'base64',
          ),
          { headers: { 'Content-Type': 'image/png' } },
        )
      }
      throw Error('Unexpected upstream')
    },
  }
  function signed(id: string, fields: object = {}) {
    const now = Math.floor(clock() / 1000)
    const payload = {
      application_id: applicationId,
      user_id: id,
      channel_id: '42',
      guild_id: '10',
      created_at: now,
      expires_at: now + 43200,
      ...fields,
    }
    const bytes = Buffer.from(JSON.stringify(payload))
    return {
      'x-discord-proxy-payload': bytes.toString('base64'),
      'x-signature-ed25519': sign(null, bytes, privateKey).toString('base64'),
      'x-signature-timestamp': String(payload.created_at),
    }
  }
  return { config, signed, names }
}
