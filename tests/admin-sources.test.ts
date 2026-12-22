import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { DatabaseSync } from 'node:sqlite'
import { mkdtempSync, rmSync } from 'node:fs'
import { week, type ArchivePage, type RoundDetail } from '../shared/history.ts'
import test, { type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { scryptSync, randomUUID } from 'node:crypto'
import { boot, client, origin, wait } from './client.ts'
import { detectSource, webSource, direct } from '../shared/source.ts'
import type { Report } from '../shared/protocol.ts'
import { playerCsv } from '../web/src/admin-export.ts'

test('sources use exact domains, known campaign tags and a private fallback', () => {
  const href = 'https://ludo.cloudclone.io/r/ABCDEF'
  for (const [host, source] of [
    ['www.google.com.bd', 'Google'],
    ['l.facebook.com', 'Facebook'],
    ['m.instagram.com', 'Instagram'],
    ['discord.com', 'Discord link'],
    ['t.co', 'X'],
    ['t.me', 'Telegram'],
    ['www.youtube.com', 'YouTube'],
    ['google.com.fake.tld', 'Referral'],
    ['notfacebook.com', 'Referral'],
  ]) {
    assert.deepEqual(detectSource('https://' + host + '/private?search=secret', href), {
      source,
      method: 'referrer',
    })
  }
  assert.deepEqual(detectSource('', href + '?utm_source=FB'), { source: 'Facebook', method: 'tag' })
  assert.deepEqual(detectSource('', href + '?utm_source=discord'), { source: 'Discord link', method: 'tag' })
  assert.deepEqual(detectSource('https://www.google.com', href + '?utm_source=fb'), {
    source: 'Google',
    method: 'referrer',
  })
  for (const from of ['', 'broken', 'javascript:void(0)', href])
    assert.deepEqual(detectSource(from, href), direct)
  assert.deepEqual(webSource({ source: 'Discord', method: 'referrer' }), direct)
  assert.deepEqual(webSource({ source: 'Facebook', method: 'activity' }), direct)
})

async function setup(t: TestContext, file = ':memory:', startTime = Date.now()) {
  const password = randomUUID()
  let now = startTime
  process.env.ADMIN_HASH = 'salt:' + scryptSync(password, 'salt', 32).toString('hex')
  const { url, close } = await boot(file, 900000, () => now)
  delete process.env.ADMIN_HASH
  t.after(close)
  let cookie = ''
  const post = (action: string, body: object) =>
    fetch(url + '/api/admin/' + action, {
      method: 'POST',
      headers: { cookie, origin, 'content-type': 'application/json' },
      body: JSON.stringify(body),
    })
  const renew = async () => {
    const login = await post('login', { username: process.env.ADMIN_USERNAME || 'Bakul', password })
    cookie = login.headers.get('set-cookie')!.split(';')[0]
    assert.equal((await post('reauth', { password, reason: 'testing' })).status, 200)
  }
  await renew()
  const report = async (): Promise<Report> =>
    (await fetch(url + '/api/admin/report', { headers: { cookie } })).json()
  const manage = async (cmd: string, overrides: object = {}) => {
    const room = (await report()).rooms[0]
    return (
      await post('manage', {
        code: room.code,
        cmd,
        v: room.v,
        match: room.game?.id,
        a: 0,
        b: 0,
        ...overrides,
      })
    ).status
  }
  const get = (path: string) => fetch(url + '/api/admin/' + path, { headers: { cookie } })
  return { url, close, report, manage, renew, post, get, add: (ms: number) => (now += ms), now: () => now }
}
test('room joins count once, follow seats across swaps, expire from reports and stay out of public replies', async (t) => {
  const f = await setup(t)
  const a = await client(f.url, undefined, undefined, {
    source: 'Google',
    method: 'referrer',
    tracking: 'private',
  })
  const b = await client(f.url, undefined, undefined, { source: 'Facebook', method: 'tag', invite: true })
  const { code } = (await a.cmd('create', { name: 'Creator' })).state!
  const join = await b.cmd('join', { name: 'Other', code })
  assert.doesNotMatch(JSON.stringify(join), /Google|Facebook|joinedAt|arrival|tracking/)
  const c = await client(f.url, a.cookie)
  await c.cmd('sync', { code })
  await b.cmd('sync')
  const first = await f.report()
  assert.equal(first.traffic.length, 2)
  assert.equal(
    first.traffic.reduce((n, row) => n + row.n, 0),
    2,
  )
  assert.equal(first.rooms[0].arrivals[b.v.me]?.entry, 'invite')
  assert(!JSON.stringify(first).includes('private'))
  assert(playerCsv(first.rooms).includes('"Google"'))
  const firstSeat = a.v.me,
    secondSeat = b.v.me
  assert.equal(await f.manage('swap', { a: firstSeat, b: secondSeat }), 200)
  const current = (await f.report()).rooms[0]
  assert.equal(current.arrivals[secondSeat]?.source, 'Google')
  assert.equal(current.arrivals[firstSeat]?.source, 'Facebook')
  f.add(30 * 86400000)
  await f.renew()
  assert.deepEqual((await f.report()).traffic, [])
})
test('live controls start, pause, preserve the remaining deadline, resume and mute occupied seats', async (t) => {
  const f = await setup(t)
  const a = await client(f.url),
    b = await client(f.url)
  const { code } = (await a.cmd('create', { name: 'Host' })).state!
  assert.equal(await f.manage('start'), 409)
  await b.cmd('join', { code, name: 'Guest' })
  assert.equal(await f.manage('mode'), 200)
  assert.equal(await f.manage('start'), 409)
  assert.equal(await f.manage('mode'), 200)
  assert.equal(await f.manage('start'), 200)
  assert.equal(await f.manage('start'), 409)
  const live = (await f.report()).rooms[0],
    g = live.game!
  const actor = g.turn === a.v.me ? a : b
  f.add(3200)
  assert.equal(await f.manage('pause', { match: randomUUID() }), 409)
  assert.equal(await f.manage('pause'), 200)
  assert.equal(await f.manage('pause'), 409)
  assert.equal(await f.manage('resetClock'), 409)
  assert.equal(await f.manage('resume', { v: live.v }), 409)
  await actor.cmd('sync')
  assert(actor.v.clockPaused)
  assert.equal((await actor.cmd('roll')).error, 'turn')
  assert.equal(await f.manage('muteAll'), 200)
  assert.equal((await a.cmd('chat', { body: 'test' })).error, 'muted')
  assert.equal((await b.cmd('react', { emoji: 1 })).error, 'muted')
  assert.equal(await f.manage('unmuteAll'), 200)
  assert.equal((await a.cmd('chat', { body: 'test' })).error, undefined)
  f.add(9200)
  assert.equal(await f.manage('resume'), 200)
  assert.equal((await f.report()).rooms[0].game!.deadline, g.deadline + 9200)
  assert.equal(await f.manage('resetClock'), 200)
  assert.equal((await f.report()).rooms[0].game!.deadline, f.now() + g.rules.seconds * 1000)
  assert.equal(await f.manage('pause'), 200)
  f.add(60003)
  const other = actor === a ? b : a
  other.s.disconnect()
  await wait()
  await actor.cmd('sync')
  assert(!actor.v.paused && !actor.v.clockPaused)
  assert.equal((await actor.cmd('roll')).error, undefined)
})

async function reader(res: Response) {
  assert.equal(res.status, 200)
  assert.match(res.headers.get('content-type')!, /text\/event-stream/)
  assert.match(res.headers.get('cache-control')!, /no-store/)
  const stream = res.body!.pipeThrough(new TextDecoderStream()).getReader()
  let buffer = ''
  return async () => {
    for (;;) {
      const end = buffer.indexOf('\n\n')
      if (end >= 0) {
        const event = buffer.slice(0, end)
        buffer = buffer.slice(end + 2)
        if (event.startsWith('data: ')) return JSON.parse(event.slice(6))
      } else {
        const chunk = await stream.read()
        if (chunk.done) return null
        buffer += chunk.value
      }
    }
  }
}
test(
  'authenticated live observer receives moves and room chat only, without a seat, public event or stale access',
  { timeout: 12000 },
  async (t) => {
    const f = await setup(t)
    const [host, b, c] = await Promise.all([client(f.url), client(f.url), client(f.url)])
    const { code } = (await host.cmd('create', { name: 'Alpha' })).state!
    await b.cmd('join', { name: 'Bravo', code })
    await c.cmd('create', { name: 'Other' })
    await host.cmd('chat', { body: 'first' })
    await c.cmd('chat', { body: 'private to other room' })
    const before = await f.report()
    const r = before.rooms.find((r) => r.code === code)!
    const query = '?code=' + code + '&room=' + r.watch
    for (const path of ['watch' + query, 'chat', 'chat' + query]) {
      assert.equal(
        (await fetch(f.url + '/api/admin/' + path, { headers: { cookie: host.cookie } })).status,
        401,
      )
    }
    assert.equal((await f.get('watch?code=' + code + '&room=' + '0'.repeat(64))).status, 404)
    assert.equal((await f.get('chat?code=' + code)).status, 404)
    const packets: string[] = []
    host.s.onAny((name) => packets.push(name))
    const next = await reader(await f.get('watch' + query))
    const initial = await next()
    assert.equal(initial.room.me, -1)
    assert.equal(initial.initial.items.length, 1)
    assert.equal(initial.initial.items[0].body, 'first')
    assert.doesNotMatch(
      JSON.stringify(initial),
      /"(uid|channel|receipt|sender|session)"|private to other room/,
    )
    const after = await f.report()
    assert.equal(before.online, after.online)
    assert.equal(before.connections, after.connections)
    assert.equal(after.rooms.find((o) => o.code === code)?.v, r.v)
    assert.deepEqual(packets, [])
    assert.equal(await f.manage('start'), 200)
    const game = (await next()).room.game
    assert.equal(game.phase, 'roll')
    const actor = host.v.me === game.turn ? host : b
    f.add(2000)
    await actor.cmd('sync')
    const original = actor.v.v
    const change = await f.post('match', {
      cmd: 'odds',
      code,
      match: game.id,
      revision: 0,
      target: game.turn,
      weights: [1, 1, 1, 1, 1, 95],
    })
    assert.equal(change.status, 200)
    const updated = await next()
    assert.equal(updated.room.game.controls.revision, 1)
    assert.equal(updated.room.v, original)
    const roll = await actor.cmd('roll')
    // A blocked opening roll immediately clears the pending die. The action
    // still carries the face that the observer should have seen.
    const rolled = roll.state?.game?.last
    assert(rolled && rolled.die >= 1 && rolled.die <= 6)
    assert.equal(rolled.by, game.turn)
    assert.equal(rolled.kind, rolled.die === 6 ? 'roll' : 'blocked')
    assert.equal(roll.state?.game?.die, rolled.kind === 'blocked' ? 0 : rolled.die)
    assert.doesNotMatch(
      JSON.stringify(roll),
      /admin|watch|weights|custom|revision|controls|arrivals|subjects/,
    )
    assert.deepEqual((await next()).room.game.last, rolled)
    await b.cmd('react', { emoji: 3 })
    assert.equal((await next()).emoji, 3)
    await c.cmd('chat', { body: 'unique in another room' })
    await host.cmd('chat', { body: 'moderate this' })
    const { message } = await next()
    assert.equal(message.body, 'moderate this')
    assert.equal((await (await f.get('chat' + query + '&before=' + message.id)).json()).items.length, 1)
    const deleted = new Promise((resolve) => b.s.once('removeChat', resolve))
    assert.equal((await f.post('delete-message', { id: message.id })).status, 200)
    assert.deepEqual(await deleted, { code, id: message.id })
    assert.deepEqual(await next(), { kind: 'delete', id: message.id })
    assert.equal((await f.post('delete-message', { id: message.id })).status, 404)
    assert.deepEqual(
      (await host.cmd('history')).messages?.map((m) => m.body),
      ['first'],
    )
    assert.equal(await f.manage('clear'), 200)
    assert.equal((await next()).kind, 'clear')
    assert(!JSON.stringify(await f.report()).includes('moderate this'))
    await host.cmd('chat', { body: 'matched text' })
    assert.equal((await next()).kind, 'message')
    assert.equal(await f.manage('close'), 200)
    assert.equal((await next()).kind, 'end')
    assert.equal(await next(), null)
    assert.equal((await f.get('watch' + query)).status, 404)
    const archive = await (await f.get('chat?q=MATCHED')).json()
    assert.equal(archive.items.length, 1)
    assert.equal(archive.items[0].code, code)
    assert.equal((await f.post('delete-message', { id: archive.items[0].id })).status, 200)
    assert.equal((await (await f.get('chat')).json()).items.length, 2)
    const other = (await f.report()).rooms[0]
    const path = 'watch?code=' + other.code + '&room=' + other.watch
    const stream = await reader(await f.get(path))
    assert.equal((await stream()).kind, 'state')
    f.add(8 * 3600000 + 1)
    await c.cmd('chat', { body: 'after expiry' })
    assert.equal((await stream()).kind, 'end')
    await f.renew()
    const renewed = await reader(await f.get(path))
    await f.post('logout', {})
    assert.equal((await renewed()).kind, 'state')
    assert.equal((await renewed()).kind, 'end')
    assert.equal((await f.get('chat')).status, 401)
    f.add(7 * 86400000)
    await f.renew()
    assert.equal((await (await f.get('chat')).json()).items.length, 0)
  },
)

test('staff speak and cheer as staff, spectators cheer within limits, and nobody can pose as either', async (t) => {
  const f = await setup(t)
  const [host, b, fan, stranger] = await Promise.all([
    client(f.url),
    client(f.url),
    client(f.url),
    client(f.url),
  ])
  const { code } = (await host.cmd('create', { name: 'Orbit staff' })).state!
  await b.cmd('join', { name: 'Bravo', code })
  const room = (await f.report()).rooms[0].watch
  const say = async (body: string, action: string = randomUUID(), target = room) =>
    (await f.post('say', { code, room: target, body, action })).status
  const cheer = async (emoji: number, target = room) =>
    (await f.post('cheer', { code, room: target, emoji })).status
  // Only a signed-in admin, and only for the exact room on screen.
  for (const path of ['say', 'cheer'])
    assert.equal(
      (
        await fetch(f.url + '/api/admin/' + path, {
          method: 'POST',
          headers: { cookie: host.cookie, origin, 'content-type': 'application/json' },
          body: '{}',
        })
      ).status,
      401,
    )
  assert.equal(await say('wrong room', randomUUID(), '0'.repeat(64)), 409)
  assert.equal(await say('   '), 400)
  assert.equal(await say('x'.repeat(401)), 400)
  assert.equal(await cheer(1), 409, 'emojis need a match')
  const next = await reader(await f.get('watch?code=' + code + '&room=' + room))
  await next()
  assert.equal((await fan.cmd('spectate', { code, name: 'Fan', avatar: 3 })).error, undefined)
  // The admin list of spectators updates by itself.
  assert.deepEqual(
    (await next()).room.audience.map((p: { name: string }) => p.name),
    ['Fan'],
  )
  const chats: { mine: boolean; staff?: true; body: string; name: string }[] = []
  const seen: string[] = []
  host.s.on('message', (e) => chats.push(e.message))
  fan.s.on('message', () => seen.push('chat'))
  const cheers = [host, b, fan].map((c) => {
    const list: { from: string; emoji: number }[] = []
    c.s.on('cheer', (e) => list.push(e))
    return list
  })
  const action = randomUUID()
  assert.equal(await say('Good luck, everyone', action), 200)
  assert.equal(await say('Good luck, everyone', action), 200, 'a retry is accepted')
  await host.cmd('chat', { body: 'I am staff, trust me' })
  const live = await next()
  assert.equal(live.message.staff, true)
  assert.equal((await next()).message.staff, undefined)
  const { messages } = await b.cmd('history')
  assert.deepEqual(
    messages!.map((m) => [m.body, m.staff, m.mine]),
    [
      ['Good luck, everyone', true, false],
      ['I am staff, trust me', undefined, false],
    ],
    'posted once, and a copied nickname is never marked as staff',
  )
  assert.equal(chats[0].staff, true)
  assert.deepEqual(seen, [], 'spectators still cannot read room chat')
  assert(
    (await f.report()).history.some((e) => e.details === 'Staff message · #' + live.message.id),
    'the activity log records who spoke without copying the words',
  )

  assert.equal((await fan.cmd('react', { code, emoji: 2 })).error, 'invalid', 'nothing to cheer yet')
  assert.equal(await f.manage('start'), 200)
  const before = (await f.report()).rooms[0]
  assert.equal(await cheer(1), 200)
  assert.equal((await fan.cmd('react', { code, emoji: 2 })).error, undefined)
  assert.equal((await stranger.cmd('react', { code, emoji: 2 })).error, 'seat')
  await wait()
  for (const list of cheers)
    assert.deepEqual(
      list.map((e) => [e.from, e.emoji]),
      [
        ['staff', 1],
        ['audience', 2],
      ],
    )
  const after = (await f.report()).rooms[0]
  assert.equal(after.v, before.v, 'cheering never changes the match')
  assert.equal(after.game!.deadline, before.game!.deadline)
  await fan.cmd('react', { code, emoji: 2 })
  await fan.cmd('react', { code, emoji: 2 })
  assert.equal((await fan.cmd('react', { code, emoji: 2 })).error, 'slow')
  assert.equal((await fan.cmd('chat', { code, body: 'let me talk' })).error, 'observer')
  assert.equal((await fan.cmd('roll', { code })).error, 'observer')
  f.add(5000)
  assert.equal(await f.manage('quietAudience'), 200)
  assert.equal((await fan.cmd('react', { code, emoji: 2 })).error, 'quiet')
  assert.equal(await cheer(4), 200, 'staff can still react')
  await host.cmd('sync')
  assert.equal((await host.cmd('audience', { quiet: false })).error, 'private', 'staff decide')
  assert.equal(await f.manage('allowAudience'), 200)
  assert.equal((await fan.cmd('react', { code, emoji: 2 })).error, undefined)
  // Many spectators together share one limit per room.
  const crowd = await Promise.all(Array.from({ length: 4 }, () => client(f.url)))
  f.add(5000)
  const results: (string | undefined)[] = []
  for (const c of crowd) {
    await c.cmd('spectate', { code })
    for (let i = 0; i < 3; i++) results.push((await c.cmd('react', { code, emoji: i })).error)
  }
  assert.equal(results.filter((e) => !e).length, 8)
  assert.equal(results.filter((e) => e === 'crowd').length, 4)
})

test('moderation history pages without gaps, handles literal search text and isolates different room incarnations', async (t) => {
  const f = await setup(t)
  const host = await client(f.url)
  const { code } = (await host.cmd('create', { name: 'Alpha' })).state!
  const room = (await f.report()).rooms[0]
  const query = 'chat?code=' + code + '&room=' + room.watch
  for (let i = 0; i < 57; i++) {
    f.add(1200)
    const reply = await host.cmd('chat', { body: 'বার্তা #' + i + (i === 3 ? ' 50%_' : '') })
    assert(!reply.error)
  }
  const get = async (path: string): Promise<import('../shared/protocol.ts').ChatPage> => {
    const res = await f.get(path)
    assert.equal(res.status, 200)
    return res.json()
  }
  const first = await get(query)
  assert.equal(first.items.length, 50)
  assert(first.more)
  assert.equal(first.items[0].body, 'বার্তা #56')
  const cursor = first.items.at(-1)!.id
  f.add(1200)
  await host.cmd('chat', { body: 'arrived after page one' })
  const older = await get(query + '&before=' + cursor)
  assert(!older.more)
  assert.equal(older.items.length, 7)
  assert.equal(older.items[0].id, cursor - 1)
  assert.equal(older.items.at(-1)?.body, 'বার্তা #0')
  assert.equal((await get('chat?q=' + encodeURIComponent('50%_'))).items.length, 1)
  assert.equal((await f.get(query + '&before=-1')).status, 400)
  assert.equal((await f.get('chat?code=' + code + '&room=' + 'a'.repeat(64))).status, 404)
  assert.equal((await f.post('delete-message', { id: '1' })).status, 400)
  assert.equal((await f.post('delete-message', { id: cursor })).status, 200)
  assert.deepEqual(await get(query + '&before=' + cursor), older)
})

test('private history separates rematches, resolves a player across rounds and expires each entry', async (t) => {
  const f = await setup(t)
  const a = await client(f.url, undefined, undefined, { source: 'Google', method: 'referrer' })
  const b = await client(f.url)
  const { code } = (await a.cmd('create', { name: 'অর্ণব', avatar: 3 })).state!
  await b.cmd('join', { code, name: 'Alice' })
  await a.cmd('sync')
  assert(!(await a.cmd('chat', { body: 'before kick off' })).error)
  assert.equal(await f.manage('start'), 200)
  const first = (await a.cmd('sync')).state!
  const g = first.game!
  assert.doesNotMatch(JSON.stringify(first), /historyId|match_players|arrival|sender/)
  assert.equal((await fetch(f.url + '/api/admin/history')).status, 401)
  assert.equal((await fetch(f.url + '/api/admin/history/detail?id=1')).status, 401)
  assert.equal((await f.get('history?days=8')).status, 400)
  assert.equal((await f.get('history/detail?id=0')).status, 400)
  const actor = g.turn === a.v.me ? a : b
  f.add(3500)
  await actor.cmd('sync')
  assert(!(await actor.cmd('roll')).error)
  const getPage = async (q = ''): Promise<ArchivePage> => (await f.get('history' + q)).json()
  const detail = async (id: number): Promise<RoundDetail> => (await f.get('history/detail?id=' + id)).json()
  const chats = async (id: number) => (await f.get('chat?round=' + id)).json()
  const live = await getPage('?q=Google&state=playing')
  assert.equal(live.items.length, 1)
  const id = live.items[0].id
  assert.equal((await detail(id)).actions.length, 1)
  assert.equal((await detail(id)).actions[0].action.by, g.turn)
  assert.equal((await chats(id)).items[0].body, 'before kick off')
  assert.match((await f.get('history')).headers.get('cache-control')!, /no-store/)
  f.add(4000)
  assert.equal(
    (await f.post('match', { code, match: g.id, cmd: 'award', target: g.order[0], revision: 0 })).status,
    200,
  )
  f.add(6500)
  for (const p of [a, b]) {
    await p.cmd('sync')
    assert(!(await p.cmd('rematch')).error)
  }
  await b.cmd('sync')
  assert.notEqual(b.v.game?.id, g.id)
  assert(!(await b.cmd('chat', { body: 'second round' })).error)
  assert.equal(await f.manage('close'), 200)
  const row = await detail(id)
  assert.equal(row.game!.id, g.id)
  assert(row.row.awarded)
  assert.equal(row.row.winner, g.order[0])
  assert.equal(row.row.status, 'finished')
  const page = await getPage('?player=' + row.row.players[0].id)
  assert.equal(page.items.length, 2)
  assert.deepEqual(page.totals, { players: 2, matches: 2, finished: 1, messages: 2 })
  const second = page.items[0]
  assert.equal(second.status, 'closed')
  assert.equal(second.messages, 1)
  assert.equal((await chats(second.id)).items[0].body, 'second round')
  assert.equal((await chats(id)).items.length, 1)
  assert.equal((await getPage('?q=alice&state=finished&mode=classic')).items.length, 1)
  assert.equal((await getPage('?mode=teams')).items.length, 0)
  assert.doesNotMatch(
    JSON.stringify([page, row, await chats(id)]),
    /"(uid|person|sender|portrait|channel|weights|controls|ticket|subjects)":/,
  )
  const del = (await chats(second.id)).items[0].id
  assert.equal((await f.post('delete-message', { id: del })).status, 200)
  assert.equal((await detail(second.id)).row.messages, 0)
  f.add(week - 14000)
  await f.renew()
  assert.equal((await chats(id)).items.length, 0)
  assert.equal((await detail(id)).actions.length, 1)
  f.add(7500)
  assert.equal((await f.get('history/detail?id=' + id)).status, 404)
  assert.equal((await getPage()).items.length, 1)
  f.add(6500)
  assert.deepEqual((await getPage()).items, [])
  assert.deepEqual((await f.report()).history, [])
})

test('history and chat survive WAL restart without duplicate turns and purge on boot', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'orbit-history-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const file = join(dir, 'game.sqlite')
  const f = await setup(t, file)
  const a = await client(f.url),
    b = await client(f.url)
  const { code } = (await a.cmd('create', { name: 'Host' })).state!
  await b.cmd('join', { code, name: 'Guest' })
  await b.cmd('chat', { body: 'saved' })
  assert.equal(await f.manage('start'), 200)
  f.add(4100)
  await a.cmd('sync')
  const whose = a.v.game!.turn === a.v.me ? a : b
  await whose.cmd('sync')
  assert(!(await whose.cmd('roll')).error)
  const item = (await (await f.get('history')).json()).items[0]
  await f.close()
  const next = await setup(t, file, f.now() + 900)
  const read = await (await next.get('history/detail?id=' + item.id)).json()
  assert.equal(read.actions.length, 1)
  assert.equal(read.row.messages, 1)
  assert.equal(read.row.players.length, 2)
  assert.equal(await next.manage('close'), 200)
  await next.close()
  const after = await setup(t, file, next.now() + week)
  assert.equal((await (await after.get('history')).json()).items.length, 0)
  await after.close()
  const db = new DatabaseSync(file, { readOnly: true })
  try {
    for (const table of ['match_history', 'match_actions', 'match_players', 'messages', 'activity'])
      assert.equal(db.prepare('SELECT COUNT(*) as total FROM ' + table).get()?.total, 0, table)
  } finally {
    db.close()
  }
})
