import { chromium, type Page } from 'playwright'
import { strict as assert } from 'node:assert'
import { service } from '../server/service.ts'

// The game without a mouse or a finger, and with reduced motion: every control can be reached,
// is in sight and shows where the focus is, a match can be played, and nothing keeps moving.
const port = Number(process.env.PORT || 17994)
const url = 'http://127.0.0.1:' + port
const app = service(':memory:', url)
app.http.listen(port, '127.0.0.1')
const browser = await chromium.launch({
  executablePath: process.env.CHROME || '/usr/bin/google-chrome',
  args: ['--no-sandbox'],
})
const problems = new Set<string>()
const focus = (p: Page) =>
  p.evaluate(() => {
    const e = document.activeElement
    if (!e || e === document.body) return
    const label = e.closest('label')
    const b = e.getBoundingClientRect()
    const y = b.top + b.height / 2
    const text = e.getAttribute('aria-label') || (label ?? e).textContent || e.tagName
    return {
      name: text.trim().replace(/\s+/g, ' ').slice(0, 60),
      seen: y >= 0 && y <= innerHeight && b.width > 0,
      // Something around the control must look different from before.
      ring: (() => {
        const look = () =>
          [e, label, e.nextElementSibling, e.parentElement, e.closest('.nickname')]
            .map((x) => {
              if (!x) return ''
              const s = getComputedStyle(x)
              return [s.outlineStyle, s.outlineWidth, s.boxShadow, s.borderColor, s.backgroundColor].join()
            })
            .join('|')
        const focused = look()
        ;(e as HTMLElement).blur()
        const plain = look()
        ;(e as HTMLElement).focus({ preventScroll: true })
        return focused !== plain
      })(),
    }
  })
// Goes once around the page with the Tab key.
async function walk(p: Page, where: string, expected: RegExp[]) {
  const names: string[] = []
  for (let i = 0; i < 60; i++) {
    await p.keyboard.press('Tab')
    await p.waitForTimeout(15)
    const at = await focus(p)
    if (!at) continue
    if (names[0] === at.name) break
    names.push(at.name)
    if (!at.seen) problems.add(where + ': out of sight ' + at.name)
    if (!at.ring) problems.add(where + ': no focus ring on ' + at.name)
  }
  for (const name of expected)
    assert(
      names.some((n) => name.test(n)),
      where + ' has no ' + name + ' among ' + names.join(', '),
    )
}
async function press(p: Page, name: RegExp, key = 'Enter') {
  for (let i = 0; i < 70; i++) {
    const at = await focus(p)
    if (at && name.test(at.name)) return p.keyboard.press(key)
    await p.keyboard.press('Tab')
  }
  assert.fail('The keyboard cannot reach ' + name)
}
async function calm(p: Page, where: string) {
  await p.waitForTimeout(700)
  const moving = await p.evaluate(() =>
    document
      .getAnimations()
      .filter((a) => a.playState === 'running' && Number(a.effect?.getTiming().duration) > 1)
      .map((a) => String(((a.effect as KeyframeEffect).target as Element | null)?.className)),
  )
  if (moving.length) problems.add(where + ' still moves: ' + [...new Set(moving)].join(', '))
}
try {
  await Promise.all(
    [
      [1366, 900],
      [390, 844],
    ].map(async ([width, height]) => {
      const c = await browser.newContext({ viewport: { width, height }, reducedMotion: 'reduce' })
      const p = await c.newPage()
      p.setDefaultTimeout(9000)
      p.on('pageerror', (e) => problems.add(e.message))
      await p.addInitScript(() => {
        localStorage.nick = 'Aria'
        localStorage.settings = JSON.stringify({ flat: true, mute: true })
      })
      const size = ' ' + width
      await p.goto(url)
      await p.locator('.front form > .gold:enabled').waitFor()
      await calm(p, 'home' + size)
      await walk(p, 'home' + size, [
        /^Create Room/,
        /^Join Room/,
        /^vs Computer/,
        /^Pass & play/,
        /^Settings/,
      ])
      await press(p, /^Create Room/)
      await p.locator('.lobby').waitFor()
      await calm(p, 'lobby' + size)
      await walk(p, 'lobby' + size, [/^Play with computers/, /^Copy link/, /^Room chat/])
      await press(p, /^Play with computers/)
      await p.locator('.match .board').waitFor()
      await calm(p, 'match' + size)
      await walk(p, 'match' + size, [/^Room chat/, /^React/, /^Settings/])
      // One whole turn: the die, then the piece if there is a choice.
      await p.locator('.rollPad.rollNow:enabled').waitFor({ timeout: 40000 })
      await press(p, /^Roll dice/, 'Space')
      await p.locator('.rollPad.rollNow').waitFor({ state: 'detached' })
      // Windows take the focus and give it back to the button that opened them.
      for (const [name, inside] of [
        ['Settings', /^Reduce motion/],
        ['Room chat', /^Message/],
      ] as const) {
        await press(p, RegExp('^' + name))
        await p.locator('dialog[open]').waitFor()
        await walk(p, name + size, [inside])
        await p.keyboard.press('Escape')
        await p.locator('dialog[open]').waitFor({ state: 'detached' })
        await p.waitForTimeout(60)
        assert.match((await focus(p))?.name ?? 'nothing', RegExp('^' + name), 'focus after closing')
      }
      await c.close()
    }),
  )
  assert.deepEqual([...problems], [])
  console.log('Home, lobby, a turn, settings and chat by keyboard, without motion, OK')
} finally {
  await browser.close()
  await app.close()
}
process.exit(0)
