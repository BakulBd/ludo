import { strict as assert } from 'node:assert'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { DatabaseSync } from 'node:sqlite'
import { io } from 'socket.io-client'
import { randomUUID } from 'node:crypto'
import { chromium } from 'playwright'
import { roll } from '../shared/game.ts'
import { service, type RecordRoom } from '../server/service.ts'
import { boot, group } from './client.ts'

// Replay the blue start, two squares below a green pair. Each fixture
// restores a real guest and a pending two through the production server.
const dir = mkdtempSync(tmpdir() + '/orbit-pair-'),
  file = dir + '/game.db'
const seed = await boot(file)
const guests = []
for (const second of [false, true]) {
  const players = await group(seed.url, 4, true)
  await players[0].cmd('start')
  const blue = players.find((p) => p.v.me === 3)!
  guests.push({
    second,
    others: players.filter((p) => p !== blue).map((p) => p.cookie),
    code: blue.v.code,
    cookie: blue.cookie.split('=')[1],
  })
}
await seed.close()
const db = new DatabaseSync(file)
for (const { second, code } of guests) {
  const r: RecordRoom = JSON.parse(String(db.prepare('SELECT body FROM rooms WHERE code=?').get(code)!.body))
  r.players.forEach((p, i) => {
    p!.name = ['Aiko', 'Mira', 'Rafi', 'Bakul'][i]
    p!.avatar = i
  })
  const g = r.game!
  g.turn = 3
  g.pawns[3] = [second ? 2 : 0, second ? 0 : -1, -1, -1]
  g.pawns[2] = [15, 15, -1, -1]
  g.pawns[1][0] = 24
  g.ready = Date.now() - 3500
  roll(g, 3, 2, g.ready)
  r.leftMs = 60000
  r.held = ''
  r.paused = 0
  db.prepare('UPDATE rooms SET body=? WHERE code=?').run(JSON.stringify(r), code)
}
db.close()
const url = 'http://127.0.0.1:17986'
const app = service(file, url)
app.http.listen(17986, '127.0.0.1')
const browser = await chromium.launch({
  executablePath: process.env.CHROME || '/usr/bin/google-chrome',
  args: ['--no-sandbox', '--enable-unsafe-swiftshader'],
})
const read = new DatabaseSync(file, { readOnly: true })
try {
  for (const { code, cookie, second, others } of guests) {
    const p = await browser.newPage({
      viewport: { width: 390, height: 844 },
      hasTouch: true,
      deviceScaleFactor: 1.7,
    })
    p.setDefaultTimeout(18000)
    await p.context().addCookies([{ url, name: 'orbit', value: cookie, httpOnly: true }])
    await p.addInitScript(() => {
      localStorage.settings = JSON.stringify({ flat: false, auto: false, preview: false })
    })
    await p.goto(url + '/r/' + code)
    await p.waitForSelector('.board canvas')
    // The others come when Blue is here. Before that a slow page would count as absent,
    // and the server would play for Blue.
    const watchers = await Promise.all(
      others.map(async (cookie) => {
        const socket = io(url, {
          reconnection: false,
          transports: ['websocket'],
          extraHeaders: { Origin: url, Cookie: cookie },
        })
        await new Promise<void>((resolve, reject) => {
          socket.once('connect', resolve)
          socket.once('connect_error', reject)
        })
        const reply = await socket
          .timeout(4000)
          .emitWithAck('command', { cmd: 'sync', code, action: randomUUID() })
        assert.equal(reply.error, undefined)
        return socket
      }),
    )
    await p.waitForSelector('.die canvas[data-painted]')
    await p.locator('.die svg').waitFor({ state: 'detached' })
    const btn = p.locator('.choices button')
    await btn.first().waitFor()
    const labels = await btn.evaluateAll((nodes) => nodes.map((n) => n.getAttribute('aria-label')))
    assert.equal(labels.length, second ? 2 : 1)
    assert.doesNotMatch(
      [await p.locator('.choices').innerText(), await p.locator('.hint').innerText(), ...labels].join(' '),
      /capture|share square|safe landing|finish|✦|★/i,
    )
    if (second) assert.equal(labels[0]!.replace('1', '2'), labels[1])
    await p.waitForTimeout(1300)
    const board = p.locator('.board')
    const box = (await board.boundingBox())!
    await p.screenshot({ path: 'docs/screenshots/' + (second ? 'pair-attack' : 'pair-approach') + '.png' })
    await p.touchscreen.tap(
      box.x + box.width * (0.5 - 1 / 16.2),
      box.y + box.height * (0.5 + (6 * 0.966 - 0.24) / 16.2),
    )
    await p.waitForSelector('.choices button', { state: 'hidden' })
    await p.waitForTimeout(second ? 2300 : 950)
    const state: RecordRoom = JSON.parse(
      String(read.prepare('SELECT body FROM rooms WHERE code=?').get(code)!.body),
    )
    const g = state.game!
    assert.equal(g.pawns[3][second ? 1 : 0], 2)
    assert.deepEqual(g.pawns[2].slice(0, 2), second ? [-1, -1] : [15, 15])
    assert.equal(g.captures[3], second ? 2 : 0)
    assert.equal(g.turn, second ? 3 : 0)
    await p.screenshot({ path: 'docs/screenshots/' + (second ? 'pair-capture' : 'pair-shared') + '.png' })
    console.log(
      second ? 'Blue takes the green pair' : 'Blue shares with both green pieces',
      'by direct tap, server state verified',
    )
    await p.close()
    watchers.forEach((s) => s.close())
  }
} finally {
  read.close()
  await browser.close()
  await app.close()
  rmSync(dir, { recursive: true, force: true })
}
