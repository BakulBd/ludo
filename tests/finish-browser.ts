import { strict as assert } from 'node:assert'
import { chromium } from 'playwright'
import { defaults, roll } from '../shared/game.ts'
import { localKey, localStart } from '../web/src/local.ts'
import { homeSlot } from '../web/src/motion.ts'
import { service } from '../server/service.ts'

const url = 'http://127.0.0.1:17997'
const app = service(':memory:', url)
app.http.listen(17997, '127.0.0.1')
const browser = await chromium.launch({
  executablePath: process.env.CHROME || '/usr/bin/google-chrome',
  args: ['--no-sandbox', '--enable-unsafe-swiftshader'],
})
const errors: string[] = []
try {
  for (const mode of ['first', 'second', 'duel', 'three', 'ranked', 'teams', 'cpu']) {
    const intermediate = mode === 'first' || mode === 'second'
    const three = mode === 'ranked' || mode === 'cpu' || mode === 'second'
    const n = mode === 'duel' ? 2 : mode === 'three' ? 3 : 4
    const state = localStart(
      ['Mira', 'Bakul', 'Kai', 'Luna'].slice(0, n).map((name, avatar) => ({
        name,
        avatar,
        bot: mode === 'cpu' && avatar ? 1 : undefined,
      })),
      mode === 'teams' ? 'teams' : 'classic',
      defaults,
    )
    const g = state.game!
    const partner = mode === 'teams'
    const color = partner ? 1 : 3
    state.me = g.turn = 3
    g.ready = Date.now() - 4000
    for (const seat of g.order) g.pawns[seat] = [56, 56, 56, 55]
    if (partner) g.pawns[3][3] = 56
    else if (mode !== 'cpu') {
      g.ranks = g.order.filter((c) => c !== 3).slice(0, mode === 'first' ? 0 : mode === 'second' ? 1 : n - 2)
      for (const c of g.ranks) g.pawns[c][3] = 56
      g.winner = g.ranks[0] ?? null
    }
    roll(g, 3, 1, g.ready)
    const p = await browser.newPage({ hasTouch: true, viewport: { width: 390, height: 844 } })
    p.setDefaultTimeout(15000)
    p.on('pageerror', (e) => errors.push(String(e)))
    await p.addInitScript(
      ({ key, state, three }) => {
        localStorage[key] = JSON.stringify(state)
        localStorage.settings = JSON.stringify({
          flat: !three,
          reduce: false,
          auto: false,
          top: true,
          preview: true,
        })
        localStorage.nick = 'Mira'
      },
      { key: localKey, state, three },
    )
    await p.goto(url + '/#play')
    await p.locator(three ? '.board canvas' : '.board .flat').waitFor()
    const canvas = p.locator('.board')
    await p.locator('.choices button').tap()
    await p.locator('.controls .gold').waitFor()
    await p.waitForTimeout(three ? 900 : 120)
    const rect = (await canvas.boundingBox())!
    const [x, y] = homeSlot(color, 3)
    const unit = rect.width / (three ? 16.2 : 16)
    await p.touchscreen.tap(
      rect.x + rect.width / 2 + (x - 7) * unit,
      rect.y + rect.height / 2 + (y - 7) * unit,
    )
    if (intermediate) {
      const rank = g.ranks.length + 1
      await p.locator('.board .yardLabel.c3[data-place="' + rank + '"] .finishPlace').waitFor()
      await p.locator('.rail .score.active:not([data-place])').waitFor()
      assert.equal(await p.locator('.board .finishPlace').count(), rank)
      assert.equal(await p.locator('.board .yardLabel.c1 bdi').innerText(), 'Bakul')
      assert.equal(await p.locator('.board .yardLabel.c3 bdi').innerText(), 'Mira')
      assert.equal(
        await p.locator('.board .yardLabel[data-active]').getAttribute('data-corner'),
        await p.locator('.rail .score.active').getAttribute('data-corner'),
      )
      assert.equal(await p.locator('.fx-rank').count(), 0)
      assert.equal(await p.locator('.ranking,.resultsButton,.score.active[data-place]').count(), 0)
      const current = await p.evaluate((key) => JSON.parse(localStorage[key]).game, localKey)
      assert.equal(current.phase, 'roll')
      assert.deepEqual(current.ranks, [...g.ranks, 3])
      assert.equal(current.winner, current.ranks[0])
      assert(!current.ranks.includes(current.turn))
      await p.waitForTimeout(850)
      if (process.env.UI_OUT) await p.screenshot({ path: process.env.UI_OUT + '/finish-' + mode + '.png' })
      await p.close()
      console.log(mode, 'placement stays on board and the next seat can play')
      continue
    }
    await p.locator('.viewBoard').waitFor()
    const places = await p.locator('.result .finishPlace').allTextContents()
    assert.deepEqual(places, partner ? ['Winners'] : ['1st', '2nd', '3rd', '4th'].slice(0, n))
    assert.equal(await p.locator('.champion').count(), partner ? 2 : 1)
    assert.equal(await p.locator('.champion, .ranking .score').count(), n)
    await p.locator('.viewBoard').tap()
    // The same medals on the board and on the player cards. A losing team gets none.
    assert.equal(await p.locator('.board .finishPlace').count(), partner ? 2 : n)
    assert.equal(await p.locator('.scores .finishPlace').count(), partner ? 2 : n)
    assert.equal(await p.locator('.board .yardLabel').count(), n)
    assert.equal(await p.locator('.board .yardLabel[data-active]').count(), 0)
    const saved = await p.evaluate((key) => JSON.parse(localStorage[key]), localKey)
    assert.equal(saved.game.last.color, color)
    assert.equal(saved.game.last.by, 3)
    assert.equal(saved.game.pawns[color][3], 56)
    const count = saved.game.pawns.flat().filter((i: number) => i === 56).length
    if (!three) assert.equal(await p.locator('.flat [data-home]').count(), count)
    assert.equal(await p.locator('.rollPad,.choices button').count(), 0)
    if (mode === 'ranked') {
      assert.equal(count, 15)
      await p.setViewportSize({ width: 1440, height: 900 })
      await p.waitForTimeout(800)
      await p.screenshot({ path: 'docs/screenshots/final-ranked.png' })
    }
    await p.locator('.resultsButton').tap()
    if (mode === 'duel') {
      const download = p.waitForEvent('download', { timeout: 7500 })
      await p.locator('.shareResult').click()
      await p.locator('.resultPreview img').waitFor()
      if (process.env.SHOTS) await p.screenshot({ path: process.env.SHOTS + '/result-share.png' })
      await p.locator('.resultPreview a[download]').click()
      const card = await download
      assert.equal(card.suggestedFilename(), 'orbit-ludo.png')
      if (process.env.SHOTS) await card.saveAs(process.env.SHOTS + '/result-card.png')
      await p.keyboard.press('Escape')
    }
    await p.locator('.result .gold').tap()
    await p.waitForSelector('.match')
    assert.equal(await p.locator('.flat [data-home]').count(), 0)
    await p.close()
    console.log(mode, count, 'home, final board and rematch OK')
  }
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
  await app.close()
}
