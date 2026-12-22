import axe from 'axe-core'
import { chromium, type Page } from 'playwright'
import { strict as assert } from 'node:assert'
import { service } from '../server/service.ts'

const url = 'http://127.0.0.1:17985'
const app = service(':memory:', url)
app.http.listen(17985, '127.0.0.1')
const browser = await chromium.launch({
  executablePath: process.env.CHROME || '/usr/bin/google-chrome',
  args: ['--no-sandbox'],
})
const errors: string[] = []
const open = async (p: Page) => {
  await p.locator('.chatBtn button').tap()
  await p.waitForSelector('.chat input')
}
const write = async (p: Page, body: string) => {
  await p.locator('.chat input').fill(body)
  await p.locator('.chat form button').last().tap()
  await p.locator('.messages .sent').getByText(body, { exact: true }).waitFor()
}
try {
  const pages: Page[] = []
  for (const [i, name] of ['Bakul', 'Mira', 'Rafi', 'লুনা'].entries()) {
    const p = await browser.newPage({ hasTouch: true, viewport: { width: 390, height: 844 } })
    pages.push(p)
    p.setDefaultTimeout(12500)
    p.on('pageerror', (e) => errors.push(e.message))
    await p.addInitScript(
      ({ i, name }) => {
        localStorage.nick = name
        localStorage.avatar = String(i)
        localStorage.settings = JSON.stringify({ flat: true, auto: false, reduce: true })
      },
      { i, name },
    )
    await p.goto(i ? pages[0].url() : url)
    await p.locator('.front .gold').tap()
    await p.waitForSelector('.lobby')
  }
  const [a, b, c, d] = pages
  await Promise.all(pages.map(open))
  const messages = ['সবাই রেডি? 🎲', 'Let’s go!', 'I’ll take blue.', 'শুরু করি 😊']
  await Promise.all(pages.map((p, i) => write(p, messages[i])))
  for (const p of pages) {
    await p.locator('.messages .received').nth(2).waitFor()
    assert.equal(await p.locator('.messages .sent').count(), 1)
    assert.deepEqual((await p.locator('.messages span').allTextContents()).sort(), [...messages].sort())
    await p.keyboard.press('Escape')
  }
  await a.locator('.lobbySeats > .tabs button').last().tap()
  await a.locator('.lobby .foot > .gold').tap()
  await Promise.all(pages.map((p) => p.locator('.match').waitFor()))
  await open(c)
  await write(c, 'Nice move! 👏')
  await open(b)
  await write(b, 'My turn next!')
  await a.locator('.unreadCount').getByText('2', { exact: true }).waitFor()
  await open(a)
  assert.equal(await a.locator('.unreadCount').count(), 0)
  await a.locator('.chat input').fill('Unsent draft')
  for (const page of [a, c]) {
    await page.addScriptTag({ content: axe.source })
    const problems = await page.evaluate(async () => {
      const axe = (window as unknown as Window & { axe: typeof import('axe-core') }).axe
      return (
        await axe.run('.chatTurn', { runOnly: ['label-content-name-mismatch', 'button-name'] })
      ).violations.map((v) => v.id)
    })
    assert.deepEqual(problems, [])
  }
  await a.locator('.chatTurn').focus()
  await a.keyboard.press('Enter')
  await a.locator('.chatTurn').waitFor({ state: 'hidden' })
  await open(a)
  assert.equal(await a.locator('.chat input').inputValue(), 'Unsent draft')
  await a.locator('.chat input').fill('')
  await a.locator('.messages span').nth(5).waitFor()
  await b.screenshot({ path: 'docs/screenshots/chat-live.png' })
  await d.reload()
  await open(d)
  await d.locator('.messages .sent').getByText(messages[3]).waitFor()
  await d.context().setOffline(true)
  await d.locator('.chat [role=status]').waitFor()
  await d.locator('.chat input').fill('ফিরেছি!')
  assert(await d.locator('.chat form button').last().isDisabled())
  await write(a, 'Waiting for Luna')
  await d.context().setOffline(false)
  await d.locator('.messages').getByText('Waiting for Luna').waitFor({ timeout: 25000 })
  await d.locator('.chat form button').last().tap()
  await Promise.all(pages.map((p) => p.locator('.messages').getByText('ফিরেছি!').waitFor()))
  for (let i = 0; i < 4; i++)
    await Promise.all(pages.map((p, j) => write(p, 'Testing scroll ' + i + '-' + j)))
  await a.locator('.messages').evaluate((el) => (el.scrollTop = 0))
  await write(b, 'Scroll check')
  await a.locator('.jumpChat').waitFor()
  assert.equal(await a.locator('.messages').evaluate((el) => el.scrollTop), 0)
  await a.locator('.jumpChat').tap()
  assert(await a.locator('.messages').evaluate((el) => el.scrollHeight - el.clientHeight - el.scrollTop < 3))
  for (const p of pages) assert.equal(await p.locator('.messages span').count(), 25)
  assert.deepEqual(errors, [])
  console.log(
    '4 guest chat clients, 25 messages each, attribution, drafts, unread counts, reconnect, scroll OK',
  )
} finally {
  await browser.close()
  await app.close()
}
