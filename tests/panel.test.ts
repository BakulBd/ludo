import { test, type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID, scryptSync } from 'node:crypto'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { boot, client, group, origin, wait } from './client.ts'
import { choose } from '../server/bot.ts'
import { deviceName } from '../server/admin-auth.ts'
import type { Activity, Report, SignIns } from '../shared/protocol.ts'
import type { PersonDetail, PersonPage } from '../shared/history.ts'
import type { Funnel } from '../shared/metrics.ts'

const sealed = (password: string) => 'salt:' + scryptSync(password, 'salt', 32).toString('hex')
async function setup(t: TestContext) {
  const dir = mkdtempSync(join(tmpdir(), 'ludo-panel-'))
  const file = join(dir, 'game.db')
  const passwords = { owner: randomUUID(), moderator: randomUUID(), viewer: randomUUID() }
  let now = Date.now()
  async function open() {
    process.env.ADMIN_HASH = sealed(passwords.owner)
    process.env.ADMIN_MODERATOR_HASH = sealed(passwords.moderator)
    process.env.ADMIN_VIEWER_HASH = sealed(passwords.viewer)
    try {
      return await boot(file, 900000, () => now)
    } finally {
      for (const key of ['ADMIN_HASH', 'ADMIN_MODERATOR_HASH', 'ADMIN_VIEWER_HASH']) delete process.env[key]
    }
  }
  let app = await open()
  t.after(async () => {
    await app.close()
    rmSync(dir, { recursive: true, force: true })
  })
  const post = (path: string, body: object, cookie = '', agent = '') =>
    fetch(app.url + '/api/admin/' + path, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin, cookie, 'user-agent': agent },
      body: JSON.stringify(body),
    })
  const get = (path: string, cookie = '') => fetch(app.url + '/api/admin/' + path, { headers: { cookie } })
  async function login(role: keyof typeof passwords = 'owner', agent = '') {
    const username = role === 'owner' ? process.env.ADMIN_USERNAME || 'Bakul' : role
    const res = await post('login', { username, password: passwords[role] }, '', agent)
    assert.equal(res.status, 200)
    return res.headers.get('set-cookie')!.split(';')[0]
  }
  return {
    file,
    passwords,
    get,
    post,
    login,
    get url() {
      return app.url
    },
    json: async <T>(path: string, cookie: string): Promise<T> => {
      const res = await get(path, cookie)
      assert.equal(res.status, 200, path)
      return res.json()
    },
    async restart() {
      await app.close()
      app = await open()
    },
    add: (ms: number) => (now += ms),
  }
}
const phone =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1'

test('staff sign-ins survive a restart, end with a changed password and can all be ended at once', async (t) => {
  const f = await setup(t)
  const first = await f.login('owner', phone)
  const second = await f.login('owner')
  const viewer = await f.login('viewer')
  assert.equal((await f.post('login', { username: 'my-secret', password: 'wrong' })).status, 401)
  await f.restart()
  for (const cookie of [first, second, viewer]) assert.equal((await f.get('report', cookie)).status, 200)
  // Sensitive actions still ask for the password again after a restart.
  assert.equal(
    (await f.post('policy', { accepting: true, notice: '' }, first)).status,
    428,
    'a confirmation does not outlive the process',
  )
  const signIns = await f.json<SignIns>('signins', first)
  assert.equal(signIns.sessions.length, 3)
  assert.equal(signIns.sessions.find((s) => s.current)!.device, 'Safari on iPhone or iPad')
  assert.deepEqual(
    signIns.log.map((r) => r.result),
    ['failed', 'ok', 'ok', 'ok'],
  )
  assert.equal(signIns.log[0].role, null)
  assert.doesNotMatch(JSON.stringify(signIns), /my-secret|127\.0\.0\.1/)
  const raw = new DatabaseSync(f.file, { readOnly: true })
  const stored = JSON.stringify([
    raw.prepare('SELECT * FROM admin_sessions').all(),
    raw.prepare('SELECT * FROM admin_signins').all(),
  ])
  raw.close()
  assert.doesNotMatch(stored, /my-secret|127\.0\.0\.1/)
  for (const cookie of [first, second, viewer]) assert(!stored.includes(cookie.split('=')[1]))
  assert.equal((await f.json<Report>('report?parts=', first)).failedSignIns, 1)

  // Only the owner can see or end sessions.
  assert.equal((await f.get('signins', viewer)).status, 403)
  assert.equal((await f.post('signout', {}, viewer)).status, 403)
  const other = signIns.sessions.find((s) => s.role === 'viewer')!
  assert.equal((await f.post('signout', { id: other.id }, first)).status, 200)
  assert.equal((await f.get('report', viewer)).status, 401)
  assert.equal((await f.post('signout', { id: other.id }, first)).status, 404)

  f.passwords.owner = randomUUID()
  await f.restart()
  assert.equal((await f.get('report', second)).status, 401)
  const third = await f.login()
  const moderator = await f.login('moderator')
  assert.equal((await f.post('signout', {}, third)).status, 200)
  for (const cookie of [third, moderator]) assert.equal((await f.get('report', cookie)).status, 401)
  await f.restart()
  assert.equal((await f.get('report', third)).status, 401)
  const fresh = await f.login()
  f.add(28800001)
  assert.equal((await f.get('report', fresh)).status, 401)
})

test('device names are short and plain', () => {
  assert.equal(deviceName(phone), 'Safari on iPhone or iPad')
  assert.equal(
    deviceName('Mozilla/5.0 (Windows NT 10.0) AppleWebKit/537.36 Chrome/141.0 Safari/537.36 Edg/141.0'),
    'Edge on Windows',
  )
  assert.equal(
    deviceName('Mozilla/5.0 (Linux; Android 15) Chrome/141.0 Mobile Safari/537.36'),
    'Chrome on Android',
  )
  assert.equal(deviceName('<b>anything</b>'), 'Unknown browser')
})

test('each section gets only its own data, and one page tells everything about a player', async (t) => {
  const f = await setup(t)
  const owner = await f.login()
  const viewer = await f.login('viewer')
  const moderator = await f.login('moderator')
  const [a, b] = await group(f.url, 2)
  const { code } = a.v
  await a.cmd('chat', { body: 'Hello from the lobby' })
  await b.cmd('chat', { body: 'Other words' })
  await a.cmd('start')

  const small = await f.json<Report>('report?parts=', owner)
  assert.deepEqual([small.rooms, small.traffic, small.history, small.diceDefaults], [[], [], [], []])
  assert.deepEqual(small.tables, { open: 1, playing: 1, paused: 0 })
  assert.equal((await f.json<Report>('report?parts=rooms', owner)).rooms.length, 1)
  assert.equal((await f.json<Report>('report?parts=rooms,totals', owner)).matches, 1)
  assert.equal((await f.json<Report>('report', owner)).history.length > 0, true)
  assert.equal((await f.get('report?parts=secrets', owner)).status, 400)
  for (const path of ['players', 'player?id=1', 'activity', 'signins']) {
    assert.equal((await f.get(path)).status, 401, path)
    assert.equal((await f.get(path, viewer)).status, 403, path)
    assert.equal((await f.get(path, moderator)).status, 403, path)
  }

  const people = await f.json<PersonPage>('players', owner)
  assert.equal(people.total, 2)
  assert.deepEqual(
    people.items.map((p) => p.code),
    [code, code],
  )
  assert.equal((await f.json<PersonPage>('players?q=player1', owner)).items[0].name, 'player1')
  assert.equal((await f.json<PersonPage>('players?q=nobody', owner)).total, 0)
  assert.equal((await f.get('players?page=-1', owner)).status, 400)
  const live = await f.json<PersonDetail>(`player?code=${code}&seat=${a.v.me}`, owner)
  assert.equal(live.name, 'player0')
  assert.deepEqual(
    [live.code, live.seat, live.matches, live.messages, live.finished],
    [code, a.v.me, 1, 1, 0],
  )
  assert.equal(live.ranking, null)
  assert.equal(
    (await f.get(`player?code=${code}&seat=${[0, 1, 2, 3].find((i) => !a.v.players[i])}`, owner)).status,
    404,
  )
  assert.equal((await f.get('player?id=99999', owner)).status, 404)
  const chat = await f.json<{ items: { body: string }[] }>('chat?player=' + live.id, owner)
  assert.deepEqual(
    chat.items.map((m) => m.body),
    ['Hello from the lobby'],
  )
  // The archive id leads back to the same page, and no identifier leaves the server.
  const again = await f.json<PersonDetail>('player?id=' + live.id, owner)
  assert.equal(again.name, 'player0')
  const texts = JSON.stringify([people, live, again])
  const raw = new DatabaseSync(f.file, { readOnly: true })
  for (const row of raw.prepare('SELECT person,sender FROM match_players').all())
    for (const v of Object.values(row)) assert(!texts.includes(String(v)))
  raw.close()

  // Leaving keeps the records. The list then no longer says "online".
  a.s.disconnect()
  b.s.disconnect()
  await new Promise((ok) => setTimeout(ok, 60))
  assert.deepEqual(
    (await f.json<PersonPage>('players', owner)).items.map((p) => p.code),
    [undefined, undefined],
  )
})

test('the activity log can be filtered, searched, paged and exported', async (t) => {
  const f = await setup(t)
  const owner = await f.login()
  type Log = { items: Activity[]; more: boolean }
  for (let i = 0; i < 28; i++) {
    const p = await client(f.url)
    await p.cmd('create', { name: 'Guest ' + i })
    p.s.disconnect()
  }
  const page = await f.json<Log>('activity', owner)
  assert.equal(page.items.length, 50)
  assert(page.more)
  const next = await f.json<Log>('activity?before=' + page.items.at(-1)!.id, owner)
  assert(next.items.length > 0 && next.items[0].id < page.items.at(-1)!.id)
  assert.equal((await f.json<Log>('activity?all=1', owner)).items.length, 56)
  const joins = await f.json<Log>('activity?kind=joins&q=guest 27', owner)
  assert.deepEqual(
    joins.items.map((h) => [h.activity, h.details]),
    [['joins', 'Guest 27']],
  )
  assert.equal((await f.get('activity?kind=other', owner)).status, 400)
})

test('a saved dice setting alone is reported as a normal match, a change during play is not', async (t) => {
  const f = await setup(t)
  const owner = await f.login()
  const confirm = async () => {
    const res = await f.post('reauth', { password: f.passwords.owner, reason: 'testing' }, owner)
    assert.equal(res.status, 200)
  }
  await confirm()
  const save = { subject: 'global', id: null, weights: [10, 10, 10, 10, 10, 20] }
  assert.equal((await f.post('defaults', save, owner)).status, 200)
  for (const change of [false, true]) {
    const [a, b] = await group(f.url, 2)
    await a.cmd('start')
    const g = a.v.game!
    const room = (await f.json<Report>('report', owner)).rooms.find((r) => r.code === a.v.code)!
    assert.equal(room.game!.controls!.saved, true)
    if (change) {
      await confirm()
      assert.equal(
        (
          await f.post(
            'match',
            { code: a.v.code, match: g.id, revision: 1, cmd: 'award', target: g.order[0] },
            owner,
          )
        ).status,
        200,
      )
    } else
      while (a.v.game!.phase !== 'finished') {
        const now = a.v.game!
        f.add(8000)
        const actor = a.v.me === now.turn ? a : b
        const res = await actor.cmd(now.phase === 'roll' ? 'roll' : 'move', {
          id: now.id,
          v: a.v.v,
          token: now.phase === 'move' ? choose(now) : undefined,
        })
        assert.equal(res.error, undefined)
        while (a.v.v < actor.v.v) await wait(1)
      }
  }
  const funnel = await f.json<Funnel>('outcomes', owner)
  const count = (event: string) => funnel.rows.filter((r) => r.event === event).reduce((n, r) => n + r.n, 0)
  assert.deepEqual(['starts', 'organic', 'assisted', 'managed'].map(count), [2, 1, 0, 1])
})
