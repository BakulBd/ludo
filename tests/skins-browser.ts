import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { service } from '../server/service.ts'
import { defaults, roll } from '../shared/game.ts'
import { localKey, localStart } from '../web/src/local.ts'
import { skins } from '../web/src/skins.ts'
import { restYaw } from '../web/src/throws.ts'
import { onCanvas } from './die-camera.ts'

const url = 'http://127.0.0.1:17988'
const app = service(':memory:', url)
app.http.listen(17988, '127.0.0.1')
const browser = await chromium.launch({
  executablePath: process.env.CHROME || '/usr/bin/google-chrome',
  args: ['--no-sandbox', '--enable-unsafe-swiftshader'],
})
function sample(face: number) {
  // Switch through all four table layouts and two computer layouts with each finish.
  const seats = [2, 3, 4, 4, 2, 4][face - 1]
  const r = localStart(
    ['Bakul', 'Mira', 'Jon', 'Aiko']
      .slice(0, seats)
      .map((name, avatar) => ({ name, avatar, bot: face > 4 && avatar ? 1 : undefined })),
    face === 4 || face === 6 ? 'teams' : 'classic',
    defaults,
  )
  const g = r.game!
  const seat = face > 4 ? 3 : [3, 1, 0, 2][face - 1]
  r.me = g.turn = seat
  g.ready = Date.now() - 4000
  g.pawns[seat] = [0, 1, 2, 3]
  roll(g, seat, face, g.ready)
  return r
}
// Nine places for dots on the top of the die at rest, and one of the shell between them.
const c = Math.cos(restYaw),
  s = Math.sin(restYaw)
const top = (x: number, y: number) => onCanvas(c * x - s * y, s * x + c * y, 1)
const places = [
  top(0.125, 0.125),
  ...Array.from({ length: 9 }, (_, j) => top(((j % 3) - 1) * 0.25, (1 - Math.floor(j / 3)) * 0.25)),
]
const errors: string[] = []
try {
  for (const flat of [false, true]) {
    const p = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true })
    p.setDefaultTimeout(25000)
    p.on('pageerror', (e) => errors.push(e.message))
    await p.addInitScript(
      ({ key, game, flat }) => {
        localStorage.settings = JSON.stringify({ auto: false, flat, reduce: flat })
        localStorage[key] = JSON.stringify(game)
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
      { key: localKey, game: sample(1), flat },
    )
    await p.goto(url + '/#play')
    for (const [k, [name]] of skins.entries()) {
      await p.locator('.actions [aria-label="Dice style"]').click()
      const skin = p.getByRole('button', { name, exact: true })
      await skin.click()
      assert.equal(await skin.getAttribute('aria-pressed'), 'true')
      await p.keyboard.press('Escape')
      for (let face = 1; face <= 6; face++) {
        await p.evaluate(
          ({ key, game }) => {
            localStorage[key] = JSON.stringify(game)
            dispatchEvent(new StorageEvent('storage', { key }))
          },
          { key: localKey, game: sample(face) },
        )
        const die = p.locator('.die[aria-label="Die ' + face + '"]')
        await die.waitFor()
        assert.equal(await p.locator('.seatDie').count(), face <= 4 ? 1 : 0)
        if (flat) {
          await die.locator('svg').waitFor()
          assert.equal(await die.locator('circle').count(), face)
          assert.equal(await die.locator('rect').first().getAttribute('fill'), skins[k][1])
          continue
        }
        // Read pixels from the actual top plane, independent of labels and pip data.
        const canvas = die.locator('canvas[data-painted]')
        await canvas.waitFor()
        const light = await canvas.evaluate(async (el, places) => {
          for (let i = 0; i < 4; i++) await new Promise(requestAnimationFrame)
          const src = el as HTMLCanvasElement
          const c = document.createElement('canvas')
          const w = (c.width = src.width),
            h = (c.height = src.height)
          const ctx = c.getContext('2d')!
          ctx.drawImage(src, 0, 0)
          const [shell, ...spots] = places.map(([x, y]) => {
            const [r, g, b] = ctx.getImageData(
              Math.floor(((1 + x) / 2) * w),
              Math.floor(((1 - y) / 2) * h),
              1,
              1,
            ).data
            return Math.round(0.2126 * r + 0.7152 * g + 0.0722 * b)
          })
          return { shell, spots }
        }, places)
        const ink = [2, 4, 5].includes(k) ? 1 : -1
        const actual = light.spots.map((v) => ((v - light.shell) * ink > 65 ? 1 : 0)).join('')
        const allowed = [
          ['000010000'],
          ['100000001', '001000100'],
          ['100010001', '001010100'],
          ['101000101'],
          ['101010101'],
          ['101101101', '111000111'],
        ]
        assert(allowed[face - 1].includes(actual), JSON.stringify({ name, face, actual, light }))
        if (process.env.SHOTS)
          await die.screenshot({ path: process.env.SHOTS + '/' + k + '-' + face + '.png' })
      }
      console.log(flat ? 'SVG' : 'WebGL', name, '1–6 passed')
    }
    await p.close()
  }
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
  await app.close()
}
