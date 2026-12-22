// Takes the pictures for "How to play" from the real board and the real die.
// Run it again after a change to either: npm run build && node scripts/how.ts
import { once } from 'node:events'
import { mkdirSync, writeFileSync } from 'node:fs'
import { chromium, type Page } from 'playwright'
import { service } from '../server/service.ts'
import { boardSpan, boardTilt } from '../web/src/layout.ts'
import { localKey, localStart } from '../web/src/local.ts'
import { defaults, roll, type Game } from '../shared/game.ts'

const app = service(':memory:', 'http://127.0.0.1', 900000)
app.http.listen(0, '127.0.0.1')
await once(app.http, 'listening')
const { port } = app.http.address() as { port: number }
const browser = await chromium.launch({
  executablePath: process.env.CHROME || '/usr/bin/google-chrome',
  args: ['--no-sandbox', '--enable-gpu', '--use-angle=gl-egl', '--ignore-gpu-blocklist'],
})
const folder = new URL('../web/src/how/', import.meta.url)
mkdirSync(folder, { recursive: true })
const maker = await browser.newPage()
async function save(name: string, png: Buffer, width: number, height: number) {
  const data = await maker.evaluate(
    async ([png, width, height]) => {
      const picture = await createImageBitmap(await (await fetch('data:image/png;base64,' + png)).blob(), {
        resizeWidth: width,
        resizeHeight: height,
        resizeQuality: 'high',
      })
      const canvas = document.createElement('canvas')
      canvas.width = width
      canvas.height = height
      canvas.getContext('2d')!.drawImage(picture, 0, 0)
      return canvas.toDataURL('image/webp', 0.84).split(',')[1]
    },
    [png.toString('base64'), width, height] as const,
  )
  const bytes = Buffer.from(data, 'base64')
  writeFileSync(new URL(name + '.webp', folder), bytes)
  console.log(name, Math.round(bytes.length / 1024) + ' KB')
}
async function match(change: (g: Game) => void) {
  const state = localStart(
    [
      { name: 'Aria', avatar: 0 },
      { name: 'Kai', avatar: 1, bot: 1 },
    ],
    'classic',
    defaults,
  )
  const g = state.game!
  g.turn = state.me = 3
  g.ready = 0
  change(g)
  g.ready = 0
  const page = await browser.newPage({ viewport: { width: 1500, height: 1000 }, deviceScaleFactor: 2 })
  await page.addInitScript(
    ([key, value]) => {
      localStorage[key] = value
      localStorage.nick = 'Aria'
      localStorage.settings = JSON.stringify({
        mute: true,
        auto: false,
        preview: true,
        reduce: true,
        graphics: 'ultra',
      })
    },
    [localKey, JSON.stringify(state)] as const,
  )
  await page.goto('http://127.0.0.1:' + port)
  await page.getByRole('button', { name: 'Resume local' }).click()
  await page.addStyleTag({ content: '.yardLabels, .turnMarker { display: none !important }' })
  await page.locator('.board canvas[data-painted]').waitFor()
  return page
}
// A part of the board, given in squares: the middle and how many squares wide.
async function crop(page: Page, name: string, x: number, y: number, wide: number) {
  await page.waitForTimeout(2500)
  const b = (await page.locator('.board').boundingBox())!
  const square = Math.min(b.width, b.height) / boardSpan
  const width = wide * square,
    height = width * 0.75
  const clip = {
    x: b.x + b.width / 2 + (x - 7) * square - width / 2,
    y: b.y + b.height / 2 + (y - 7) * Math.cos(boardTilt) * square - height / 2,
    width,
    height,
  }
  await save(name, await page.screenshot({ clip }), 480, 360)
  await page.close()
}
const pick = (page: Page, piece: number) =>
  page.getByRole('button', { name: new RegExp('^Blue piece ' + piece) }).click()

const die = await match(() => {})
await die.waitForTimeout(1500)
const box = (await die.locator('.rollPad .die').boundingBox())!
const side = box.width * 1.45
await save(
  'roll',
  await die.screenshot({
    clip: {
      x: box.x + box.width / 2 - side / 2,
      y: box.y + box.height / 2 - (side * 0.75) / 2,
      width: side,
      height: side * 0.75,
    },
  }),
  480,
  360,
)
await die.close()

const out = await match((g) => roll(g, 3, 6, 1))
await pick(out, 1)
await crop(out, 'out', 3.8, 11.3, 8.6)

const capture = await match((g) => {
  g.pawns[3] = [3, -1, -1, -1]
  g.pawns[1] = [33, -1, -1, -1]
  roll(g, 3, 4, 1)
})
await pick(capture, 1)
await crop(capture, 'capture', 4.5, 9.4, 7)

const safe = await match((g) => {
  g.pawns[3] = [8, -1, -1, -1]
  g.pawns[1] = [34, -1, -1, -1]
})
await crop(safe, 'safe', 2.4, 7.3, 5.2)

const home = await match((g) => {
  g.pawns[3] = [56, 56, 53, 20]
  roll(g, 3, 3, 1)
})
await pick(home, 3)
await crop(home, 'home', 7, 8.6, 6.6)
await browser.close()
process.exit()
