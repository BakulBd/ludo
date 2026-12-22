import assert from 'node:assert/strict'
import { chromium, type Page } from 'playwright'
import { service } from '../server/service.ts'
import { defaults, roll } from '../shared/game.ts'
import { travelMs } from '../shared/timing.ts'
import { localKey, localStart } from '../web/src/local.ts'

// Listens to the finished mix while a speaker delay is simulated, and compares
// it with the moment the picture changes and the phone vibrates.
const url = 'http://127.0.0.1:17993'
const app = service(':memory:', url)
app.http.listen(17993, '127.0.0.1')
const browser = await chromium.launch({
  executablePath: process.env.CHROME || '/usr/bin/google-chrome',
  args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'],
})
type Heard = { kind: string; at: number; length: number; rate: number; pan: number }
type Log = { heard: Heard[]; shown: { at: number; corner: string }[]; pulses: number[] }
const errors: string[] = []
async function open(lag: number, prepare: (r: ReturnType<typeof localStart>) => void, bots = false) {
  const p = await browser.newPage({ viewport: { width: 390, height: 780 }, hasTouch: true })
  p.setDefaultTimeout(12000)
  p.on('pageerror', (e) => errors.push(e.message))
  const r = localStart(
    ['Mira', 'Aiko', 'Noor', 'Teo'].map((name, avatar) => ({
      name,
      avatar,
      ...(bots && avatar ? { bot: 1 } : {}),
    })) as never,
    'classic',
    defaults,
  )
  prepare(r)
  await p.addInitScript(
    ({ key, r, lag }) => {
      localStorage.settings = JSON.stringify({ flat: true, preview: false, vibrate: true, auto: false })
      localStorage[key] = JSON.stringify(r)
      const log: Log = { heard: [], shown: [], pulses: [] }
      const sums = { peak: 0, left: 0, right: 0 }
      Object.assign(window, { log, sums })
      Object.defineProperty(navigator, 'vibrate', {
        value: () => log.pulses.push(performance.now()) > 0,
      })
      Object.defineProperty(AudioContext.prototype, 'outputLatency', { get: () => lag / 1000 })
      Object.defineProperty(AudioContext.prototype, 'baseLatency', { get: () => 0 })
      const pans = new WeakMap<AudioNode, AudioNode>()
      const link = AudioNode.prototype.connect
      AudioNode.prototype.connect = function (this: AudioNode, ...args: never[]) {
        const to = args[0] as AudioNode
        if (to instanceof AudioNode && !pans.has(this)) pans.set(this, to)
        if (to instanceof AudioDestinationNode) {
          const meter = this.context.createScriptProcessor(1024, 2, 2)
          meter.onaudioprocess = (e) => {
            const [l, r] = [e.inputBuffer.getChannelData(0), e.inputBuffer.getChannelData(1)]
            for (let i = 0; i < l.length; i++) {
              sums.peak = Math.max(sums.peak, Math.abs(l[i]), Math.abs(r[i]))
              sums.left += l[i] ** 2
              sums.right += r[i] ** 2
            }
          }
          Reflect.apply(link, this, [meter])
          Reflect.apply(link, meter, [to])
        }
        return Reflect.apply(link, this, args)
      } as never
      const hear = (node: AudioScheduledSourceNode, when = 0) => {
        const ctx = node.context as AudioContext
        let next: AudioNode | undefined = node,
          pan = 0
        while (next) {
          if (next instanceof StereoPannerNode) pan = next.pan.value
          next = pans.get(next)
        }
        log.heard.push({
          kind: node instanceof OscillatorNode ? 'tone' : 'clip',
          at: performance.now() + Math.max(0, when - ctx.currentTime) * 1000 + lag,
          length: node instanceof AudioBufferSourceNode ? node.buffer!.duration : 0,
          rate: node instanceof AudioBufferSourceNode ? node.playbackRate.value : 0,
          pan,
        })
      }
      for (const type of [OscillatorNode, AudioBufferSourceNode]) {
        const start = type.prototype.start
        type.prototype.start = function (this: AudioScheduledSourceNode, when?: number) {
          hear(this, when)
          Reflect.apply(start, this, when === undefined ? [] : [when])
        } as never
      }
      new MutationObserver((list) => {
        for (const m of list)
          for (const node of m.addedNodes)
            if (node instanceof HTMLElement) {
              const fx = node.matches('.emojiFx') ? node : node.querySelector<HTMLElement>('.emojiFx')
              if (fx) log.shown.push({ at: performance.now(), corner: fx.dataset.corner! })
            }
      }).observe(document, { childList: true, subtree: true })
    },
    { key: localKey, r, lag },
  )
  await p.goto(url + '/#play')
  await p.locator('.controls, .choices button, .rollNow').first().waitFor()
  await p.locator('.reactToggle').tap()
  await p.locator('.reactions .emoji').first().waitFor()
  await p.waitForTimeout(500)
  await p.locator('.trayBackdrop').tap({ position: { x: 5, y: 5 } })
  return p
}
const read = (p: Page) => p.evaluate(() => Reflect.get(window, 'log') as Log)
const levels = (p: Page) =>
  p.evaluate(() => Reflect.get(window, 'sums') as { peak: number; left: number; right: number })
const clear = (p: Page) =>
  p.evaluate(() => {
    const log = Reflect.get(window, 'log') as Log
    log.heard.length = log.shown.length = log.pulses.length = 0
    Object.assign(Reflect.get(window, 'sums'), { peak: 0, left: 0, right: 0 })
  })
async function send(p: Page, i: number) {
  await p.locator('.reactToggle').tap()
  await p.locator('.reactions button').nth(i).tap()
}
try {
  // 1. An emoji and its sound reach eye and ear together, with a fast and a slow speaker.
  for (const lag of [12, 110]) {
    for (const turn of [0, 1]) {
      const p = await open(lag, (r) => {
        r.me = r.game!.turn = turn
        r.game!.ready = Date.now() - 3000
      })
      // One busy moment of the test machine must not decide. The best of three
      // attempts shows any constant offset between eye and ear.
      let gap = Infinity
      let { heard, shown } = await read(p)
      for (let k = 0; k < 3 && Math.abs(gap) > 20; k++) {
        if (k) await p.waitForTimeout(1600)
        await clear(p)
        await send(p, 9)
        await p.locator('.emojiFx').waitFor()
        ;({ heard, shown } = await read(p))
        const next = shown[0].at - heard.find((h) => h.kind === 'clip')!.at
        if (Math.abs(next) < Math.abs(gap)) gap = next
      }
      const clip = heard.find((h) => h.kind === 'clip')!
      console.log(
        `emoji, speaker ${lag} ms, corner ${shown[0].corner}: picture ${gap.toFixed(1)} ms after sound`,
      )
      assert(Math.abs(gap) < 34, 'emoji out of step by ' + gap)
      const right = ['1', '2'].includes(shown[0].corner)
      assert.equal(Math.sign(clip.pan), right ? 1 : -1)
      await p.waitForTimeout(900)
      const { left, right: r } = await levels(p)
      assert(right ? r > left * 1.2 : left > r * 1.2, `sound on the wrong side ${left} ${r}`)
      await p.close()
    }
  }
  // 2. A capture: ceramic, picture and vibration share one moment, even over wireless headphones.
  for (const lag of [12, 180]) {
    const p = await open(lag, (r) => {
      const g = r.game!
      r.me = g.turn = 0
      g.pawns[0] = [0, -1, -1, -1]
      g.pawns[1] = [43, -1, -1, -1]
      g.ready = Date.now() - 3000
      roll(g, 0, 4, g.ready)
    })
    await clear(p)
    await p.locator('.choices button').first().tap()
    const saved = await p.waitForFunction((key) => {
      const last = JSON.parse(localStorage[key]).game.last
      return last.kind === 'move' && last
    }, localKey)
    const last = (await saved.jsonValue()) as { at: number; from: number; to: number; victims?: number[][] }
    await p.waitForTimeout(2100)
    const { heard, pulses } = await read(p)
    assert.equal(last.victims?.length, 1)
    const hit = last.at + travelMs(last.from, last.to, !!last.victims?.length)
    const due = await p.evaluate((at) => at - Date.now() + performance.now(), hit)
    const knock = heard
      .filter((h) => h.kind === 'clip')
      .toSorted((a, b) => Math.abs(a.at - due) - Math.abs(b.at - due))[0]
    console.log(
      `capture, speaker ${lag} ms: sound ${(knock.at - due).toFixed(1)}, vibration ${(pulses[0] - due).toFixed(1)} ms`,
    )
    assert(Math.abs(knock.at - due) < 20 && Math.abs(pulses[0] - due) < 34)
    const { peak } = await levels(p)
    assert(peak > 0.05 && peak <= 1, 'peak ' + peak)
    await p.close()
  }
  // 3. Everybody at once stays clean.
  {
    const p = await open(12, (r) => {
      r.me = r.game!.turn = 0
      r.game!.ready = Date.now() - 3000
    })
    await clear(p)
    for (const i of [7, 5, 11]) await send(p, i)
    await p.locator('.rollNow').tap()
    await p.waitForTimeout(1500)
    const { peak } = await levels(p)
    console.log('several sounds at once, peak', peak.toFixed(2))
    assert(peak > 0.05 && peak < 1)
    await p.close()
  }
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
  await app.close()
}
