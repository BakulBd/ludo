import { strict as assert } from 'node:assert'
import { randomUUID } from 'node:crypto'
import { chromium, type Page, type WebSocketRoute } from 'playwright'
import { io } from 'socket.io-client'
import { service } from '../server/service.ts'
import { choose } from '../server/bot.ts'
import { defaults } from '../shared/game.ts'
import type { Reply, Request, View } from '../shared/protocol.ts'
import { tumbleMs } from '../shared/timing.ts'
// The tap on the die in an online match: it answers at once, and never stays in the air,
// whatever happens to the answer of the server.
const port = 17637
const url = 'http://127.0.0.1:' + port
const app = service(':memory:', url)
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
      if (out.state) view = out.state
      return out.error
    },
  }
}
const browser = await chromium.launch({
  executablePath: process.env.CHROME || '/usr/bin/google-chrome',
  args: ['--no-sandbox', '--enable-unsafe-swiftshader'],
})
const issues: string[] = []
type Wire = { wait: number; refuse: boolean; cut: () => void }
async function phone(code: string, cookie?: string) {
  const context = await browser.newContext({ hasTouch: true, viewport: { width: 390, height: 844 } })
  if (cookie) await context.addCookies([{ url, name: 'orbit', value: cookie.split('=')[1] }])
  const page = await context.newPage()
  page.setDefaultTimeout(12000)
  page.on('pageerror', (e) => issues.push(e.message))
  await page.addInitScript(
    () => (localStorage.settings = JSON.stringify({ flat: true, mute: true, auto: false })),
  )
  // The network between this screen and the server.
  const lines = new Set<WebSocketRoute>()
  const wire: Wire = {
    wait: 0,
    refuse: false,
    cut: () => lines.forEach((line) => void line.close({ code: 4000 })),
  }
  await page.routeWebSocket('**/socket.io/**', (line) => {
    const server = line.connectToServer()
    lines.add(line)
    line.onClose(() => {
      lines.delete(line)
      void server.close()
    })
    line.onMessage((data) => {
      // Somebody else was faster: the version of this roll is an old one.
      if (wire.refuse && typeof data === 'string' && data.includes('"cmd":"roll"'))
        data = data.replace(/"v":\d+/, '"v":0')
      server.send(data)
    })
    server.onMessage((data) => {
      if (wire.wait) setTimeout(() => lines.has(line) && line.send(data), wire.wait)
      else line.send(data)
    })
  })
  await page.goto(url + '/r/' + code)
  return { page, wire }
}
// What the die does on this screen: the time of every picture and how high it is above the table.
const film = (page: Page) =>
  page.evaluate(() => {
    const svg = document.querySelector<SVGSVGElement>('.rollPad .die svg')!
    const seen: { at: number; look: string }[] = []
    Reflect.set(window, 'seen', seen)
    svg.closest('button')!.addEventListener('click', () => Reflect.set(window, 'tap', Date.now()), true)
    const step = () => {
      const die = document.querySelector<SVGSVGElement>('.rollPad .die svg')
      if (die) seen.push({ at: Date.now(), look: die.style.transform })
      if (Reflect.get(window, 'seen') === seen) requestAnimationFrame(step)
    }
    step()
  })
const watch = (page: Page) =>
  page.evaluate(() => {
    const seen: { at: number; look: string }[] = Reflect.get(window, 'seen'),
      tap: number = Reflect.get(window, 'tap')
    const moves = seen.filter((s, i) => i && s.look !== seen[i - 1].look).map((s) => s.at)
    return { tap, first: moves.find((at) => at >= tap), last: moves.at(-1), now: Date.now() }
  })
// Flat on the table, in the middle, a little turned: x, y, angle and size.
const still = (page: Page) =>
  page.waitForFunction(() => {
    const look = document.querySelector<SVGSVGElement>('.rollPad .die svg')?.style.transform
    const now = look?.match(/-?[\d.]+(e-?\d+)?/g)?.map(Number)
    return now?.length === 4 && [0, 0, 0.19, 1].every((n, i) => Math.abs(n - now[i]) < 1e-3)
  })
try {
  const host = await player(),
    guest = await player()
  await host.cmd('create', { name: 'Bakul', avatar: 0 })
  const code = host.v.code
  await guest.cmd('join', { code, name: 'Kai', avatar: 2 })
  await host.cmd('sync')
  await host.cmd('rules', { rules: { ...defaults, ranked: false } })
  await host.cmd('start')
  const [table, second] = await Promise.all([phone(code, host.cookie), phone(code, host.cookie)])
  const fan = await phone(code)
  await fan.page.locator('#nick').fill('Luna')
  await fan.page.getByRole('button', { name: 'Watch match' }).tap()
  await fan.page.locator('.audienceButton.observing').waitFor()
  await table.page.locator('.match .board').waitFor()
  const ready = table.page.locator('.rollPad.rollNow:not([disabled])')
  // Plays until Bakul has to roll again.
  async function next() {
    for (let i = 0; i < 90; i++) {
      await host.cmd('sync')
      await guest.cmd('sync')
      const g = host.v.game!
      if (g.phase === 'roll' && g.turn === host.v.me) {
        await ready.waitFor()
        return
      }
      await new Promise((ok) => setTimeout(ok, Math.max(60, g.ready - Date.now() + 40)))
      const who = g.turn === host.v.me ? host : guest
      if (g.phase === 'roll') await who.cmd('roll')
      else await who.cmd('move', { token: choose(g) })
    }
    throw Error('Bakul never gets a turn')
  }
  const roll = async () => {
    await film(table.page)
    await ready.tap()
  }

  for (const wait of [0, 350, 1100]) {
    await next()
    const before = host.v.game!.last?.at
    await film(fan.page)
    table.wire.wait = wait
    await roll()
    await table.page.waitForFunction(() => document.querySelector('.die[aria-label="Rolling"]'))
    await still(table.page)
    const seen = await watch(table.page)
    table.wire.wait = 0
    await host.cmd('sync')
    const last = host.v.game!.last!
    assert.notEqual(last.at, before)
    assert(seen.first! - seen.tap < 120, `the die moves ${seen.first! - seen.tap} ms after the tap`)
    // A slow connection still shows the whole throw, from the moment it arrives.
    const late = seen.last! - (last.at + wait + tumbleMs)
    assert(Math.abs(late) < 200, `the die lands ${late} ms after its time`)
    await table.page.locator('.die[aria-label="Die ' + last.die + '"]').waitFor()
    // A spectator sees the throw, not the shaking hand.
    await still(fan.page)
    const theirs = await fan.page.evaluate(
      (at) =>
        (Reflect.get(window, 'seen') as { at: number; look: string }[]).filter(
          (s, i, all) => i && s.at < at - 40 && s.look !== all[i - 1].look,
        ).length,
      last.at,
    )
    assert.equal(theirs, 0, 'a spectator saw the die move before the roll')
    console.log(`answer after ${wait} ms: the die moved ${seen.first! - seen.tap} ms after the tap`)
  }

  // A refused roll: the die lies down again with its old number, and the next tap works.
  await next()
  const old = await table.page.locator('.rollPad .die').getAttribute('aria-label')
  table.wire.refuse = true
  table.wire.wait = 250
  await roll()
  await table.page.waitForFunction(() => Date.now() > Reflect.get(window, 'tap') + 700)
  await still(table.page)
  assert.equal(await table.page.locator('.rollPad .die').getAttribute('aria-label'), old)
  table.wire.refuse = false
  table.wire.wait = 0
  await host.cmd('sync')
  assert.equal(host.v.game!.phase, 'roll')
  await roll()
  await table.page.waitForFunction(() => document.querySelector('.die[aria-label="Rolling"]'))
  console.log('refused roll: the die lies down again and the next tap works')

  // Two tabs of one player, tapped at the same moment: one roll, and both show it.
  await next()
  const count = host.v.v
  await second.page.locator('.rollPad.rollNow:not([disabled])').waitFor()
  await Promise.all([ready.tap(), second.page.locator('.rollPad.rollNow').tap()])
  await Promise.all([still(table.page), still(second.page)])
  await host.cmd('sync')
  const { die } = host.v.game!.last!
  assert(host.v.v > count)
  for (const { page } of [table, second]) {
    await page.locator('.die[aria-label="Die ' + die + '"]').waitFor()
    await still(page)
  }
  console.log('two tabs: one roll on both screens')

  // The answer never arrives: the die lies down by itself.
  await next()
  table.wire.wait = 60_000
  await roll()
  await table.page.waitForFunction(() => Date.now() > Reflect.get(window, 'tap') + 1500)
  assert((await watch(table.page)).last! > (await watch(table.page)).tap + 1300, 'the die gives up early')
  await table.page.waitForFunction(() => Date.now() > Reflect.get(window, 'tap') + 2900)
  await still(table.page)
  table.wire.wait = 0
  // The connection breaks and comes back. The roll that was made is shown.
  table.wire.cut()
  await table.page.locator('.rollPad .die').waitFor()
  await host.cmd('sync')
  await table.page.locator('.die[aria-label="Die ' + host.v.game!.last!.die + '"]').waitFor()
  await still(table.page)
  await next()
  table.wire.wait = 60_000
  await roll()
  await table.page.waitForFunction(() => Date.now() > Reflect.get(window, 'tap') + 300)
  table.wire.wait = 0
  table.wire.cut()
  await still(table.page)
  const lost = await watch(table.page)
  assert(lost.now - lost.tap < 2400, 'the die waits for a lost connection')
  console.log('lost answer and lost connection: the die lies down')
  assert.deepEqual(issues, [])
  console.log('Tap on the die verified')
} catch (error) {
  console.error(error)
  process.exitCode = 1
} finally {
  await browser.close()
  process.exit()
}
