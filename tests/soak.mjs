// Independent local process, synthetic rooms and identities only. Never accepts a remote URL.
import { randomUUID, scryptSync } from 'node:crypto'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { once } from 'node:events'
import { fork } from 'node:child_process'
import { setTimeout as wait } from 'node:timers/promises'
import { io } from 'socket.io-client'
import { legal } from '../shared/game.ts'
import { service } from '../server/service.ts'
const origin = 'http://localhost:5173'
if (process.send) {
  const app = service(process.env.DB_PATH, origin, 900000, true)
  app.http.listen(0, '127.0.0.1')
  await once(app.http, 'listening')
  const db = new DatabaseSync(process.env.DB_PATH)
  const round = db.prepare(
    "INSERT INTO match_history(code,created,updated,started,ended,status,mode,detail) VALUES(?,?,?,?,?,'finished','classic','{}')",
  )
  const seat = db.prepare(
    'INSERT INTO match_players(parent,person,sender,name,seat,joined,profile) VALUES(?,?,?,?,?,?,?)',
  )
  db.exec('BEGIN')
  const t = Date.now()
  for (let i = 0; i < 10000; i++) {
    const id = round.run('X' + (i + 10000), t, t, t, t).lastInsertRowid
    for (let j = 0; j < 4; j++) seat.run(id, String(i * 4 + j), 'test', 'Guest ' + j, j, t, '{}')
  }
  db.exec('COMMIT')
  db.close()
  process.send({ port: app.http.address().port })
  const monitor = setInterval(() => {
    if (process.connected)
      process.send?.(
        { rss: Math.max(process.memoryUsage.rss(), process.resourceUsage().maxRSS * 1024) },
        () => {},
      )
  }, 1000)
  monitor.unref()
  process.on('disconnect', async () => {
    clearInterval(monitor)
    await app.close()
    process.exit()
  })
} else {
  const n = Number(process.argv[2] ?? 80),
    seconds = Number(process.argv[3] ?? 1800)
  assert([80, 160, 320].includes(n) && seconds >= 10)
  // Match the deployed Compose budget at high concurrency. Also exercise
  // the original smaller installation at the 80-connection tier.
  const limitMiB = n === 80 ? 256 : 384
  const dir = mkdtempSync(tmpdir() + '/orbit-soak-')
  const password = randomUUID()
  const child = fork(new URL(import.meta.url), [], {
    env: {
      DB_PATH: dir + '/test.sqlite',
      ADMIN_HASH: 'test:' + scryptSync(password, 'test', 32).toString('hex'),
    },
    execArgv: ['--max-old-space-size=112', '--max-semi-space-size=4'],
  })
  const clients = []
  let peak = 0,
    searches = 0,
    rejoined = 0
  try {
    const [{ port }] = await once(child, 'message')
    child.on('message', ({ rss }) => (peak = Math.max(peak, rss)))
    const url = 'http://127.0.0.1:' + port
    const api = async (path, ip, body, cookie = '') => {
      const res = await fetch(url + '/api/' + path, {
        headers: { origin, cookie, 'content-type': 'application/json', 'x-forwarded-for': ip },
        method: body ? 'POST' : 'GET',
        body: body ? JSON.stringify(body) : undefined,
      })
      assert(res.ok, path + ' ' + res.status)
      return res
    }
    const login = await api('admin/login', '127.0.0.1', { username: 'Bakul', password })
    const admin = login.headers.get('set-cookie').split(';')[0]
    async function connect(i) {
      const ip = '127.0.' + Math.floor(i / 200) + '.' + ((i % 200) + 2)
      const cookie = (await api('session', ip, {})).headers.get('set-cookie').split(';')[0]
      const socket = io(url, {
        extraHeaders: { origin, 'x-forwarded-for': ip, cookie },
        transports: ['websocket'],
        reconnection: false,
      })
      const c = { socket }
      clients.push(c)
      socket.on('latencyProbe', (ack) => ack())
      function receive({ state }) {
        if (!state) return
        if (c.state?.code === state.code) assert(state.v >= c.state.v, 'state out of order')
        c.state = state
      }
      socket.on('state', receive)
      await once(socket, 'connect')
      c.cmd = async (cmd, extras = {}) => {
        const r = await socket.timeout(5000).emitWithAck('command', {
          cmd,
          code: c.state?.code,
          v: c.state?.v,
          id: c.state?.game?.id,
          action: randomUUID(),
          ...extras,
        })
        assert(!r.error, cmd + ' ' + r.error)
        receive(r)
        return r
      }
      return c
    }
    const rooms = []
    for (let i = 0; i < n; i += 5) {
      const table = await Promise.all(Array.from({ length: 5 }, (_, j) => connect(i + j)))
      const [h] = table
      await h.cmd('create', { name: 'Host' })
      const code = h.state.code
      for (const c of table.slice(1, 4)) await c.cmd('join', { name: 'Guest', code })
      await h.cmd('sync')
      await h.cmd('start')
      await table[4].cmd('spectate', { code })
      rooms.push(table)
    }
    const timings = [[], []],
      began = Date.now(),
      elapsed = () => Date.now() - began,
      cut = seconds * 1000
    let next = 0,
      burst = false
    while (elapsed() < cut) {
      const searching = elapsed() >= cut / 4
      if (searching && elapsed() >= next) {
        next = elapsed() + 1400
        const res = await api('admin/history?q=unmatched', '127.0.0.1', null, admin)
        assert.equal((await res.json()).items.length, 0)
        searches++
      }
      if (!burst && elapsed() > cut / 2) {
        burst = true
        await Promise.all(
          rooms.map(async (table) => {
            const c = table[1],
              seat = c.state.me
            c.socket.disconnect()
            await wait(200)
            c.socket.connect()
            await once(c.socket, 'connect')
            await c.cmd('sync')
            assert.equal(c.state.me, seat)
            rejoined++
          }),
        )
        await wait(250)
      }
      await Promise.all(
        rooms.map(async (table) => {
          const g = table[4].state.game
          if (!g || g.ready > Date.now()) return
          if (g.phase === 'finished') {
            for (const player of table.slice(0, 4)) await player.cmd('rematch', { open: true })
            return
          }
          const actor = table.find((c) => c.state.me === g.turn)
          const t = performance.now()
          const r =
            g.phase === 'roll' ? await actor.cmd('roll') : await actor.cmd('move', { token: legal(g)[0] })
          const action = r.state.game.last
          assert(action.at >= (g.last?.at ?? 0) && action.by === g.turn)
          timings[Number(searching)].push(performance.now() - t)
          for (let i = 0; i < 150 && table[4].state.v < r.state.v; i++) await wait(10)
          assert.equal(table[4].state.game.last.at, action.at)
        }),
      )
      await wait(95)
    }
    const p95 = (list) => list.sort((a, b) => a - b)[Math.ceil(0.95 * list.length) - 1]
    console.log(
      JSON.stringify({
        n,
        seconds,
        actions: timings.map((t) => t.length),
        p95: timings.map(p95),
        peakMiB: peak / 1048576,
        limitMiB,
        sparePct: 100 * (1 - peak / 1048576 / limitMiB),
        searches,
        rejoined,
      }),
    )
    assert(
      peak > 0 && peak <= 0.75 * limitMiB * 1048576,
      'At least 25% of the server budget must remain free',
    )
    assert(searches > 0 && rejoined === rooms.length && timings.every((t) => t.length > 0))
  } finally {
    for (const c of clients) c.socket.disconnect()
    if (child.connected) child.disconnect()
    if (child.exitCode === null) await once(child, 'exit')
    rmSync(dir, { recursive: true, force: true })
  }
}
