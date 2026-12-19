import assert from 'node:assert/strict'
import { chromium, type Page } from 'playwright'
import { service } from '../server/service.ts'
import { localKey } from '../web/src/local.ts'

const url = 'http://127.0.0.1:17782'
const app = service(':memory:', url)
app.http.listen(17782, '127.0.0.1')
const browser = await chromium.launch({
  executablePath: process.env.CHROME || '/usr/bin/google-chrome',
  args: ['--no-sandbox', '--enable-unsafe-swiftshader'],
})
const errors: string[] = []
const shots = process.env.UI_OUT
async function snapshot(p: Page, name: string) {
  if (shots) await p.screenshot({ path: shots + '/view-' + name + '.png' })
}
async function local(noGL = false) {
  const p = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true })
  p.setDefaultTimeout(14000)
  p.on('pageerror', (e) => errors.push(e.message))
  await p.addInitScript((disabled) => {
    localStorage.settings ??= JSON.stringify({ flat: true, top: true, reduce: true, mute: true })
    if (disabled) {
      const proto = HTMLCanvasElement.prototype
      const get = proto.getContext
      Object.defineProperty(proto, 'getContext', {
        value: function (type: string, options: object) {
          return type === 'webgl2' ? null : get.call(this, type, options)
        },
      })
    }
  }, noGL)
  await p.goto(url)
  await p.getByRole('button', { name: 'Pass & play' }).tap()
  await p.locator('.localSetup .gold').tap()
  await p.locator('.rollNow').waitFor()
  return p
}
try {
  const p = await local()
  const change = p.getByLabel('Change view')
  const board = p.locator('.match .board')
  const rendered = board.locator('canvas[data-painted]')
  const saved = () => p.evaluate((key) => JSON.parse(localStorage[key]).game, localKey)
  const before = await saved()
  await board.locator('.flat').waitFor()
  assert.equal(await change.getAttribute('data-view'), 'flat')
  await change.tap()
  await rendered.waitFor()
  assert.equal(await change.getAttribute('data-view'), 'angled')
  await p.locator('.toast').waitFor({ state: 'hidden' })
  const angled = await rendered.screenshot()
  await snapshot(p, 'angled')
  await change.tap()
  await p.locator('.toast').waitFor({ state: 'hidden' })
  assert.equal(await change.getAttribute('data-view'), 'top')
  const top = await rendered.screenshot()
  assert(!top.equals(angled), 'the actual rendered surface must change with the camera')
  await snapshot(p, 'top')
  await p.reload()
  await rendered.waitFor()
  assert.equal(await change.getAttribute('data-view'), 'top')
  await change.tap()
  await board.locator('.flat').waitFor()
  await p.locator('.toast').waitFor({ state: 'hidden' })
  await snapshot(p, 'flat')
  await p.getByLabel('Settings').tap()
  const selected = p.locator('.boardModes [aria-pressed=true]')
  assert.equal(await selected.innerText(), '2D board')
  await snapshot(p, 'options')
  await p.getByRole('button', { name: 'Top view', exact: true }).tap()
  assert.equal(await selected.innerText(), 'Top view')
  await p.locator('dialog .close').tap()
  await rendered.waitFor()
  assert.deepEqual(await saved(), before)
  await rendered.evaluate((canvas) => {
    const gl = (canvas as HTMLCanvasElement).getContext('webgl2')!
    gl.getExtension('WEBGL_lose_context')!.loseContext()
  })
  await board.locator('.flat').waitFor()
  assert.equal(await change.getAttribute('data-view'), 'flat')
  await change.tap()
  await rendered.waitFor()
  assert.deepEqual(await saved(), before)
  await p.locator('.language').tap()
  await p.getByLabel('সেটিংস').tap()
  for (const [width, height] of [
    [320, 568],
    [844, 390],
    [1440, 900],
  ]) {
    await p.setViewportSize({ width, height })
    await p.locator('.boardModes').scrollIntoViewIfNeeded()
    assert(await p.locator('dialog section').evaluate((e) => e.scrollWidth <= e.clientWidth + 1))
    await snapshot(p, 'options-bn-' + width)
  }
  await p.getByRole('button', { name: '২ডি বোর্ড' }).tap()
  await p.locator('dialog .close').tap()
  await p.reload()
  await board.locator('.flat').waitFor()
  await p.locator('.rollNow').first().tap()
  await p.waitForFunction((key) => !!JSON.parse(localStorage[key]).game.last, localKey)
  await p.close()
  console.log('Web camera pixels, settings, reload, graphics recovery, unchanged match and roll passed')
  const weak = await local(true)
  await weak.locator('.board .flat').waitFor()
  assert.equal(await weak.getByLabel('Change view').count(), 0)
  await weak.getByLabel('Settings').tap()
  assert.equal(await weak.locator('.boardModes button:disabled').count(), 2)
  await weak.locator('dialog .close').tap()
  await weak.locator('.rollNow').first().tap()
  await weak.waitForFunction((key) => !!JSON.parse(localStorage[key]).game.last, localKey)
  assert.deepEqual(errors, [])
  console.log('2D-only browser controls and pass-and-play passed')
} finally {
  await browser.close()
  await app.close()
}
