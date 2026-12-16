import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import { service } from '../server/service.ts'
const url = 'http://127.0.0.1:17656'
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
      await p.addInitScript(() => (localStorage.settings = JSON.stringify({ flat: true, auto: false })))
      return p
    }),
  )
  const [a, b] = pages
  await a.goto(url)
  await a.getByText('Create Room').click()
  await a.waitForURL('**/r/*')
  await b.goto(a.url())
  await b.getByRole('button', { name: 'Join Room' }).click()
  await a.getByLabel('Room chat').click()
  await a.getByLabel('Message').fill('খেলা শুরু হোক 🎉')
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
      await p.getByLabel('React', { exact: true }).click()
      await p.getByText('😂', { exact: true }).click()
      await other.waitForSelector('.emojiFx')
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
