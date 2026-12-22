import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { service } from '../server/service.ts'
import { defaults, roll, preview } from '../shared/game.ts'
import { reactions } from '../shared/protocol.ts'
import { flightMs, reboundMs } from '../shared/timing.ts'
import { localKey, localStart } from '../web/src/local.ts'

const url = 'http://127.0.0.1:17987'
const app = service(':memory:', url)
app.http.listen(17987, '127.0.0.1')
const browser = await chromium.launch({
  executablePath: process.env.CHROME || '/usr/bin/google-chrome',
  args: ['--no-sandbox'],
})
const errors: string[] = []
try {
  const p = await browser.newPage({ viewport: { width: 360, height: 740 }, hasTouch: true })
  p.setDefaultTimeout(8500)
  p.on('pageerror', (e) => errors.push(e.message))
  const r = localStart(
    ['Mira', 'Aiko'].map((name, avatar) => ({ name, avatar })),
    'classic',
    defaults,
  )
  const g = r.game!
  r.me = g.turn = 3
  g.pawns[3] = [0, 1, -1, -1]
  g.pawns[1][0] = 28
  g.ready = Date.now() - 4500
  roll(g, 3, 2, g.ready)
  assert.equal(preview(g, 0).victims.length, 1)
  assert.equal(preview(g, 1).victims.length, 0)
  await p.addInitScript(
    ({ key, r }) => {
      localStorage.settings = JSON.stringify({ flat: true, preview: true, vibrate: true, auto: false })
      localStorage[key] = JSON.stringify(r)
      const pulses: (number | number[])[] = []
      Reflect.set(window, 'pulses', pulses)
      Object.defineProperty(navigator, 'vibrate', {
        value: (pattern: number | number[]) => {
          pulses.push(pattern)
          return true
        },
      })
      const sounds: string[] = []
      Reflect.set(window, 'sounds', sounds)
      const start = OscillatorNode.prototype.start,
        stop = OscillatorNode.prototype.stop
      OscillatorNode.prototype.start = function (when) {
        sounds.push('tone')
        start.call(this, when)
      }
      OscillatorNode.prototype.stop = function (when) {
        if (when === undefined || when < this.context.currentTime + 0.07) sounds.push('cancel')
        stop.call(this, when)
      }
      const play = AudioBufferSourceNode.prototype.start
      AudioBufferSourceNode.prototype.start = function (...args) {
        sounds.push('clip')
        play.apply(this, args)
      }
    },
    { key: localKey, r },
  )
  await p.goto(url + '/#play')
  const choices = p.locator('.choices button')
  await choices.first().waitFor()
  const numbers = p.locator('.flat text').filter({ hasText: /^[1-4]$/ })
  assert.deepEqual(await numbers.allTextContents(), ['1', '2'])
  // Feed the same pending die through a pause and a resume. Both the board
  // and the action buttons must follow the room's input state.
  const pause = (paused: boolean) =>
    p.evaluate(
      ({ key, paused }) => {
        const state = JSON.parse(localStorage[key])
        state.paused = paused ? Date.now() + 5000 : 0
        state.v++
        localStorage[key] = JSON.stringify(state)
        window.dispatchEvent(new StorageEvent('storage', { key }))
      },
      { key: localKey, paused },
    )
  await pause(true)
  await choices.first().waitFor({ state: 'detached' })
  assert.equal(await numbers.count(), 0)
  assert.equal(await p.locator('.flat [data-piece][style*="pointer"]').count(), 0)
  await pause(false)
  await choices.first().waitFor()
  assert.deepEqual(await numbers.allTextContents(), ['1', '2'])
  await choices.first().tap()
  await p.locator('.controls .gold').waitFor()
  assert.doesNotMatch(await p.locator('.actions').innerText(), /capture|cut|safe|finish|share|✦|★/i)
  assert.equal(await p.locator('.board [stroke="#ff2e48"]').count(), 0)
  const events = () => p.evaluate(() => Reflect.get(window, 'sounds') as string[])
  const pulses = () => p.evaluate(() => Reflect.get(window, 'pulses') as number[][])
  assert.deepEqual(await events(), [])
  assert.deepEqual(await pulses(), [])
  await p.getByLabel('Mute', { exact: true }).click()
  await p.locator('.controls .gold').tap()
  await p.waitForFunction(() => Reflect.get(window, 'pulses').length)
  assert.equal(await numbers.count(), 0)
  assert.deepEqual(await pulses(), [[28, flightMs - 28, 14, reboundMs - 14, 8]])
  assert.deepEqual(await events(), [])
  await p.locator('.reactToggle').tap()
  await p.locator('.reactions button').first().tap()
  await p.locator('.emojiFx').waitFor()
  assert.equal((await pulses()).length, 1, 'soft tap must not cancel capture')
  assert.deepEqual(await events(), [])
  await p.locator('.rollNow').waitFor()
  await p.getByLabel('Unmute', { exact: true }).click()
  await p.getByRole('button', { name: 'Settings', exact: true }).click()
  assert.equal(await p.locator('.dicePalette').count(), 0)
  await p.getByLabel('Vibration').uncheck()
  await p.keyboard.press('Escape')
  const before = await pulses()
  for (const i of [11, 9, 0, 1, 2, 3, 4, 5, 6, 7, 8, 10]) {
    await p.locator('.reactToggle').tap()
    const n = (await events()).length
    await p.locator('.reactions button').nth(i).tap()
    const fx = p.locator('.emojiFx[data-reaction="' + i + '"]')
    await fx.waitFor()
    assert.equal(await fx.locator('.emoji').getAttribute('alt'), reactions[i])
    assert.equal(await fx.getAttribute('data-corner'), '3')
    assert.equal(await p.locator('.emojiFx').count(), 1)
    const sounds = (await events()).slice(n)
    assert(
      await fx.locator('.emoji').evaluate((el) => (el as HTMLImageElement).naturalWidth > 0),
      'picture ' + i,
    )
    assert(sounds.includes('clip'), 'recording ' + i)
  }
  await p.locator('.emojiFx').waitFor({ state: 'detached' })
  assert.deepEqual(await pulses(), before)
  assert.deepEqual(errors, [])
  console.log(
    'Neutral preview, silent capture haptics, all 12 reaction cues, replacement and cleanup verified',
  )
} finally {
  await browser.close()
  await app.close()
}
