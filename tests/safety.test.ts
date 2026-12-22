import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import express from 'express'
import { client, group, origin, wait, type Client } from './client.ts'
import { setup } from './desk.ts'
import { plain, safety, webhookAddress } from '../server/safety.ts'
import type { Ban, BanNotice, Inbox } from '../shared/safety.ts'
import type { PersonDetail } from '../shared/history.ts'
import type { Message, Report } from '../shared/protocol.ts'
import { activityOrigin } from '../shared/discord.ts'

type Desk = Awaited<ReturnType<typeof setup>>
const day = 86400000
const heard = <T>(c: Client, event: string) => new Promise<T>((ok) => c.s.once(event, ok))
async function confirm(f: Desk, cookie: string) {
  const res = await f.post('reauth', { password: f.passwords.owner, reason: 'moderation' }, cookie)
  assert.equal(res.status, 200)
}
const seatOf = (viewer: Client, seat: number) => viewer.v.players[seat]!.who!
const refused = async (url: string, cookie: string) => {
  try {
    const c = await client(url, cookie)
    c.s.disconnect()
    return undefined
  } catch (e) {
    assert(e instanceof Error)
    return e as Error & { data?: BanNotice }
  }
}

test('players and spectators can report others once per match, and only staff reads it', async (t) => {
  const f = await setup(t)
  const owner = await f.login()
  const [a, b, c] = await group(f.url, 3)
  const { code } = a.v
  const target = seatOf(a, b.v.me)
  assert.match(target, /^[a-f0-9]{12}$/)
  assert.equal(target, seatOf(c, b.v.me), 'everyone in the room sees the same id')
  assert.equal((await a.cmd('report', { who: target, reason: 'chat' })).error, undefined)
  // Again only corrects the reason.
  assert.equal((await a.cmd('report', { who: target, reason: 'name' })).error, undefined)
  assert.equal((await c.cmd('report', { who: target, reason: 'name' })).error, undefined)
  const w = await client(f.url)
  assert.equal((await w.cmd('spectate', { code, name: 'Watcher' })).error, undefined)
  assert.equal((await w.cmd('report', { code, who: target, reason: 'spoiling' })).error, undefined)

  // Not yourself, not somebody elsewhere, not without a reason, not from outside.
  assert.equal((await a.cmd('report', { who: seatOf(a, a.v.me), reason: 'chat' })).error, 'invalid')
  assert.equal((await a.cmd('report', { who: '0'.repeat(12), reason: 'chat' })).error, 'invalid')
  assert.equal((await a.cmd('report', { who: target })).error, 'invalid')
  const stranger = await client(f.url)
  assert.equal(
    (await stranger.cmd('report', { code, who: target, reason: 'chat' })).error,
    'invalid',
    'only from inside the room',
  )
  // Free text is refused.
  assert.equal((await a.cmd('report', { who: target, reason: 'custom words' as 'chat' })).error, 'invalid')

  const inbox = await f.json<Inbox>('inbox', owner)
  assert.equal(inbox.reports.length, 1)
  assert.deepEqual(
    { ...inbox.reports[0], id: 0, player: 0, last: 0 },
    {
      id: 0,
      player: 0,
      last: 0,
      name: 'player1',
      avatar: 0,
      people: 3,
      reasons: { spoiling: 1, name: 2 },
      room: code,
    },
  )
  assert.equal(inbox.webhook, false)
  assert.equal((await f.json<Report>('report?parts=', owner)).inbox, 1)
  const page = await f.json<PersonDetail>('player?id=' + inbox.reports[0].player, owner)
  assert.equal(page.name, 'player1')
  assert.equal(page.reports, 3)
  assert.equal(page.ban, undefined)

  // No identifier leaves the server.
  const texts = JSON.stringify([inbox, page])
  const raw = new DatabaseSync(f.file, { readOnly: true })
  for (const row of raw.prepare('SELECT person,reporter FROM reports').all())
    for (const v of Object.values(row)) assert(!texts.includes(String(v)))
  raw.close()

  // Finished items move to the other list. A later report opens the player again.
  const { id, last } = inbox.reports[0]
  assert.equal((await f.post('inbox', { kind: 'report', id, last }, owner)).status, 200)
  assert.equal((await f.post('inbox', { kind: 'report', id, last }, owner)).status, 409)
  assert.equal((await f.json<Inbox>('inbox', owner)).reports.length, 0)
  assert.equal((await f.json<Inbox>('inbox?done=1', owner)).reports[0].people, 3)
  assert.equal((await f.json<Report>('report?parts=', owner)).inbox, 0)
})

test('one person cannot flood the inbox', async (t) => {
  const f = await setup(t)
  const [a, b] = await group(f.url, 2)
  const report = () => a.cmd('report', { who: seatOf(a, b.v.me), reason: 'other' })
  for (let i = 0; i < 5; i++) assert.equal((await report()).error, undefined)
  assert.equal((await report()).error, 'slow')
  f.add(600001)
  assert.equal((await report()).error, undefined)
})

test('chat names its sender with the same id as the seat, now and in the history', async (t) => {
  const f = await setup(t)
  const [a, b] = await group(f.url, 2)
  const arrival = heard<{ message: Message }>(b, 'message')
  await a.cmd('chat', { body: 'Hello' })
  const { message } = await arrival
  assert.equal(message.who, seatOf(b, a.v.me))
  const { messages } = await b.cmd('history')
  assert.equal(messages![0].who, message.who)
  // The same people in another room have other ids.
  const before = message.who
  await a.cmd('leave')
  await b.cmd('leave')
  const again = await client(f.url, a.cookie)
  await again.cmd('create', { name: 'player0' })
  assert.notEqual(seatOf(again, again.v.me), before)
})

test('only the owner can ban, and only after confirming the password', async (t) => {
  const f = await setup(t)
  const cookies = {
    owner: await f.login(),
    moderator: await f.login('moderator'),
    viewer: await f.login('viewer'),
  }
  const body = { player: 1, days: 1, reason: 'chat' }
  for (const [path, args] of [
    ['ban', body],
    ['unban', { id: 1 }],
    ['inbox', { kind: 'alert', id: 1, last: 1 }],
  ] as const) {
    assert.equal((await f.post(path, args)).status, 401, path)
    assert.equal((await f.post(path, args, cookies.moderator)).status, 403, path)
    assert.equal((await f.post(path, args, cookies.viewer)).status, 403, path)
  }
  for (const path of ['inbox', 'bans']) {
    assert.equal((await f.get(path)).status, 401)
    assert.equal((await f.get(path, cookies.moderator)).status, 403)
    assert.equal((await f.get(path, cookies.viewer)).status, 403)
    assert.equal((await f.get(path, cookies.owner)).status, 200)
  }
  for (const role of ['moderator', 'viewer'] as const)
    assert.equal((await f.json<Report>('report?parts=', cookies[role])).inbox, 0)
  assert.equal((await f.post('ban', body, cookies.owner)).status, 428)
  assert.equal((await f.post('unban', { id: 1 }, cookies.owner)).status, 428)
  await confirm(f, cookies.owner)
  assert.equal((await f.post('ban', body, cookies.owner)).status, 404)
  assert.equal((await f.post('ban', { ...body, days: 2 }, cookies.owner)).status, 400)
  assert.equal((await f.post('ban', { ...body, reason: 'words' }, cookies.owner)).status, 400)
  assert.equal((await f.post('unban', { id: 1 }, cookies.owner)).status, 404)
})

test('a ban closes every door at once, ends by itself and survives a restart', async (t) => {
  const f = await setup(t)
  const owner = await f.login()
  await confirm(f, owner)
  const [a, b, c] = await group(f.url, 3)
  const { code } = a.v
  await a.cmd('start')
  // The same person also watches from a second tab.
  const [x] = await group(f.url, 1)
  const second = await client(f.url, b.cookie)
  assert.equal((await second.cmd('spectate', { code: x.v.code, name: 'player1' })).error, undefined)
  const page = await f.json<PersonDetail>(`player?code=${code}&seat=${b.v.me}`, owner)
  const told = [heard<BanNotice>(b, 'banned'), heard<BanNotice>(second, 'banned')]
  const cut = [heard(b, 'disconnect'), heard(second, 'disconnect')]
  const start = Date.now()
  assert.equal((await f.post('ban', { player: page.id, days: 1, reason: 'spoiling' }, owner)).status, 200)
  const [notice] = await Promise.all(told)
  assert.equal(notice.reason, 'spoiling')
  assert(Math.abs(notice.until - start - day) < 60000)
  await Promise.all(cut)
  await wait(50)
  // The others go on without waiting for a return.
  assert.equal(a.v.players[b.v.me]!.left, true)
  assert.equal(a.v.players[c.v.me]!.left, false)
  assert.equal((await f.json<Report>('report?parts=rooms', owner)).rooms.length, 2)

  const error = await refused(f.url, b.cookie)
  assert.equal(error?.message, 'banned')
  assert.deepEqual(error?.data, notice)
  const { items } = await f.json<{ items: Ban[] }>('bans', owner)
  assert.deepEqual([items.length, items[0].name, items[0].reason], [1, 'player1', 'spoiling'])
  const banned = await f.json<PersonDetail>('player?id=' + page.id, owner)
  assert.deepEqual(banned.ban, { ...notice, id: items[0].id })
  const raw = new DatabaseSync(f.file, { readOnly: true })
  const [row] = raw.prepare('SELECT * FROM bans').all()
  raw.close()
  assert.match(String(row.person), /^[a-f0-9]{64}$/)
  assert(!JSON.stringify(items).includes(String(row.person)))

  await f.restart()
  assert.equal((await refused(f.url, b.cookie))?.message, 'banned')
  assert.equal(await refused(f.url, a.cookie), undefined)
  f.add(day + 1)
  assert.equal(await refused(f.url, b.cookie), undefined, 'the ban is over')
})

test('a ban can be lifted, and gives up a lobby seat and a place in line', async (t) => {
  const f = await setup(t)
  const owner = await f.login()
  await confirm(f, owner)
  const [a, b] = await group(f.url, 2)
  const page = await f.json<PersonDetail>(`player?code=${a.v.code}&seat=${b.v.me}`, owner)
  assert.equal((await f.post('ban', { player: page.id, days: 0, reason: 'chat' }, owner)).status, 200)
  await wait(50)
  assert.equal(a.v.players.filter(Boolean).length, 1)
  // Somebody else sits in a lobby and is in line for a match elsewhere.
  const [x, y] = await group(f.url, 2)
  await x.cmd('start')
  const w = await client(f.url)
  await w.cmd('create', { name: 'Third' })
  const lobby = w.v.code
  const other = await f.json<PersonDetail>(`player?code=${lobby}&seat=${w.v.me}`, owner)
  const tab = await client(f.url, w.cookie)
  await tab.cmd('spectate', { code: x.v.code, name: 'Third' })
  await tab.cmd('queue', { code: x.v.code, open: true })
  assert.equal((await f.post('ban', { player: other.id, days: 7, reason: 'name' }, owner)).status, 200)
  await wait(50)
  const { rooms } = await f.json<Report>('report?parts=rooms', owner)
  assert(!rooms.some((r) => r.code === lobby), 'nobody is left in that lobby')
  assert.deepEqual(rooms.find((r) => r.code === x.v.code)!.audience, [])
  await x.cmd('leave')
  await y.cmd('leave')
  const { items } = await f.json<{ items: Ban[] }>('bans', owner)
  const ban = items.find((b) => b.name === 'player1')!
  assert.equal(ban.until, 0)
  f.add(20 * day)
  const later = await f.login()
  assert.equal((await refused(f.url, b.cookie))?.data?.until, 0)
  await confirm(f, later)
  assert.equal((await f.post('unban', { id: ban.id }, later)).status, 200)
  const log = await f.json<{ items: { details: string }[] }>('activity?kind=admin&q=ban', later)
  assert.equal(await refused(f.url, b.cookie), undefined)
  assert(log.items.some((e) => e.details === 'Ban lifted · player1'))
})

test('erasing a player deletes reports and the name on a ban, but the ban stays', async (t) => {
  const f = await setup(t)
  const owner = await f.login()
  await confirm(f, owner)
  const [a, b] = await group(f.url, 2)
  await a.cmd('report', { who: seatOf(a, b.v.me), reason: 'chat' })
  await b.cmd('report', { who: seatOf(b, a.v.me), reason: 'other' })
  const page = await f.json<PersonDetail>(`player?code=${a.v.code}&seat=${b.v.me}`, owner)
  await f.post('ban', { player: page.id, days: 0, reason: 'chat' }, owner)
  await a.cmd('leave')
  await wait(50)
  f.add(1000)
  assert.equal((await f.post('erase', { id: page.id }, owner)).status, 200)
  for (let i = 0; i < 2; i++) {
    const inbox = await f.json<Inbox>('inbox', owner)
    const old = await f.json<Inbox>('inbox?done=1', owner)
    assert.deepEqual([inbox.reports, old.reports], [[], []])
    const { items } = await f.json<{ items: Ban[] }>('bans', owner)
    assert.deepEqual([items.length, items[0].name, items[0].player], [1, '', undefined])
    if (!i) await f.restart()
  }
  // The cookie was erased with the player. A new one is a new person.
  assert.equal((await refused(f.url, b.cookie))?.message, 'session')
})

test('crash reports are cleaned, merged, limited and accepted from Discord', async (t) => {
  const f = await setup(t)
  const owner = await f.login()
  const send = (body: unknown, from = origin, headers = {}) =>
    fetch(f.url + '/api/oops', {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: from, ...headers },
      body: JSON.stringify(body),
    })
  const crash = {
    text: 'TypeError: x is undefined',
    at: 'https://ludo.example/assets/main-abc.js?token=secret:10:5 /r/ABC234',
  }
  assert.equal((await send(crash)).status, 204)
  assert.equal((await send(crash, activityOrigin)).status, 204)
  assert.equal((await send(crash, 'https://evil.example')).status, 403)
  assert.equal((await send(crash, origin, { 'content-type': 'text/plain' })).status, 403)
  assert.equal((await send({ ...crash, extra: 1 })).status, 400)
  assert.equal((await send({ text: 'x'.repeat(5000) })).status, 400)
  const { alerts } = await f.json<Inbox>('inbox', owner)
  assert.equal(alerts.length, 1)
  assert.deepEqual([alerts[0].kind, alerts[0].n], ['crash', 2])
  assert.equal(alerts[0].text, 'TypeError: x is undefined · /assets/main-abc.js:10:5 /r/…')
  assert.equal((await send(crash)).status, 204)
  assert.equal((await send(crash)).status, 429)
  // An older page cannot finish what it has not shown.
  f.add(61000)
  assert.equal((await send(crash)).status, 204)
  const { id, last } = alerts[0]
  assert.equal((await f.post('inbox', { kind: 'alert', id, last }, owner)).status, 409)
  const [now] = (await f.json<Inbox>('inbox', owner)).alerts
  assert.equal((await f.post('inbox', { kind: 'alert', id, last: now.last }, owner)).status, 200)
  assert.equal((await f.json<Report>('report?parts=', owner)).inbox, 0)
})

test('texts lose links, codes, numbers and control characters', () => {
  assert.equal(
    plain('Failed ABC234 at https://a.b/c?d=1#e\n\u202eok 123456789 end'),
    'Failed … at /c ok … end',
  )
  assert.equal(plain('Error ' + 'ab12'.repeat(10)), 'Error …')
  assert.equal(
    webhookAddress('https://discord.com/api/webhooks/123/ab-C_d'),
    'https://discord.com/api/webhooks/123/ab-C_d',
  )
  for (const bad of [
    'http://discord.com/api/webhooks/1/a',
    'https://discord.com.evil.example/api/webhooks/1/a',
    'https://example.com/',
    '',
    'https://discord.com/api/webhooks/1/a?x=1',
  ])
    assert.equal(webhookAddress(bad), '')
})

test('the webhook gets fixed words and counts, at most once an hour for the same thing', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'ludo-safety-'))
  const db = new DatabaseSync(':memory:')
  db.exec(
    'CREATE TABLE configuration(key TEXT PRIMARY KEY,value TEXT);CREATE TABLE match_players(id INTEGER PRIMARY KEY,person TEXT)',
  )
  let now = Date.now()
  let status = 204
  const sent: { url: string; content: string; allowed_mentions: unknown }[] = []
  process.env.ADMIN_ALERT_WEBHOOK = 'https://discord.com/api/webhooks/123/secret'
  const hash = (s: string) => createHash('sha256').update(s).digest('hex')
  const guard = safety(
    express(),
    db,
    join(dir, 'game.db'),
    origin,
    () => now,
    hash,
    () => true,
    async (url, init) => {
      sent.push({ url: String(url), ...JSON.parse(String(init!.body)) })
      return new Response(null, { status })
    },
  )
  delete process.env.ADMIN_ALERT_WEBHOOK
  t.after(() => {
    guard.close()
    db.close()
    rmSync(dir, { recursive: true, force: true })
  })
  const accused = { person: hash('p'), name: 'Rude Name', avatar: 1, room: 'ABC234', round: 1 }
  guard.report(hash('a'), accused, 'chat')
  guard.report(hash('b'), accused, 'chat')
  guard.report(hash('b'), accused, 'name')
  guard.fault('Room timer', Error('secret detail'))
  await guard.flush()
  assert.equal(sent.length, 1)
  assert.equal(
    sent[0].content,
    '**Orbit Ludo needs attention**\n• A player was reported (2×)\n• Something failed on the server\n<' +
      origin +
      '/admin>',
  )
  assert.deepEqual(sent[0].allowed_mentions, { parse: [] })
  now += 120000
  guard.fault('Room timer', Error('secret detail'))
  await guard.flush()
  assert.equal(sent.length, 1, 'the same alert waits for an hour')
  guard.fault('Another place', 'no error object')
  await guard.flush()
  assert.equal(sent.length, 2, 'something new does not')
  now += 3600001
  status = 500
  await guard.flush()
  await guard.flush()
  assert.equal(sent.length, 3, 'a failed webhook is left alone for five minutes')
  now += 300000
  status = 204
  await guard.flush()
  assert.equal(sent.length, 4)
  now += 3600001
  await guard.flush()
  assert.equal(sent.length, 4, 'nothing new, nothing sent')

  // Backups: quiet at first, then one alert a day until a fresh one appears.
  const kinds = () => guard.inbox(false).alerts.map((a) => a.kind + a.n)
  guard.sweep(0, true)
  assert(!kinds().some((k) => k.startsWith('backup')))
  now += 37 * 3600000
  guard.sweep(0, false)
  assert(!kinds().some((k) => k.startsWith('backup')), 'only on the live server')
  for (let i = 0; i < 3; i++) guard.sweep(6, true)
  assert(kinds().includes('backup1') && kinds().includes('signin1'))
  const alert = guard.inbox(false).alerts.find((a) => a.kind === 'backup')!
  assert(guard.settle('alert', alert.id, alert.last))
  writeFileSync(join(dir, 'backup.stamp'), '')
  utimesSync(join(dir, 'backup.stamp'), now / 1000, now / 1000)
  now += 25 * 3600000
  guard.sweep(0, true)
  assert(!kinds().some((k) => k.startsWith('backup')))
  now += 31 * day
  guard.sweep(0, false)
  assert.deepEqual(guard.inbox(false), { reports: [], alerts: [], webhook: true })
})

test('a staff mute outlasts leaving and coming back, and the room says why it let somebody go', async (t) => {
  const f = await setup(t)
  const owner = await f.login()
  await confirm(f, owner)
  const [a, b] = await group(f.url, 2)
  const { code } = a.v
  const manage = async (cmd: string, seat = 0) => {
    const { rooms } = await f.json<Report>('report?parts=rooms', owner)
    const r = rooms.find((r) => r.code === code)!
    const res = await f.post(
      'manage',
      { code, v: r.v, cmd, a: seat, b: 0, swaps: 0, muted: !!r.players[seat]?.muted },
      owner,
    )
    assert.equal(res.status, 200, cmd)
    await wait(40)
  }
  const muted = () => a.v.players[b.v.me]!.muted
  const comeBack = async () => {
    await b.cmd('leave')
    assert.equal((await b.cmd('join', { code, name: 'Someone else' })).error, undefined)
    await wait(40)
  }
  await manage('mute', b.v.me)
  assert.equal(muted(), true)
  await comeBack()
  assert.equal(muted(), true, 'leaving does not lift it')
  assert.equal((await b.cmd('chat', { body: 'Hello' })).error, 'muted')
  await manage('mute', b.v.me)
  await comeBack()
  assert(!muted(), 'staff lifted it')

  // Everyone means everyone who can talk. Computers cannot.
  assert.equal((await a.cmd('computer', { open: true, level: 1 })).error, undefined)
  await wait(40)
  await manage('muteAll')
  assert(a.v.players.every((p) => !p || !!p.muted === (p.bot === undefined)))
  await manage('unmuteAll')
  await comeBack()
  assert(a.v.players.every((p) => !p?.muted))

  const reason = (c: Client) =>
    new Promise<unknown[]>((ok) => c.s.once('gone', (...args: unknown[]) => ok(args)))
  const removed = reason(b)
  await manage('remove', b.v.me)
  assert.deepEqual(await removed, [code, 'removed'])
  const closed = reason(a)
  await manage('close')
  assert.deepEqual(await closed, [code, 'closed'])
})
