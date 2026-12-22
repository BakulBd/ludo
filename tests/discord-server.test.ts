import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { once } from 'node:events'
import type { AddressInfo } from 'node:net'
import { areas, guards, inviteLink, needed, posts, prepare, server } from '../scripts/discord-server.ts'

const bot = '1583509243405795360'
type Thing = Record<string, unknown> & { id: string }
// A small copy of the parts of Discord that the setup uses. Every request is recorded.
async function discord(t: test.TestContext, rights = needed) {
  let next = 1000n,
    busy = 1
  const requests: { method: string; path: string; body: Record<string, unknown> }[] = []
  const guild: Thing = {
    id: server,
    name: 'Orbit Ludo',
    description: null,
    features: ['NEWS', 'COMMUNITY'],
    verification_level: 1,
    explicit_content_filter: 2,
    default_message_notifications: 0,
  }
  const roles: Thing[] = [
    { id: server, name: '@everyone', permissions: String((1n << 17n) | (1n << 10n)) },
    { id: '20', name: 'Orbit Ludo', permissions: String(rights) },
  ]
  const channels: Thing[] = [
    { id: '29', name: 'Text Channels', type: 4, position: 0 },
    { id: '30', name: 'Voice Channels', type: 4, position: 0 },
    { id: '28', name: 'general', type: 0, parent_id: '29', topic: null, position: 0 },
    { id: '27', name: 'General', type: 2, parent_id: '30', position: 0 },
    { id: '31', name: 'rules', type: 0, parent_id: null, topic: 'My own topic', position: 0 },
    { id: '33', name: 'support', type: 0, parent_id: '29', topic: 'Help in English or বাংলা', position: 1 },
    { id: '32', name: '🎲-play-ludo', type: 0, parent_id: '29', topic: null, position: 2 },
    { id: '34', name: 'my-room', type: 0, parent_id: null, topic: null, position: 3 },
  ]
  const messages: Record<string, Thing[]> = {
    '31': [{ id: '40', author: { id: '7' }, embeds: [], content: 'The rules of the owner' }],
  }
  const guard: Thing[] = [{ id: '50', name: 'My spam rule', trigger_type: 3 }]
  const hooks: Record<string, Thing[]> = {}
  let screen: { welcome_channels: object[] } | undefined
  const http = createServer(async (req, res) => {
    let raw = ''
    for await (const chunk of req) raw += chunk
    const body = raw ? JSON.parse(raw) : {}
    const path = req.url!.split('?')[0]
    const reply = (status: number, data: unknown) => {
      res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(data))
    }
    if (req.headers.authorization !== 'Bot good') return reply(401, { message: '401: Unauthorized' })
    // The first request meets the rate limit.
    if (busy-- > 0) return reply(429, { retry_after: 0.01 })
    requests.push({ method: req.method!, path, body })
    const add = (list: Thing[], extra: object = {}) => {
      const made = { ...body, id: String(next++), ...extra }
      list.push(made)
      reply(200, made)
    }
    const base = '/guilds/' + server
    const [, , id, part, item] = path.split('/')
    const patch = (list: Thing[], key: string) =>
      reply(
        200,
        Object.assign(
          list.find((v) => v.id === key)!,
          body,
        ),
      )
    switch (`${req.method} ${path.replace(base, 'G').replace(/\d{2,}/g, '#')}`) {
      case 'GET /users/@me':
        return reply(200, { id: bot, name: 'Orbit Ludo' })
      case 'GET G':
        return reply(200, guild)
      case 'PATCH G':
        return reply(200, Object.assign(guild, body))
      case 'GET G/members/#':
        return reply(200, { roles: ['20'] })
      case 'GET G/roles':
        return reply(200, roles)
      case 'POST G/roles':
        return add(roles)
      case 'PATCH G/roles/#':
        return patch(roles, item)
      case 'GET G/channels':
        return reply(200, channels)
      case 'POST G/channels':
        return add(channels, { position: channels.length })
      case 'PATCH G/channels':
        for (const { id, position } of body as Thing[]) channels.find((c) => c.id === id)!.position = position
        res.writeHead(204).end()
        return
      case 'PATCH /channels/#':
        return patch(channels, id)
      case 'GET G/auto-moderation/rules':
        return reply(200, guard)
      case 'POST G/auto-moderation/rules':
        return add(guard)
      case 'GET G/welcome-screen':
        return screen ? reply(200, screen) : reply(404, { message: 'Unknown Guild Welcome Screen' })
      case 'PATCH G/welcome-screen':
        return reply(200, (screen = body))
      case 'GET /channels/#/messages':
        return reply(200, messages[id] ?? [])
      case 'POST /channels/#/messages':
        return add((messages[id] ??= []), { author: { id: bot } })
      case 'PATCH /channels/#/messages/#':
        return patch(messages[id], item)
      case 'GET /channels/#/webhooks':
        return reply(200, hooks[id] ?? [])
      case 'POST /channels/#/webhooks':
        return add((hooks[id] ??= []), { token: 'very-secret' })
    }
    reply(404, { message: 'unknown ' + part })
  })
  http.listen(0, '127.0.0.1')
  await once(http, 'listening')
  t.after(() => {
    http.closeAllConnections()
    http.close()
  })
  const lines: string[] = []
  const run = (apply: boolean, token = 'good') =>
    prepare({
      token,
      apply,
      api: 'http://127.0.0.1:' + (http.address() as AddressInfo).port,
      say: (line) => lines.push(line),
    })
  const writes = () => requests.filter((r) => r.method !== 'GET')
  return {
    run,
    writes,
    requests,
    lines,
    guild,
    roles,
    channels,
    messages,
    guard,
    hooks,
    screen: () => screen,
  }
}

test('a plan lists every step and changes nothing', async (t) => {
  const d = await discord(t)
  const { changes, webhook } = await d.run(false)
  assert(changes > 15)
  assert.equal(webhook, undefined)
  assert.deepEqual(d.writes(), [])
  assert.equal(d.lines.filter((l) => l.startsWith('Would: ')).length, changes)
})
test('the setup fills in what is missing, keeps what the owner made, and can run again', async (t) => {
  const d = await discord(t)
  const planned = (await d.run(false)).changes
  const { changes, webhook } = await d.run(true)
  assert(Math.abs(changes - planned) <= 1, `${changes} made, ${planned} planned`)
  assert.equal(d.requests.filter((r) => r.method === 'DELETE').length, 0)
  assert.match(webhook!, /^https:\/\/discord\.com\/api\/webhooks\/\d+\/very-secret$/)
  assert.doesNotMatch(d.lines.join('\n'), /very-secret|good/)
  // Existing rooms, posts and rules stay. A decorated name counts as the same room.
  assert.equal(d.channels.filter((c) => /rules|play-ludo|support/.test(String(c.name))).length, 3)
  assert.equal(d.channels.find((c) => c.id === '31')!.topic, 'My own topic')
  assert.equal(d.channels.find((c) => c.id === '34')!.name, 'my-room')
  // Defaults of a new server are renamed. Topics in Bangla become English.
  const named = (id: string) => d.channels.find((c) => c.id === id)!
  assert.deepEqual(
    ['27', '28', '29', '30'].map((id) => named(id).name),
    ['Ludo table 1', 'general', 'Community', 'Play'],
  )
  assert(!d.channels.some((c) => /[\u0980-\u09ff]/.test(String(c.topic))))
  const top = (type: number) =>
    d.channels
      .filter((c) => c.type === type || (!type && c.type === 5))
      .sort((a, b) => Number(a.position) - Number(b.position))
      .map((c) => String(c.name))
  assert.deepEqual(
    top(4),
    areas.map((a) => a.name),
  )
  assert.deepEqual(top(0).slice(0, 4), ['rules', 'announcements', '🎲-play-ludo', 'find-players'])
  for (const area of areas)
    for (const room of area.rooms)
      assert.equal(
        named(String(d.channels.find((c) => String(c.name).endsWith(room.name))!.parent_id)).name,
        area.name,
      )
  assert.deepEqual(
    d.messages['31'].map((m) => m.content),
    ['The rules of the owner'],
  )
  assert.equal(d.guard.filter((r) => r.trigger_type === 3).length, 1)
  assert.equal(d.guard.length, guards.length)
  assert.equal(d.guild.verification_level, 2)
  assert.equal(d.guild.explicit_content_filter, 2)
  assert.equal(BigInt(String(d.roles[0].permissions)) & (1n << 17n), 0n)
  assert.equal(d.screen()!.welcome_channels.length, 4)
  // Everybody is kept out of the staff rooms and can read, not write, in the first two.
  const role = d.roles.find((r) => r.name === 'Moderator')!
  assert.equal(BigInt(String(role.permissions)) & (1n << 3n), 0n)
  type Overwrite = { id: string; allow: string; deny: string }
  const overwrites = (name: string) =>
    d.channels.find((c) => c.name === name)!.permission_overwrites as Overwrite[] | undefined
  for (const { name } of areas.find((a) => a.staff)!.rooms) {
    const list = overwrites(name)!
    assert.equal(BigInt(list.find((o) => o.id === server)!.deny) & (1n << 10n), 1n << 10n)
    assert(list.some((o) => o.id === role.id && BigInt(o.allow) & (1n << 10n)))
  }
  const news = overwrites('announcements')!.find((o) => o.id === server)!
  assert.equal(BigInt(news.deny) & (1n << 11n), 1n << 11n)
  assert.equal(BigInt(news.deny) & (1n << 10n), 0n)
  assert.equal(overwrites('general'), undefined)
  const again = await d.run(true)
  assert.equal(again.changes, 0)
  assert.equal(again.webhook, webhook)
})
test('a new text reaches the existing post instead of a second one', async (t) => {
  const d = await discord(t)
  await d.run(true)
  const support = d.messages['33'][0] as unknown as { embeds: { description: string }[] }
  support.embeds[0].description = 'old'
  assert.equal((await d.run(true)).changes, 1)
  assert.equal(d.messages['33'].length, 1)
  assert.equal(support.embeds[0].description, posts.find((p) => p.room === 'support')!.description)
})
test('a wrong token or missing rights stop the setup before any change', async (t) => {
  const d = await discord(t, needed & ~(1n << 29n))
  await assert.rejects(d.run(true), /still needs: manageWebhooks/)
  await assert.rejects(d.run(true, 'bad'), /answered 401/)
  assert.deepEqual(d.writes(), [])
  assert.equal(needed & (1n << 3n), 0n, 'never asks for Administrator')
  assert(inviteLink.includes('permissions=' + needed))
  assert(readFileSync('docs/DISCORD.md', 'utf8').includes(inviteLink), 'the guide has the same invitation')
})
test('texts fit the limits of Discord', () => {
  for (const { rooms, name } of areas) {
    assert(name.length <= 100)
    for (const room of rooms) assert(room.name.length <= 100 && (room.topic?.length ?? 0) <= 1024)
  }
  for (const { title, description, components } of posts) {
    assert(title.length <= 256 && description.length <= 4096)
    for (const { components: buttons } of components as { components: { label: string }[] }[])
      assert(buttons.length <= 5 && buttons.every((b) => b.label.length <= 80))
  }
  for (const { trigger_metadata, actions } of guards) {
    for (const word of (trigger_metadata as { keyword_filter?: string[] })?.keyword_filter ?? [])
      assert(word.length <= 60)
    for (const { metadata } of actions('1') as { metadata: { custom_message?: string } }[])
      assert((metadata.custom_message?.length ?? 0) <= 150)
  }
})
