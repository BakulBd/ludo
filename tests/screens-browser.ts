import { chromium, webkit, firefox, type Page } from 'playwright'
import { randomUUID, scryptSync } from 'node:crypto'
import { strict as assert } from 'node:assert'
import { mkdirSync } from 'node:fs'
import { defaults, roll, move } from '../shared/game.ts'
import { localStart, localKey } from '../web/src/local.ts'
import { service } from '../server/service.ts'

const engine = process.env.ENGINE || 'chrome'
const port = 17981 + ['chrome', 'firefox', 'webkit'].indexOf(engine)
const base = 'http://127.0.0.1:' + port
const password = randomUUID()
process.env.ADMIN_HASH = 'test:' + scryptSync(password, 'test', 32).toString('hex')
const app = service(':memory:', base)
const browser = await (engine === 'firefox'
  ? firefox.launch()
  : engine === 'webkit'
    ? webkit.launch({ executablePath: process.env.WEBKIT })
    : chromium.launch({
        executablePath: process.env.CHROME || '/usr/bin/google-chrome',
        args: ['--no-sandbox'],
      }))
app.http.listen(port, '127.0.0.1')
const errors: string[] = []
const shots = process.env.SHOTS
if (shots) mkdirSync(shots, { recursive: true })
const dims = [
  [280, 550],
  [320, 480],
  [568, 320],
  [844, 390],
  [768, 1024],
  [1024, 768],
  [1440, 900],
  [390, 844],
]
let checks = 0
async function page() {
  const p = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true })
  p.setDefaultTimeout(10000)
  p.on('pageerror', (e) => errors.push(e.message))
  await p.addInitScript(() => {
    localStorage.settings = JSON.stringify({ flat: true, reduce: true, auto: false })
    localStorage.nick = 'Bakul'
    localStorage.avatar = '0'
  })
  return p
}
async function inspect(p: Page, key: string, selector: string) {
  await p.locator(selector).first().waitFor()
  for (const [width, height] of dims) {
    await p.setViewportSize({ width, height })
    const issues = await p.evaluate(async (selector) => {
      await document.fonts.ready
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
      const root = document.querySelector<HTMLElement>(selector)!
      const check: string[] = []
      const d = document.documentElement
      if (d.scrollWidth > innerWidth + 1 || root.scrollWidth > root.clientWidth + 1)
        check.push('width ' + d.scrollWidth + '/' + root.scrollWidth)
      const box = root.getBoundingClientRect()
      if (box.x < -1 || box.right > innerWidth + 1 || (box.y < -1 && root.tagName === 'DIALOG'))
        check.push('bounds')
      for (const b of root.querySelectorAll('input,button,select,summary')) {
        const r = b.getBoundingClientRect()
        if (r.width < 1) continue
        // The quick messages slide sideways on a low screen.
        const slides = b.closest('.phrases')
        if (!slides && (r.left < -1 || r.right > innerWidth + 1))
          check.push('offscreen ' + b.outerHTML.slice(0, 37))
        if (b.tagName === 'BUTTON' && b.scrollWidth > b.clientWidth + 3 && !b.classList.contains('seat'))
          check.push('content ' + b.textContent?.slice(0, 20))
      }
      return check
    }, selector)
    checks++
    if (issues.length) errors.push(key + ' ' + width + ' ' + issues.join(', '))
    if (shots && [390, 568, 1440].includes(width)) {
      await p.waitForTimeout(210)
      await p.screenshot({ path: shots + '/' + key + '-' + width + '.png' })
    }
  }
  console.log(key, errors.length)
}
try {
  const a = await page()
  await a.goto(base)
  await inspect(a, 'home', '.landing')
  const dialog = async (key: string, selector: string) => {
    await a.locator(selector).first().tap()
    await inspect(a, key, 'dialog[open]')
    await a.keyboard.press('Escape')
    await a.locator('dialog').waitFor({ state: 'hidden' })
  }
  await dialog('help', '.guide')
  await dialog('avatars', '.pickAvatar')
  await dialog('settings', 'header .icon:last-child')
  await a.locator('.passLinks button:last-child').tap()
  await a.getByRole('button', { name: '2v2', exact: true }).tap()
  await inspect(a, 'local', 'dialog')
  await a.locator('.localPlayer .pickAvatar').last().tap()
  await inspect(a, 'local-avatar', 'dialog')
  await a.locator('dialog .avatars button').nth(3).tap()
  await a.locator('dialog summary').tap()
  await inspect(a, 'local-options', 'dialog')
  await a.keyboard.press('Escape')
  await a.locator('.cpuLink').tap()
  await a.getByRole('button', { name: '4P', exact: true }).tap()
  await a.getByRole('button', { name: 'Hard', exact: true }).tap()
  await inspect(a, 'cpu', 'dialog')
  await a.keyboard.press('Escape')
  await a.locator('.glass').tap()
  await inspect(a, 'join', '.landing')
  await a.locator('.front .back').tap()
  await dialog('settings-phone', 'header .icon:last-child')
  await dialog('cpu-phone', '.cpuLink')
  await a.locator('.front .gold').tap()
  await inspect(a, 'lobby-phone', '.waiting')
  await dialog('profile-phone', '.editProfile')
  await a.locator('.lobbySeats > .tabs button').last().tap()
  await a.locator('.seat').last().tap()
  await a.locator('.seat').first().tap()
  await a.locator('.lobby summary').last().tap()
  await inspect(a, 'rules-phone', '.waiting')
  await a.locator('.chatBtn button').tap()
  await a.locator('.chat input').fill('বাংলা বার্তা 🎲 ' + 'পাশা'.repeat(30))
  await a.locator('.chat form button').last().tap()
  await a.locator('.messages .avatar').waitFor()
  await inspect(a, 'chat-phone', 'dialog')
  await a.keyboard.press('Escape')
  const join = await page()
  await join.goto(a.url())
  await join.waitForSelector('.front .tabs')
  await inspect(join, 'join-team', '.landing')
  await join.close()
  const admin = await page()
  await admin.goto(base + '/admin')
  await admin.waitForSelector('[name=password]')
  await inspect(admin, 'login', '.admin')
  await admin.locator('[name=username]').fill('Bakul')
  await admin.locator('[name=password]').fill(password)
  await admin.locator('form .gold').tap()
  await admin.locator('.topStats').waitFor()
  await inspect(admin, 'admin', '.admin')
  await admin.locator('.chartPlot').first().tap()
  await admin.locator('.chartTip').waitFor()
  for (const summary of await admin.locator('.adminBody summary').all()) await summary.tap()
  await inspect(admin, 'admin-open', '.admin')
  for (const section of ['players', 'history', 'chat', 'leaderboard', 'system', 'settings', 'live']) {
    await admin.locator('.adminNav .nav-' + section).tap()
    await admin.locator(`.adminBody[data-section=${section}] > :not(h1)`).first().waitFor()
    await admin.waitForTimeout(500)
    await inspect(admin, 'admin-' + section, '.admin')
  }
  for (const control of ['.playerPing', '.seatSource details', '.roomPanel > details'])
    await admin
      .locator(control + ' summary')
      .first()
      .tap()
  await admin.locator('.watchToggle').first().tap()
  await admin.locator('.watchState[data-state="live"]').waitFor()
  await inspect(admin, 'admin-controls', '.admin')
  await admin.locator('.seatIdentity a').first().tap()
  await admin.locator('.personHead').waitFor()
  await inspect(admin, 'admin-player', '.admin')
  await admin.locator('.adminNav .nav-settings').tap()
  await admin.getByLabel('Future chance for 6 (%)').fill('33')
  await admin.getByPlaceholder('Home announcement').fill('Welcome')
  await admin.locator('.saveBar').waitFor()
  await inspect(admin, 'admin-phone', '.admin')
  await admin.close()
  await a.close()
  for (const mode of ['teams', 'classic'] as const) {
    const p = await page()
    const state = localStart(
      ['Bakul', 'Blue Cat', 'প্রিয় বন্ধু', 'Mira'].map((name, avatar) => ({ name, avatar })),
      mode,
      defaults,
    )
    const g = state.game!
    state.me = g.turn = 3
    g.started = Date.now() - 416000
    g.ready = Date.now() - 4000
    g.pawns[3] = [55, 56, 56, 56]
    g.pawns[1] = [56, 56, 56, 56]
    if (mode === 'classic') {
      g.pawns[2] = [56, 56, 56, 56]
      g.ranks = [1, 2]
      g.winner = 1
    }
    roll(g, 3, 1, g.ready)
    move(g, 3, 0, g.ready)
    state.me = g.turn
    await p.addInitScript(
      ({ key, state }) => {
        localStorage[key] = JSON.stringify(state)
      },
      { key: localKey, state },
    )
    await p.goto(base + '/#play')
    await inspect(p, mode + '-result', '.result')
    assert.equal(await p.locator('.victor').count(), mode === 'classic' ? 1 : 2)
    if (mode === 'teams') {
      // One ribbon in the middle of both winners.
      const middle = (r: { x: number; width: number } | null) => r!.x + r!.width / 2
      const [ribbon, first, second] = await Promise.all(
        ['.pair > .finishPlace', '.victor:nth-child(1)', '.victor:nth-child(2)'].map(async (s) =>
          middle(await p.locator(s).boundingBox()),
        ),
      )
      assert(Math.abs(ribbon - (first + second) / 2) < 3, 'the ribbon sits between both winners')
    }
    await p.locator('.viewBoard').tap()
    await inspect(p, mode + '-board', '.playing')
    const finished = p.locator('.flat [data-home]')
    assert.equal(await finished.count(), mode === 'classic' ? 12 : 8)
    assert.equal(await p.locator('.flat [data-piece]').count(), 16)
    assert.equal(await p.locator('.rollPad,.choices button').count(), 0)
    const bounds = await finished.evaluateAll((nodes) =>
      nodes.map((node) => node.lastElementChild!.getBoundingClientRect().toJSON()),
    )
    for (const rect of bounds) assert(rect.width > 8 && rect.height > 8)
    await p.locator('.resultsButton').tap()
    await p.locator('.result .gold').tap()
    await p.locator('.flat').waitFor()
    assert.equal(await finished.count(), 0)
    await p.locator('.rollNow').waitFor()
    await p.locator('header .goHome').tap()
    await inspect(p, mode + '-pause', 'dialog')
    await p.locator('dialog .back').tap()
    await inspect(p, mode + '-resume', '.landing')
    await p.close()
  }
  console.log(engine, checks, 'screen checks')
  assert.deepEqual(errors, [])
} finally {
  if (errors.length) console.log(errors.slice(0, 35))
  await browser.close()
  await app.close()
}
