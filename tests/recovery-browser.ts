import assert from 'node:assert/strict'
import { chromium, firefox, webkit, type BrowserContext } from 'playwright'
import { service } from '../server/service.ts'
import { colors } from '../shared/game.ts'

const engine = process.env.ENGINE || 'chrome'
const port = 17890 + ['chrome', 'firefox', 'webkit'].indexOf(engine)
const url = 'http://127.0.0.1:' + port
const browser = await (engine === 'webkit'
  ? webkit.launch({ executablePath: process.env.WEBKIT })
  : engine === 'firefox'
    ? firefox.launch()
    : chromium.launch({
        executablePath: process.env.CHROME || '/usr/bin/google-chrome',
        args: ['--no-sandbox'],
      }))
const app = service(':memory:', url)
app.http.listen(port, '127.0.0.1')
const errors: string[] = []
const options = { viewport: { width: 320, height: 568 }, hasTouch: true }
async function open(ctx: BrowserContext, target = url) {
  const p = await ctx.newPage()
  p.on('pageerror', (err) => errors.push(err.message))
  p.setDefaultTimeout(12000)
  await p.addInitScript(() => {
    localStorage.settings = JSON.stringify({ flat: true, auto: false })
    // Server time must govern chat even when the device calendar is wrong.
    const clock = Date.now
    Date.now = () => clock() + 8 * 86400000
  })
  await p.goto(target)
  return p
}
try {
  const contexts = await Promise.all([0, 1].map(() => browser.newContext(options)))
  const a = await open(contexts[0])
  await a.getByLabel('Nickname').fill('River')
  await a.getByText('Create Room').click()
  await a.waitForURL('**/r/*')
  const lobby = a.url()
  await a.close()
  const host = await open(contexts[0])
  await host.locator('.resume').click()
  await host.waitForURL(lobby)
  await host.locator('.seat').filter({ hasText: 'River' }).waitFor()
  const friend = await open(contexts[1], lobby)
  await friend.getByLabel('Nickname').fill('Sunshine Long Name 12345')
  await friend.getByRole('button', { name: 'Join Room' }).click()
  await host.getByText(/Start game/).click()
  const pages = [host, friend]
  await Promise.all(pages.map((p) => p.waitForSelector('.match .score.active')))
  for (const [i, p] of pages.entries()) {
    const mine = p.locator('.score:has(em)')
    assert.equal(await mine.getAttribute('data-corner'), '3')
    assert((await mine.innerText()).includes(colors[i ? 1 : 3]))
    assert(await mine.locator('em').isVisible())
    const color = (await p.locator('.turnColor').innerText()).split(' ').at(-1)!
    assert((await p.locator('.score.active').innerText()).includes(color))
  }
  await host.getByLabel('Room chat').click()
  await host.getByLabel('Message', { exact: true }).fill('See you soon')
  await host.getByLabel('Send').click()
  await host.getByText('See you soon').waitFor()
  await host.keyboard.press('Escape')
  for (let i = 0; i < 7; i++) {
    await Promise.any(pages.map((p) => p.waitForSelector('.rollNow,.choices button')))
    const turn = (await host.locator('.rollNow,.choices button').count()) ? 0 : 1
    const p = pages[turn]
    if (await p.locator('.choices button').count()) {
      const die = await p.locator('.die').getAttribute('aria-label')
      const current = await p.locator('.turnColor').innerText()
      const state = await contexts[turn].storageState()
      assert(state.cookies.some((c) => c.name === 'orbit' && c.httpOnly && c.expires > Date.now() / 1000))
      await contexts[turn].close()
      const restored = await browser.newContext({ ...options, storageState: state })
      const back = await open(restored)
      await back.locator('.resume').click()
      await back.waitForSelector('.choices button')
      assert.equal(await back.locator('.die').getAttribute('aria-label'), die)
      assert.equal(await back.locator('.turnColor').innerText(), current)
      await back.getByText('Your turn', { exact: true }).waitFor()
      await back.getByLabel('Room chat').click()
      await back.getByText('See you soon').waitFor()
      await back.keyboard.press('Escape')
      await back.locator('.choices button').first().tap()
      await back.waitForSelector('.choices button', { state: 'detached' })
      await back.getByLabel('Home', { exact: true }).click()
      await back.getByRole('button', { name: 'Go home' }).click()
      await back.locator('.resume').waitFor()
      await back.getByText('Create Room').click()
      await back.waitForSelector('.lobby')
      const second = back.url()
      await back.close()
      const choose = await open(restored)
      await choose.locator('.resume').click()
      await choose.waitForSelector('.matchList button')
      assert.equal(await choose.locator('.matchList button').count(), 2)
      assert(
        await choose.evaluate(
          () =>
            document.querySelector('dialog')!.scrollWidth <= document.querySelector('dialog')!.clientWidth,
        ),
      )
      if (process.env.SHOTS) await choose.screenshot({ path: process.env.SHOTS + '/resume.png' })
      await choose.locator('.matchList button').filter({ hasText: 'In play' }).click()
      await choose.waitForURL(lobby)
      await choose.waitForSelector('.match .score:has(em)')
      assert.equal(await choose.locator('.score:has(em)').getAttribute('data-corner'), '3')
      const direct = await open(restored, second)
      await direct.locator('.lobby').waitFor()
      await direct.close()
      await restored.close()
      console.log(
        engine,
        'reopened lobby, pending die, seat color, chat, one-tap move, leave, match picker and direct link OK',
      )
      break
    }
    assert(i < 6)
    await p.locator('.rollNow').tap()
    await p.waitForSelector('.rollNow', { state: 'detached' })
  }
  const blocked = await browser.newContext(options)
  let requests = 0
  await blocked.route('**/api/session', async (route) => {
    requests++
    await route.fulfill({ json: { matches: [], codes: [], time: Date.now() } })
  })
  const retry = await open(blocked)
  await retry.getByText(/Allow cookies/).waitFor()
  await retry.getByText('Pass & play').click()
  await retry.waitForSelector('.localSetup')
  await retry.keyboard.press('Escape')
  assert.equal(requests, 2)
  await blocked.unroute('**/api/session')
  await retry.getByText('Retry', { exact: true }).click()
  await retry.getByText('Create Room').click()
  await retry.waitForSelector('.lobby')
  console.log(engine, 'blocked cookies: bounded retry, local play, then online recovery OK')
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
  await app.close()
}
