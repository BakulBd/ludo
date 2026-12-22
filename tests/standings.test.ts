import express from 'express'
import { DatabaseSync } from 'node:sqlite'
import { createHash } from 'node:crypto'
import { standings } from '../server/standings.ts'
import assert from 'node:assert/strict'
import test from 'node:test'
import { randomUUID, scryptSync } from 'node:crypto'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { defaults, start } from '../shared/game.ts'
import { week, type ArchivePage, type RoundDetail } from '../shared/history.ts'
import { placeOf, pointsFor, type RankingAdmin, type Standings } from '../shared/standings.ts'
import { choose } from '../server/bot.ts'
import { boot, client, group, origin } from './client.ts'

test('placements exclude unfinished players and give both partners the same medals', () => {
  const g = start(randomUUID(), 'classic', defaults, [0, 1, 2, 3], 2, Date.now())
  g.ranks = [3, 1]
  assert.deepEqual(
    g.order.map((c) => placeOf(g, c)),
    [0, 2, 0, 1],
  )
  assert.deepEqual(
    g.order.map((c) => pointsFor(g, c)),
    [0, 2, 0, 3],
  )
  g.ranks = []
  g.mode = 'teams'
  g.winner = 1
  assert.equal(placeOf(g, 1), 0)
  g.phase = 'finished'
  assert.deepEqual(
    g.order.map((c) => placeOf(g, c)),
    [2, 1, 2, 1],
  )
  assert.deepEqual(
    g.order.map((c) => pointsFor(g, c)),
    [0, 3, 0, 3],
  )
})
test('private leaderboard, owner controls, room presets, seven day boundary and tied places', async (t) => {
  const password = randomUUID()
  let now = Date.now()
  process.env.ADMIN_HASH = 'qa:' + scryptSync(password, 'qa', 32).toString('hex')
  const app = await boot(':memory:', undefined, () => now)
  delete process.env.ADMIN_HASH
  t.after(app.close)
  let cookie = ''
  const api = (path: string, data?: object) =>
    fetch(app.url + '/api/admin/' + path, {
      method: data ? 'POST' : 'GET',
      headers: { cookie, origin, 'content-type': 'application/json' },
      body: data ? JSON.stringify(data) : undefined,
    })
  const report = async () => (await (await api('standings')).json()) as RankingAdmin
  assert.equal((await api('standings')).status, 401)
  const login = await api('login', { username: process.env.ADMIN_USERNAME || 'Bakul', password })
  cookie = login.headers.get('set-cookie')!.split(';')[0]
  assert.equal((await api('standings', { cmd: 'reset', revision: 0 })).status, 428)
  assert.equal((await api('reauth', { password, reason: 'testing' })).status, 200)
  assert.equal(
    (await api('standings', { cmd: 'save', enabled: true, order: 'wins', minimum: -1, revision: 0 })).status,
    400,
  )
  assert.equal(
    (await api('policy', { accepting: true, notice: '', rules: { ...defaults, sprint: true, seconds: 15 } }))
      .status,
    200,
  )
  const players = await group(app.url, 4)
  const h = players[0]
  assert.equal(h.v.rules.seconds, 15)
  assert.equal(h.v.rules.sprint, true)
  let v = (await h.cmd('start')).state!
  const read = async (d = 'all') => (await h.s.timeout(3000).emitWithAck('standings', d)) as Standings
  assert.equal(await read('bogus'), null)
  assert.equal((await read()).total, 0)
  const checkPlacements = async () => {
    const { items } = (await (await api('history')).json()) as ArchivePage
    assert.equal(items.length, 1)
    const r = items[0]
    const detail = (await (await api('history/detail?id=' + r.id)).json()) as RoundDetail
    const finished = v.game!.phase === 'finished'
    assert.equal(r.status, finished ? 'finished' : 'playing')
    assert.equal(r.sprint, true)
    assert.equal(detail.row.sprint, true)
    assert.equal((await (await api('history?mode=sprint')).json()).items.length, 1)
    assert.equal((await (await api('history?mode=classic')).json()).items.length, 0)
    assert.equal(detail.scored, finished ? true : undefined)
    for (const { players } of [r, detail.row]) {
      assert.deepEqual(
        players.filter((p) => p.place).map((p) => p.seat),
        v.game!.ranks,
      )
      assert.deepEqual(
        players.filter((p) => p.place).map((p) => p.place),
        v.game!.ranks.map((_, i) => i + 1),
      )
      assert.equal(players.length, 4)
      assert(players[0].left)
    }
  }
  let firstLeft = false
  while (v.game!.phase !== 'finished') {
    if (v.game!.ranks.length === 1 && !firstLeft) {
      const first = players.find((p) => p.v.me === v.game!.ranks[0])!
      assert(!(await first.cmd('leave', { id: v.game!.id, v: v.v })).error)
      const next = players.find((p) => p !== first)!
      v = (await next.cmd('sync')).state!
      firstLeft = true
      await checkPlacements()
    }
    const g = v.game!
    now = g.ready + 10
    const actor = players.find((p) => p.v.me === g.turn)!
    v = (
      await actor.cmd(g.phase === 'roll' ? 'roll' : 'move', {
        v: v.v,
        id: g.id,
        token: g.phase === 'move' ? choose(g) : undefined,
      })
    ).state!
  }
  assert(firstLeft)
  await checkPlacements()
  const end = now
  assert.equal((await read('classic')).total, 0)
  const top = await read('sprint')
  assert.deepEqual(
    top.rows.map((x) => x.points),
    [3, 2, 1, 0],
  )
  assert.equal(top.rows.filter((x) => x.self).length, 1)
  const outside = await client(app.url)
  const publicResult = await outside.s.timeout(3000).emitWithAck('standings', 'all')
  assert(!publicResult.me)
  assert.doesNotMatch(JSON.stringify(publicResult), /username|subject|discord|uid|cookie|room|person/)
  // Guests appear with the nickname and avatar they played with.
  assert.deepEqual(top.rows.map((x) => x.name).sort(), ['player0', 'player1', 'player2', 'player3'])
  assert(top.rows.every((x) => !x.tag && !x.photo))
  const plate = (p: typeof h, data: object) =>
    p.s.timeout(3000).emitWithAck('nameplate', data) as Promise<{ shown: boolean } | null>
  assert.equal(await plate(h, { show: 'no' }), null)
  assert.deepEqual(await plate(h, {}), { shown: true })
  const reload = () => new Promise<void>((resolve) => outside.s.once('standings', resolve))
  let told = reload()
  assert.deepEqual(await plate(h, { show: false }), { shown: false })
  await told
  const masked0 = await read()
  assert.equal(masked0.shown, false)
  assert.equal(masked0.me!.place, top.me!.place)
  assert.equal(masked0.me!.points, top.me!.points)
  assert.match(masked0.me!.name + masked0.me!.tag, /^[A-Z][a-z]+ [A-Z][a-z]+[0-9A-F]{5}$/)
  assert.notEqual(masked0.me!.key, top.me!.key)
  assert(!JSON.stringify(masked0).includes('player0'))
  told = reload()
  await plate(h, { show: true, name: 'Returned', avatar: 5 })
  await told
  assert.equal((await read()).me!.name, 'Returned')
  assert.equal((await read()).me!.avatar, 5)
  const board = await report()
  assert.equal(board.games, 1)
  assert.equal(board.division, 'all')
  assert.equal((await api('standings?division=wrong')).status, 400)
  for (const d of ['classic', 'teams', 'sprint']) {
    const group = (await (await api('standings?division=' + d)).json()) as RankingAdmin
    assert.equal(group.division, d)
    assert.equal(group.games, Number(d === 'sprint'))
    assert.equal(group.ranked, d === 'sprint' ? 4 : 0)
    assert.deepEqual(
      group.rows.map((x) => [x.place, x.tied, x.key]),
      d === 'sprint' ? top.rows.map((x) => [x.place, false, x.key]) : [],
    )
  }
  assert.equal(board.players, 4)
  assert.equal(board.rows.filter((x) => x.label === 'player0').length, 1)
  assert.equal((await api('reauth', { password, reason: 'moderation' })).status, 200)
  const mutate = async (revision: number, cmd: string, body = {}, status = 200) =>
    assert.equal((await api('standings', { revision, cmd, ...body })).status, status)
  const id = board.rows.find((x) => x.label === 'player0')!.id
  await mutate(0, 'visibility', { hidden: true, id })
  assert.equal((await read()).me, undefined)
  const masked = await report()
  assert.equal(masked.ranked, 3)
  assert.equal(masked.rows.find((x) => x.hidden)?.place, undefined)
  assert.deepEqual(
    masked.rows.filter((x) => !x.hidden).map((x) => x.key),
    (await read()).rows.map((x) => x.key),
  )
  await mutate(0, 'reset', {}, 409)
  await mutate(1, 'visibility', { hidden: false, id })
  assert((await read()).me)
  await mutate(2, 'rename', { id, name: '\u202eevil', photo: false }, 400)
  await mutate(2, 'rename', { id, name: 'Player One', photo: false })
  assert.equal((await read()).me!.name, 'Player One')
  assert.equal((await report()).rows.find((x) => x.id === id)!.renamed, 'Player One')
  // A made-up name still wins over the replacement.
  await plate(h, { show: false })
  assert.equal((await read()).me!.name, masked0.me!.name)
  assert.equal((await report()).rows.find((x) => x.id === id)!.private, true)
  await plate(h, { show: true, name: 'player0' })
  await mutate(3, 'rename', { id, name: null, photo: true })
  assert.equal((await read()).me!.name, 'player0')
  now += 10001
  await mutate(4, 'save', { enabled: false, minimum: 1, order: 'wins' })
  assert.equal((await read()).enabled, false)
  assert.equal((await report()).ranked, 0)
  assert((await report()).rows.every((x) => x.place === undefined && !x.tied))
  await mutate(5, 'save', { enabled: true, minimum: 2, order: 'wins' })
  assert.equal((await read()).total, 0)
  assert.equal((await read()).qualifyingGames, 1)
  assert.equal((await read('sprint')).qualifyingGames, 1)
  assert.equal((await read('teams')).qualifyingGames, undefined)
  assert.equal((await report()).ranked, 0)
  assert((await report()).rows.every((x) => x.place === undefined))
  await mutate(6, 'save', { enabled: true, minimum: 1, order: 'points' })
  await mutate(7, 'reset')
  assert.equal((await read()).total, 0)
  await mutate(8, 'undo')
  assert.equal((await read()).total, 4)
  now = end + week - 1
  assert.equal((await read()).total, 4)
  now++
  assert.equal((await read()).total, 0)
})

test('top 50, caller below the cut, privacy erasure, hidden expiry, shared ranks and fresh insert', (t) => {
  const db = new DatabaseSync(':memory:')
  t.after(() => db.close())
  db.exec(`PRAGMA foreign_keys=ON;
 CREATE TABLE match_players(id INTEGER PRIMARY KEY,parent INTEGER,person TEXT,seat INTEGER,name TEXT,username TEXT,profile TEXT);
 CREATE TABLE configuration(key TEXT PRIMARY KEY,value TEXT)`)
  const hash = (x: string) => createHash('sha256').update(x).digest('hex')
  let time = Date.now()
  const podium = standings(
    express(),
    db,
    () => time,
    hash,
    () => {},
  )
  const query = (id: number) => podium.list('guest' + id, 'all')!
  const add = (i: number, n: number) => {
    const key = hash('history/guest' + i)
    db.prepare('INSERT INTO match_players VALUES(?,?,?,0,?,?,NULL)').run(i, i, key, 'private', 'name')
    db.prepare(
      "INSERT INTO podium(player,stamp,division,points,wins,captures) VALUES(?,?,'classic',?,0,0)",
    ).run(i, time, n)
  }
  for (let i = 1; i <= 60; i++) add(i, i === 1 ? 0 : 1)
  db.prepare('INSERT INTO podium_hidden VALUES(?,?)').run(hash('history/guest60'), time + 1000)
  assert.equal(query(1).me?.place, 59)
  assert.equal(query(60).me, undefined)
  assert.equal(query(1).rows.length, 50)
  assert.equal(query(1).rows.filter((x) => x.self).length, 0)
  assert(query(1).rows.every((x) => x.place === 1 && x.tied))
  assert.equal(query(1).me?.tied, false)
  assert.equal(query(45).me?.tied, true)
  time += 1000
  assert.equal(query(1).me?.place, 60)
  assert.equal(query(60).me?.place, 1)
  add(61, 3)
  assert.equal(query(61).me?.place, 1)
  assert.equal(query(1).me?.place, 61)
  db.prepare('DELETE FROM match_players WHERE id=61').run()
  assert.equal(query(61).me, undefined)
  assert.equal(query(1).me?.place, 60)
  assert.equal(podium.list('guest60', 'teams')?.rows.length, 0)
  // Without a name yet, the made-up one appears. The next start fills it in.
  assert(query(1).rows.every((x) => x.tag))
})

test('one person has one name on every score: old, new, renamed, hidden and erased', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'names-'))
  const file = join(dir, 'game.sqlite')
  let db = new DatabaseSync(file)
  t.after(() => {
    db.close()
    rmSync(dir, { recursive: true, force: true })
  })
  db.exec(`PRAGMA foreign_keys=ON;
 CREATE TABLE match_players(id INTEGER PRIMARY KEY,parent INTEGER,person TEXT,seat INTEGER,name TEXT,username TEXT,profile TEXT);
 CREATE TABLE configuration(key TEXT PRIMARY KEY,value TEXT)`)
  const time = Date.now()
  // What a restart of the server does.
  const open = () => {
    db.close()
    db = new DatabaseSync(file)
    return standings(
      express(),
      db,
      () => time,
      (x) => x,
      () => {},
    )
  }
  open()
  let id = 0
  const add = (
    uid: string,
    division: string,
    name: string,
    username: string | null,
    score: string | null,
  ) => {
    db.prepare('INSERT INTO match_players VALUES(?,?,?,0,?,?,?)').run(
      ++id,
      id,
      'history/' + uid,
      name,
      username,
      '{"avatar":4}',
    )
    db.prepare(
      'INSERT INTO podium(player,stamp,division,points,wins,captures,name,face) VALUES(?,?,?,3,1,0,?,?)',
    ).run(id, time, division, score, score && 2)
    return id
  }
  add('discord', 'classic', 'Mira', 'mira_01', null)
  add('discord', 'sprint', 'Mira', 'mira_01', null)
  add('web', 'classic', 'Kai', null, 'Kai')
  add('web', 'sprint', 'Captain', null, 'Captain')
  add('web', 'teams', 'Older', null, null)
  add('shy', 'classic', 'Secret', 'secret_1', null)
  db.prepare('INSERT INTO podium_private VALUES(?,?)').run('history/shy', time)
  const podium = open()
  const names = (uid: string) =>
    (['all', 'classic', 'sprint', 'teams'] as const).map((d) => podium.list(uid, d)!.me?.name)
  assert.deepEqual(names('discord'), ['mira_01', 'mira_01', 'mira_01', undefined])
  assert.equal(podium.list('discord', 'all')!.me!.avatar, 4)
  // The newest name they used, also in the tab of an older match.
  assert.deepEqual(names('web'), ['Captain', 'Captain', 'Captain', 'Captain'])
  assert.equal(podium.list('web', 'classic')!.me!.avatar, 2)
  assert(podium.list('shy', 'all')!.me!.tag)
  // A new match under another name changes all their scores.
  const last = add('web', 'classic', 'Kapitan', null, null)
  podium.sign(last, () => ({ name: 'Kapitan', avatar: 7 }))
  assert.deepEqual(names('web'), ['Kapitan', 'Kapitan', 'Kapitan', 'Kapitan'])
  // Discord sends a new display name. A hidden player's name is not saved.
  podium.greet('discord', 'Mira ✨', '')
  podium.greet('shy', 'Secret', '')
  assert.deepEqual(names('discord').slice(0, 3), ['Mira ✨', 'Mira ✨', 'Mira ✨'])
  assert(podium.list('shy', 'all')!.me!.tag)
  assert.equal(db.prepare("SELECT count(*) AS n FROM podium WHERE name='Secret'").get()!.n, 0)
  // A name replaced by an administrator stays, whatever the player is called now.
  db.prepare('INSERT INTO podium_rename VALUES(?,?,0,?)').run('history/discord', 'Player One', time)
  podium.greet('discord', 'Something rude', '')
  assert.deepEqual(names('discord').slice(0, 3), ['Player One', 'Player One', 'Player One'])
  // After an erasure nothing of the name is left.
  db.prepare("DELETE FROM match_players WHERE person='history/web'").run()
  assert.deepEqual(names('web'), [undefined, undefined, undefined, undefined])
  assert.equal(db.prepare("SELECT count(*) AS n FROM podium WHERE name='Kapitan'").get()!.n, 0)
  // Another start changes nothing.
  const before = db.prepare('SELECT * FROM podium').all()
  open()
  assert.deepEqual(db.prepare('SELECT * FROM podium').all(), before)
})

test('an administrator hide has no end, also when it was saved by an earlier version', (t) => {
  const db = new DatabaseSync(':memory:')
  t.after(() => db.close())
  db.exec(`CREATE TABLE match_players(id INTEGER PRIMARY KEY,parent INTEGER,person TEXT,seat INTEGER,name TEXT,username TEXT,profile TEXT);
 CREATE TABLE configuration(key TEXT PRIMARY KEY,value TEXT);
 CREATE TABLE podium_hidden(person TEXT PRIMARY KEY, until INTEGER NOT NULL);`)
  let time = Date.now()
  db.prepare("INSERT INTO podium_hidden VALUES('old',?),('ended',?)").run(time + 5000, time - 1)
  const podium = standings(
    express(),
    db,
    () => time,
    (x) => x,
    () => {},
  )
  time += 5 * week
  podium.clean()
  assert.deepEqual(
    db
      .prepare('SELECT person FROM podium_hidden')
      .all()
      .map((x) => x.person),
    ['old'],
  )
})
