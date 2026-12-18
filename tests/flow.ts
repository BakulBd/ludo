import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import { randomUUID, scryptSync } from 'node:crypto'
import { service } from '../server/service.ts'
const url = 'http://127.0.0.1:17656'
const password = randomUUID()
process.env.ADMIN_HASH = 'test:' + scryptSync(password, 'test', 32).toString('hex')
const game = service(':memory:', url)
game.http.listen(17656, '127.0.0.1')
const browser = await chromium.launch({
  executablePath: process.env.CHROME || '/usr/bin/google-chrome',
  args: ['--no-sandbox', '--enable-unsafe-swiftshader'],
})
try {
  const pages = await Promise.all(
    [0, 1].map(async () => {
      const p = await browser.newPage({ viewport: { width: 390, height: 844 } })
      p.on('pageerror', console.error)
      await p.addInitScript(() => {
        localStorage.settings = JSON.stringify({ flat: true, auto: false, preview: true })
        const startClip = AudioBufferSourceNode.prototype.start
        const clips: number[] = []
        Reflect.set(window, 'clips', clips)
        AudioBufferSourceNode.prototype.start = function (...args) {
          clips.push(this.buffer?.duration ?? 0)
          startClip.apply(this, args)
        }
        const start = OscillatorNode.prototype.start
        Reflect.set(window, 'tones', 0)
        OscillatorNode.prototype.start = function (when) {
          Reflect.set(window, 'tones', Reflect.get(window, 'tones') + 1)
          start.call(this, when)
        }
      })
      return p
    }),
  )
  const [a, b] = pages
  await a.goto(url)
  assert.equal(await a.locator('footer a').first().getAttribute('href'), 'https://github.com/BakulBd/ludo')
  // The cover never writes a practice match, emits gameplay sounds or navigates.
  const replay = a.getByRole('button', { name: 'Replay the dice roll and capture' })
  await replay.waitFor()
  assert.equal(await a.evaluate(() => Reflect.get(window, 'tones')), 0)
  await replay.click()
  await replay.waitFor({ state: 'hidden' })
  assert.equal(a.url(), url + '/')
  await a.getByText('Create Room').click()
  await a.waitForURL('**/r/*')
  await a.getByText('Edit name & avatar').click()
  await a.getByLabel('Nickname', { exact: true }).last().fill('Aria')
  await a.getByLabel('Avatar 5').click()
  await a.getByRole('button', { name: 'Save', exact: true }).click()
  await a.locator('.seat').filter({ hasText: 'Aria' }).waitFor()
  const admin = await browser.newPage({ viewport: { width: 320, height: 568 } })
  admin.setDefaultTimeout(9000)
  admin.on('dialog', (d) => d.accept())
  await admin.goto(url + '/admin')
  await admin.locator('[name=username]').fill(process.env.ADMIN_USERNAME || 'Bakul')
  await admin.locator('[name=password]').fill(password)
  const action = (name: string) => admin.getByRole('button', { name, exact: true })
  await action('Sign in').click()
  await action('Site controls').click()
  await admin.getByLabel('Allow new rooms').uncheck()
  await admin.getByPlaceholder('Home announcement').fill('Testing with friends')
  await admin.route('**/api/admin/policy', (route) => route.abort(), { times: 1 })
  await action('Save changes').click()
  await admin.getByText(/Connection interrupted/).waitFor()
  await action('Save changes').click()
  await admin.getByText('Room creation on hold').waitFor()
  await action('Lock lobby').click()
  await action('Unlock lobby').waitFor()
  assert(await admin.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  await action('Unlock lobby').click()
  await action('Lock lobby').waitFor()
  const sheet = admin.waitForEvent('download')
  await action('Players CSV').click()
  const csv = await (await import('node:fs/promises')).readFile(await (await sheet).path(), 'utf8')
  assert.match(csv, /"Aria"/)
  assert.match(csv, /"Ping ms"/)
  assert.doesNotMatch(csv, /subjects|diceDefaults|uid/)
  await action('Recent activity').click()
  await admin.locator('.log').first().waitFor()
  const downloading = admin.waitForEvent('download')
  await action('Export JSON').click()
  const { readFileSync } = await import('node:fs')
  const report = JSON.parse(readFileSync(await (await downloading).path(), 'utf8'))
  assert.equal(report.rooms[0].players[3].name, 'Aria')
  assert.equal(report.policy.accepting, false)
  assert(report.health.measured >= 1)
  assert(report.rooms[0].links[3].ms >= 1)
  assert.equal(report.rooms[0].links[3].platform, 'Web')
  await action('Sign out').click()
  await action('Sign in').waitFor()

  console.log('Admin mobile settings, guest report, lobby lock, activity and logout OK')
  await b.goto(a.url())
  await b.getByRole('button', { name: 'Join Room' }).click()
  await a.getByLabel('Room chat').click()
  await a.getByLabel('Message', { exact: true }).fill('খেলা শুরু হোক ')
  await a.getByLabel('Add emoji').click()
  await a.locator('.chatEmoji').getByText('🎉', { exact: true }).click()
  await a.getByLabel('Send').click()
  await a.keyboard.press('Escape')
  await b.getByLabel('Room chat').click()
  await b.getByText('খেলা শুরু হোক 🎉').waitFor()
  await b.keyboard.press('Escape')
  await a.getByText(/Start game/).click()
  for (let i = 0; i < 60; i++) {
    await Promise.any(pages.map((p) => p.waitForSelector('.rollPad:enabled,.choices button')))
    const p = (await a.locator('.rollPad:enabled,.choices button').count()) ? a : b
    if (await p.locator('.choices button').count()) {
      const other = p === a ? b : a
      const die = await p.locator('.die').getAttribute('aria-label')
      await p.reload()
      await p.waitForSelector('.choices button')
      assert.equal(await p.locator('.die').getAttribute('aria-label'), die)
      await p.getByLabel('Room chat').click()
      await p.getByText('খেলা শুরু হোক 🎉').waitFor()
      await p.keyboard.press('Escape')
      await other.getByLabel('Mute', { exact: true }).click()
      await other.getByLabel('Unmute', { exact: true }).waitFor()
      const before = await other.evaluate(() => Reflect.get(window, 'tones'))
      assert(before >= 16, 'roll sound')
      const count = await p.evaluate(() => Reflect.get(window, 'clips').length)
      await p.getByLabel('React', { exact: true }).click()
      await p.getByText('😂', { exact: true }).click()
      await other.waitForSelector('.emojiFx')
      await p.waitForSelector('.emojiFx')
      assert.equal(await other.evaluate(() => Reflect.get(window, 'tones')), before, 'muted reception')
      const laughter = await p.evaluate(() => Reflect.get(window, 'clips'))
      assert.equal(laughter.length, count + 1, 'recorded laugh')
      assert(laughter.at(-1) > 0.8 && laughter.at(-1) < 0.91)
      assert.equal(await other.evaluate(() => Reflect.get(window, 'clips').length), 0)
      assert.equal(await p.locator('.emojiFx').getAttribute('data-corner'), '3')
      assert.equal(await other.locator('.emojiFx').getAttribute('data-corner'), '1')
      await other.locator('.reactToggle').click()
      await other.locator('.reactions button').nth(2).click()
      await p.locator('.emojiFx').nth(1).waitFor()
      assert.equal(await p.evaluate(() => Reflect.get(window, 'clips').length), count + 2)
      await p.waitForTimeout(285)
      await p.screenshot({ path: 'docs/screenshots/reactions.png' })
      await p.locator('.emojiFx').first().waitFor({ state: 'detached' })
      await p.goBack()
      await p.getByText('Stay here').click()
      assert.equal(await p.locator('.die').getAttribute('aria-label'), die)
      await other.getByLabel('Unmute', { exact: true }).click()
      await p.locator('.choices button').first().click()
      await p.getByText('Move', { exact: true }).click()
      await Promise.all(
        pages.map((t) => t.waitForSelector('.hint:has-text("Bonus"),.hint:has-text("Moved")')),
      )
      const hints = await Promise.all(pages.map((t) => t.locator('.hint').innerText()))
      assert.equal(hints[0], hints[1])
      console.log('Matched after', i, 'rolls', hints)
      break
    }
    assert(await p.locator('.turn.mine').count())
    await p.locator('.rollPad').click()
    await p.waitForTimeout(220)
    assert(i < 59)
  }
  await admin.locator('[name=password]').fill(password)
  await admin.locator('[name=username]').fill(process.env.ADMIN_USERNAME || 'Bakul')
  await action('Sign in').click()
  await admin.getByLabel('Auto refresh').selectOption('0')
  await admin.locator('.defaultsPanel summary').click()
  await admin.getByLabel('Future match settings for').selectOption({ index: 1 })
  await admin.getByLabel('Future weight for 4').fill('50')
  assert.equal(await admin.locator('.futureGrid output').nth(3).innerText(), '50%')
  await admin.getByLabel('Future chance for 6 (%)').fill('33')
  await action('Refresh').click()
  assert.deepEqual(await admin.locator('.futureGrid output').allInnerTexts(), [
    ...Array(5).fill('13.4%'),
    '33%',
  ])
  await action('Save default').click()
  await admin.getByText('Saved for future matches', { exact: true }).waitFor()
  assert.equal(await admin.getByLabel('Future weight for 2').inputValue(), '13.4')
  await action('Remove default').click()
  await admin.getByText(/Future matches · 0 saved/).waitFor()
  await admin.locator('.defaultsPanel summary').click()
  await admin.getByText('Live match controls', { exact: false }).click()
  await admin.getByLabel('Apply to', { exact: true }).selectOption({ index: 1 })
  await admin.getByLabel('Weight for 6', { exact: true }).fill('50')
  assert.equal(await admin.locator('.liveOps .weightGrid output').last().innerText(), '50%')
  await admin.locator('.liveOps').getByRole('button', { name: 'Select face 4' }).click()
  await admin.getByLabel('Chance for 4 slider').fill('47')
  assert.equal(await admin.locator('.liveOps .weightGrid output').nth(3).innerText(), '47%')
  await action('Apply odds').click()
  await admin.getByText(/Custom match · #1/).waitFor()
  assert.equal(await admin.getByLabel('Weight for 6', { exact: true }).inputValue(), '10.6')
  await admin
    .getByText(/Player statistics/)
    .first()
    .click()
  assert.equal(await admin.locator('.playerPicks button').count(), 2)
  await admin.locator('.playerPicks button').last().click()
  await admin.getByText(/Dice statistics/).click()
  await admin.locator('.overallStats .rollChart').waitFor()
  for (const p of pages) {
    assert.equal(await p.locator('.customBadge,.oddsRow,.weightGrid').count(), 0)
    assert.equal(await p.locator('.turnMarker').count(), 1)
    assert.equal(
      await p.locator('.turnMarker').getAttribute('data-corner'),
      await p.locator('.score.active').getAttribute('data-corner'),
    )
  }
  await a.screenshot({ path: 'docs/screenshots/custom.png' })
  for (const width of [320, 390, 844, 1440]) {
    await admin.setViewportSize({ width, height: 900 })
    assert(
      await admin.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
      'admin width ' + width,
    )
    if (width === 844) await admin.locator('.liveOps').screenshot({ path: 'docs/screenshots/controls.png' })
  }
  await action('Exchange colors').click()
  await admin.getByText(/Custom match · #2/).waitFor()
  await admin.getByLabel('Winner', { exact: true }).selectOption({ index: 1 })
  await action('End and award win').click()
  for (const p of pages) await p.getByText('Winner declared by admin').waitFor()
  await a.locator('.result .chatBtn button').click()
  await a.locator('.chat input').fill('Good game!')
  await a.locator('.chat form button').last().click()
  await b.locator('.result .chatBtn button').click()
  await b.locator('.messages .received').getByText('Good game!').waitFor()
  console.log('Results chat and sender attribution after a color exchange OK')
  console.log(
    'Home navigation, simultaneous reactions, recorded audio, live odds, color exchange and award OK',
  )
} finally {
  await browser.close()
  await game.close()
}
