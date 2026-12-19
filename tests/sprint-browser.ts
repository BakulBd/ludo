import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { service } from '../server/service.ts'
import { localKey } from '../web/src/local.ts'
const url = 'http://127.0.0.1:18059'
const app = service(':memory:', url)
app.http.listen(18059, '127.0.0.1')
const browser = await chromium.launch({
  executablePath: process.env.CHROME || '/usr/bin/google-chrome',
  args: ['--no-sandbox', '--enable-unsafe-swiftshader'],
})
const sizes: number[] = []
try {
  for (const [bn, flat] of [
    [false, false],
    [false, true],
    [true, true],
  ]) {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true })
    const p = await ctx.newPage(),
      errors: string[] = []
    p.on('pageerror', (e) => errors.push(e.message))
    await p.addInitScript(
      ({ bn, flat }) => {
        localStorage.settings = JSON.stringify({ flat, bn, reduce: true, auto: false })
        localStorage.nick = 'Orbit Guest'
      },
      { bn, flat },
    )
    await p.goto(url + (bn ? '/bn' : '/'))
    await p.waitForFunction(() => !!navigator.serviceWorker.controller)
    const cache = await p.evaluate(async () => {
      const name = (await caches.keys()).find((k) => k.startsWith('orbit-shell-'))!
      const cache = await caches.open(name)
      const list = await Promise.all(
        (await cache.keys()).map(async (key) => ({
          path: new URL(key.url).pathname,
          length: (await (await cache.match(key))!.arrayBuffer()).byteLength,
        })),
      )
      return { paths: list.map((x) => x.path), bytes: list.reduce((sum, x) => sum + x.length, 0) }
    })
    assert.equal(
      cache.paths.some((name) => name.includes('/assets/models-')),
      !flat,
    )
    sizes.push(cache.bytes)
    await ctx.setOffline(true)
    await p.reload()
    const label = bn ? 'এক ফোনে খেলুন' : 'Pass & play'
    await p.getByRole('button', { name: label, exact: true }).click()
    await p.locator('.localSetup summary').click()
    await p
      .locator('.localSetup label')
      .filter({ hasText: bn ? 'দ্রুত ম্যাচ' : 'Sprint' })
      .locator('input')
      .check()
    await p.locator('.localSetup summary').click()
    await p.locator('.localSetup .gold').click()
    await p.waitForSelector('.rollNow')
    const saved = await p.evaluate((key) => JSON.parse(localStorage[key]), localKey)
    assert(saved.game.rules.sprint)
    assert(saved.game.pawns.every((row: number[]) => row.length === 2))
    if (flat) assert.equal(await p.locator('.flat [data-piece]').count(), saved.game.order.length * 2)
    else await p.waitForSelector('.board canvas[data-painted]')
    if (!bn) {
      await p.getByLabel('Settings').tap()
      const modes = p.locator('.boardModes')
      assert.equal(await modes.locator('button:disabled').count(), flat ? 2 : 0)
      if (flat) {
        assert.equal(await p.locator('[data-view]').count(), 0)
        await p.getByText('Connect to load 3D.').waitFor()
      } else {
        await modes.getByText('2D board').tap()
        await p.locator('.board .flat').waitFor()
        await modes.getByText('Top view').tap()
        await p.locator('.board canvas[data-painted]').waitFor()
      }
      await p.locator('dialog .close').tap()
    }
    await p.waitForTimeout(600)
    if (process.env.SHOTS)
      await p.screenshot({
        path: process.env.SHOTS + '/sprint-' + (flat ? 'flat' : '3d') + (bn ? '-bn' : '') + '.png',
      })
    await p.locator('.rollNow').first().tap()
    await p.waitForFunction((key) => JSON.parse(localStorage[key]).game.last !== undefined, localKey)
    await p.reload()
    await p.waitForSelector('.match')
    const restored = await p.evaluate((key) => JSON.parse(localStorage[key]), localKey)
    assert.equal(restored.game.id, saved.game.id)
    assert(restored.game.last)
    assert.deepEqual(errors, [])
    await ctx.close()
  }
  assert(sizes[1] <= 0.75 * sizes[0] && sizes[2] <= 0.75 * sizes[0])
  console.log('Offline Sprint in English and বাংলা, reload and resume OK. Uncompressed cache bytes', sizes)
} finally {
  await browser.close()
  await app.close()
}
