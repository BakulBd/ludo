import { chromium, firefox, webkit, type BrowserContext, type Page } from 'playwright'
import { io } from 'socket.io-client'
import { randomUUID, scryptSync } from 'node:crypto'
import { mkdirSync } from 'node:fs'
import { service } from '../server/service.ts'
import { choose } from '../server/bot.ts'
import { localKey, localStart } from '../web/src/local.ts'
import { defaults, move, roll } from '../shared/game.ts'
import type { Request, Reply, View } from '../shared/protocol.ts'
import { inspect } from './inspect.ts'

// Opens every page, dialog and match state at every kind of screen and presses every button.
// GROUP=solo|online|watch|admin|discord runs one part. SHOTS=folder keeps a picture of each state.
// SIZES=320x568,1024x600 looks at these screens only.
const groups = ['solo', 'online', 'watch', 'admin', 'discord'] as const
type Group = (typeof groups)[number]
const wanted = groups.filter((g) => !process.env.GROUP || process.env.GROUP.split(',').includes(g))
const only = process.env.STATE?.split(',')
const chosen = (name: string) => !only || only.some((part) => name.includes(part))
// PART=2/4 takes every fourth state, so the parts can run side by side.
const [part, parts] = (process.env.PART || '1/1').split('/').map(Number)
let turn = 0
const port = Number(process.env.PORT || 18301) + groups.indexOf(wanted[0]) + part * 10
const url = 'http://127.0.0.1:' + port
const password = randomUUID()
process.env.ADMIN_HASH = 'test:' + scryptSync(password, 'test', 32).toString('hex')
let shift = 0
const app = service(':memory:', url, 900000, false, () => Date.now() + shift)
delete process.env.ADMIN_HASH
app.http.listen(port, '127.0.0.1')
// ENGINE=webkit|firefox opens the same pages in Safari's or Firefox's engine.
const engine = process.env.ENGINE || 'chrome'
const browser =
  engine === 'webkit'
    ? await webkit.launch({ executablePath: process.env.WEBKIT })
    : engine === 'firefox'
      ? await firefox.launch()
      : await chromium.launch({
          executablePath: process.env.CHROME || '/usr/bin/google-chrome',
          args: ['--no-sandbox'],
        })
const shots = process.env.SHOTS
if (shots) mkdirSync(shots, { recursive: true })
// Phones, a closed and an open folding phone, tablets, small and very wide computers,
// and the small windows Discord gives an Activity.
const sizes: (readonly [number, number])[] = process.env.SIZES
  ? process.env.SIZES.split(',').map((s) => s.split('x').map(Number) as [number, number])
  : [
      [390, 844],
      [320, 568],
      [280, 653],
      [844, 390],
      [673, 841],
      [768, 1024],
      [820, 620],
      [1024, 600],
      [1024, 768],
      [1180, 820],
      [1366, 1024],
      [1366, 900],
      [1920, 950],
      [3440, 1440],
      [480, 320],
      [430, 492],
    ]
const problems = new Set<string>()
let pictures = 0,
  pressed = 0
const report = (state: string, text: string) => {
  const line = state + ' · ' + text
  if (!problems.has(line)) console.log('✖', line)
  problems.add(line)
}

// Somebody else at the table, without a browser.
async function guest(name: string) {
  const res = await fetch(url + '/api/session', { method: 'POST', headers: { origin: url } })
  const cookie = res.headers.get('set-cookie')!.split(';')[0]
  const s = io(url, { extraHeaders: { Cookie: cookie, Origin: url }, transports: ['websocket'] })
  let view: View
  s.on('latencyProbe', (ack: () => void) => ack())
  s.on('state', (e: Reply) => (view = e.state!))
  await new Promise<void>((ok) => s.once('connect', () => ok()))
  const cmd = async (cmd: Request['cmd'], args: Partial<Request> = {}): Promise<Reply> => {
    const r: Reply = await s.timeout(4000).emitWithAck('command', {
      cmd,
      code: view?.code,
      id: view?.game?.id,
      v: view?.v,
      action: randomUUID(),
      ...args,
    })
    if (r.state) view = r.state
    return r
  }
  return {
    name,
    cookie,
    cmd,
    close: () => s.disconnect(),
    get v() {
      return view
    },
  }
}
type Guest = Awaited<ReturnType<typeof guest>>
async function table(names: string[]) {
  const all = await Promise.all(names.map(guest))
  await all[0].cmd('create', { name: names[0], avatar: 1 })
  for (const p of all.slice(1)) await p.cmd('join', { code: all[0].v.code, name: p.name, avatar: 2 })
  await all[0].cmd('sync')
  return all
}
// One spectator on every player's side, so each card shows its number.
async function supporters(all: Guest[]) {
  for (const seat of all[0].v.game!.order) {
    const fan = await guest('Fan ' + (seat + 1))
    await fan.cmd('spectate', { code: all[0].v.code, name: fan.name })
    await fan.cmd('support', { a: seat })
  }
}
async function play(all: Guest[], until: (v: View) => boolean) {
  while (!until(all[0].v)) {
    const g = all[0].v.game!
    shift += Math.max(0, g.ready - Date.now() - shift) + 30
    const actor = all.find((p) => p.v.me === g.turn)
    if (!actor) return
    await actor.cmd(g.phase === 'roll' ? 'roll' : 'move', {
      id: g.id,
      v: all[0].v.v,
      token: g.phase === 'move' ? choose(g) : undefined,
    })
    while (all[0].v.v < actor.v.v) await new Promise((ok) => setTimeout(ok, 1))
  }
}
async function context(cookie = '', settings = {}) {
  const c = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true })
  // Safari's engine draws the 3D board without a graphics chip here. On a machine with two cores
  // one press on the home page took up to 16 seconds, although it always arrived.
  c.setDefaultTimeout(engine === 'webkit' ? 30000 : 6000)
  if (cookie) {
    const [name, value] = cookie.split('=')
    await c.addCookies([{ name, value, url }])
  }
  await c.addInitScript((settings) => {
    // Every page starts the same way, whatever was pressed before.
    localStorage.nick = 'Aria'
    localStorage.avatar = '3'
    delete localStorage.rankNames
    delete localStorage['orbit.muted']
    localStorage.settings = JSON.stringify({
      flat: true,
      auto: false,
      reduce: true,
      mute: true,
      ...settings,
    })
    // Things that leave the page count as an answer to a press.
    const state = window as unknown as { left: number }
    state.left = 0
    const count = () => void state.left++
    window.open = () => (count(), null)
    navigator.clipboard.writeText = async () => count()
    Object.defineProperty(navigator, 'share', { value: async () => count() })
    window.confirm = () => (count(), false)
    // A file is saved through a link that is never on the page.
    const click = HTMLAnchorElement.prototype.click
    HTMLAnchorElement.prototype.click = function () {
      if (this.download) count()
      else click.call(this)
    }
    Element.prototype.requestFullscreen = async () => count()
  }, settings)
  return c
}
type State = {
  name: string
  // Brings a fresh page to the state.
  enter: (p: Page) => Promise<unknown>
  // Buttons that would only repeat another state, or end it for the rest of the run.
  skip?: RegExp
  // Only these can be pressed now. Anything else closes them first.
  within?: string
  press?: boolean
}
const controls =
  'button:not(:disabled), summary, input[type=checkbox]:not(:disabled), input[type=radio]:not(:disabled), select:not(:disabled), a[href]'
async function snapshot(p: Page) {
  return p.evaluate(() => {
    const marks = [
      ...document.querySelectorAll('[aria-pressed],[aria-expanded],[aria-selected],[open],input,select'),
    ]
      .map((e) =>
        [
          e.getAttribute('aria-pressed'),
          e.getAttribute('aria-expanded'),
          e.hasAttribute('open'),
          e instanceof HTMLInputElement ? e.checked + e.value : e instanceof HTMLSelectElement ? e.value : '',
        ].join(),
      )
      .join('|')
    return [
      location.href,
      (window as unknown as { left: number }).left,
      document.body.innerText.replace(/\d+/g, '#'),
      [...document.querySelectorAll('button,[data-view]')]
        .map((e) => e.className + e.getAttribute('aria-label') + e.getAttribute('data-view'))
        .join(),
      marks,
      document.querySelectorAll('[aria-busy=true]').length,
      document.activeElement?.tagName === 'INPUT' ? 'typing ' + document.activeElement.className : '',
      Math.round(document.scrollingElement!.scrollTop),
      document.documentElement.className + document.querySelector('.app')?.className,
      document.querySelectorAll('.emojiFx, .cheer, .score, .audienceList li').length,
      [...document.querySelectorAll('.boardDock, .board')].map((e) => e.innerHTML.length).join(),
    ].join('\n')
  })
}
// The crawler opens pages much faster than a person, and the server allows only so
// many per minute. Let a minute pass on its clock now and then.
const minute = async () => void (shift += 61000)
let pass = minute
let opened = 0
async function open(c: BrowserContext, state: State) {
  if (++opened % 8 === 0) await pass()
  const p = await c.newPage()
  p.on('pageerror', (e) => report(state.name, 'script error ' + e.message))
  p.on('dialog', (d) => void d.dismiss())
  try {
    await state.enter(p)
  } catch (e) {
    report(state.name, 'cannot be opened: ' + String(e).split('\n')[0])
  }
  await p.evaluate(() => document.fonts.ready)
  return p
}
// A slow engine may still be moving things after a new size. Wait until buttons stay where they are.
async function still(p: Page) {
  await p.evaluate(async () => {
    const where = () =>
      [...document.querySelectorAll('button, dialog[open], .score, .turn')]
        .map((e) => {
          const b = e.getBoundingClientRect()
          return [b.x, b.y, b.width, b.height].map(Math.round).join()
        })
        .join('|')
    let last = where()
    for (let same = 0, n = 0; same < 5 && n < 40; n++) {
      // Two frames, so the new size has really been laid out and drawn.
      await new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(ok, 20))))
      const now = where()
      same = now === last ? same + 1 : 0
      last = now
    }
  })
}
async function look(c: BrowserContext, state: State) {
  const p = await open(c, state)
  for (const [width, height] of sizes) {
    await p.setViewportSize({ width, height })
    await p.waitForTimeout(260)
    await still(p)
    for (const issue of await inspect(p)) report(state.name + ' ' + width + '×' + height, issue)
    if (shots) {
      await p.screenshot({ path: `${shots}/${state.name}-${width}x${height}.png` })
      pictures++
    }
  }
  await p.close()
}
async function press(c: BrowserContext, state: State) {
  const scope = (p: Page) =>
    p.evaluate(() => (document.querySelector('dialog[open]') ? 'dialog[open]' : 'body'))
  let p = await open(c, state)
  const root = state.within ?? (await scope(p))
  const read = (p: Page) =>
    p
      .locator(root)
      .locator(controls)
      .evaluateAll((list) =>
        list.map((e) => {
          const shown =
            e.checkVisibility({ opacityProperty: true, visibilityProperty: true }) &&
            !e.closest('[inert]') &&
            e.getBoundingClientRect().width > 1
          const chosen = e.matches(
            '[aria-pressed=true], [aria-current]:not([aria-current=false]), .on, input[type=radio]:checked',
          )
          return shown && !chosen
            ? (e.getAttribute('aria-label') || (e.closest('label') ?? e).textContent || e.tagName)
                .trim()
                .replace(/\s+/g, ' ')
                .slice(0, 40)
            : ''
        }),
      )
  // An earlier press can add or remove a button, so find each one by its name again.
  // Two with the same name keep their order.
  // The turn can pass meanwhile. The button in the chat is the same one.
  const plain = (name: string) => name.replace(/^.*\d+s(?=Back to board$)/, '').replace(/\d+/g, '#')
  const names = (await read(p)).filter(Boolean).map(plain)
  for (const [k, name] of names.entries()) {
    if (state.skip?.test(name)) continue
    const nth = names.slice(0, k).filter((n) => n === name).length
    const at = (await read(p)).flatMap((n, i) => (plain(n) === name ? [i] : []))
    if (!at.length) {
      report(state.name, 'is not there again: ' + name)
      continue
    }
    const el = p
      .locator(root)
      .locator(controls)
      .nth(at[Math.min(nth, at.length - 1)])
    // Links are checked by their address instead.
    const href = await el.evaluate((e) => (e instanceof HTMLAnchorElement ? e.href : ''))
    if (href && !href.includes('/admin')) {
      if (href.startsWith(url)) {
        const res = await fetch(href)
        if (!res.ok) report(state.name, 'link ' + href + ' answers ' + res.status)
      }
      continue
    }
    const before = await snapshot(p)
    try {
      if (await el.evaluate((e) => e.tagName === 'SELECT'))
        await el.evaluate((e: HTMLSelectElement) => {
          const next = [...e.options].find((o) => !o.selected && !o.disabled)
          if (!next) return
          Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')!.set!.call(e, next.value)
          e.dispatchEvent(new Event('change', { bubbles: true }))
        })
      else await el.click({ timeout: 2500 })
      pressed++
      let after = before
      for (let n = 0; n < 14 && after === before; n++) {
        await p.waitForTimeout(50)
        after = await snapshot(p).catch(() => 'moved to another page')
      }
      if (after === before) report(state.name, 'nothing happens after “' + name + '”')
    } catch (e) {
      const why = String(e).match(/<[^\n]+ intercepts pointer events/)?.[0] ?? String(e).split('\n')[0]
      report(state.name, 'cannot press “' + name + '”: ' + why.slice(0, 160))
    }
    await p.close()
    p = await open(c, state)
  }
  await p.close()
}
async function run(c: BrowserContext, states: State[]) {
  for (const state of states) {
    if (!chosen(state.name) || turn++ % parts !== part - 1) continue
    await look(c, state)
    if (state.press !== false && !process.env.LOOK) await press(c, state)
  }
}
const settle = (p: Page, selector: string) => p.locator(selector).first().waitFor()
const tap = (p: Page, name: string | RegExp) =>
  p
    .getByRole('button', { name, exact: typeof name === 'string' })
    .first()
    .click()
const settings = (p: Page) => p.getByRole('button', { name: 'Settings', exact: true }).click()

async function solo() {
  const home = async (p: Page) => {
    await p.goto(url)
    await settle(p, '.front form > .gold:enabled')
  }
  const dialog = (name: string, button: string | RegExp, skip?: RegExp): State => ({
    name,
    skip,
    enter: async (p) => {
      await home(p)
      await tap(p, button)
      await settle(p, 'dialog[open]')
    },
  })
  const c = await context()
  await run(c, [
    { name: 'home', enter: home },
    {
      name: 'home-join',
      enter: async (p) => {
        await home(p)
        await tap(p, 'Join Room')
      },
    },
    dialog('help', 'How to play'),
    dialog('settings', 'Settings'),
    {
      ...dialog('league', /leaderboard/i),
      enter: async (p) => {
        await dialog('league', /leaderboard/i).enter(p)
        await settle(p, '.leagueEmpty')
      },
    },
    dialog('setup-local', 'Pass & play'),
    dialog('setup-computer', 'vs Computer'),
    {
      name: 'avatars',
      enter: async (p) => {
        await home(p)
        await p
          .getByRole('button', { name: /avatar/i })
          .first()
          .click()
        await settle(p, 'dialog[open]')
      },
    },
    {
      name: 'unknown-room',
      // The same message must be gone before a button can show it again.
      enter: async (p) => {
        await p.goto(url + '/r/ZZZZZZ')
        await settle(p, '.toast')
        await p.locator('.toast').waitFor({ state: 'detached' })
      },
    },
  ])
  // A match on one phone: before the roll, with a choice, paused, and finished.
  const local = async (kind: 'roll' | 'choice' | 'done', settings = {}) => {
    const c = await context('', settings)
    const state = localStart(
      ['Aria', 'Kai', 'Nova', 'Zed'].map((name, avatar) => ({ name, avatar })),
      'classic',
      { ...defaults, ranked: kind !== 'done' },
    )
    const g = state.game!
    g.ready = 0
    if (kind === 'choice') {
      g.pawns[g.turn] = [0, 5, 20, -1]
      roll(g, g.turn, 6, 1)
      g.ready = 0
    }
    if (kind === 'done') {
      for (const i of [0, 1, 2, 3]) g.pawns[i] = [56, 56, 56, i === g.turn ? 55 : 40]
      roll(g, g.turn, 1, 1)
      g.ready = 0
      if (g.phase === 'move') move(g, g.turn, 3, 2)
      g.ready = 0
    }
    await c.addInitScript(([key, value]) => (localStorage[key] = value), [
      localKey,
      JSON.stringify(state),
    ] as const)
    return c
  }
  const resume = async (p: Page) => {
    await home(p)
    await tap(p, 'Resume local')
    await settle(p, '.match')
  }
  await run(await local('roll'), [
    { name: 'local-roll', enter: resume },
    {
      name: 'local-reactions',
      within: '.reactions',
      enter: async (p) => {
        await resume(p)
        await tap(p, 'React')
      },
    },
    {
      name: 'local-dice',
      enter: async (p) => {
        await resume(p)
        await tap(p, 'Dice style')
      },
    },
    {
      name: 'local-settings',
      enter: async (p) => {
        await resume(p)
        await settings(p)
      },
    },
    {
      name: 'local-pause',
      enter: async (p) => {
        await resume(p)
        await p.locator('header button').first().click()
        await settle(p, 'dialog[open]')
      },
    },
  ])
  await run(await local('choice'), [{ name: 'local-choice', enter: resume }])
  // With this setting a piece is chosen first and confirmed with a button.
  await run(await local('choice', { preview: true }), [
    {
      name: 'local-preview',
      press: false,
      enter: async (p) => {
        await resume(p)
        await p.locator('.choices button').first().click()
        await settle(p, '.controls .gold')
      },
    },
  ])
  await run(await local('done'), [
    { name: 'local-results', enter: resume },
    {
      name: 'local-final-board',
      enter: async (p) => {
        await resume(p)
        await tap(p, /board/i)
        await settle(p, '.resultsButton')
      },
    },
  ])
  for (const path of ['privacy', 'terms', 'guide', 'discord'])
    await run(await context(), [{ name: 'page-' + path, enter: (p) => p.goto(url + '/' + path) }])
}
async function online() {
  const seat = (p: Page, code: string) => p.goto(url + '/r/' + code)
  // Every press starts from a page of the same guest, so the room must survive all of them.
  const [host, friend] = await table(['Aria', 'Kai'])
  await friend.cmd('chat', { body: 'Hello Aria! Ready for a long evening of Ludo?' })
  const home = [host.v.me, host.v.players.findIndex((x) => x?.name === 'Kai')]
  const room = async (p: Page) => {
    // The presses change this lobby. Put it back, or later buttons would be gone.
    await host.cmd('sync')
    if (host.v.mode === 'teams') await host.cmd('mode', { mode: 'classic' })
    for (const [a, x] of host.v.players.entries())
      if (x?.bot !== undefined) await host.cmd('computer', { open: false, a })
    if (host.v.me !== home[0]) await host.cmd('swap', { a: host.v.me, b: home[0] })
    const kai = host.v.players.findIndex((x) => x?.name === 'Kai')
    if (kai !== home[1]) await host.cmd('swap', { a: kai, b: home[1] })
    await host.cmd('rules', { rules: defaults })
    await seat(p, host.v.code)
    await settle(p, '.lobby')
  }
  const inside = (
    name: string,
    button: string | RegExp,
    enter: (p: Page) => Promise<unknown>,
    skip?: RegExp,
  ) => ({
    name,
    skip,
    enter: async (p: Page) => {
      await enter(p)
      await tap(p, button)
      await settle(p, 'dialog[open]')
    },
  })
  // The switch for spectators stays off for the room, and hides the buttons below it.
  const watched = (owner: Guest, enter: (p: Page) => Promise<unknown>) => async (p: Page) => {
    if (owner.v.noSpectators) await owner.cmd('audience', { open: true })
    await enter(p)
  }
  const leaving = /^(Back to home|Home|Go home|Leave)|Start game|Go home/
  await run(await context(host.cookie), [
    { name: 'lobby-host', enter: room, skip: leaving },
    inside('lobby-chat', /chat/i, room),
    inside('lobby-audience', /^Spectators|^Watch/, watched(host, room)),
    inside('lobby-profile', 'Edit name & avatar', room),
    inside('lobby-leave', /home/i, room, leaving),
    {
      name: 'lobby-advanced',
      skip: leaving,
      enter: async (p) => {
        await room(p)
        for (const s of await p.locator('.lobbyRules summary').all()) if (await s.isVisible()) await s.click()
      },
    },
  ])
  await run(await context(friend.cookie), [{ name: 'lobby-guest', enter: room, skip: leaving }])

  const all = await table(['Aria', 'Kai', 'Nova with a long name', 'Zed'])
  await all[1].cmd('chat', { body: 'Good luck!' })
  await all[0].cmd('start')
  await supporters(all)
  await play(all, (v) => v.game!.turn === v.me && v.game!.phase === 'roll')
  const keep = setInterval(() => {
    // The clock of the server stands still, so the same turn lasts for the whole run.
    shift -= 1000
  }, 1000)
  pass = async () => {
    await minute()
    await play(all, (v) => v.game!.turn === v.me && v.game!.phase === 'roll')
  }
  const match = async (p: Page) => {
    await seat(p, all[0].v.code)
    await settle(p, '.match')
  }
  const own = await context(all[0].cookie)
  const stop = /^(Back to home|Home)|Roll|die/i
  await run(own, [
    { name: 'match-own-turn', enter: match, skip: stop },
    {
      name: 'match-reactions',
      within: '.reactions',
      enter: async (p) => {
        await match(p)
        await tap(p, 'React')
      },
    },
    inside('match-chat', /chat/i, match),
    inside('match-player', 'Options for Kai', match),
    {
      name: 'match-report',
      enter: async (p) => {
        await match(p)
        await tap(p, 'Options for Kai')
        await tap(p, /^Report/)
      },
    },
    inside('match-settings', 'Settings', match),
    inside('match-spectators', /^Spectators|^Watch/, watched(all[0], match)),
    inside('match-leave', /home/i, match, /Go home/),
  ])
  await run(await context(all[1].cookie), [{ name: 'match-waiting', enter: match, skip: stop }])
  clearInterval(keep)
  pass = minute

  const ended = await table(['Aria', 'Kai', 'Nova with a long name', 'Zed'])
  await ended[0].cmd('start')
  await play(ended, (v) => v.game!.phase === 'finished')
  shift += 8000
  const results = async (p: Page) => {
    await seat(p, ended[0].v.code)
    await settle(p, '.result')
  }
  const voting = /Rematch|Play again|home|Leave/i
  await run(await context(ended[0].cookie), [
    { name: 'results', enter: results, skip: voting },
    {
      name: 'results-share',
      enter: async (p) => {
        await results(p)
        await tap(p, /share/i)
        // The picture is drawn first. Its button would move the others.
        await settle(p, 'dialog[open] .gold')
      },
    },
    {
      name: 'results-board',
      skip: voting,
      enter: async (p) => {
        await results(p)
        await tap(p, 'View board')
        await settle(p, '.resultsButton')
      },
    },
    {
      name: 'league-scores',
      enter: async (p) => {
        await p.goto(url)
        await tap(p, /leaderboard/i)
        await settle(p, '.myPlace')
        // An earlier press hid this player, and the notice shows only while the name is public.
        const back = p.getByRole('button', { name: 'Show my name and photo' })
        if (await back.isVisible()) {
          await back.click()
          await settle(p, '[aria-label="Hide me and my photo"]')
          await p.goto(url)
          await tap(p, /leaderboard/i)
          await settle(p, '.myPlace')
        }
      },
    },
  ])
}
async function watch() {
  const all = await table(['Kai', 'Nova with a long name', 'Zed', 'Mira'])
  await all[0].cmd('start')
  await supporters(all)
  // The longest line: a long name whose last move is still told while the next player thinks.
  const long = all[1].v.me
  await play(all, (v) => v.game!.turn === long && v.game!.last?.kind === 'move')
  const w = await guest('Aria')
  const enter = async (p: Page) => {
    await p.goto(url + '/r/' + all[0].v.code + '?watch=1')
    await settle(p, '.match')
  }
  const c = await context(w.cookie)
  const leaving = /home|Stop/i
  await run(c, [
    { name: 'watch-match', enter, skip: leaving },
    {
      name: 'watch-side',
      within: '.scores',
      enter: async (p) => {
        await enter(p)
        // A reload keeps the side, and a second press would leave it.
        const side = p.getByRole('button', { name: /View from Nova/ })
        if ((await side.getAttribute('aria-pressed')) !== 'true') await side.click()
        await settle(p, '.score[data-corner="3"] .fans.own')
      },
    },
    {
      name: 'watch-people',
      enter: async (p) => {
        await enter(p)
        await p.locator('.audienceButton').click()
        await settle(p, 'dialog[open]')
      },
    },
    {
      name: 'watch-leave',
      enter: async (p) => {
        await enter(p)
        await p.locator('header button').first().click()
        await settle(p, 'dialog[open]')
      },
    },
  ])
  const waiting = await table(['Kai'])
  await run(c, [
    {
      name: 'watch-lobby',
      skip: leaving,
      enter: async (p) => {
        await p.goto(url + '/r/' + waiting[0].v.code + '?watch=1')
        await settle(p, '.lobby')
      },
    },
  ])
  await play(all, (v) => v.game!.phase === 'finished')
  shift += 8000
  await run(c, [
    {
      name: 'watch-results',
      skip: leaving,
      enter: async (p) => {
        await p.goto(url + '/r/' + all[0].v.code + '?watch=1')
        await settle(p, '.result')
      },
    },
  ])
}
// The same pages inside the simulated Discord window, with the edges a phone keeps free.
async function discord() {
  const { launch, close, url } = await import('./discord-window.ts')
  const { client } = await import('./client.ts')
  const windows = process.env.SIZES
    ? sizes
    : ([
        [390, 844],
        [320, 568],
        [280, 500],
        [844, 390],
        [768, 1024],
        [820, 620],
        [1280, 720],
        [480, 320],
        [528, 527],
        [340, 335],
      ] as const)
  const host = await launch('101', true, true, true, { flat: true, reduce: true })
  const { page, frame } = host
  const see = async (name: string) => {
    if (!chosen(name)) return
    for (const [width, height] of windows) {
      await page.setViewportSize({ width, height })
      const inner = page.frames()[1]
      await inner.evaluate(
        ([left, right, top, bottom]) => {
          const style = document.documentElement.style
          style.setProperty('--discord-safe-area-inset-left', left + 'px')
          style.setProperty('--discord-safe-area-inset-right', right + 'px')
          style.setProperty('--discord-safe-area-inset-top', top + 'px')
          style.setProperty('--discord-safe-area-inset-bottom', bottom + 'px')
        },
        width > height * 1.45 && height < 600
          ? [42, 24, 16, 12]
          : height > 760
            ? [0, 0, 48, 32]
            : [0, 0, 16, 12],
      )
      await page.waitForTimeout(260)
      for (const issue of await inspect(inner)) report(name + ' ' + width + '×' + height, issue)
      if (shots) {
        await page.screenshot({ path: `${shots}/${name}-${width}x${height}.png` })
        pictures++
      }
    }
    await page.setViewportSize({ width: 390, height: 844 })
    await page.waitForTimeout(260)
  }
  const shut = () => frame.locator('dialog .close').click()
  try {
    await frame.getByText(/authorization was cancelled/i).waitFor()
    await see('discord-start')
    await frame.getByRole('button', { name: 'Try again', exact: true }).click()
    const code = await host.lobby()
    await see('discord-lobby-alone')
    const others = await Promise.all([1, 2, 3].map(() => client(url)))
    for (const [i, name] of ['Kai', 'Nova with a long name'].entries())
      await others[i].cmd('join', { code, name, avatar: i + 2 })
    await frame.locator('.seat b', { hasText: 'Kai' }).waitFor()
    await see('discord-lobby')
    await page.setViewportSize({ width: 320, height: 568 })
    await frame.locator('.compactRules').click()
    await see('discord-options')
    await shut()
    await frame.locator('.invite').getByRole('button', { name: 'Share', exact: true }).click()
    await see('discord-share')
    await shut()
    await frame.locator('.joinByCode').click()
    await see('discord-join')
    await shut()
    for (const [name, button] of [
      ['league', 'Leaderboard'],
      ['settings', 'Settings'],
      ['chat', 'Chat'],
    ]) {
      await frame.getByRole('button', { name: button }).first().click()
      await frame.locator('dialog[open]').waitFor()
      await see('discord-' + name)
      await shut()
    }
    await frame.locator('.lobby .foot > .gold:enabled').click()
    await frame.locator('.match').waitFor()
    await see('discord-match')
    await frame.getByRole('button', { name: 'React', exact: true }).click()
    await see('discord-reactions')
    await frame.locator('.trayBackdrop').click({ position: { x: 5, y: 5 } })
    await frame.locator('header button').first().click()
    await see('discord-leave')
    for (const o of others) o.s.disconnect()
  } finally {
    await close()
  }
}
async function admin() {
  const done = await table(['Aria', 'Kai'])
  await done[0].cmd('chat', { body: 'Hello from the lobby' })
  await done[0].cmd('start')
  await play(done, (v) => v.game!.phase === 'finished')
  const live = await table(['Nova with a long name', 'Zed', 'Mia'])
  await live[0].cmd('chat', { body: 'Good luck!' })
  await live[1].cmd('report', { who: live[1].v.players[live[0].v.me]!.who, reason: 'chat' })
  await live[0].cmd('start')
  await table(['Alone'])
  const c = await context()
  await run(c, [
    {
      name: 'admin-sign-in',
      enter: (p) => p.goto(url + '/admin').then(() => settle(p, '.signInForm')),
      press: false,
    },
  ])
  const p = await c.newPage()
  await p.goto(url + '/admin')
  await p.locator('[name=username]').fill(process.env.ADMIN_USERNAME || 'Bakul')
  await p.locator('[type=password]').fill(password)
  await p.keyboard.press('Enter')
  await settle(p, '.adminBody')
  await p.close()
  const section = (
    name: string,
    path: string,
    ready: string,
    more?: (p: Page) => Promise<unknown>,
  ): State => ({
    name: 'admin-' + name,
    skip: /^Sign out$/,
    enter: async (p) => {
      await p.goto(url + '/admin' + path)
      await settle(p, ready)
      await more?.(p)
      await p.waitForTimeout(150)
    },
  })
  await run(c, [
    section('overview', '', '.inboxFoot'),
    section('live', '/live', '.roomPanel'),
    section('players', '/players', '.directoryPlayer'),
    section('players-week', '/players?list=week', '.pastSeen'),
    section('players-banned', '/players?list=banned', '.adminEmpty'),
    section('player', '/players?list=week', '.pastSeen', async (p) => {
      await p.locator('.pastSeen').first().click()
      await settle(p, '.personHead')
    }),
    section('player-ban', '/players?list=week', '.pastSeen', async (p) => {
      await p.locator('.pastSeen').first().click()
      await tap(p, 'Ban')
      await settle(p, '.banForm')
    }),
    section('history', '/history', '.matchStats button'),
    section('chat', '/chat', '.matchStats'),
    section('leaderboard', '/leaderboard', '.adminBody form, .adminBody .panel, .adminBody section'),
    section('settings', '/settings', '#presetEditor'),
    section('system', '/system', '.signIn'),
    {
      name: 'admin-confirm',
      press: false,
      enter: async (p) => {
        await p.goto(url + '/admin/settings')
        await settle(p, '#presetEditor')
        await p.getByPlaceholder('Home announcement').fill('Hello')
        await tap(p, 'Save changes')
        await settle(p, 'dialog[open]')
      },
    },
  ])
}
const work: Record<Group, () => Promise<void>> = { solo, online, watch, admin, discord }
try {
  for (const g of wanted) await work[g]()
  console.log(
    `Audit ${wanted.join(', ')}: ${pressed} buttons pressed, ${pictures} pictures, ${problems.size} problems`,
  )
  if (problems.size) process.exitCode = 1
} finally {
  await browser.close()
}
// The guests without a browser would keep the server open.
process.exit()
