import { chromium, type Page } from 'playwright'
import { strict as assert } from 'node:assert'
import { readFileSync } from 'node:fs'
import { randomUUID, scryptSync } from 'node:crypto'
import { service } from '../server/service.ts'

// Quick chat phrases, timed announcements, the maintenance countdown and installing the app.
const port = Number(process.env.PORT || 17999)
const url = 'http://127.0.0.1:' + port
const password = randomUUID()
process.env.ADMIN_HASH = 'test:' + scryptSync(password, 'test', 32).toString('hex')
let shift = 0
const app = service(':memory:', url, 900000, false, () => Date.now() + shift)
delete process.env.ADMIN_HASH
app.http.listen(port, '127.0.0.1')
const browser = await chromium.launch({
  executablePath: process.env.CHROME || '/usr/bin/google-chrome',
  args: ['--no-sandbox'],
})
const shots = process.env.SHOTS
const shoot = async (p: Page, name: string) =>
  void (shots && (await p.screenshot({ path: shots + '/polish-' + name + '.png' })))
const errors: string[] = []
async function open(name: string, width = 390, height = 844) {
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
try {
  const [a, b] = await Promise.all([open('Aria'), open('Kai', 320, 568)])
  // Everything a browser needs to install the game is there and has the right size.
  await a.goto(url)
  const manifest = JSON.parse(readFileSync('web/dist/app.webmanifest', 'utf8'))
  assert.equal(await a.locator('link[rel=manifest]').getAttribute('href'), '/app.webmanifest')
  for (const icon of manifest.icons) {
    const size = await a.evaluate(async (src) => {
      const image = new Image()
      image.src = src
      await image.decode()
      return image.naturalWidth + 'x' + image.naturalHeight
    }, icon.src)
    assert.equal(size, icon.sizes)
  }
  // The offer appears only when the browser can install, and is used once.
  const settings = () => a.locator('header .tools button').last().tap()
  await settings()
  await a.getByRole('heading', { name: 'Settings' }).waitFor()
  assert.equal(await a.locator('.installApp').count(), 0)
  await a.evaluate(() => {
    const event = new Event('beforeinstallprompt', { cancelable: true })
    const seen = window as unknown as { asked: number; held: boolean }
    seen.asked = 0
    Object.assign(event, {
      prompt: async () => void seen.asked++,
      userChoice: Promise.resolve({ outcome: 'accepted' }),
    })
    dispatchEvent(event)
    seen.held = event.defaultPrevented
  })
  await a.locator('.installApp').tap()
  await a.locator('.installApp').waitFor({ state: 'detached' })
  assert.deepEqual(
    await a.evaluate(() => {
      const { asked, held } = window as unknown as { asked: number; held: boolean }
      return { asked, held }
    }),
    { asked: 1, held: true },
  )
  await a.keyboard.press('Escape')

  await a.locator('.front .gold').tap()
  await a.waitForSelector('.lobby')
  await b.goto(a.url())
  await b.locator('.front .gold').tap()
  await b.waitForSelector('.lobby')

  // One tap sends a phrase, and they fit the moment.
  await b.locator('.chatBtn button').tap()
  await b.getByRole('button', { name: 'Ready?' }).tap()
  await b.locator('.messages .sent').getByText('Ready?').waitFor()
  await shoot(b, 'phrases')
  await fits(b, 'chat')
  await a.locator('.chatBtn button').tap()
  await a.locator('.messages .received').getByText('Ready?').waitFor()
  await a.locator('.chat input').fill('typing')
  assert.equal(await a.locator('.phrases').count(), 0, 'phrases make room for typing')
  await a.locator('.chat input').fill('')
  await a.locator('.phrases').waitFor()
  for (const p of [a, b]) await p.keyboard.press('Escape')

  // The owner plans maintenance and announces something for a day.
  const staff = await open('Staff')
  await staff.goto(url + '/admin/settings')
  await staff.locator('[name=username]').fill(process.env.ADMIN_USERNAME || 'Bakul')
  await staff.locator('[type=password]').fill(password)
  await staff.keyboard.press('Enter')
  await staff.getByPlaceholder('Home announcement').fill('Welcome to the new board')
  await staff.getByLabel('Announcement ends').selectOption({ label: 'In 1 day' })
  await staff.getByLabel('Starts in').selectOption('5')
  await staff.getByLabel('Takes about').selectOption('10')
  await staff.getByRole('button', { name: 'Plan maintenance' }).tap()
  await staff.locator('.upkeepPlan').waitFor()
  await shoot(staff, 'settings')
  await fits(staff, 'settings')
  await staff.getByRole('button', { name: 'Save changes' }).tap()
  await staff.locator('dialog [name=reason]').selectOption('maintenance')
  await staff.locator('dialog [type=password]').fill(password)
  await staff.keyboard.press('Enter')

  // Both lobbies count down and show the announcement.
  for (const p of [a, b]) {
    await p
      .locator('.lobby .upkeep')
      .getByText(/Maintenance in [45]:\d\d\. Your match is saved/)
      .waitFor()
    await p.locator('.lobby .announcement').getByText('Welcome to the new board').waitFor()
    await fits(p, 'lobby')
  }
  await shoot(a, 'lobby')
  await shoot(b, 'lobby-small')
  const reading = await a.locator('.upkeep b').first().textContent()
  await a.waitForFunction((old) => document.querySelector('.upkeep b')!.textContent !== old, reading)
  const home = await open('Nova', 844, 390)
  await home.goto(url)
  await home.locator('.availability .upkeep').waitFor()
  await home.locator('.availability').getByText('Welcome to the new board').waitFor()
  await shoot(home, 'home')
  await fits(home, 'home')

  // When it starts, nobody can open a room. A new page learns the server's time.
  shift = 6 * 60000
  await home.reload()
  await home
    .locator('.upkeep')
    .getByText(/^Maintenance until about \d\d:\d\d\. New rooms are paused/)
    .waitFor()
  assert(await home.locator('.front form > .gold').isDisabled())
  shift = 16 * 60000
  await home.reload()
  await home.locator('.front form > .gold:enabled').waitFor()
  assert.equal(await home.locator('.upkeep').count(), 0)
  await home.locator('.availability').getByText('Welcome to the new board').waitFor()
  shift = 25 * 3600000
  await home.reload()
  await home.locator('.front form > .gold:enabled').waitFor()
  assert.equal(await home.locator('.availability').count(), 0)

  assert.deepEqual(errors, [])
  console.log('Polish: phrases, install, announcement and maintenance passed')
} finally {
  await browser.close()
  await app.close()
}
