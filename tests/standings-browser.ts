import { strict as assert } from 'node:assert'
import { DatabaseSync } from 'node:sqlite'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { mkdtempSync, rmSync } from 'node:fs'
import { randomUUID, scryptSync } from 'node:crypto'
import { chromium, type Page } from 'playwright'
import { defaults } from '../shared/game.ts'
import { service } from '../server/service.ts'
import { choose } from '../server/bot.ts'
import { boot, group } from './client.ts'
const dir = mkdtempSync(join(tmpdir(), 'rankings-'))
const file = join(dir, 'test.sqlite')
let now = Date.now() - 7200000
const sim = await boot(file, 900000, () => now)
let cookie = ''
try {
  // A saved room preset must not cause the whole friendly board to stay empty.
  const seed = new DatabaseSync(file)
  seed
    .prepare("INSERT INTO dice_defaults(subject,id,weights,expires,updated) VALUES ('global',?,?,0,?)")
    .run(randomUUID(), JSON.stringify([10, 10, 10, 10, 10, 11]), now)
  seed.close()
  const players = await group(sim.url, 4)
  cookie = players[0].cookie.split('=')[1]
  await players[0].cmd('rules', { rules: { ...defaults, sprint: true } })
  let v = (await players[0].cmd('start')).state!
  while (v.game!.phase !== 'finished') {
    const g = v.game!
    now = g.ready + 10
    const actor = players.find((p) => p.v.me === g.turn)!
    v = (
      await actor.cmd(g.phase === 'roll' ? 'roll' : 'move', {
        id: g.id,
        v: v.v,
        token: g.phase === 'move' ? choose(g) : undefined,
      })
    ).state!
  }
} finally {
  await sim.close()
}
const url = 'http://127.0.0.1:17598'
const password = randomUUID()
process.env.ADMIN_HASH = 'test:' + scryptSync(password, 'test', 32).toString('hex')
const app = service(file, url)
delete process.env.ADMIN_HASH
app.http.listen(17598, '127.0.0.1')
const browser = await chromium.launch({
  executablePath: process.env.CHROME || '/usr/bin/google-chrome',
  args: ['--no-sandbox', '--enable-unsafe-swiftshader'],
})
const errors: string[] = []
async function phone() {
  const p = await browser.newPage({ hasTouch: true, viewport: { width: 390, height: 844 }, isMobile: true })
  p.setDefaultTimeout(11000)
  p.on('pageerror', (e) => errors.push(e.message))
  return p
}
async function inspect(p: Page, n: string) {
  await p.waitForTimeout(420)
  if (process.env.UI_OUT) await p.screenshot({ path: join(process.env.UI_OUT, n + '.png') })
  const dims = await p.evaluate(() => [document.documentElement.scrollWidth, innerWidth])
  assert(dims[0] <= dims[1] + 1, n + JSON.stringify(dims))
}
try {
  const p = await phone()
  await p.context().addCookies([{ url, name: 'orbit', value: cookie }])
  let dropLink: () => Promise<void>
  let resume: () => void
  let reconnect: Promise<void> | undefined
  await p.routeWebSocket('**/socket.io/**', async (route) => {
    if (reconnect) await reconnect
    const server = route.connectToServer()
    dropLink = async () => {
      await route.close()
      await server.close()
    }
  })
  await p.goto(url)
  await p.locator('.front .gold:enabled').first().waitFor()
  await inspect(p, 'rank-home')
  // A desktop sidebar uses the actual CSS width, even below 240px.
  const narrow = await browser.newPage({ viewport: { width: 163, height: 473 } })
  await narrow.goto(url)
  await narrow.locator('.front .gold:enabled').first().waitFor()
  await inspect(narrow, 'rank-sidebar')
  for (const item of await narrow.locator('.landing header button').all()) {
    const rect = await item.boundingBox()
    assert(rect && rect.x >= 0 && rect.x + rect.width <= 164)
  }
  await narrow.getByRole('button', { name: 'Join Room' }).click()
  await narrow.locator('input.code').waitFor()
  await inspect(narrow, 'rank-sidebar-join')
  await narrow.close()
  await p.getByLabel('Leaderboard', { exact: true }).tap()
  await p.locator('.leagueRows .myself').waitFor()
  assert.equal(await p.locator('.leagueRows li').count(), 4)
  assert(!(await p.locator('.league').innerText()).includes('player0'))
  for (const [width, height] of [
    [390, 844],
    [320, 568],
    [240, 420],
    [163, 473],
    [568, 320],
    [1440, 900],
  ]) {
    await p.setViewportSize({ width, height })
    await inspect(p, 'rank-' + width)
    assert(
      await p.locator('dialog').evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
      'dialog at ' + width,
    )
  }
  await p.setViewportSize({ width: 390, height: 844 })
  await p.getByRole('button', { name: 'Classic', exact: true }).tap()
  await p.locator('.leagueEmpty').waitFor()
  await inspect(p, 'rank-empty')
  await p.getByRole('button', { name: 'Sprint', exact: true }).tap()
  await p.locator('.leagueRows').waitFor()
  await p.locator('dialog .close').tap()
  await p.locator('.language').tap()
  await p.locator('.leagueLink').tap()
  await p.locator('.leagueRows').waitFor()
  await inspect(p, 'rank-bn')
  assert.match(await p.locator('.myPlace span').innerText(), /পয়েন্ট/)
  reconnect = new Promise((resolve) => (resume = resolve))
  await dropLink!()
  await p.locator('.retryRank').waitFor()
  assert.equal(await p.locator('.leagueRows, .myPlace').count(), 0)
  const admin = await phone()
  await admin.goto(url + '/admin')
  await admin.locator('[name=username]').fill(process.env.ADMIN_USERNAME || 'Bakul')
  await admin.locator('[name=password]').fill(password)
  await admin.locator('form button').click()
  await admin.locator('.openRanks').click()
  await admin.locator('.rankRecord').first().waitFor()
  await inspect(admin, 'rank-admin')
  await admin.locator('.rankFields select').selectOption('wins')
  await admin.locator('.rankSettings .gold').click()
  await admin.locator('[name=reason]').selectOption('testing')
  await admin.locator('dialog [name=password]').fill(password)
  await admin.locator('dialog button[type=submit]').click()
  await admin.getByText('Leaderboard updated').waitFor()
  assert.equal(await admin.locator('.rankFields select').inputValue(), 'wins')
  await p.bringToFront()
  resume!()
  reconnect = undefined
  await p.locator('.leagueRows .myself').waitFor()
  assert.match(await p.locator('.myPlace span').innerText(), /জয়/)
  assert.match(await p.locator('.myself div small').innerText(), /পয়েন্ট/)
  assert.equal(await p.locator('.retryRank').count(), 0)
  await inspect(p, 'rank-wins')
  await p.close()
  await admin.setViewportSize({ width: 320, height: 568 })
  await inspect(admin, 'rank-admin-small')
  await admin.getByRole('button', { name: 'Room defaults', exact: true }).tap()
  await admin.locator('#presetEditor').waitFor()
  await inspect(admin, 'rank-rules')
  await admin.locator('.presetFields select').selectOption('15')
  await admin.locator('#presetEditor button').last().tap()
  await admin.locator('#presetEditor').waitFor({ state: 'detached' })
  await admin.setViewportSize({ width: 1366, height: 800 })
  await admin.locator('.openRanks').click()
  await inspect(admin, 'rank-admin-lg')
  await admin.locator('.openHistory').click()
  const title = admin.locator('.pastTitle').first()
  const badges = ['1st', '2nd', '3rd', '4th']
  await title.waitFor()
  assert.deepEqual(await title.locator('.pastPlace').allTextContents(), badges)
  await title.click()
  await admin.locator('.pastCredit[data-counted=true]').waitFor()
  assert.deepEqual(await admin.locator('.pastMember .pastPlace').allTextContents(), badges)
  for (const [width, height, name] of [
    [1366, 800, 'desktop'],
    [390, 844, 'mobile'],
    [320, 568, 'small'],
  ] as const) {
    await admin.setViewportSize({ width, height })
    await title.evaluate((el) => el.scrollIntoView({ block: 'start' }))
    await inspect(admin, 'past-' + name)
    for (const item of await admin.locator('.pastPlace').all()) {
      const rect = await item.boundingBox()
      assert(rect && rect.width > 16 && rect.x >= 0 && rect.x + rect.width <= width)
    }
  }
  assert.deepEqual(errors, [])
  console.log(
    'Leaderboard persistence, public aliases, layouts, filters, offline recovery, owner sorting and defaults passed',
  )
} finally {
  await browser.close()
  await app.close()
  rmSync(dir, { recursive: true, force: true })
}
