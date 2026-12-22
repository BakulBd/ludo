import { chromium, firefox, webkit } from 'playwright'
import assert from 'node:assert/strict'
import { service } from '../server/service.ts'
import { localKey, localStart } from '../web/src/local.ts'
import { defaults, yard } from '../shared/game.ts'
const engine = process.env.ENGINE || 'chrome'
const three = !!process.env.THREE
const port = (three ? 17971 : 17966) + ['chrome', 'firefox', 'webkit'].indexOf(engine)
const url = 'http://127.0.0.1:' + port
const app = service(':memory:', url)
app.http.listen(port, '127.0.0.1')
const browser = await (engine === 'webkit'
  ? webkit.launch({ executablePath: process.env.WEBKIT })
  : engine === 'firefox'
    ? firefox.launch()
    : chromium.launch({
        executablePath: process.env.CHROME || '/usr/bin/google-chrome',
        args: ['--no-sandbox', '--enable-unsafe-swiftshader'],
      }))
const errors: string[] = []
try {
  const p = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true })
  p.on('pageerror', (e) => errors.push(e.message))
  p.setDefaultTimeout(14000)
  const make = (n: number, c: number) => {
    const r = localStart(
      ['Bakul', 'Mira', 'Jon', 'Aiko'].slice(0, n).map((name, avatar) => ({ name, avatar })),
      n === 5 ? 'teams' : 'classic',
      defaults,
    )
    r.me = r.game!.turn = c
    r.game!.opening[c] = 2
    r.game!.ready = Date.now() - 5000
    return r
  }
  await p.addInitScript(
    ({ key, r, three }) => {
      localStorage.settings = JSON.stringify({ flat: !three, auto: false, preview: false, reduce: false })
      localStorage[key] = JSON.stringify(r)
    },
    { key: localKey, r: make(4, 0), three },
  )
  await p.goto(url + '/#play')
  if (three) await p.waitForSelector('.board canvas')
  let checked = 0
  for (const n of three ? [5] : [2, 3, 4, 5]) {
    for (const c of make(n, 3).game!.order) {
      const [width, height] = three
        ? c === 2
          ? [844, 390]
          : [390, 844]
        : [
            [320, 568],
            [844, 390],
            [360, 740],
            [568, 320],
          ][(n + c) % 4]
      await p.setViewportSize({ width, height })
      const r = make(n, c)
      await p.evaluate(
        ({ key, r }) => {
          localStorage[key] = JSON.stringify(r)
          window.dispatchEvent(new StorageEvent('storage', { key }))
        },
        { key: localKey, r },
      )
      const btn = p.locator('.seatDie.rollNow.c' + c)
      await btn.waitFor()
      await p.waitForTimeout(three ? 1100 : 230)
      assert.equal(await p.locator('.rollPad').count(), 1)
      assert.equal(await p.locator('.score.active').getAttribute('data-corner'), String(c))
      const board = (await p.locator('.match .board').boundingBox())!
      assert.equal(await p.locator('.board .yardPointer').count(), 1)
      assert(await p.locator('.board .yardLabel.c' + c + ' .yardPointer').isVisible())
      const labels = p.locator('.board .yardLabel')
      assert.equal(await labels.count(), r.game!.order.length)
      for (const i of r.game!.order) {
        const label = p.locator('.board .yardLabel.c' + i)
        assert.equal(await label.locator('bdi').textContent(), r.players[i]!.name)
        assert.equal(await label.getAttribute('data-corner'), String(i))
        assert.equal(await label.evaluate((el) => getComputedStyle(el).pointerEvents), 'none')
        const rect = (await label.boundingBox())!
        assert.equal(rect.x + rect.width / 2 < board.x + board.width / 2, [0, 3].includes(i))
        assert.equal(rect.y + rect.height / 2 < board.y + board.height / 2, i < 2)
      }
      assert.equal(await p.locator('.board .yardLabel[data-active]').getAttribute('data-corner'), String(c))
      const box = (await btn.boundingBox())!
      assert(Math.min(box.width, box.height) >= 44)
      const x = box.x + box.width / 2,
        y = box.y + box.height / 2
      // A low window has small cards. There the die rolls between the buttons on the right.
      const small = height === 320
      const card = (await p.locator('.score.active').boundingBox())!
      const onCard = x >= card.x && y >= card.y && x <= card.x + card.width && y <= card.y + card.height
      assert.equal(onCard, !small)
      assert(
        box.x + box.width <= board.x + 1 ||
          box.x >= board.x + board.width - 1 ||
          box.y + box.height <= board.y + 1 ||
          box.y >= board.y + board.height - 1,
      )
      assert.equal(x < board.x + board.width / 2, !small && [0, 3].includes(c))
      if (!small) assert.equal(y < board.y + board.height / 2, c < 2)
      if (three) await p.screenshot({ path: 'docs/screenshots/table-' + c + '.png' })
      await p.touchscreen.tap(x, y)
      await p.waitForSelector('.choices button')
      assert.equal(await p.locator('.choices button').count(), 1, 'four yard tokens give one distinct move')
      await p.waitForTimeout(240)
      assert.equal(await p.locator('.rollPad:enabled').count(), 0)
      const die = (await p.locator('.die').boundingBox())!
      assert(die.width <= box.width && die.width >= 34)
      const token = c
      const [px, py] = yard(c, token)
      const sx = board.x + board.width * (0.5 + (px - 7) / (three ? 16.2 : 16))
      const sy = board.y + board.height * (0.5 + (three ? ((py - 7) * 0.966 - 0.26) / 16.2 : (py - 7) / 16))
      assert(
        !(await p.evaluate(([x, y]) => !!document.elementFromPoint(x, y)?.closest('.rollPad'), [sx, sy])),
      )
      if (three && c === 0) await p.screenshot({ path: 'docs/screenshots/table-move.png' })
      await p.touchscreen.tap(sx, sy)
      await p.waitForFunction((key) => JSON.parse(localStorage[key]).game.last?.kind === 'move', localKey)
      const after = await p.evaluate((key) => JSON.parse(localStorage[key]), localKey)
      assert.equal(after.game.pawns[c][token], 0)
      assert.equal(after.game.turn, c)
      assert.equal(after.v, r.v + 2)
      checked++
      console.log(engine, three ? 'WebGL' : '2D', n === 5 ? 'team' : n, c, 'roll and direct tap OK')
    }
  }
  assert.deepEqual(errors, [])
  console.log('Table checks', checked)
} finally {
  await browser.close()
  await app.close()
}
