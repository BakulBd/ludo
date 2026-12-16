import { chromium, firefox, webkit } from 'playwright'
import assert from 'node:assert/strict'
import { service } from '../server/service.ts'
const engine = process.env.ENGINE || 'chrome'
const port = (process.env.THREE ? 17680 : 17670) + ['chrome', 'firefox', 'webkit'].indexOf(engine)
const url = 'http://127.0.0.1:' + port
const browser = await (engine === 'webkit'
  ? webkit.launch({ executablePath: process.env.WEBKIT })
  : engine === 'firefox'
    ? firefox.launch()
    : chromium.launch({
        executablePath: process.env.CHROME || '/usr/bin/google-chrome',
        args: ['--enable-unsafe-swiftshader', '--no-sandbox'],
      }))
const game = service(':memory:', url)
game.http.listen(port, '127.0.0.1')
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true })
const p = await ctx.newPage(),
  errors: string[] = []
p.setDefaultTimeout(12000)
p.on('pageerror', (e) => errors.push(String(e)))
const button = (name: string) => p.getByRole('button', { name, exact: true })
const read = () => p.evaluate(() => JSON.parse(localStorage['orbit.local.v1']))
const three = !!process.env.THREE
const capture = async (key: string) => {
  if (!three) return
  await p.waitForTimeout(2400)
  await p.screenshot({ path: 'docs/screenshots/local-' + key + '.png' })
}
const fits = async () => {
  const size = await p.evaluate(() => [
    innerWidth,
    innerHeight,
    document.documentElement.scrollWidth,
    document.documentElement.scrollHeight,
  ])
  if (size[2] > size[0] || size[3] > size[1]) errors.push('overflow ' + size.join('/'))
}
try {
  await p.addInitScript((flat) => {
    localStorage.settings ??= JSON.stringify({ auto: false, flat })
    localStorage.nick = 'Bakul'
    localStorage.avatar = '0'
  }, !three)
  await p.goto(url)
  await p.waitForFunction(() => !!navigator.serviceWorker.controller)
  await p.waitForSelector('.passLinks')
  await ctx.setOffline(true)
  await p.reload()
  await button('Pass & play').waitFor()
  console.log(engine, 'offline reload with service worker')
  for (const [index, n] of [5, 2, 3, 4].entries()) {
    await button('Pass & play').click()
    await button(n === 5 ? '2v2' : n + 'P').click()
    await p.locator('.localPlayer input').nth(1).fill('Tara')
    await button('Avatar for player 2').click()
    await button('Avatar 6').click()
    if (index === 0) {
      await p.locator('.localPlayer input').nth(2).fill('Kai')
      await p.locator('.localPlayer input').nth(3).fill('Aiko')
      await capture('setup')
    }
    if (index > 0) p.once('dialog', (dialog) => dialog.accept())
    await button('Start game').click()
    await p.waitForSelector('.rollNow')
    assert.equal(await p.locator('.score').count(), Math.min(n, 4))
    const saved = await read()
    assert.equal(saved.game.mode, n === 5 ? 'teams' : 'classic')
    assert.equal(saved.players[1].avatar, 5)
    assert.equal(saved.players[1].name, 'Tara')
    if (index === 0) {
      if (three) await p.waitForSelector('.match canvas')
      await capture('match')
      const fs = await p.evaluate(() => !!document.fullscreenEnabled)
      await button(fs ? 'Fullscreen' : 'Focus view').click()
      await button('Exit fullscreen').waitFor()
      console.log('Fullscreen active', await p.evaluate(() => !!document.fullscreenElement))
      await button('Exit fullscreen').click()
      await p.waitForSelector('.rollNow')
      for (const [width, height] of [
        [320, 568],
        [360, 800],
        [390, 844],
        [768, 1024],
        [844, 390],
        [640, 360],
        [1440, 900],
        [390, 844],
      ]) {
        await p.setViewportSize({ width, height })
        await p.waitForTimeout(170)
        await fits()
      }
    }
    const visited = new Set<number>()
    for (let i = 0; i < Math.min(n, 4) * 3; i++) {
      await p.locator('.rollNow').waitFor()
      const before = await read()
      assert((await p.locator('.turn').innerText()).includes(before.players[before.me].name))
      visited.add(before.me)
      await p.locator('.rollNow').tap()
      const after = await read()
      if (after.game.phase === 'move') {
        const die = after.game.die
        if (index === 0) await p.reload()
        await p.waitForSelector('.choices button')
        assert.equal((await read()).game.die, die)
        await p.locator('.choices button').first().tap()
        await p.locator('.controls .gold').tap()
        assert.equal((await read()).game.pawns[before.me][0], 0)
        break
      }
      assert(i < Math.min(n, 4) * 3 - 1)
    }
    const at = await read()
    await button('Pause game').click()
    await button('Save & exit').click()
    await button('Resume local').click()
    assert.deepEqual((await read()).game, at.game)
    await button('Pause game').click()
    await button('Save & exit').click()
    console.log(
      n === 5 ? 'Teams' : n + ' seats',
      'played, saved, resumed',
      visited.size,
      'different actors before first move',
    )
  }
  await p.addInitScript(() => Object.defineProperty(document, 'fullscreenEnabled', { value: false }))
  await p.reload()
  await button('Resume local').click()
  await p.setViewportSize({ width: 320, height: 568 })
  await button('Focus view').click()
  await p.waitForSelector('.focusMode')
  await fits()
  await button('Exit fullscreen').click()
  await button('Focus view').waitFor()
  console.log('Focus view on a browser without native fullscreen OK')
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
  await game.close()
}
