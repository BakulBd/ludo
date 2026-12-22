import { chromium, type Page } from 'playwright'
import { strict as assert } from 'node:assert'
import { randomUUID, scryptSync } from 'node:crypto'
import { service } from '../server/service.ts'

// Mute for me, reports, bans and the crash screen, from the first tap to the staff inbox.
const port = Number(process.env.PORT || 17997)
const url = 'http://127.0.0.1:' + port
const password = randomUUID()
process.env.ADMIN_HASH = 'test:' + scryptSync(password, 'test', 32).toString('hex')
const app = service(':memory:', url)
delete process.env.ADMIN_HASH
app.http.listen(port, '127.0.0.1')
const browser = await chromium.launch({
  executablePath: process.env.CHROME || '/usr/bin/google-chrome',
  args: ['--no-sandbox'],
})
const shots = process.env.SHOTS
const shoot = async (p: Page, name: string) =>
  void (shots && (await p.screenshot({ path: shots + '/safety-' + name + '.png' })))
const errors: string[] = []
async function player(name: string, width = 390, height = 844) {
  const context = await browser.newContext({
    hasTouch: true,
    reducedMotion: 'reduce',
    viewport: { width, height },
  })
  const p = await context.newPage()
  p.setDefaultTimeout(6000)
  p.on('pageerror', (e) => errors.push(name + ': ' + e.message))
  await p.addInitScript((name) => {
    localStorage.nick ??= name
    localStorage.settings ??= JSON.stringify({ flat: true, auto: false, reduce: true, mute: true })
  }, name)
  return p
}
const fits = async (p: Page, what: string) =>
  assert.equal(
    await p.evaluate(() => document.documentElement.scrollWidth > innerWidth),
    false,
    what + ' is wider than the screen',
  )
const react = async (p: Page) => {
  await p.locator('.reactToggle').tap()
  await p.locator('.reactions button').first().tap()
}
const say = async (p: Page, body: string) => {
  await p.locator('.chatBtn button').tap()
  await p.locator('.chat input').fill(body)
  await p.locator('.chat form button').last().tap()
  await p.locator('.messages .sent').getByText(body, { exact: true }).waitFor()
  await p.keyboard.press('Escape')
}
try {
  const [a, b, w] = await Promise.all([player('Aria'), player('Kai', 320, 568), player('Nova')])
  await a.goto(url)
  await a.locator('.front .gold').tap()
  await a.waitForSelector('.lobby')
  const link = a.url()
  await b.goto(link)
  await b.locator('.front .gold').tap()
  await b.waitForSelector('.lobby')
  await a.locator('.lobby .foot > .gold').tap()
  await Promise.all([a, b].map((p) => p.locator('.match').waitFor()))
  await w.goto(link)
  // The match has started, so the link offers watching instead of a seat that is not there.
  await w.locator('.takenNote').waitFor()
  assert.equal(await w.getByRole('button', { name: 'Join Room' }).count(), 0)
  await w.getByRole('button', { name: 'Watch match' }).tap()
  await w.locator('.match').waitFor()

  // Your own card has no menu. Another player's card opens one.
  assert.equal(await a.locator('.cardMenu').count(), 1)
  const card = a.getByRole('button', { name: 'Options for Kai' })
  await card.tap()
  await a.locator('.playerMenu').waitFor()
  await shoot(a, 'menu')
  await a.getByRole('button', { name: /^Mute for me/ }).tap()
  await a.getByRole('button', { name: /^Unmute You/ }).waitFor()
  await a.keyboard.press('Escape')
  await a.locator('.mutedMark').waitFor()

  // Aria hears nothing from Kai anymore. Kai is not told, and hears Aria.
  const seen = (p: Page) =>
    p.evaluate(() => {
      const state = window as unknown as { emojis: number }
      state.emojis = 0
      new MutationObserver((list) => {
        for (const change of list)
          for (const node of change.addedNodes)
            if (node instanceof Element)
              state.emojis += +node.matches('.emojiFx') + node.querySelectorAll('.emojiFx').length
      }).observe(document.body, { childList: true, subtree: true })
    })
  const count = (p: Page) => p.evaluate(() => (window as unknown as { emojis: number }).emojis)
  await Promise.all([a, b, w].map(seen))
  await react(b)
  await w.waitForFunction(() => (window as unknown as { emojis: number }).emojis > 0)
  assert.equal(await count(a), 0, 'a muted player’s emoji stays hidden')
  await react(a)
  await w.waitForTimeout(300)
  await b.waitForFunction(() => (window as unknown as { emojis: number }).emojis > 1)
  await say(b, 'Unkind words')
  await say(a, 'Hello')
  assert.equal(await a.locator('.unreadCount').count(), 0)
  await a.locator('.chatBtn button').tap()
  await a.locator('.mutedNote').waitFor()
  assert.equal(await a.getByText('Unkind words').count(), 0)
  await shoot(a, 'chat-muted')
  // The choice holds after a reload.
  await a.reload()
  await a.locator('.mutedMark').waitFor()
  await a.locator('.chatBtn button').tap()
  await a.locator('.mutedNote button').tap()
  await a.getByText('Unkind words').waitFor()
  assert.equal(await a.locator('.mutedNote').count(), 0)

  // The picture in the chat leads to the same menu, and back.
  await a.locator('.messages .faceButton').first().tap()
  await a.getByRole('button', { name: 'Back to chat' }).tap()
  await a.locator('.messages .faceButton').first().tap()
  await a.getByRole('button', { name: /^Report/ }).tap()
  const submit = a.getByRole('button', { name: 'Send report' })
  assert(await submit.isDisabled())
  await a.getByText('Rude or hurtful messages').tap()
  await shoot(a, 'report')
  await submit.tap()
  await a.getByText(/^Thank you/).waitFor()
  await shoot(a, 'sent')
  await a.keyboard.press('Escape')
  await a.locator('.messages').waitFor()
  await a.keyboard.press('Escape')

  // On the smallest phone, too.
  await b.getByRole('button', { name: 'Options for Aria' }).tap()
  await b.getByRole('button', { name: /^Report/ }).tap()
  await shoot(b, 'report-small')
  await fits(b, 'report')
  const box = (await b.locator('.menuActions .gold').boundingBox())!
  assert(
    box.y + box.height <= 568 ||
      (await b.locator('dialog section').evaluate((e) => e.scrollHeight > e.clientHeight)),
  )
  await b.getByRole('button', { name: 'Cancel' }).tap()
  await b.keyboard.press('Escape')

  // Spectators report from the list of people.
  await w.locator('.audienceButton').tap()
  await w.getByRole('button', { name: 'Options for Kai' }).tap()
  await w.getByRole('button', { name: /^Report/ }).tap()
  await w.getByText('Something else').tap()
  await w.getByRole('button', { name: 'Send report' }).tap()
  await w.getByText(/^Thank you/).waitFor()
  await w.keyboard.press('Escape')

  // The owner finds it, opens the player and bans them.
  const staff = await player('Staff', 390, 844)
  staff.on('dialog', (d) => void d.accept())
  await staff.goto(url + '/admin')
  await staff.locator('[name=username]').fill(process.env.ADMIN_USERNAME || 'Bakul')
  await staff.locator('[type=password]').fill(password)
  await staff.keyboard.press('Enter')
  await staff.locator('.navBadge').getByText('1', { exact: true }).waitFor()
  const item = staff.locator('.inbox li')
  assert.match((await item.textContent())!, /Kai was reported by 2 people/)
  await shoot(staff, 'inbox')
  await fits(staff, 'inbox')
  await item.getByText('Open player').tap()
  await staff.getByText(/Reported by 2 people/).waitFor()
  await staff.getByRole('button', { name: 'Ban', exact: true }).tap()
  await staff.getByRole('button', { name: '7 days', exact: true }).tap()
  await staff.locator('.banForm select').selectOption('spoiling')
  await shoot(staff, 'ban')
  await fits(staff, 'ban form')
  await staff.getByRole('button', { name: 'Ban Kai' }).tap()
  await staff.locator('dialog [name=reason]').selectOption('moderation')
  await staff.locator('dialog [type=password]').fill(password)
  await staff.keyboard.press('Enter')
  await staff.locator('.banLine').waitFor()

  // Kai is told why and until when. Playing on the device still works.
  const notice = b.locator('.banNotice')
  await notice.waitFor()
  assert.match((await notice.textContent())!, /You can’t play online until .*spoiling the game/)
  await shoot(b, 'banned')
  await fits(b, 'ban notice')
  assert.equal(await b.locator('.front form > .gold').count(), 0)
  await b.reload()
  await notice.waitFor()
  await notice.getByRole('button', { name: 'Check again' }).tap()
  await b.waitForTimeout(600)
  assert(await notice.isVisible())
  await b.locator('.cpuLink').tap()
  await b.locator('dialog .gold').tap()
  await b.locator('.match').waitFor()

  // A crash offers the way back into the same match. The players' cards fail to draw here.
  const breakCards = (p: Page) =>
    p.evaluate(() => {
      const map = Array.prototype.map
      Array.prototype.map = function (this: unknown[], ...args: Parameters<typeof map>) {
        if (this.length > 1 && this.length < 5 && this.every((v) => typeof v === 'number'))
          throw new TypeError('broken for the test')
        return map.apply(this, args)
      } as typeof map
    })
  await breakCards(b)
  await b.locator('header .tools button').last().tap()
  await b.locator('.crashScreen').waitFor()
  await shoot(b, 'crash')
  await b.getByRole('button', { name: 'Reload and resume' }).tap()
  await b.locator('.match').waitFor()
  // An online match comes back by its address.
  await breakCards(a)
  await a.locator('.reactToggle').tap()
  await a.getByRole('button', { name: 'Reload and resume' }).tap()
  await a.locator('.match').waitFor()

  // The list of bans, and the way out.
  await staff.goto(url + '/admin/players?list=banned')
  await staff.locator('.banList li').waitFor()
  await shoot(staff, 'bans')
  await fits(staff, 'bans')
  await staff.getByRole('button', { name: 'Lift ban' }).tap()
  await staff.getByText(/^Nobody is banned/).waitFor()
  await staff.goto(url + '/admin')
  await staff.locator('.inbox li').getByText('The game crashed for a player').first().waitFor()
  await shoot(staff, 'alerts')
  await staff
    .getByRole('button', { name: /^Mark as done/ })
    .first()
    .tap()
  await staff.getByRole('button', { name: 'Show finished items' }).tap()
  await staff
    .locator('.inbox li')
    .getByText(/Kai was reported/)
    .waitFor()
  await b.goto(url)
  await b.locator('.front form > .gold:enabled').waitFor()
  assert.equal(await b.locator('.banNotice').count(), 0)

  assert.deepEqual(
    errors.filter((e) => !e.includes('broken for the test')),
    [],
  )
  console.log('Safety: mute, report, ban and crash screen passed')
} finally {
  await browser.close()
  await app.close()
}
