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
        localStorage.settings = JSON.stringify({ flat: true, auto: false })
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
  await action('Save changes').click()
  await admin.getByText('Room creation on hold').waitFor()
  await action('Lock lobby').click()
  await action('Unlock lobby').waitFor()
  assert(await admin.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  await action('Unlock lobby').click()
  await action('Lock lobby').waitFor()
  await action('Recent activity').click()
  await admin.locator('.log').first().waitFor()
  const downloading = admin.waitForEvent('download')
  await action('Export JSON').click()
  const { readFileSync } = await import('node:fs')
  const report = JSON.parse(readFileSync(await (await downloading).path(), 'utf8'))
  assert.equal(report.rooms[0].players[3].name, 'Aria')
  assert.equal(report.policy.accepting, false)
  await action('Sign out').click()
  await action('Sign in').waitFor()
  await admin.close()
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
      const count = await p.evaluate(() => Reflect.get(window, 'tones'))
      await p.getByLabel('React', { exact: true }).click()
      await p.getByText('😂', { exact: true }).click()
      await other.waitForSelector('.emojiFx')
      await p.waitForSelector('.emojiFx')
      assert.equal(await other.evaluate(() => Reflect.get(window, 'tones')), before, 'muted reception')
      assert.equal(await p.evaluate(() => Reflect.get(window, 'tones')), count + 12, 'laugh harmony')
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
} finally {
  await browser.close()
  await game.close()
}
