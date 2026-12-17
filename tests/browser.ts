import { chromium, type Page } from 'playwright'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { DatabaseSync } from 'node:sqlite'
import { scryptSync, randomBytes } from 'node:crypto'
import { boot, group } from './client.ts'
import { service, type RecordRoom } from '../server/service.ts'
import { roll, move, rotate, point } from '../shared/game.ts'
const dir = mkdtempSync(tmpdir() + '/orbit-'),
  file = dir + '/tests.sqlite',
  url = 'http://127.0.0.1:17651'
const tmp = await boot(file)
const ids: { code: string; cookie: string }[] = []
for (let i = 0; i < 8; i++) {
  const c = await group(tmp.url, 4, true)
  await c[0].cmd('start')
  ids.push({ code: c[0].v.code, cookie: c[0].cookie.split('=')[1] })
}
await tmp.close()
const db = new DatabaseSync(file)
for (const [i, { code }] of ids.entries()) {
  const r: RecordRoom = JSON.parse(String(db.prepare('SELECT body FROM rooms WHERE code=?').get(code)!.body))
  const g = r.game!,
    c = i % 4
  ;[r.players[3], r.players[c]] = [r.players[c], r.players[3]]
  r.players.forEach((p, j) => {
    p!.avatar = j
    p!.name = ['Aiko', 'Luna', 'Kai', 'Bakul'][j]
  })
  g.turn = c
  g.ready = Date.now() - 3500
  g.started = Date.now() - 512000
  g.pawns = [
    [4, 18, 56, -1],
    [9, 9, 34, -1],
    [6, 39, 44, 55],
    [0, 19, 19, 52],
  ]
  g.captures = [2, 1, 2, 3]
  if (i === 6) {
    g.pawns[c] = [55, 56, 56, 56]
    g.pawns[(c + 2) % 4] = [56, 56, 56, 56]
    roll(g, c, 1, g.ready)
    move(g, c, 0, g.ready)
  } else {
    if (i === 7) g.pawns[0][0] = 10
    roll(g, c, i === 7 ? 4 : i + 1, g.ready)
  }
  r.leftMs = 60000
  r.held = ''
  r.paused = 0
  db.prepare('UPDATE rooms SET body=? WHERE code=?').run(JSON.stringify(r), code)
}
db.close()
const password = randomBytes(20).toString('hex')
process.env.ADMIN_HASH = 'test:' + scryptSync(password, 'test', 32).toString('hex')
const server = service(file, url)
server.http.listen(17651, '127.0.0.1')
const browser = await chromium.launch({
  executablePath: process.env.CHROME || '/usr/bin/google-chrome',
  args: ['--no-sandbox', '--enable-unsafe-swiftshader'],
})
const errs: string[] = []
const screen = { width: 1440, height: 900 },
  phone = { width: 390, height: 844 },
  small = { width: 320, height: 568 }
async function page(flat = false) {
  const p = await browser.newPage({ viewport: screen, hasTouch: true })
  p.on('pageerror', (e) => {
    errs.push(String(e))
    console.error(e)
  })
  p.on('console', (m) => {
    if (m.type() === 'error') errs.push(m.text())
  })
  await p.addInitScript((f) => {
    localStorage.settings ??= JSON.stringify({ flat: f, auto: false, preview: true })
    localStorage.nick = 'Bakul'
    localStorage.avatar = '0'
  }, flat)
  p.setDefaultTimeout(14000)
  return p
}
async function shot(p: Page, key: string, size = screen) {
  await p.setViewportSize(size)
  await p.waitForTimeout(850)
  const dims = await p.evaluate(() => ({
    w: document.documentElement.scrollWidth,
    h: document.documentElement.scrollHeight,
  }))
  console.log(key, dims)
  if (key !== 'admin' && (dims.w > size.width || dims.h > size.height)) errs.push('overflow ' + key)
  await p.screenshot({ path: 'docs/screenshots/' + key + '.png' })
}
try {
  const a = await page()
  await a.goto(url)
  await a.waitForSelector('.hero canvas')
  await a.waitForTimeout(1600)
  await shot(a, 'home')
  await a.setViewportSize({ width: 1200, height: 630 })
  const css = await a.addStyleTag({
    content: ` .landing header,.landing form,.landing footer{display:none}
      .landing .home{width:1140px;max-width:none;padding:0;margin:auto;justify-content:center}
      .landing .home .front{width:480px;flex:none;transform:translateX(25px)}
      .landing .home .front + .hero{width:680px;max-width:none;margin:0;flex:none}
      .landing .home .front h1{font-size:154px}
      .landing .home .front .tag{display:block;font-size:25px;margin:38px 0 0;line-height:1.4}
      .landing .home .tag::before{display:block;content:'Play 3D Ludo with friends';font-size:33px;color:#fff;font-weight:900}
      .landing .home .front .tag{color:#ffdb86}`,
  })
  await a.waitForTimeout(1200)
  await a.screenshot({ type: 'jpeg', quality: 92, path: 'web/public/preview.jpg' })
  await css.evaluate((s) => s.parentNode!.removeChild(s))
  if (process.env.UHD) await shot(a, 'home-4k-plus', { width: 4096, height: 2304 })
  await shot(a, 'home-mobile', phone)
  await shot(a, 'home-small', small)
  await a.getByLabel('Choose avatar').click()
  await a.getByLabel('Avatar 6').click()
  await a.getByText('Create Room').click()
  await a.waitForURL('**/r/*')
  await a.getByText('Teams · 2v2').click()
  await a.getByText('Shuffle teams').waitFor()
  for (let i = 0; i < 3; i++) {
    const b = await page(true)
    await b.goto(a.url())
    await b.getByLabel('Choose avatar').click()
    await b.getByLabel('Avatar ' + (i + 1)).click()
    await b.getByLabel('Nickname').fill(['Tara', 'Ollie', 'Long Player Name 123456'][i])
    await b.getByText('Team A', { exact: true }).waitFor()
    if (i === 0) await b.getByText('Team A', { exact: true }).click()
    await b.getByRole('button', { name: 'Join Room' }).click()
    await b.waitForSelector('.lobby')
  }
  await shot(a, 'lobby')
  await shot(a, 'lobby-mobile', phone)
  await a.locator('.language').click()
  await shot(a, 'lobby-bn', { width: 360, height: 800 })
  await a.locator('.language').click()
  await a.locator('.lobby>.gold').click()
  await a.waitForSelector('.match canvas')
  await a.waitForTimeout(1700)
  await shot(a, 'teams', screen)
  await shot(a, 'teams-mobile', phone)
  await shot(a, 'teams-small', small)
  await shot(a, 'teams-landscape', { width: 844, height: 390 })
  const admin = await page()
  await admin.goto(url + '/admin')
  await admin.locator('[name=username]').fill('Bakul')
  await admin.locator('[name=password]').fill(password)
  await admin.locator('form button').click()
  await admin.waitForSelector('.stats')
  await shot(admin, 'admin')
  await admin.close()
  await a.evaluate(() => {
    document
      .querySelector<HTMLCanvasElement>('.board canvas')
      ?.getContext('webgl2')
      ?.getExtension('WEBGL_lose_context')
      ?.loseContext()
  })
  await a.waitForSelector('.board .flat')
  await a.close()
  for (const i of [6, 7, 0, 1, 2, 3, 4, 5]) {
    const p = await page(),
      { code, cookie } = ids[i]
    if (i < 6) await p.addInitScript((k) => localStorage.setItem('skin', String(k)), i)
    await p.context().addCookies([{ url, name: 'orbit', value: cookie, httpOnly: true }])
    await p.goto(url + '/r/' + code)
    await p.waitForSelector('.match .board canvas')
    await p.waitForTimeout(780)
    if (i === 6) {
      await p.waitForSelector('.result')
      await shot(p, 'results')
      await shot(p, 'results-mobile', phone)
      await p.locator('.viewBoard').tap()
      await p.locator('.resultsButton').waitFor()
      await shot(p, 'final-mobile', phone)
      await shot(p, 'final-board')
      await p.keyboard.press('Escape')
      await p.locator('.result').waitFor()
    } else {
      await p.waitForSelector('.choices button')
      const current = p.locator('.scores .score.active')
      assert.equal(await current.getAttribute('data-corner'), '3')
      assert.equal(await current.locator('em').innerText(), 'You')
      const label = ['Red', 'Yellow', 'Green', 'Blue'][i % 4]
      assert((await p.locator('.turnColor').innerText()).includes(label))
      assert((await current.locator('small').innerText()).includes(label))
      if (i < 6) {
        await p.locator('.die canvas[data-painted]').waitFor()
        await p.locator('.die svg').waitFor({ state: 'detached' })
        const die = (await p.locator('.die[aria-label="Die ' + (i + 1) + '"]').boundingBox())!
        await p.screenshot({
          path: 'docs/screenshots/die-' + (i + 1) + '.png',
          clip: { x: die.x - 8, y: die.y - 8, width: die.width + 16, height: die.height + 16 },
        })
      }
      if (i < 4 || i === 7) {
        const c = i % 4,
          n = [4, 9, 6, 0][c],
          t = i === 7 ? 1 : 0
        await p.setViewportSize(phone)
        await p.waitForTimeout(480)
        const box = (await p.locator('.board').boundingBox())!
        const [x, y] = rotate(point(c, t ? 19 : n), 3 - c)
        await p.touchscreen.tap(
          box.x + box.width * (0.5 + (x - 7) / 16.2),
          box.y + box.height * (0.5 + ((y - 7) * 0.966 - 0.21) / 16.2),
        )
        await p.waitForSelector('.choices .selected', { timeout: 2500 })
        if (i < 4) await shot(p, 'view-' + c, phone)
        if (i === 7) {
          await shot(p, 'preview-mobile', phone)
          await shot(p, 'preview-small', small)
          await shot(p, 'preview')
          await p.getByLabel('Change view').click()
          await p.getByLabel('Settings').click()
          await p.getByLabel('Eclipse').click()
          await p.getByText('Reduce motion').click()
          await p.getByText('Low graphics').click()
          await p.keyboard.press('Escape')
          await p.locator('.language').click()
          await shot(p, 'top-bn', { width: 768, height: 1024 })
          await p.locator('.controls .gold').click()
          await p.waitForSelector('.choices .selected', { state: 'detached' })
          await p.reload()
          await p.waitForSelector('.match')
          await p.getByLabel('সেটিংস').waitFor()
        }
      }
    }
    await p.close()
  }
  assert.deepEqual(errs, [])
} finally {
  await browser.close()
  await server.close()
  rmSync(dir, { recursive: true })
}
