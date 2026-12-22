import type { Report } from '../shared/protocol.ts'
import test, { type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { randomUUID, scryptSync } from 'node:crypto'
import { mkdtempSync, rmSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { activityOrigin, type ActivityAccess } from '../shared/discord.ts'
import { service } from '../server/service.ts'
import { client, origin, wait } from './client.ts'
import { DatabaseSync } from 'node:sqlite'
import { choose } from '../server/bot.ts'
import { defaults } from '../shared/game.ts'
import type { Standings } from '../shared/standings.ts'
import { playerCsv } from '../web/src/admin-export.ts'
import { fixture } from './discord-fixture.ts'

async function boot(t: TestContext, file = ':memory:', mode = 'signed') {
  let now = Date.now()
  const clock = () => now
  const { config, signed, names } = fixture(clock)
  if (mode === 'bot') config.bot = randomUUID()
  if (mode === 'disabled') delete config.secret
  const password = randomUUID()
  process.env.ADMIN_HASH = 'salt:' + scryptSync(password, 'salt', 32).toString('hex')
  const server = service(file, origin, 900000, false, clock, config)
  delete process.env.ADMIN_HASH
  t.after(server.close)
  server.http.listen(0, '127.0.0.1')
  await once(server.http, 'listening')
  const addr = server.http.address()
  assert(addr && typeof addr !== 'string')
  const url = 'http://127.0.0.1:' + addr.port
  function exchange(id = '101', headers: Record<string, string> = signed(id), body: object = {}) {
    return fetch(url + '/api/discord/exchange', {
      method: 'POST',
      headers: { origin: activityOrigin, 'content-type': 'application/json', ...headers },
      body: JSON.stringify({
        code: id + '.' + randomUUID(),
        verifier: 'a'.repeat(43),
        instance: 'i-game',
        channel: '42',
        ...body,
      }),
    })
  }
  async function access(id = '101', channel = '42', instance = 'i-game') {
    const res = await exchange(id, signed(id, { channel_id: channel }), { channel, instance })
    assert.equal(res.status, 200)
    assert.equal(res.headers.get('cache-control'), 'no-store')
    assert(!res.headers.has('set-cookie'))
    return (await res.json()) as ActivityAccess
  }
  async function user(id = '101', channel = '42', instance = 'i-game') {
    return client(url, undefined, (await access(id, channel, instance)).ticket)
  }
  async function lock(code: string, v: number, cmd = 'lock') {
    let cookie = ''
    const post = (path: string, data: object) =>
      fetch(url + '/api/admin/' + path, {
        method: 'POST',
        headers: { origin, 'content-type': 'application/json', cookie },
        body: JSON.stringify(data),
      })
    const login = await post('login', { username: process.env.ADMIN_USERNAME || 'Bakul', password })
    cookie = login.headers.get('set-cookie')!.split(';')[0]
    assert.equal((await post('manage', { code, v, cmd, a: 0, b: 0 })).status, 200)
  }
  async function adminGet(path: string) {
    const login = await fetch(url + '/api/admin/login', {
      method: 'POST',
      headers: { origin, 'content-type': 'application/json' },
      body: JSON.stringify({ username: process.env.ADMIN_USERNAME || 'Bakul', password }),
    })
    const cookie = login.headers.get('set-cookie')!.split(';')[0]
    return (await fetch(url + '/api/admin/' + path, { headers: { cookie } })).json()
  }
  return {
    url,
    signed,
    names,
    adminGet,
    report: (): Promise<Report> => adminGet('report'),
    exchange,
    access,
    user,
    lock,
    close: server.close,
    now: () => now,
    advance: (ms: number) => {
      now += ms
    },
  }
}
test('Discord fails closed without credentials while web guests still play', async (t) => {
  const f = await boot(t, undefined, 'disabled')
  assert.equal((await f.exchange()).status, 503)
  const web = await client(f.url)
  assert.equal((await web.cmd('activity')).error, 'session')
  assert((await web.cmd('create', { name: 'Web' })).state)
})
test('Discord rejects invalid proofs, OAuth grants, scopes, origins and replay', async (t) => {
  const f = await boot(t)
  const { signed, exchange } = f
  assert.equal((await exchange('101', {})).status, 401)
  assert.equal((await exchange('101', { ...signed('101'), origin: 'https://example.org' })).status, 403)
  assert.equal((await exchange('101', { ...signed('101'), 'x-signature-ed25519': 'tampered' })).status, 401)
  assert.equal((await exchange('101', signed('101', { application_id: '1' }))).status, 401)
  assert.equal((await exchange('101', signed('101', { expires_at: 1 }))).status, 401)
  assert.equal((await exchange('101', { ...signed('101'), 'x-signature-timestamp': '0' })).status, 401)
  assert.equal((await exchange('101', signed('102'))).status, 403)
  assert.equal((await exchange('101', signed('101', { channel_id: '43' }))).status, 403)
  assert.equal((await exchange('101', undefined, { instance: '../bogus' })).status, 400)
  assert.equal((await exchange('101', undefined, { user_id: '103' })).status, 400)
  const early = await exchange('101', signed('101', { expires_at: Math.floor(Date.now() / 1000) + 75 }))
  const session = (await early.json()) as ActivityAccess
  assert(session.lifetime > 58000 && session.lifetime < session.proxyLifetime!)
  assert.equal((await exchange('401')).status, 403)
  assert.equal((await exchange('402')).status, 502)
  assert.equal((await exchange('403')).status, 401)
  assert.equal((await exchange('101', undefined, { code: '101.once' })).status, 200)
  assert.equal((await exchange('101', undefined, { code: '101.once' })).status, 401)
  assert.equal((await exchange('101', undefined, { code: 'limit' })).status, 429)
  assert.equal((await exchange('102')).status, 429)
  f.advance(3100)
  assert.equal((await exchange('102')).status, 200)
  await assert.rejects(client(f.url, undefined, 'a'.repeat(43)), /discord/)
})
test('Discord bot verification rejects nonmembers and channel mismatches even with valid OAuth', async (t) => {
  const f = await boot(t, undefined, 'bot')
  assert.equal((await f.exchange('101', {})).status, 200)
  assert.equal((await f.exchange('102', {})).status, 403)
  assert.equal((await f.exchange('102')).status, 403)
  assert.equal((await f.exchange('101', {}, { channel: '43' })).status, 403)
  assert.equal((await f.exchange('101', f.signed('101', { guild_id: '99' }))).status, 403)
  assert.equal((await f.exchange('101', f.signed('101'), { guild_id: '99' })).status, 400)
  assert.equal((await f.exchange('101', { 'x-signature-ed25519': 'wrong' })).status, 401)
})
test('Discord simultaneous joins, four unique seats, private avatars and classic/team limits', async (t) => {
  const f = await boot(t)
  const users = await Promise.all(['101', '101', '102', '103', '104'].map((id) => f.user(id)))
  const joined = await Promise.all(users.map((u) => u.cmd('activity', { name: 'Spoof' })))
  assert(joined.every((r) => !r.error && r.state?.activityRoom))
  const code = users[0].v.code
  assert.equal(new Set(joined.map((r) => r.state!.code)).size, 1)
  assert.equal(new Set(joined.map((r) => r.state!.me)).size, 4)
  const h = users.find((u) => u.v.players[u.v.me]?.host)!
  const room = (await h.cmd('sync')).state!
  assert.equal(room.players.filter((p) => p?.host).length, 1)
  assert.equal(room.players[users[0].v.me]?.name, 'Sofia')
  assert(!JSON.stringify(room).match(/i-game|avatars|fixture-|user_id|Spoof/))
  for (const p of room.players) {
    const result = await fetch(f.url + '/portraits/' + p!.photo)
    assert.equal(result.headers.get('content-type'), 'image/png')
  }
  assert.equal((await h.cmd('profile', { name: 'Spoof', avatar: 3 })).error, 'seat')
  assert.equal((await h.cmd('join', { code, name: 'Spoof' })).error, 'seat')
  assert.equal((await (await f.user('105')).cmd('activity')).error, 'full')
  assert.equal((await (await client(f.url)).cmd('join', { code, name: 'Web' })).error, 'full')
  assert.equal((await h.cmd('mode', { mode: 'teams' })).state?.mode, 'teams')
  assert((await h.cmd('start')).state?.game)
  assert.equal((await (await f.user('106')).cmd('activity')).error, 'started')
  const other = await f.user('107', '43')
  assert.notEqual((await other.cmd('activity')).state?.code, code)
  assert.equal((await other.cmd('sync', { code })).error, 'seat')
  const different = await f.user('108', '42', 'i-other')
  assert.notEqual((await different.cmd('activity')).state?.code, code)
})
test('Discord can use a private web invite without moving the Activity or bypassing a locked room', async (t) => {
  const f = await boot(t)
  const host = await client(f.url)
  const { code, v } = (await host.cmd('create', { name: 'Host' })).state!
  await f.lock(code, v)
  const d = await f.user()
  assert.equal((await d.cmd('activity', { code })).error, 'locked')
  await f.lock(code, (await host.cmd('sync')).state!.v)
  assert.equal((await d.cmd('activity', { code })).state?.activityRoom, false)
  assert.notEqual((await (await f.user('102')).cmd('activity')).state?.code, code)
  await d.cmd('chat', { body: 'Hello from Discord' })
  assert.equal((await host.cmd('history')).messages?.[0].body, 'Hello from Discord')
  await host.cmd('sync')
  assert((await host.cmd('start')).state?.game)
  await d.cmd('sync')
  const other = host.v.game!.turn === host.v.me ? d : host
  assert((await other.cmd('roll')).error)
  assert.equal((await (other === d ? host : d).cmd('roll')).error, undefined)
})
test('admin ping tracks mixed web / Discord seats, multiple tabs and disconnects privately', async (t) => {
  const f = await boot(t)
  const host = await f.user()
  const duplicate = await f.user()
  const web = await client(f.url)
  const { code, me } = (await host.cmd('activity')).state!
  await duplicate.cmd('activity')
  await web.cmd('join', { code, name: 'Web' })
  for (const p of [host, duplicate]) {
    p.s.emit('activityChannel', { id: '42', name: 'Untrusted label' })
    await p.cmd('sync')
  }
  const report = await f.report()
  assert.equal(report.health.discordConnections, 2)
  assert.equal(report.health.measured, 3)
  assert.equal(report.health.peakConnections, 3)
  assert(report.health.median! > 0 && report.health.p95! >= report.health.median!)
  const { links } = report.rooms[0]
  assert.equal(links[me]?.platform, 'Discord')
  assert.equal(links[me]?.sessions, 2)
  assert.deepEqual(links[me]?.discord, {
    username: 'Player 101',
    userId: '101',
    serverId: '10',
    serverName: 'Ludo Club',
    serverStatus: 'verified',
  })
  // Identifiers may be copied from a live seat for support, not bulk-exported.
  const exported = structuredClone(report.rooms)
  const profile = exported[0].links[me]!.discord!
  profile.userId = '1000000000000000001'
  profile.serverId = '2000000000000000002'
  const csv = playerCsv(exported)
  assert.match(csv, /"Discord username","Discord server"/)
  assert.match(csv, /"Player 101","Ludo Club"/)
  assert.doesNotMatch(csv, /channel|1000000000000000001|2000000000000000002|Untrusted label/i)
  assert.equal(report.rooms[0].arrivals[me]?.source, 'Discord')
  assert.equal(report.rooms[0].arrivals[me]?.entry, 'activity')
  assert.equal(report.traffic.find((v) => v.source === 'Discord')?.n, 1)
  assert.doesNotMatch(
    JSON.stringify(await web.cmd('sync')),
    /Player 101|Ludo Club|arrivals|channelId|channelName|serverName|userId|serverId/,
  )
  assert.equal(links[web.v.me]?.platform, 'Web')
  assert.equal(links[web.v.me]?.sessions, 1)
  assert.equal(links[web.v.me]?.samples.length, 1)
  assert.equal(links[web.v.me]?.average, links[web.v.me]?.ms)
  assert.doesNotMatch(JSON.stringify(await web.cmd('sync')), /"links"|"health"|"sampledAt"/)
  assert.doesNotMatch(JSON.stringify(report), /"ip"|"uid"|"ticket"|"accessToken"/)
  duplicate.s.disconnect()
  await wait()
  assert.equal((await f.report()).rooms[0].links[me]?.sessions, 1)
  host.s.disconnect()
  await wait()
  const after = await f.report()
  assert.equal(after.rooms[0].links[me], null)
  assert.equal(after.health.peakConnections, 3)
  assert.equal(after.health.discordConnections, 0)
})
test('only the verified launch server is displayed and authorization is respected', async (t) => {
  const f = await boot(t)
  const a = await f.user('101'),
    b = await f.user('107')
  await a.cmd('activity')
  await b.cmd('activity')
  a.s.emit('activityChannel', { id: '99', name: 'Other server' })
  b.s.emit('activityChannel', { id: '42', name: 'No scope' })
  await a.cmd('sync')
  await b.cmd('sync')
  const report = await f.report()
  const links = report.rooms[0].links
  assert.equal(links[a.v.me]?.discord?.serverName, 'Ludo Club')
  assert.equal(links[b.v.me]?.discord?.serverStatus, 'permission')
  assert(!links[b.v.me]?.discord?.serverName)
  assert.doesNotMatch(JSON.stringify(report), /Other server|No scope|channelId|channelName/)
  await a.cmd('chat', { body: 'hello from the game' })
  const result = await f.adminGet('history?q=Ludo%20Club')
  assert.equal(result.items.length, 1)
  const row = result.items[0]
  assert.equal(row.players.find((p: { seat: number }) => p.seat === a.v.me).server, 'Ludo Club')
  assert.equal(row.players.find((p: { seat: number }) => p.seat === b.v.me).server, null)
  const handle = '@' + links[a.v.me]!.discord!.username
  const chat = await f.adminGet('chat?round=' + row.id + '&q=' + encodeURIComponent(handle))
  assert.equal(chat.items[0].name, handle)
  assert.equal((await f.adminGet('chat?q=' + encodeURIComponent(handle))).items.length, 1)
  assert.doesNotMatch(
    JSON.stringify([result, chat]),
    /Other server|No scope|channelId|channelName|serverId|userId|Sofia|avatars\/101|ticket|accessToken/,
  )
})
test('a mismatched guild or 429 leaves the seat usable and never misattributes the server', async (t) => {
  const f = await boot(t)
  for (const id of ['108', '109', '101']) {
    const p = await f.user(id)
    await p.cmd('activity')
    const seat = (await f.report()).rooms[0].links[p.v.me]?.discord
    assert.equal(seat?.serverStatus, id === '101' ? 'verified' : 'unavailable')
    assert.equal(seat?.serverId, id === '101' ? '10' : undefined)
  }
})
test('a launch outside a guild does not infer membership from the user profile', async (t) => {
  const f = await boot(t)
  const res = await f.exchange('101', f.signed('101', { guild_id: null }))
  const p = await client(f.url, undefined, (await res.json()).ticket)
  await p.cmd('activity')
  const seat = (await f.report()).rooms[0].links[p.v.me]?.discord
  assert.equal(seat?.serverStatus, 'outside')
  assert(!seat?.serverName)
})
test('Discord reconnect, duplicate tab, host migration and OAuth expiry', async (t) => {
  const f = await boot(t)
  const h = await f.user(),
    dup = await f.user(),
    second = await f.user('102')
  await h.cmd('activity')
  await dup.cmd('activity')
  await second.cmd('activity')
  h.s.disconnect()
  await wait()
  assert((await second.cmd('sync')).state?.players[h.v.me]?.online)
  dup.s.disconnect()
  await wait()
  f.advance(61000)
  const late = await f.user('103')
  await late.cmd('activity')
  assert((await second.cmd('sync')).state?.players[second.v.me]?.host)
  const saved = await f.access('404')
  assert.equal(saved.lifetime, 24000)
  const conn = await client(f.url, undefined, saved.ticket)
  const view = (await conn.cmd('activity')).state!
  f.advance(24001)
  const closed = new Promise<void>((resolve) => conn.s.once('disconnect', () => resolve()))
  conn.s.emit('command', { cmd: 'sync', code: view.code, action: randomUUID() }, () => {})
  await closed
  await assert.rejects(client(f.url, undefined, saved.ticket), /discord/)
  const renewed = await f.user('404')
  assert.equal((await renewed.cmd('activity')).state?.me, view.me)
})
test('Discord SQLite restart preserves mixed game, seat and instance but invalidates old tickets', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'orbit-discord-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const file = join(dir, 'test.sqlite')
  let f = await boot(t, file)
  const access = await f.access()
  const host = await client(f.url, undefined, access.ticket)
  const { code, me } = (await host.cmd('activity')).state!
  const web = await client(f.url)
  await web.cmd('join', { code, name: 'Guest' })
  await host.cmd('sync')
  await host.cmd('chat', { body: 'Test message' })
  const first = (await web.cmd('history')).messages![0]
  assert.equal(first.name, 'Sofia')
  assert(first.photo && !('sender' in first))
  const game = (await host.cmd('start')).state!.game!
  await f.close()
  const contents = readFileSync(file).toString('latin1')
  for (const secret of ['Sofia', 'avatars/101', 'i-game', access.ticket, access.accessToken])
    assert(!contents.includes(secret))
  f = await boot(t, file)
  await assert.rejects(client(f.url, undefined, access.ticket), /discord/)
  const rejoin = (await (await f.user()).cmd('activity')).state!
  assert.equal(rejoin.players[me]?.name, 'Sofia')
  assert.equal(rejoin.me, me)
  assert.equal(rejoin.code, code)
  assert.equal(rejoin.game?.id, game.id)
  assert.equal((await (await client(f.url, web.cookie)).cmd('sync', { code })).state!.game?.id, game.id)
})
test('Public terms, privacy and installation are readable without a session', async (t) => {
  const f = await boot(t, undefined, 'disabled')
  for (const path of ['/terms', '/privacy', '/discord']) {
    // Shared links may still carry the former language option.
    for (const query of ['', '?lang=bn']) {
      const response = await fetch(f.url + path + query)
      assert.equal(response.status, 200)
      assert(!response.headers.has('set-cookie'))
      const html = await response.text()
      assert(html.includes('<html lang="en">'))
      assert(html.includes('https://ludo.cloudclone.io' + path))
      // Data for search engines is allowed there, a script that runs is not.
      const data = path === '/discord' ? '<script type="application/ld+json">' : '<none>'
      assert(!html.replace(data, '').includes('<script'))
      if (path === '/discord')
        assert(html.includes('https://discord.com/oauth2/authorize?client_id=1583509243405795360'))
      else {
        assert(html.includes('href="https://www.bakul.tech/contact"'))
        assert(!html.includes('mailto:') && !html.includes('@'))
      }
    }
  }
})
test('Discord lobby switch is atomic, retry-safe and keeps the Activity with its remaining host', async (t) => {
  const f = await boot(t)
  const h = await f.user(),
    second = await f.user('102')
  const { code: fromCode, me } = (await h.cmd('activity')).state!
  await second.cmd('activity')
  const web = await client(f.url)
  const { code, v } = (await web.cmd('create', { name: 'Guest' })).state!
  await f.lock(code, v)
  assert.equal((await h.cmd('activity', { code })).error, 'seat')
  assert.equal((await h.cmd('activity', { code, fromCode: code })).error, 'seat')
  assert.equal((await h.cmd('activity', { code: 'AAAAAA', fromCode })).error, 'expired')
  assert.equal((await h.cmd('activity', { code, fromCode })).error, 'locked')
  assert((await h.cmd('sync')).state!.players[me]?.host)
  await f.lock(code, (await web.cmd('sync')).state!.v)
  const action = randomUUID()
  const switched = (await h.cmd('activity', { code, fromCode, action })).state!
  assert.equal(switched.code, code)
  assert.equal(switched.activityRoom, false)
  assert.equal((await h.cmd('activity', { code, fromCode, action })).state!.v, switched.v)
  assert.equal((await h.cmd('sync', { code: fromCode })).error, 'seat')
  const former = (await second.cmd('sync')).state!
  assert.equal(former.players[me], null)
  assert(former.players[former.me]?.host)
  assert.equal((await (await f.user('103')).cmd('activity')).state!.code, fromCode)
  await web.cmd('sync')
  assert((await web.cmd('start')).state?.game)
  assert.equal((await h.cmd('activity', { code: fromCode, fromCode: code })).error, 'started')
  assert((await h.cmd('sync')).state?.game)
})
test('Discord new game keeps the live Activity, works by code and recovers the same private host once', async (t) => {
  const f = await boot(t)
  const host = await f.user(),
    friend = await f.user('102'),
    web = await client(f.url)
  const first = (await host.cmd('activity')).state!
  await friend.cmd('activity')
  await host.cmd('sync')
  const game = (await host.cmd('start')).state!.game!
  const create = { newTable: true as const, code: undefined, action: randomUUID() }
  assert.equal((await host.cmd('activity', create)).error, 'seat')
  assert.equal((await web.cmd('activity', create)).error, 'session')
  assert.equal((await web.cmd('create', create)).error, 'invalid')
  await host.cmd('leave')
  assert.equal((await host.cmd('activity', { ...create, code: first.code })).error, 'invalid')
  const table = (await host.cmd('activity', create)).state!
  assert.notEqual(table.code, first.code)
  assert.equal(table.game, null)
  assert.equal(table.activityRoom, false)
  assert(table.players[table.me]?.host && table.activitySeat)
  assert(!JSON.stringify(table).includes('activityCreation'))
  assert.equal((await host.cmd('activity', create)).state?.code, table.code)
  assert.equal((await host.cmd('activity', { ...create, action: randomUUID() })).error, 'seat')
  assert.equal((await (await f.user('103')).cmd('activity')).error, 'started')
  assert.equal((await friend.cmd('sync')).state!.game?.id, game.id)
  assert((await web.cmd('join', { name: 'Dawn', code: table.code })).state)
  const invited = await f.user('104')
  assert.equal((await invited.cmd('activity', { code: table.code })).state?.code, table.code)
  host.s.disconnect()
  await wait()
  const back = await f.user()
  assert.equal((await back.cmd('activity', create)).state?.me, table.me)
  assert.equal(back.v.code, table.code)
  assert.equal(back.v.players.filter(Boolean).length, 3)
  await back.cmd('leave')
  assert.equal((await back.cmd('activity', create)).error, 'seat')
  assert.equal((await back.cmd('activity', { code: undefined })).state?.game?.id, game.id)
})
test('Play new game after the last player leaves gives friends a fresh native Discord table', async (t) => {
  const f = await boot(t)
  const host = await f.user()
  const old = (await host.cmd('activity')).state!
  await host.cmd('leave')
  const table = (await host.cmd('activity', { newTable: true, code: undefined })).state!
  assert.notEqual(table.code, old.code)
  assert(table.activityRoom && table.players[table.me]?.host)
  assert.equal((await (await f.user('102')).cmd('activity')).state?.code, table.code)
})
test('New games replace an explicitly abandoned match but keep detached players and old codes recoverable', async (t) => {
  const f = await boot(t)
  const host = await f.user(),
    other = await f.user('102')
  const first = (await host.cmd('activity')).state!
  await other.cmd('activity')
  await host.cmd('sync')
  const id = (await host.cmd('start')).state!.game!.id
  await host.cmd('leave')
  other.s.disconnect()
  await wait()
  const fresh = { newTable: true as const, code: undefined }
  const second = (await host.cmd('activity', fresh)).state!
  assert.equal(second.activityRoom, false)
  const back = await f.user('102')
  assert.equal((await back.cmd('activity')).state?.game?.id, id)
  await host.cmd('leave')
  await back.cmd('leave')
  const third = (await host.cmd('activity', fresh)).state!
  assert(third.activityRoom && third.players[third.me]?.host)
  assert.notEqual(third.code, first.code)
  assert.equal((await (await f.user('103')).cmd('activity')).state?.code, third.code)
  assert.equal((await back.cmd('activity', { code: first.code })).state?.game?.id, id)
  assert.equal(back.v.activityRoom, false)
  assert.equal((await (await f.user('104')).cmd('activity')).state?.code, third.code)
})
test('Full room keeps the original Discord host, duplicate windows stay in their own rooms', async (t) => {
  const f = await boot(t)
  const d = await f.user(),
    tab = await f.user()
  const { code: fromCode } = (await d.cmd('activity')).state!
  await tab.cmd('activity')
  const host = await client(f.url)
  const { code } = (await host.cmd('create', { name: 'Web' })).state!
  for (let i = 0; i < 3; i++) await (await client(f.url)).cmd('join', { code, name: 'Guest ' + i })
  assert.equal((await d.cmd('activity', { code, fromCode })).error, 'full')
  assert.equal((await d.cmd('sync')).state?.code, fromCode)
  const next = (await (await client(f.url)).cmd('create', { name: 'Next' })).state!
  assert.equal((await d.cmd('activity', { code: next.code, fromCode })).state?.code, next.code)
  const original = (await tab.cmd('sync')).state!
  assert.equal(original.code, fromCode)
  assert(original.players[original.me]?.online)
  assert.equal((await d.cmd('sync', { code: fromCode })).error, 'seat')
})
test('a different Activity offers only the current Discord account its unfinished games and keeps a lobby on failed recovery', async (t) => {
  const f = await boot(t)
  const host = await client(f.url)
  const { code } = (await host.cmd('create', { name: 'Web friend' })).state!
  const guest = await f.user()
  const { me } = (await guest.cmd('activity', { code })).state!
  await host.cmd('sync')
  const { id } = (await host.cmd('start')).state!.game!
  guest.s.disconnect()
  await wait()
  const fresh = await f.user('101', '43', 'i-next')
  const { code: fromCode } = (await fresh.cmd('activity')).state!
  const list = await fresh.s.timeout(2000).emitWithAck('activityMatches')
  assert.equal(list.length, 1)
  assert.equal(list[0].resumeId, id)
  assert.equal(list[0].seat, me)
  assert.equal(list[0].code, code)
  const stranger = await f.user('102')
  for (const outsider of [host, stranger])
    assert.deepEqual(await outsider.s.timeout(2000).emitWithAck('activityMatches'), [])
  assert.equal((await stranger.cmd('activity', { code, resumeId: id })).error, 'expired')
  assert.equal((await fresh.cmd('activity', { code, fromCode, resumeId: randomUUID() })).error, 'expired')
  assert.equal((await fresh.cmd('sync', { code: fromCode })).state?.code, fromCode)
  const back = (await fresh.cmd('activity', { code, fromCode, resumeId: id })).state!
  assert.equal(back.me, me)
  assert.equal(back.game?.id, id)
  assert.deepEqual(await fresh.s.timeout(2000).emitWithAck('activityMatches'), [])
  await fresh.cmd('leave')
  const newer = (await fresh.cmd('activity', { newTable: true, code: undefined })).state!
  assert.notEqual(newer.code, code)
  const again = (await fresh.cmd('activity', { code, fromCode: newer.code, resumeId: id })).state!
  assert.equal(again.me, me)
  assert.equal(again.game?.id, id)
})

test('A private seat hint only restores its owner in the same Activity and expires on leave', async (t) => {
  const f = await boot(t)
  const web = await client(f.url)
  const { code } = (await web.cmd('create', { name: 'Host' })).state!
  const d = await f.user()
  const { activitySeat, me } = (await d.cmd('activity', { code })).state!
  assert(activitySeat && /^[a-f0-9]{64}$/.test(activitySeat))
  assert.equal((await web.cmd('sync')).state?.activitySeat, undefined)
  d.s.disconnect()
  await wait()
  const other = await f.user('102')
  const native = (await other.cmd('activity', { activitySeat })).state!
  assert.notEqual(native.code, code)
  assert.equal(native.activitySeat, undefined)
  const elsewhere = await f.user('101', '43', 'i-other')
  assert.notEqual((await elsewhere.cmd('activity', { activitySeat })).state?.code, code)
  const reload = await f.user()
  const restored = (await reload.cmd('activity', { activitySeat })).state!
  assert.equal(restored.code, code)
  assert.equal(restored.me, me)
  await reload.cmd('leave')
  assert.equal((await reload.cmd('activity', { activitySeat })).state?.code, native.code)
})

test('web and Discord viewers follow a full match without a seat, private chat, controls or a turn change', async (t) => {
  const f = await boot(t)
  const h = await f.user(),
    p = await client(f.url),
    p2 = await client(f.url),
    p3 = await client(f.url)
  const { code } = (await h.cmd('activity')).state!
  for (const [i, a] of [p, p2, p3].entries()) await a.cmd('join', { code, name: 'player' + i })
  const web = await client(f.url)
  const dc = await f.user('105')
  assert.equal((await dc.cmd('activity')).error, 'full')
  const before = (await h.cmd('sync')).state!
  assert.equal((await web.cmd('spectate', { code })).state?.spectating, true)
  assert.equal((await dc.cmd('spectate')).state?.viewers, 2)
  assert.equal((await web.cmd('spectate', { code })).state?.viewers, 2)
  assert.equal(web.v.me, -1)
  assert.equal(web.v.players.filter(Boolean).length, 4)
  const token = dc.v.activitySeat
  assert(token)
  const received: string[] = []
  web.s.onAny((name, ...args) => received.push(name + JSON.stringify(args)))
  await p.cmd('chat', { body: 'seated players only' })
  await p.cmd('react', { emoji: 1 })
  await wait()
  assert(!received.join().includes('seated players only'))
  assert(received.join().includes('reaction'))
  assert.equal(h.v.v, before.v)
  assert(!(await h.cmd('start')).error)
  await wait()
  const g = h.v.game!
  assert.equal(web.v.game?.id, g.id)
  for (const cmd of [
    'roll',
    'move',
    'join',
    'sync',
    'chat',
    'history',
    'profile',
    'rules',
    'rematch',
    'start',
    'leave',
    'audience',
    'create',
  ] as const) {
    const r = await web.cmd(cmd, { body: 'x', token: 0, emoji: 0, open: false })
    assert.equal(r.error, 'observer', cmd)
    assert(!r.state && !r.messages)
  }
  const cheer = await web.cmd('react', { emoji: 0 })
  assert.equal(cheer.error, undefined, 'spectators can react')
  assert(!cheer.state && !cheer.messages)
  assert.equal((await p.cmd('audience', { open: false })).error, 'host')
  assert.equal((await h.cmd('spectate')).error, 'playing')
  const actor = [h, p, p2, p3].find((o) => o.v.me === g.turn)!
  f.advance(1200)
  assert(!(await actor.cmd('roll')).error)
  await wait()
  assert.equal(web.v.game?.last?.die, actor.v.game?.last?.die)
  assert.equal(dc.v.game?.deadline, actor.v.game?.deadline)
  assert.doesNotMatch(
    received.join(),
    /"(uid|subjects|weights|controls|links|arrivals|sender|watch|adminPause|muted)":/,
  )
  assert.equal((await f.report()).online, 4)
  dc.s.disconnect()
  await wait()
  const restored = await f.user('105')
  assert.equal((await restored.cmd('spectate', { activitySeat: token })).state?.code, code)
  assert.equal((await restored.cmd('unwatch')).error, undefined)
  const removed = new Promise((resolve) => web.s.once('gone', resolve))
  await h.cmd('sync')
  assert(!(await h.cmd('audience', { open: false })).error)
  assert.equal(await removed, code)
  assert.equal((await web.cmd('spectate', { code })).error, 'private')
  assert(!(await h.cmd('audience', { open: true })).error)
  assert.equal((await web.cmd('spectate', { code })).state?.viewers, 1)
  web.s.disconnect()
  await wait()
  assert.equal((await h.cmd('sync')).state?.viewers, 0)
})

test('Discord viewer switches only after validation, keeps the original lobby on failure, and cannot keep the watched table alive', async (t) => {
  const f = await boot(t)
  const h = await f.user()
  const initial = (await h.cmd('activity')).state!
  const other = await client(f.url)
  const target = (await other.cmd('create', { name: 'Browser' })).state!
  const q = { code: target.code, fromCode: initial.code }
  await other.cmd('audience', { open: false })
  assert.equal((await h.cmd('spectate', q)).error, 'private')
  assert.equal((await h.cmd('sync')).state?.code, initial.code)
  await other.cmd('audience', { open: true })
  assert.equal((await h.cmd('spectate', q)).state?.me, -1)
  assert.equal((await fetch(f.url + '/api/room/' + initial.code)).status, 404)
  const gone = new Promise((resolve) => h.s.once('gone', resolve))
  await other.cmd('leave')
  assert.equal(await gone, target.code)
  assert.equal((await fetch(f.url + '/api/room/' + target.code)).status, 404)
})

test('an audience restriction survives a host toggle and clears on release', async (t) => {
  const f = await boot(t)
  const h = await f.user()
  await h.cmd('activity')
  const { code, v } = h.v
  await f.lock(code, v, 'disableSpectators')
  await h.cmd('sync')
  assert.equal(h.v.viewingLocked, true)
  assert.equal((await h.cmd('audience', { open: true })).error, 'private')
  const w = await client(f.url)
  assert.equal((await w.cmd('spectate', { code })).error, 'private')
  await f.lock(code, h.v.v, 'enableSpectators')
  assert.equal((await w.cmd('spectate', { code })).state?.viewers, 1)
})

test('the leaderboard shows a Discord display name and photo, never the account, and removes both on request', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'plates-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const file = join(dir, 'game.sqlite')
  const app = await boot(t, file)
  const ids = ['881230000000000101', '881230000000000102']
  // Longer than the sixteen letters a name has in the game.
  const shown = ['Captain Nightfall of the East', 'Mira']
  ids.forEach((id, i) => app.names.set(id, shown[i]))
  const [a, b] = [await app.user(ids[0]), await app.user(ids[1])]
  await a.cmd('activity')
  await b.cmd('activity')
  await a.cmd('sync')
  const read = async (p = a) => (await p.s.timeout(3000).emitWithAck('standings', 'all')) as Standings
  const finish = async () => {
    let v = (await a.cmd('start')).state!
    while (v.game!.phase !== 'finished') {
      app.advance(Math.max(0, v.game!.ready + 10 - app.now()))
      const g = v.game!
      v = (
        await (a.v.me === g.turn ? a : b).cmd(g.phase === 'roll' ? 'roll' : 'move', {
          id: g.id,
          v: v.v,
          token: g.phase === 'move' ? choose(g) : undefined,
        })
      ).state!
    }
  }
  await a.cmd('rules', { rules: { ...defaults, sprint: true } })
  await finish()
  let board = await read()
  for (let i = 0; i < 40 && board.rows.some((x) => !x.photo); i++) {
    await wait(25)
    board = await read()
  }
  assert.deepEqual(board.rows.map((x) => x.name).sort(), shown)
  // No ID, username, server or address of a picture in any answer.
  assert.doesNotMatch(JSON.stringify(board), /8812300|Player|avatars|Club|person|username/)
  const mine = board.me!
  assert.match(mine.photo!, /^[a-f0-9]{64}$/)
  const photo = await fetch(app.url + '/portraits/' + mine.photo)
  assert.equal(photo.status, 200)
  assert.equal(photo.headers.get('content-type'), 'image/png')
  assert.deepEqual(
    [...photo.headers].filter(([, v]) => /8812300/.test(v)),
    [],
  )
  const db = new DatabaseSync(file, { readOnly: true })
  t.after(() => db.close())
  // The fixture's username repeats the ID, so look for it outside the name fields.
  const stored = () => db.prepare('SELECT person,id,source,hex(body) AS body FROM podium_photo').all()
  assert.equal(stored().length, 2)
  assert.doesNotMatch(JSON.stringify(stored()), /8812300|avatars/)
  const hide = await a.s.timeout(3000).emitWithAck('nameplate', { show: false })
  assert.deepEqual(hide, { shown: false })
  assert.equal(stored().length, 1)
  assert.equal((await fetch(app.url + '/portraits/' + mine.photo)).status, 404)
  const seen = await read(b)
  assert(!JSON.stringify(seen).includes(shown[0]))
  assert.equal(seen.rows.filter((x) => x.tag).length, 1)
  assert.equal(db.prepare('SELECT count(*) AS n FROM podium WHERE name IS NULL').get()!.n, 1)
  await a.s.timeout(3000).emitWithAck('nameplate', { show: true, name: 'Someone else' })
  await wait(120)
  board = await read()
  assert.equal(board.me!.name, shown[0])
  assert.match(board.me!.photo!, /^[a-f0-9]{64}$/)
  assert.notEqual(board.me!.photo, mine.photo)
  await app.close()
  assert.equal(stored().length, 2)

  // Scores saved by an earlier version have no name. One of the two players chose to hide.
  const old = new DatabaseSync(file)
  const [one, two] = ids.map((id) =>
    String(old.prepare('SELECT person FROM match_players WHERE username=?').get('Player ' + id)!.person),
  )
  old.exec('UPDATE podium SET name=NULL,face=NULL; DELETE FROM podium_photo')
  old.prepare('INSERT INTO podium_private VALUES(?,?)').run(one, app.now())
  old.close()
  const next = await boot(t, file)
  const guest = await client(next.url)
  const rows = async () =>
    ((await guest.s.timeout(3000).emitWithAck('standings', 'sprint')) as Standings).rows.map((x) => ({
      name: x.name,
      tag: !!x.tag,
      photo: !!x.photo,
    }))
  const find = async (name: string) => (await rows()).find((x) => x.name === name)
  // The saved username appears at once, the hidden player stays hidden.
  assert.deepEqual(await find('Player ' + ids[1]), { name: 'Player ' + ids[1], tag: false, photo: false })
  assert.equal((await rows()).filter((x) => x.tag).length, 1)
  assert(!(await find('Player ' + ids[0])))
  // The player opens the game under a new name. Nobody has to finish a match for it.
  next.names.set(ids[1], 'Mira the Second')
  next.names.set(ids[0], 'Still Hidden')
  await next.user(ids[0])
  await next.user(ids[1])
  for (let i = 0; i < 40 && !(await find('Mira the Second'))?.photo; i++) await wait(25)
  assert.deepEqual(await find('Mira the Second'), { name: 'Mira the Second', tag: false, photo: true })
  assert(!(await find('Still Hidden')))
  assert.deepEqual(
    db
      .prepare('SELECT DISTINCT p.name FROM podium p JOIN match_players m ON m.id=p.player WHERE m.person=?')
      .all(two),
    [{ name: 'Mira the Second' }].map((x) => Object.assign(Object.create(null), x)),
  )
})
