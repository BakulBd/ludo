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
    localStorage.settings ??= JSON.stringify({ auto: false, flat, preview: true })
    localStorage.nick = 'Bakul'
    localStorage.avatar = '0'
  }, !three)
  const requests: string[] = []
  p.on('request', (r) => requests.push(r.url()))
  await p.goto(url)
  await p.waitForFunction(() => !!navigator.serviceWorker.controller)
  await p.waitForSelector('.passLinks')
  if (!three) {
    const cached = await p.evaluate(async () => {
      const keys = await caches.keys()
      const store = await caches.open(keys.find((k) => k.endsWith('-lite'))!)
      return (await store.keys()).map((r) => r.url)
    })
    assert(!cached.some((u) => u.endsWith('/bn')))
    assert(![...cached, ...requests].some((u) => /\/assets\/(models|scene|dice)-/.test(u)))
  }
  // A connection that takes its time is not a missing network. The words come only when it stays silent.
  const slow = await ctx.newPage()
  await slow.routeWebSocket(/socket\.io/, () => {})
  await slow.goto(url)
  await slow.getByRole('button', { name: 'Pass & play', exact: true }).waitFor()
  await slow.waitForTimeout(2500)
  assert.equal(await slow.locator('.availability').count(), 0)
  await slow.locator('.availability').getByText('The server is not answering.').waitFor()
  await slow.close()
  await ctx.setOffline(true)
  await p.reload()
  await button('Pass & play').waitFor()
  await p.locator('.availability').getByText('You are offline.').waitFor()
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
    if (index === 0) {
      const pending = await read()
      assert.equal(await button('Settings').count(), 1)
      await button('Dice style').click()
      assert.equal(await p.locator('.dicePalette button').count(), 6)
      assert.equal(await p.locator('.preferences').count(), 0)
      await button('Ruby').click()
      assert.equal(await button('Ruby').getAttribute('aria-pressed'), 'true')
      await button('Back to game').click()
      await button('Settings').click()
      await p.locator('.preferences').waitFor()
      assert.equal(await p.locator('.skins').count(), 0)
      await p.keyboard.press('Escape')
      assert.deepEqual((await read()).game, pending.game)
    }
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
      const playerName = before.players[before.me].name
      // At a shared table the name is visible in the yard. The turn announcement
      // is available to assistive technology even when the text is clipped.
      const active = p.locator('.yardLabel[data-active] bdi')
      assert(await active.isVisible())
      assert.equal(await active.innerText(), playerName)
      assert.equal(await p.locator('.yardLabel[data-active]').getAttribute('data-corner'), String(before.me))
      assert((await p.locator('.rollNow').getAttribute('aria-label'))?.includes(playerName))
      assert((await p.locator('.turn').textContent())?.includes(playerName))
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
    if (index === 0) await p.goBack()
    else await button('Home').click()
    await button('Save & go home').click()
    await button('Resume local').click()
    assert.deepEqual((await read()).game, at.game)
    if (index === 0) await p.goBack()
    else await button('Home').click()
    await button('Save & go home').click()
    console.log(
      n === 5 ? 'Teams' : n + ' seats',
      'played, saved, resumed',
      visited.size,
      'different actors before first move',
    )
  }
  // Computer opponents: three Hard seats act on their own while one tap moves the person's piece.
  await button('vs Computer').click()
  assert.equal(await p.locator('.localPlayer').count(), 4)
  assert.equal(await p.locator('.seatKind.cpu').count(), 3)
  await button('Hard').click()
  await fits()
  p.once('dialog', (dialog) => dialog.accept())
  await button('Start game').click()
  await p.waitForSelector('.match')
  let table = await read()
  assert.deepEqual(
    [0, 1, 2, 3].map((i) => table.players[i].bot),
    [2, 2, 2, undefined],
  )
  assert.equal(await p.locator('.score small:has-text("Computer · Hard")').count(), 3)
  await button('Settings').click()
  await p.getByText('Preview before moving').click()
  await p.keyboard.press('Escape')
  let taps = 0
  for (
    let turn = 0;
    turn < 12 && (taps < 1 || table.game.opening.slice(0, 3).some((n: number) => n === 0));
    turn++
  ) {
    await p.waitForFunction(
      () => {
        const r = JSON.parse(localStorage['orbit.local.v1'])
        return r.game.turn === 3 && r.game.phase !== 'finished' && Date.now() >= r.game.ready
      },
      undefined,
      { timeout: 42000 },
    )
    table = await read()
    // The authoritative timestamp can precede the next paint. Check the rendered handoff.
    await p.locator('.turn').filter({ hasText: 'Your turn' }).waitFor({ timeout: 1800 })
    if (table.game.phase === 'roll') {
      await p.locator('.rollNow').tap()
      await p.waitForFunction(() => JSON.parse(localStorage['orbit.local.v1']).game.last?.by === 3)
    }
    table = await read()
    if (table.game.phase === 'move' && table.game.turn === 3) {
      await p.locator('.choices button').first().waitFor()
      const v = table.v
      await p.locator('.choices button').first().tap()
      await p.waitForFunction((v) => JSON.parse(localStorage['orbit.local.v1']).v > v, v)
      assert.equal(await p.locator('.choices .selected').count(), 0)
      taps++
    }
  }
  assert(taps >= 1, 'one-tap move')
  table = await read()
  // Every computer seat rolled by itself before the person's next decision.
  assert.deepEqual(
    table.game.opening.slice(0, 3).map((n: number) => n > 0),
    [true, true, true],
  )
  await fits()
  console.log('vs Computer: three computer seats played, ' + taps + ' one-tap moves')
  await button('Home').click()
  await button('Save & go home').click()
  await button('Pass & play').click()
  assert.equal(await p.locator('.seatKind.cpu').count(), 0, 'new pass & play starts with people')
  await p.keyboard.press('Escape')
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
