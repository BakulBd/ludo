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
import { fixture } from './discord-fixture.ts'

async function boot(t: TestContext, file = ':memory:', mode = 'signed') {
  let now = Date.now()
  const clock = () => now
  const { config, signed } = fixture(clock)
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
  async function lock(code: string, v: number) {
    let cookie = ''
    const post = (path: string, data: object) =>
      fetch(url + '/api/admin/' + path, {
        method: 'POST',
        headers: { origin, 'content-type': 'application/json', cookie },
        body: JSON.stringify(data),
      })
    const login = await post('login', { username: process.env.ADMIN_USERNAME || 'Bakul', password })
    cookie = login.headers.get('set-cookie')!.split(';')[0]
    assert.equal((await post('manage', { code, v, cmd: 'lock', a: 0, b: 0 })).status, 200)
  }
  return {
    url,
    signed,
    async report(): Promise<Report> {
      const login = await fetch(url + '/api/admin/login', {
        method: 'POST',
        headers: { origin, 'content-type': 'application/json' },
        body: JSON.stringify({ username: process.env.ADMIN_USERNAME || 'Bakul', password }),
      })
      const cookie = login.headers.get('set-cookie')!.split(';')[0]
      return (await fetch(url + '/api/admin/report', { headers: { cookie } })).json()
    },
    exchange,
    access,
    user,
    lock,
    close: server.close,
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
  const report = await f.report()
  assert.equal(report.health.discordConnections, 2)
  assert.equal(report.health.measured, 3)
  assert.equal(report.health.peakConnections, 3)
  assert(report.health.median! > 0 && report.health.p95! >= report.health.median!)
  const { links } = report.rooms[0]
  assert.equal(links[me]?.platform, 'Discord')
  assert.equal(links[me]?.sessions, 2)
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
test('Public terms, privacy and installation are readable without a session, in English and Bangla', async (t) => {
  const f = await boot(t, undefined, 'disabled')
  for (const path of ['/terms', '/privacy', '/discord']) {
    for (const bn of [false, true]) {
      const response = await fetch(f.url + path + (bn ? '?lang=bn' : ''))
      assert.equal(response.status, 200)
      assert(!response.headers.has('set-cookie'))
      const html = await response.text()
      assert(html.includes('<html lang="' + (bn ? 'bn' : 'en') + '">'))
      assert(html.includes('https://ludo.cloudclone.io' + path))
      assert(!html.includes('<script'))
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
