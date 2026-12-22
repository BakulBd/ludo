import { strict as assert } from 'node:assert'
import { DatabaseSync } from 'node:sqlite'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { randomBytes, randomUUID, scryptSync } from 'node:crypto'
import { chromium, type Page } from 'playwright'
import { defaults } from '../shared/game.ts'
import { service } from '../server/service.ts'
import { choose } from '../server/bot.ts'
import { boot, group } from './client.ts'
import { inspect as review } from './inspect.ts'
const dir = mkdtempSync(join(tmpdir(), 'rankings-'))
const file = join(dir, 'test.sqlite')
let now = Date.now() - 7200000
const sim = await boot(file, 24 * 3600 * 1000, () => now)
let cookie = ''
let code = ''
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
  code = v.code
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
let app = service(file, url)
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
  const modes = p.locator('.divisions button')
  assert.deepEqual(await modes.locator('small').allTextContents(), ['Online', '4 pieces', '2 pieces', '2v2'])
  await p.locator('.rankHelp summary').tap()
  await p.locator('.rankExample').waitFor()
  assert.match(await p.locator('.rankHelp').innerText(), /share a rank/)
  await inspect(p, 'rank-help')
  await p.locator('.rankHelp summary').tap()
  // The first visit explains what others see. Hiding works at once and keeps the rank.
  assert.equal(await p.locator('.leagueRows .myself .rankName').innerText(), 'player0')
  const place = await p.locator('.myPlace > strong').innerText()
  await p.locator('.rankNotice button', { hasText: 'Hide me' }).tap()
  await p.getByLabel('Show my name and photo').waitFor()
  assert(!(await p.locator('.league').innerText()).includes('player0'))
  assert.equal(await p.locator('.myPlace > strong').innerText(), place)
  assert.equal(await p.locator('.rankNotice').count(), 0)
  await inspect(p, 'rank-hidden')
  await p.getByLabel('Show my name and photo').tap()
  await p.getByLabel('Hide me and my photo').waitFor()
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
    const bounds = await p.locator('.leagueBody').evaluate((body) => {
      body.scrollTop = body.scrollHeight
      return {
        w: body.clientWidth,
        sw: body.scrollWidth,
        bottom: body.getBoundingClientRect().bottom,
        last: body.querySelector('li:last-child')!.getBoundingClientRect().bottom,
      }
    })
    assert(
      bounds.sw <= bounds.w + 1 && bounds.last <= bounds.bottom + 2 && bounds.bottom <= height + 1,
      JSON.stringify({ width, bounds }),
    )
    const close = await p.locator('dialog .close').boundingBox()
    assert(close && close.y >= 0 && close.x >= 0 && close.x + close.width <= width)
    await p.locator('.leagueBody').evaluate((el) => {
      el.scrollTop = 0
    })
    assert(
      await p.locator('dialog').evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
      'dialog at ' + width,
    )
  }
  await p.setViewportSize({ width: 390, height: 844 })
  await p.getByRole('button', { name: 'Classic 4 pieces', exact: true }).tap()
  await p.locator('.leagueEmpty').waitFor()
  await inspect(p, 'rank-empty')
  assert.match(await p.locator('.leagueEmpty').innerText(), /Classic/)
  await modes.last().tap()
  await p.locator('.leagueEmpty').waitFor()
  assert.match(await p.locator('.modeTip').innerText(), /2v2 Sprint/)
  await p.getByRole('button', { name: 'Sprint 2 pieces', exact: true }).tap()
  await p.locator('.leagueRows').waitFor()
  assert.match(await p.locator('.modeTip').innerText(), /2 pieces each/)
  await inspect(p, 'rank-sprint')
  await p.locator('dialog .close').tap()
  await p.locator('.leagueLink').tap()
  await p.locator('.leagueRows').waitFor()
  assert.match(await modes.nth(2).innerText(), /Sprint/)
  await inspect(p, 'rank-again')
  assert.match(await p.locator('.myScore').innerText(), /pts?/)
  reconnect = new Promise((resolve) => (resume = resolve))
  await dropLink!()
  await p.locator('.retryRank').waitFor()
  assert.equal(await p.locator('.leagueRows, .myPlace').count(), 0)
  const admin = await phone()
  await admin.goto(url + '/admin')
  await admin.locator('[name=username]').fill(process.env.ADMIN_USERNAME || 'Bakul')
  await admin.locator('[name=password]').fill(password)
  await admin.locator('form button').click()
  await admin.locator('.nav-leaderboard').click()
  await admin.locator('.rankRecord').first().waitFor()
  await inspect(admin, 'rank-admin')
  const filters = admin.locator('.rankSettings .divisions button')
  await filters.nth(1).tap()
  await admin.locator('.rankRecord').first().waitFor({ state: 'detached' })
  await filters.nth(2).tap()
  await admin.locator('.rankRecord').first().waitFor()
  assert.deepEqual(await admin.locator('.rankRecord .rankStatus').allTextContents(), ['#1', '#2', '#3', '#4'])
  await inspect(admin, 'rank-admin-sprint')
  // A rude name can be replaced and brought back.
  const record = admin.locator('.rankRecord', { hasText: 'player1' })
  await record.getByRole('button', { name: 'Replace name' }).tap()
  await inspect(admin, 'rank-admin-rename')
  await record.getByRole('button', { name: 'Replace name' }).tap()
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
  assert.match(await p.locator('.myScore').innerText(), /win/)
  assert.match(await p.locator('.leagueRows .myself strong').innerText(), /win/)
  assert.equal(await p.locator('.retryRank').count(), 0)
  await inspect(p, 'rank-wins')
  await p.goto(url + '/r/' + code)
  await p.locator('.result .leagueLink').tap()
  await p.locator('.leagueRows').waitFor()
  assert.equal(await modes.nth(2).getAttribute('aria-pressed'), 'true')
  assert.match(await p.locator('.modeTip').innerText(), /2 pieces each/)
  await inspect(p, 'rank-after-sprint')
  await p.close()
  await admin.setViewportSize({ width: 320, height: 568 })
  await inspect(admin, 'rank-admin-small')
  await admin.locator('.nav-settings').tap()
  await admin.locator('#presetEditor').waitFor()
  await inspect(admin, 'rank-rules')
  await admin.getByLabel('Decision time').selectOption('15')
  await admin.locator('.saveBar .gold').tap()
  await admin.locator('.saveBar').waitFor({ state: 'detached' })
  await admin.setViewportSize({ width: 1366, height: 800 })
  await admin.locator('.nav-leaderboard').click()
  await admin.locator('.rankRecord').first().waitFor()
  await inspect(admin, 'rank-admin-lg')
  await admin.locator('.nav-history').click()
  const title = admin.locator('.pastTitle').first()
  const badges = ['1st', '2nd', '3rd', '4th']
  await title.waitFor()
  assert.match(await title.innerText(), /Sprint/)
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
  await admin.close()

  // The first start of this version on a database with scores from before names were shown:
  // every old score gets its saved name at once, and a hidden player stays hidden.
  await app.close()
  const old = new DatabaseSync(file)
  const { id: round } = old.prepare('SELECT max(id) AS id FROM match_history').get()!
  const people: [name: string, points: number, photo?: boolean][] = [
    ['nightfall_wanderer.of_the_east_9', 21, true],
    ['Zoë', 18, true],
    ['the.quiet.champion.of.ludo.bd', 15],
    ['একজন দীর্ঘ নামের খেলোয়াড় ২০২৬', 9, true],
    ['mr_x', 9],
    ['WWWWWWWWWWWWWWWW', 6, true],
    ['星空の下で遊ぶ猫たちの長い長い名前', 6],
    ['ivy🌸garden🌸party', 4],
    ['sam', 4, true],
    ['Hidden Person', 4],
    ['a.very.long.discord_username_123', 1],
    ['kai_07', 1],
  ]
  old.exec("UPDATE configuration SET value=json_set(value,'$.order','points') WHERE key='podium'")
  const day = 86400000
  for (const [i, [name, points, photo]] of people.entries()) {
    const person = 'old' + i
    // Two matches each, saved without a name on the score.
    for (const [division, stamp, share] of [
      ['classic', Date.now() - 2 * day, points - 1],
      ['sprint', Date.now() - day, 1],
    ] as const) {
      const parent = old
        .prepare(
          `INSERT INTO match_history(code,created,updated,started,ended,status,mode,detail)
        SELECT code,created,updated,started,ended,status,mode,detail FROM match_history WHERE id=?`,
        )
        .run(round).lastInsertRowid
      const player = old
        .prepare(
          'INSERT INTO match_players(parent,person,sender,name,username,seat,joined,profile) VALUES(?,?,?,?,?,0,?,?)',
        )
        .run(parent, person, person, 'Seat', name, stamp, JSON.stringify({ avatar: i % 8 })).lastInsertRowid
      old
        .prepare('INSERT INTO podium(player,stamp,division,points,wins,captures) VALUES(?,?,?,?,0,2)')
        .run(player, stamp, division, share)
    }
    if (name === 'Hidden Person')
      old.prepare('INSERT INTO podium_private VALUES(?,?)').run(person, Date.now())
    if (photo)
      old
        .prepare('INSERT INTO podium_photo VALUES(?,?,?,?,?)')
        .run(
          person,
          randomBytes(32).toString('hex'),
          'test',
          readFileSync(new URL('../web/public/icon-192.png', import.meta.url)),
          Date.now(),
        )
  }
  old.close()
  app = service(file, url)
  app.http.listen(17598, '127.0.0.1')
  const full = await phone()
  await full.context().addCookies([{ url, name: 'orbit', value: cookie }])
  await full.goto(url)
  await full.getByLabel('Leaderboard', { exact: true }).tap()
  await full.locator('.leagueRows .myself').waitFor()
  const shown = async () => (await full.locator('.leagueRows .rankName bdi').allInnerTexts()).sort()
  const names = people.map(([name]) => name).filter((name) => name !== 'Hidden Person')
  const everyone = await shown()
  for (const name of names) assert(everyone.includes(name), 'an old score has no name: ' + name)
  assert(!everyone.includes('Hidden Person'))
  assert.equal(await full.locator('.leagueRows .rankTag').count(), 1)
  // A row says the rank, the name and the points. It is not a button and leads nowhere.
  assert.equal(await full.locator('.leagueRows :is(button, a, [role=button], [tabindex])').count(), 0)
  assert.doesNotMatch(await full.locator('.leagueRows').innerText(), /captures?|games?|wins?/i)
  // The same person has the same name in every tab.
  for (const tab of ['Classic', 'Sprint']) {
    await full.getByRole('button', { name: new RegExp('^' + tab) }).tap()
    await full.locator('.leagueRows li').nth(10).waitFor()
    const here = await shown()
    for (const name of names) assert(here.includes(name), tab + ' has another name for ' + name)
  }
  await full.getByRole('button', { name: /^All/ }).tap()
  await full.locator('.leagueRows .myself').waitFor()
  const problems: string[] = []
  // First with the notice, then after it.
  for (const after of [false, true]) {
    if (after) await full.getByRole('button', { name: 'Got it' }).tap()
    for (const [width, height] of [
      [390, 844],
      [320, 568],
      [280, 653],
      [568, 320],
      [480, 320],
      [844, 390],
      [768, 1024],
      [1440, 900],
      [2560, 1440],
    ]) {
      await full.setViewportSize({ width, height })
      const name = 'full-' + width + (after ? '' : '-notice')
      await inspect(full, name)
      for (const issue of await review(full)) problems.push(name + ' ' + issue)
      const cut = await full
        .locator('.leagueRows .rankName')
        .evaluateAll((all) =>
          all.filter((el) => el.scrollHeight > el.clientHeight + 1).map((el) => el.textContent),
        )
      if (cut.length) problems.push(name + ' cut off: ' + cut.join(', '))
      // At least three players can be read without scrolling, on every screen.
      const readable = await full.locator('.leagueRows li').evaluateAll((rows) => {
        const body = document.querySelector('.leagueBody')!.getBoundingClientRect()
        return rows.filter((row) => row.getBoundingClientRect().bottom <= body.bottom + 1).length
      })
      if (readable < 3) problems.push(name + ' shows only ' + readable + ' players')
    }
  }
  assert.deepEqual(problems, [])
  assert.deepEqual(errors, [])
  console.log(
    'Leaderboard persistence, names and hiding, layouts, filters, offline recovery, owner sorting and defaults passed',
  )
} finally {
  await browser.close()
  await app.close()
  rmSync(dir, { recursive: true, force: true })
}
