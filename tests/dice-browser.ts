import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import { service } from '../server/service.ts'
import { rollReadyMs, tumbleMs } from '../shared/timing.ts'
import { defaults, roll } from '../shared/game.ts'
import { localKey, localStart } from '../web/src/local.ts'

const url = 'http://127.0.0.1:17872',
  app = service(':memory:', url)
const browser = await chromium.launch({
  executablePath: process.env.CHROME || '/usr/bin/google-chrome',
  args: ['--no-sandbox', '--enable-unsafe-swiftshader'],
})
app.http.listen(17872, '127.0.0.1')
const errors: string[] = []
const now = Date.now()
const sample = (face: number) => {
  const r = localStart(
    ['Fox', 'Cat', 'Bear', 'Panda'].map((name, avatar) => ({ name, avatar })),
    'teams',
    defaults,
  )
  if (!process.env.TABLE)
    r.players.forEach((p, i) => {
      if (p && i !== 1) p.bot = 1
    })
  r.me = r.game!.turn = 1
  r.game!.ready = now - 5000
  r.game!.pawns[1] = [0, 1, 2, 3]
  roll(r.game!, 1, face, now - 2000)
  return r
}
try {
  const p = await browser.newPage({
    viewport: { width: 1920, height: 1080 },
    hasTouch: true,
    deviceScaleFactor: 1,
  })
  p.setDefaultTimeout(25000)
  p.on('pageerror', (err) => errors.push(err.message))
  await p.addInitScript(
    ({ now, game, key }) => {
      localStorage.settings = JSON.stringify({ auto: false, preview: false, reduce: false })
      localStorage.setItem(key, JSON.stringify(game))
      Reflect.set(window, 'time', now)
      Date.now = () => Reflect.get(window, 'time')
      const original = HTMLCanvasElement.prototype.getContext
      Object.defineProperty(HTMLCanvasElement.prototype, 'getContext', {
        value: function (type: string, params: object) {
          return Reflect.apply(original, this, [
            type,
            type === 'webgl2' ? { ...params, preserveDrawingBuffer: true } : params,
          ])
        },
      })
    },
    { now, game: sample(6), key: localKey },
  )
  await p.goto(url + '/#play')
  await p.waitForSelector('.die canvas[data-painted]')
  await p.waitForSelector('.choices button')
  const inspect = async (key: string, still = true) => {
    const result = await p.locator('.die canvas').evaluate((el) => {
      const canvas = el as HTMLCanvasElement
      const rect = canvas.getBoundingClientRect(),
        well = canvas.closest('.die')!.getBoundingClientRect()
      const c = document.createElement('canvas')
      const w = (c.width = canvas.width),
        h = (c.height = canvas.height)
      const ctx = c.getContext('2d')!
      ctx.drawImage(canvas, 0, 0)
      const pixels = ctx.getImageData(0, 0, w, h).data
      let left = w,
        top = h,
        right = 0,
        bottom = 0
      for (let y = 0; y < h; y++)
        for (let x = 0; x < w; x++)
          if (pixels[(y * w + x) * 4 + 3] > 96) {
            left = Math.min(left, x)
            right = Math.max(right, x + 1)
            top = Math.min(top, y)
            bottom = Math.max(bottom, y + 1)
          }
      const dx = rect.left + (rect.width * (right + left)) / 2 / w - well.left - well.width / 2
      const dy = rect.top + (rect.height * (top + bottom)) / 2 / h - well.top - well.height / 2
      return {
        dx,
        dy,
        ratio: rect.width / well.width,
        well: well.width,
        inset: Math.min(left, w - right, top, h - bottom) / w,
        fill: (right - left) / w,
      }
    })
    console.log(
      key,
      Object.entries(result)
        .map(([k, n]) => k + '=' + n.toFixed(3))
        .join(' '),
    )
    if (
      // The canvas is wider than the tray, so a thrown die is never cut off.
      result.ratio < 1.65 ||
      result.ratio > 1.82 ||
      result.inset < 0.012 ||
      result.fill < 0.26 ||
      // At rest the die fills the tray and lies in its middle.
      (still && Math.max(Math.abs(result.dx), Math.abs(result.dy)) > 0.05 * result.well)
    )
      errors.push(key)
    if (process.env.SHOTS && still) {
      await p.locator('.die').screenshot({ path: process.env.SHOTS + '/' + key + '.png' })
      if (key === 'die-1920' || key === 'die-4096' || key === 'die-844' || key === 'die-390') {
        const die = (await p.locator('.die').boundingBox())!
        const { width, height } = p.viewportSize()!
        const x = Math.max(0, die.x - die.width * 2.2),
          y = Math.max(0, die.y - die.height * 1.3)
        const clip = {
          x,
          y,
          width: Math.min(width - x, die.width * 5.4),
          height: Math.min(height - y, die.height * 2.6),
        }
        await p.screenshot({ path: process.env.SHOTS + '/' + key + '-controls.png', clip })
      }
    }
  }
  for (const [width, height] of [
    [1920, 1080],
    [320, 568],
    [844, 390],
    [390, 844],
    [568, 320],
    [600, 600],
    [768, 1024],
    [1440, 900],
    [2560, 1440],
    [4096, 2304],
  ]) {
    // Without a graphics chip the table takes seconds to draw again, and reading the die
    // waits for it. Keep the same pixel and motion tolerances.
    p.setDefaultTimeout(45000)
    await p.setViewportSize({ width, height })
    await p.waitForTimeout(650)
    await inspect('die-' + width)
    p.setDefaultTimeout(25000)
  }
  await p.setViewportSize({ width: 390, height: 844 })
  await p.waitForTimeout(700)
  for (let face = 1; face <= 6; face++) {
    const state = sample(face)
    state.game!.last!.at = now + face * 1101
    state.game!.ready = now + face * 1101 + rollReadyMs
    await p.evaluate(
      ({ key, state, at }) => {
        Reflect.set(window, 'time', at)
        localStorage.setItem(key, JSON.stringify(state))
        window.dispatchEvent(new StorageEvent('storage', { key }))
      },
      { key: localKey, state, at: state.game!.last!.at },
    )
    // A screen reader hears the number when the die lands, not before.
    await p.locator('.die[aria-label="Rolling"]').waitFor()
    for (const t of [0, 90, 180, 270, 366, 487, 621, 775, tumbleMs, rollReadyMs]) {
      await p.evaluate(
        async (time) => {
          Reflect.set(window, 'time', time)
          await new Promise((resolve) =>
            requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(resolve))),
          )
        },
        now + face * 1101 + t,
      )
      await inspect('face-' + face + '-' + t, t === rollReadyMs)
    }
    await p.evaluate(() => window.dispatchEvent(new Event('pageshow')))
    await p.locator('.die[aria-label="Die ' + face + '"]').waitFor()
  }
  // A blocked roll has already advanced the server turn. The visual turn must
  // stay with the roller until the dice land, even when the next seat is local.
  const blocked = localStart(
    ['Blue', 'Yellow'].map((name, avatar) => ({ name, avatar })),
    'classic',
    defaults,
  )
  const g = blocked.game!
  g.turn = 3
  const at = now + 9000
  g.ready = at
  roll(g, 3, 2, at)
  blocked.me = g.turn
  await p.evaluate(
    ({ key, state, time }) => {
      Reflect.set(window, 'time', time)
      localStorage.setItem(key, JSON.stringify(state))
      window.dispatchEvent(new StorageEvent('storage', { key }))
    },
    { key: localKey, state: blocked, time: at + 40 },
  )
  await p.locator('.turn.c3').waitFor()
  assert.equal(await p.locator('.rollNow').count(), 0)
  await p.evaluate((time) => {
    Reflect.set(window, 'time', time)
    window.dispatchEvent(new Event('pageshow'))
  }, g.ready + 1)
  await p.locator('.turn.c1').waitFor()
  await p.locator('.rollNow').waitFor()
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
  await app.close()
}
