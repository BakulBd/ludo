import assert from 'node:assert/strict'
import { chromium, firefox, webkit, type Page } from 'playwright'
import { service } from '../server/service.ts'
import { defaults, roll } from '../shared/game.ts'
import { localKey, localStart } from '../web/src/local.ts'

const engine = process.env.ENGINE || 'chrome'
const port = 17860 + ['chrome', 'firefox', 'webkit'].indexOf(engine)
const url = 'http://127.0.0.1:' + port
const server = service(':memory:', url)
const browser = await (engine === 'webkit'
  ? webkit.launch({ executablePath: process.env.WEBKIT })
  : engine === 'firefox'
    ? firefox.launch()
    : chromium.launch({
        executablePath: process.env.CHROME || '/usr/bin/google-chrome',
        args: ['--no-sandbox', '--enable-unsafe-swiftshader'],
      }))
server.http.listen(port, '127.0.0.1')
const errors: string[] = []
const shots = process.env.SHOTS
const dims = [
  [320, 568],
  [360, 640],
  [375, 667],
  [375, 812],
  [390, 844],
  [430, 932],
  [412, 732],
  [540, 720],
  [768, 1024],
  [280, 653],
  [360, 540],
  [568, 320],
  [640, 360],
  [667, 375],
  [732, 412],
  [812, 375],
  [844, 390],
  [915, 412],
  [932, 430],
  [1024, 768],
  [540, 360],
  [480, 320],
  [720, 540],
  [568, 280],
  [320, 480],
  [600, 600],
  [1280, 720],
  [1440, 900],
  [1920, 1080],
  [1024, 1366],
  [820, 790],
  [768, 768],
  [960, 660],
  [1536, 2048],
]
async function open() {
  const p = await browser.newPage({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    ...(engine === 'firefox' ? {} : { isMobile: true }),
  })
  p.setDefaultTimeout(11000)
  p.on('pageerror', (error) => errors.push(error.message))
  await p.addInitScript((three) => {
    localStorage.settings = JSON.stringify({ flat: !three, preview: true, auto: false, reduce: true })
  }, !!process.env.THREE)
  return p
}
async function resize(p: Page, w: number, h: number) {
  await p.setViewportSize({ width: w, height: h })
  await p.evaluate(async () => {
    await document.fonts.ready
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
  })
}
async function shot(p: Page, label: string) {
  if (!shots) return
  if (process.env.THREE) await p.waitForTimeout(950)
  await p.screenshot({ path: shots + '/' + label + '.png' })
}
async function inspect(p: Page, label: string) {
  for (const [w, h] of dims) {
    await resize(p, w, h)
    const issues = await p.evaluate(
      ({ w, h }) => {
        const result: string[] = []
        const d = document.documentElement
        const board = document.querySelector('.match .board')?.getBoundingClientRect()
        const rect = (s: string) => document.querySelector(s)?.getBoundingClientRect()
        if (d.scrollWidth > w + 1 || innerWidth > w + 1) result.push('width ' + d.scrollWidth)
        if (rect('.landing') && h >= 320 && d.scrollHeight > h + 1)
          result.push('home height ' + d.scrollHeight)
        const footer = document.querySelector('footer a')
        if (footer && h >= 320) {
          const f = footer.getBoundingClientRect()
          if (
            f.bottom > h + 1 ||
            !footer.contains(document.elementFromPoint(f.x + f.width / 2, f.y + f.height / 2))
          )
            result.push('source link')
        }
        if (rect('.lobby') && !rect('dialog') && h >= 320 && rect('.lobby>.gold')!.bottom > h + 1)
          result.push('lobby start')
        if (board) {
          if (d.scrollHeight > h + 1) result.push('height ' + d.scrollHeight)
          // Two columns share the width on square screens.
          if (board.width < (w >= h ? Math.min(h * 0.68, w * 0.51) : Math.min(w * 0.68, h * 0.48)))
            result.push('board ' + Math.round(board.width))
          if (w >= 1280 && w / h >= 1.55 && board.width < h * 0.96) result.push('unused desktop space')
          if (w < h && h >= w * 1.95 && board.width < w * 0.95) result.push('unused phone space')
          if (Math.abs(board.width - board.height) > 1) result.push('aspect')
          for (const el of document.querySelectorAll(
            '.score, .turn, .rollPad, .controls, .choices, header, header button',
          )) {
            const s = el.className
            const r = el.getBoundingClientRect()
            if (!r.width) continue
            if (r.left < -1 || r.right > w + 1 || r.bottom > h + 1 || r.top < -1) result.push(s + ' clipped')
            if (
              Math.min(r.right, board.right) - Math.max(r.left, board.left) > 1 &&
              Math.min(r.bottom, board.bottom) - Math.max(r.top, board.top) > 1
            )
              result.push('overlap ' + s)
          }
        }
        const dialog = document.querySelector('dialog')
        if (dialog && dialog.scrollWidth > dialog.clientWidth + 1) result.push('dialog width')
        const form = rect('.chat form')
        if (form && (form.bottom > h || form.left < 0 || form.right > w)) result.push('composer')
        if (rect('.reactions')) {
          for (const b of document.querySelectorAll('.reactions button')) {
            const r = b.getBoundingClientRect()
            if (r.left < 0 || r.right > w || r.top < 0 || r.bottom > h) {
              result.push('emoji clipped')
              break
            }
          }
        }
        return result
      },
      { w, h },
    )
    if (issues.length) errors.push(label + ' ' + w + 'x' + h + ' ' + issues.join(','))
    if ([320, 390, 568, 844, 540, 915, 280, 960, 1024, 1440].includes(w)) await shot(p, label + w + 'x' + h)
  }
}
try {
  const p = await open()
  const state = localStart(
    ['Riverside Long Name', 'জোনাকি', 'Orion', 'প্রিয় বন্ধু'].map((name, avatar) => ({ name, avatar })),
    'teams',
    defaults,
  )
  const game = state.game!
  state.me = game.turn = 3
  game.ready = Date.now() - 3000
  game.pawns[3] = [-1, 1, 12, 29]
  roll(game, 3, 6, game.ready)
  await p.addInitScript(
    ({ key, state }) => {
      localStorage.setItem(key, JSON.stringify(state))
    },
    { key: localKey, state },
  )
  await p.goto(url + '/#play')
  await p.locator('.choices button').first().tap()
  await p.locator('.controls .gold').waitFor()
  await inspect(p, 'move')
  await resize(p, 390, 844)
  await p.locator('.language').tap()
  await p.locator('.controls .icon').last().tap()
  await inspect(p, 'tray')
  // Changing orientation or dismissing a reaction must not play the pending move.
  await resize(p, 568, 320)
  await p.touchscreen.tap(25, 110)
  await p.locator('.reactions').waitFor({ state: 'hidden' })
  assert.equal(await p.locator('.choices button').count(), 4, 'all distinct moves remain available')
  await p.locator('.controls .icon').first().tap()
  await p.locator('.dicePalette').waitFor()
  assert.equal(await p.locator('.preferences').count(), 0)
  if (process.env.UI_OUT) await p.screenshot({ path: process.env.UI_OUT + '/palette-wide.png' })
  for (const [w, h] of [
    [320, 568],
    [390, 844],
    [568, 320],
    [844, 390],
  ]) {
    await resize(p, w, h)
    assert(await p.locator('dialog').evaluate((d) => d.scrollWidth <= d.clientWidth + 1), 'dice styles fit')
  }
  await p.keyboard.press('Escape')
  await p.locator('.controls .gold').tap()
  await p.locator('.choices button').first().waitFor({ state: 'hidden' })
  await p.close()
  // One human uses the same side controls as an online player, unlike a shared table.
  const single = await open()
  for (const [i, player] of state.players.entries()) if (player && i !== 3) player.bot = 1
  await single.addInitScript(({ key, state }) => localStorage.setItem(key, JSON.stringify(state)), {
    key: localKey,
    state,
  })
  await single.goto(url + '/#play')
  await single.locator('.choices button').nth(1).tap()
  await single.locator('.controls .gold').waitFor()
  await inspect(single, 'single')
  await single.close()
  const a = await open()
  await a.goto(url)
  await a.getByRole('button', { name: 'Create Room' }).waitFor()
  await inspect(a, 'home')
  await resize(a, 390, 844)
  await a.getByRole('button', { name: 'Create Room' }).tap()
  await a.waitForSelector('.lobby')
  await a.locator('.language').tap()
  await inspect(a, 'lobby')
  await resize(a, 390, 844)
  await a.locator('.chatBtn button').tap()
  await a.locator('.chat form button').first().tap()
  await inspect(a, 'chat')
  await resize(a, 390, 844)
  await a.locator('.chat input').fill('ফিরে এসেছি 🎲')
  // Exercise a keyboard that resizes only visualViewport while layout stays at 844px.
  for (const [height, top] of [
    [382, 0],
    [214, 63],
    [294, 135],
    [500, 0],
  ]) {
    const visible = await a.evaluate(
      async ({ height, top }) => {
        const v = window.visualViewport!
        Object.defineProperties(v, {
          height: { configurable: true, value: height },
          offsetTop: { configurable: true, value: top },
        })
        v.dispatchEvent(new Event('resize'))
        v.dispatchEvent(new Event('scroll'))
        await new Promise((resolve) => requestAnimationFrame(resolve))
        const r = document.querySelector('.chat form')!.getBoundingClientRect()
        return r.top >= top && r.bottom <= top + height
      },
      { height, top },
    )
    assert(visible, 'keyboard obscured the composer at ' + height)
  }
  await a.locator('.chat form button').last().tap()
  await a.locator('.messages').getByText('ফিরে এসেছি 🎲').waitFor()
  console.log(engine, dims.length, 'sizes per view', errors.length, 'issues')
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
  await server.close()
}
