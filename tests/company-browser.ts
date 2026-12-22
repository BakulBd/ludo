import { strict as assert } from 'node:assert'
import { randomUUID } from 'node:crypto'
import { chromium } from 'playwright'
import { io } from 'socket.io-client'
import { service } from '../server/service.ts'
import { choose } from '../server/bot.ts'
import type { Reply, Request, View } from '../shared/protocol.ts'
// Nobody waits alone: computers in an online room, the rematch countdown, the call to
// somebody in another window and a screen that stays on.
const port = 17612
const url = 'http://127.0.0.1:' + port
const shift = 0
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
try {
  const host = await phone()
  // Stand-ins that record what the page asks the browser for.
  await host.addInitScript(() => {
    const seen = { locks: 0, held: 0, notes: [] as string[] }
    Object.assign(window, { seen })
    Object.defineProperty(navigator, 'wakeLock', {
      value: {
        request: async () => {
          seen.locks++
          seen.held++
          return { release: async () => void seen.held-- }
        },
      },
    })
    class Note {
      static permission = 'default'
      static requestPermission = async () => (Note.permission = 'granted')
      close() {}
      constructor(title: string) {
        seen.notes.push(title)
      }
    }
    Object.assign(window, { Notification: Note })
    Object.defineProperty(navigator, 'serviceWorker', {
      value: {
        register: async () => undefined,
        ready: new Promise(() => {}),
        getRegistration: async () => undefined,
        addEventListener() {},
        removeEventListener() {},
      },
    })
  })
  const seen = () =>
    host.evaluate(() => Reflect.get(window, 'seen') as { locks: number; held: number; notes: string[] })
  await host.goto(url)
  await host.getByRole('button', { name: 'Create Room' }).tap()
  const main = host.locator('.lobby .foot > .gold')
  await main.getByText('Play with computers').waitFor()
  assert.match(await host.locator('.lengths [aria-pressed="true"]').innerText(), /Full game/)
  await host.locator('.lengths button').getByText('Sprint').tap()
  await host.locator('.lengths [aria-pressed="true"]').getByText('Sprint').waitFor()
  for (let n = 2; n <= 4; n++) {
    await host.getByRole('button', { name: 'Add a computer' }).tap()
    await main.getByText('Start game · ' + n + ' players').waitFor()
  }
  await host.getByRole('button', { name: 'Hard', exact: true }).tap()
  await host.locator('.computers [aria-pressed="true"]').getByText('Hard').waitFor()
  assert.equal(await host.locator('.seat').getByText('Computer').count(), 3)

  // A friend with the link takes the place of a computer.
  const kai = await player()
  const code = host.url().split('/').pop()!
  await kai.cmd('join', { code, name: 'Kai', avatar: 2 })
  await host.locator('.seat').getByText('Kai').waitFor()
  assert.equal(await host.locator('.computerCount > b').innerText(), '2')
  for (let n = 1; n >= 0; n--) {
    await host.getByRole('button', { name: 'Remove a computer' }).tap()
    await host.locator('.computerCount > b').getByText(String(n)).waitFor()
  }
  await host.getByRole('button', { name: 'Add a computer' }).tap()
  await main.getByText('Start game · 3 players').waitFor()

  await host.getByRole('button', { name: 'Settings' }).tap()
  await host.getByLabel('Alert me on my turn').check()
  await host.locator('dialog .close').tap()
  assert.equal((await seen()).locks, 0, 'the lobby lets the screen sleep')
  await main.tap()
  await host.locator('.match .board').waitFor()
  await host.waitForFunction(() => Reflect.get(window, 'seen').held === 1)
  console.log('Computers fill a room, friends replace them and the screen stays on OK')

  // The host looks at another window. Kai and the computer play until it is the host's turn.
  await host.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => true })
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await kai.cmd('sync')
  const mine = kai.v.players.findIndex((p) => p?.host)
  const play = async (until: () => boolean) => {
    const started = Date.now()
    while (!until()) {
      assert(Date.now() - started < 45000, 'the table keeps moving')
      const g = kai.v.game!
      if (g.turn === kai.v.me && Date.now() + shift >= g.ready)
        await kai.cmd(g.phase === 'roll' ? 'roll' : 'move', {
          token: g.phase === 'move' ? choose(g) : undefined,
        })
      else await new Promise((ok) => setTimeout(ok, 20))
    }
  }
  // Two full rounds in case the host had the first turn, before looking away.
  await play(() => kai.v.game!.turn !== mine)
  await play(() => kai.v.game!.turn === mine)
  await host.waitForFunction(() => Reflect.get(window, 'seen').notes.length > 0)
  assert.match((await seen()).notes[0], /your turn/)
  await host.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => false })
    document.dispatchEvent(new Event('visibilitychange'))
  })
  console.log('A turn calls back a player in another window OK')

  // Somebody who comes alone plays after one tap, even when that tap is a double one.
  const alone = await phone()
  await alone.goto(url)
  await alone.getByRole('button', { name: 'Create Room' }).tap()
  const start = alone.locator('.lobby .foot > .gold')
  await start.getByText('Play with computers').waitFor()
  // The time is the one of the match that would start: a full table.
  const lengths = alone.locator('.lengths')
  assert.match(await lengths.innerText(), /4 pieces · 37 min/)
  assert.match(await lengths.innerText(), /Sprint\s*Shorter\s*2 pieces · 16 min/)
  await start.dblclick()
  await alone.locator('.match .board').waitFor()
  assert.equal(await alone.locator('.match .score').count(), 4)
  assert.equal(await alone.getByRole('alert').count(), 0)
  console.log('One tap starts a match with computers OK')
} finally {
  await browser.close()
  await app.close()
}
assert.deepEqual(issues, [])

process.exit(0)
