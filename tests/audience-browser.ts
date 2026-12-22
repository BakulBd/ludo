import { strict as assert } from 'node:assert'
import { randomUUID } from 'node:crypto'
import { chromium, type Page } from 'playwright'
import { io } from 'socket.io-client'
import { service } from '../server/service.ts'
import { choose } from '../server/bot.ts'
import { defaults } from '../shared/game.ts'
import type { Reply, Request, View } from '../shared/protocol.ts'
// Spectators in real browsers: names, the line for the next match, removal and the chosen side.
const port = 17611
const url = 'http://127.0.0.1:' + port
let shift = 0
const app = service(':memory:', url, 900000, false, () => Date.now() + shift)
app.http.listen(port, '127.0.0.1')
await new Promise((ok) => app.http.once('listening', ok))
async function player() {
  const session = await fetch(url + '/api/session', { method: 'POST', headers: { origin: url } })
  const cookie = session.headers.get('set-cookie')!.split(';')[0]
  const s = io(url, { extraHeaders: { Cookie: cookie, Origin: url }, transports: ['websocket'] })
  let view!: View
  s.on('state', ({ state }: Reply) => (view = state!))
  s.on('latencyProbe', (ack: () => void) => ack())
  await new Promise<void>((ok) => s.once('connect', () => ok()))
  return {
    s,
    cookie,
    get v() {
      return view
    },
    async cmd(cmd: Request['cmd'], args: Partial<Request> = {}) {
      const out: Reply = await s.timeout(4000).emitWithAck('command', {
        cmd,
        code: view?.code,
        id: view?.game?.id,
        v: view?.v,
        action: randomUUID(),
        ...args,
      })
      assert.equal(out.error, undefined, cmd)
      if (out.state) view = out.state
    },
  }
}
const browser = await chromium.launch({
  executablePath: process.env.CHROME || '/usr/bin/google-chrome',
  args: ['--no-sandbox', '--enable-unsafe-swiftshader'],
})
const issues: string[] = []
async function phone(cookie?: string) {
  const context = await browser.newContext({ hasTouch: true, viewport: { width: 390, height: 844 } })
  if (cookie) await context.addCookies([{ url, name: 'orbit', value: cookie.split('=')[1] }])
  const page = await context.newPage()
  page.setDefaultTimeout(9000)
  page.on('pageerror', (e) => issues.push(e.message))
  await page.addInitScript(() => (localStorage.settings = JSON.stringify({ flat: true, mute: true })))
  return page
}
async function watch(code: string, name: string) {
  const page = await phone()
  await page.goto(url + '/r/' + code)
  await page.locator('#nick').fill(name)
  await page.getByRole('button', { name: 'Watch match' }).tap()
  await page.locator('.audienceButton.observing').waitFor()
  return page
}
const row = (page: Page, name: string) => page.locator('.audienceList li').filter({ hasText: name })
try {
  const host = await player()
  const guest = await player()
  await host.cmd('create', { name: 'Bakul', avatar: 0 })
  const code = host.v.code
  await guest.cmd('join', { code, name: 'Kai', avatar: 2 })
  await host.cmd('sync')
  await host.cmd('rules', { rules: { ...defaults, sprint: true, ranked: false } })
  await host.cmd('start')
  const [table, luna, troll] = await Promise.all([
    phone(host.cookie),
    watch(code, 'Luna'),
    watch(code, 'Troll'),
  ])
  await table.goto(url + '/r/' + code)
  await table.locator('.match .board').waitFor()

  // The side a spectator chose is still there after a reload.
  await luna.getByRole('button', { name: /View from Kai/ }).tap()
  const side = luna.locator('.score[data-corner="3"] .watchAngle[aria-pressed="true"]')
  await side.waitFor()
  await luna.reload()
  await side.waitFor()
  assert.match((await side.getAttribute('aria-label'))!, /Kai/)

  // Players see how many spectators are on their side, also after that reload.
  const fans = (page: Page, player: string) =>
    page.locator('.score').filter({ hasText: player }).locator('.fans')
  const one = (page: Page, player: string, n: number) =>
    fans(page, player)
      .and(page.locator(`[aria-label^="${n} spectator"]`))
      .waitFor()
  await one(table, 'Kai', 1)
  await troll.getByRole('button', { name: /View from Kai/ }).tap()
  await Promise.all([one(table, 'Kai', 2), one(luna, 'Kai', 2), one(troll, 'Kai', 2)])
  await troll.getByRole('button', { name: /View from Bakul/ }).tap()
  await Promise.all([one(table, 'Bakul', 1), one(table, 'Kai', 1), one(luna, 'Bakul', 1)])
  // A lost connection takes the supporter away. It comes back with the page.
  await luna.context().setOffline(true)
  await fans(table, 'Kai').waitFor({ state: 'detached', timeout: 60000 })
  await luna.context().setOffline(false)
  await fans(table, 'Kai').waitFor({ timeout: 30000 })
  // A second tap on the same player gives the usual view back.
  await troll.getByRole('button', { name: /View from Bakul/ }).tap()
  await fans(table, 'Bakul').waitFor({ state: 'detached' })

  // Everybody sees who is watching. Only the host can remove somebody.
  await table.locator('.audienceButton').tap()
  await row(table, 'Luna').waitFor()
  await row(table, 'Troll').waitFor()
  await luna.locator('.audienceButton').tap()
  await row(luna, 'Luna').getByText('You', { exact: true }).waitFor()
  assert.equal(await luna.getByRole('button', { name: /^Remove/ }).count(), 0)
  await luna.locator('dialog .close').tap()

  // Joining the line, leaving it and joining again.
  const line = luna.locator('.controls .nextSeat')
  await line.tap()
  await line.getByText('In line').waitFor()
  await row(table, 'Luna').getByText('Next match · 1').waitFor()
  await line.tap()
  await line.getByText('Join next').waitFor()
  await row(table, 'Luna').getByText('Next match').waitFor({ state: 'detached' })
  await line.tap()
  await line.getByText('In line').waitFor()

  // Removing asks first, then closes the screen of that spectator for good.
  await table.getByRole('button', { name: 'Remove Troll' }).tap()
  await table.getByRole('button', { name: 'Keep' }).tap()
  await row(table, 'Troll').waitFor()
  await table.getByRole('button', { name: 'Remove Troll' }).tap()
  await table.getByRole('button', { name: 'Remove', exact: true }).tap()
  await row(table, 'Troll').waitFor({ state: 'detached' })
  await troll.getByText('You were removed from this room').waitFor()
  await troll.locator('.landing').waitFor()
  await troll.goto(url + '/r/' + code + '?watch=1')
  await troll.getByText('You were removed from this room').first().waitFor()
  assert.equal(await troll.locator('.match .board').count(), 0)
  await table.locator('dialog .close').tap()

  // An emoji from a spectator carries the name, for the players and for its sender.
  await luna.getByRole('button', { name: 'React', exact: true }).tap()
  await Promise.all([
    table.locator('.cheer').filter({ hasText: 'Luna' }).waitFor({ state: 'attached' }),
    luna.locator('.cheer').filter({ hasText: 'Luna' }).waitFor({ state: 'attached' }),
    luna.locator('.reactions button').first().tap(),
  ])

  // Without the host's permission there are no emojis from spectators.
  await table.locator('.audienceButton').tap()
  await table.getByLabel('Allow spectator emojis').tap()
  await table.waitForFunction(
    () => !document.querySelectorAll<HTMLInputElement>('.observerToggle input')[1].checked,
  )
  await table.locator('dialog .close').tap()
  await luna.getByRole('button', { name: 'React', exact: true }).tap()
  await luna.locator('.toast').waitFor()
  assert.equal(await luna.locator('.reactions').count(), 0)
  console.log('Spectator names, side, line, removal and emojis OK')

  await guest.cmd('sync')
  while (host.v.game!.phase !== 'finished') {
    const g = host.v.game!
    shift += Math.max(0, g.ready - Date.now() - shift) + 20
    const actor = host.v.me === g.turn ? host : guest
    await actor.cmd(g.phase === 'roll' ? 'roll' : 'move', {
      id: g.id,
      v: host.v.v,
      token: g.phase === 'move' ? choose(g) : undefined,
    })
    while (host.v.v < actor.v.v) await new Promise((ok) => setTimeout(ok, 1))
  }
  // Pages that slept through this read the server clock again when they open.
  await Promise.all([table.reload(), luna.reload()])
  await table.locator('.result .lineNote').getByText('Luna').waitFor()
  const seat = luna.locator('.result .nextSeat')
  await seat.waitFor()
  if (!(await seat.innerText()).includes('number 1')) await seat.tap()
  await seat.getByText('You are number 1 in line').waitFor()
  await host.cmd('rematch', { v: host.v.v })
  // Everyone sees that Kai cannot hold up the table.
  await table
    .locator('.voteBy')
    .getByText(/Going on without Kai in \d+ s/)
    .waitFor()
  await guest.cmd('sync')
  await guest.cmd('rematch')
  // The free seat goes to Luna, who now plays.
  await luna.getByText(/You have a seat/).waitFor()
  await luna.locator('.match .board').waitFor()
  assert.equal(await luna.locator('.audienceButton.observing').count(), 0)
  assert.equal(await luna.locator('.match .score').count(), 3)
  await host.cmd('sync')
  assert.deepEqual(host.v.players.flatMap((p) => (p ? [p.name] : [])).sort(), ['Bakul', 'Kai', 'Luna'])
  assert.deepEqual(issues, [])
  console.log('A spectator in line gets the free seat of the next match OK')
} finally {
  await browser.close()
  await app.close()
}
process.exit(0)
