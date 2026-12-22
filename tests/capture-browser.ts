import { chromium } from 'playwright'
import { strict as assert } from 'node:assert'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { localStart, localKey } from '../web/src/local.ts'
import { defaults, roll, move, preview } from '../shared/game.ts'
import { travelMs, flightMs, reboundMs } from '../shared/timing.ts'
import { score } from '../web/src/soundtrack.ts'
import { service } from '../server/service.ts'
const dir = process.env.FRAMES
const port = dir ? 17692 : 17691,
  url = 'http://127.0.0.1:' + port,
  server = service(':memory:', url)
const browser = await chromium.launch({
  executablePath: process.env.CHROME || '/usr/bin/google-chrome',
  args: ['--enable-unsafe-swiftshader', '--no-sandbox'],
})
server.http.listen(port, '127.0.0.1')
const errors: string[] = []
try {
  const cases = dir ? ['bump', 'flip', 'scatter'] : ['flip', 'bump', 'scatter', 'svg', 'still']
  for (const style of cases) {
    const flat = style === 'svg',
      reduce = style === 'still'
    const p = await browser.newPage({
      viewport: { width: 390, height: 844 },
      deviceScaleFactor: dir ? 1.5 : 1,
    })
    p.on('pageerror', (e) => errors.push(e.message))
    p.setDefaultTimeout(15000)
    const r = localStart(
      ['Aiko', 'Ollie', 'Tara', 'Kai'].map((name, avatar) => ({ name, avatar })),
      'classic',
      { ...defaults, pairs: style !== 'scatter' },
    )
    const g = r.game!,
      at = Date.now() + 100
    r.me = g.turn = 0
    g.ready = at - 1800
    g.pawns = [
      [style === 'bump' ? 2 : 0, 23, -1, -1],
      [29, -1, 7, -1],
      [30, -1, -1, style === 'scatter' ? 30 : -1],
      [-1, 2, 10, -1],
    ]
    roll(g, 0, style === 'bump' ? 2 : 4, g.ready)
    assert.equal(preview(g, 0).victims.length, style === 'scatter' ? 2 : 1)
    await p.addInitScript(
      ({ r, localKey, flat, reduce, at }) => {
        localStorage[localKey] = JSON.stringify(r)
        localStorage.settings = JSON.stringify({ flat, reduce, auto: false, preview: false })
        // Freeze only the program clock, keeping requestAnimationFrame and Web Audio alive.
        Reflect.set(window, 'ms', at)
        Date.now = () => Reflect.get(window, 'ms')
        const beats: number[] = []
        Reflect.set(window, 'beats', beats)
        const start = OscillatorNode.prototype.start
        OscillatorNode.prototype.start = function (when) {
          beats.push(when ?? 0)
          start.call(this, when)
        }
        const clip = AudioBufferSourceNode.prototype.start
        AudioBufferSourceNode.prototype.start = function (when) {
          beats.push(when ?? 0)
          clip.call(this, when)
        }
      },
      { r, localKey, flat, reduce, at },
    )
    if (dir)
      await p.addInitScript(() => {
        const original = HTMLCanvasElement.prototype.getContext
        Object.defineProperty(HTMLCanvasElement.prototype, 'getContext', {
          value: function (type: string, options: object) {
            return Reflect.apply(original, this, [
              type,
              type === 'webgl2' ? { ...options, preserveDrawingBuffer: true } : options,
            ])
          },
        })
      })
    await p.goto(url + '/#play')
    if (!flat) await p.waitForSelector('.board canvas')
    await p.waitForSelector('.choices button')
    await p.waitForTimeout(flat ? 100 : 1450)
    await p.keyboard.press('Shift')
    await p.waitForTimeout(160)
    if (dir) mkdirSync(dir + '/' + style, { recursive: true })
    await p.locator('.choices button').first().click()
    await p.waitForSelector('.choices button', { state: 'detached' })
    const saved = await p.evaluate((key) => JSON.parse(localStorage[key]), localKey)
    move(g, 0, 0, at)
    assert.deepEqual(saved.game.pawns, g.pawns)
    const hit = travelMs(g.last!.from!, 4, true)
    const frame = async (ms: number) => {
      await p.evaluate(async (time) => {
        Reflect.set(window, 'ms', time)
        await new Promise<void>((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
        )
      }, at + ms)
    }
    const tones = score(g.last!)
    const beats: number[] = await p.evaluate(() => Reflect.get(window, 'beats'))
    assert.equal(beats.length, tones.length)
    for (const delta of [flightMs, flightMs + reboundMs]) {
      const ref = beats[tones.findIndex((t) => t[1] === hit)]
      const dest = beats[tones.findIndex((t) => t[1] === hit + delta)]
      assert(Math.abs((dest - ref) * 1000 - delta) < 1)
    }
    if (dir) {
      const clips = Object.fromEntries(
        ['tap', 'clink', 'die'].map((n) => [
          n,
          readFileSync('web/src/audio/' + (n === 'die' ? 'die-1' : n) + '.mp3', 'base64'),
        ]),
      )
      const samples = await p.evaluate(
        async ({ notes, clips }) => {
          const ctx = new OfflineAudioContext(1, 120000, 48000)
          const recorded: Record<string, AudioBuffer> = {}
          for (const [name, data] of Object.entries(clips))
            recorded[name] = await ctx.decodeAudioData(
              Uint8Array.from(atob(data), (c) => c.charCodeAt(0)).buffer,
            )
          for (const [hz, ms, duration, end, vol, type] of notes) {
            if (type === 'tap' || type === 'clink' || type === 'die') {
              const s = ctx.createBufferSource(),
                v = ctx.createGain()
              s.buffer = recorded[type]
              s.playbackRate.value = hz / 1000
              v.gain.value = vol
              s.connect(v).connect(ctx.destination)
              s.start(ms / 1000)
              continue
            }
            const o = ctx.createOscillator(),
              g = ctx.createGain(),
              t = ms / 1000,
              len = duration / 1000
            o.type = type
            o.frequency.setValueAtTime(hz, t)
            o.frequency.exponentialRampToValueAtTime(end, t + len)
            g.gain.setValueAtTime(0.0001, t)
            g.gain.exponentialRampToValueAtTime(vol, t + 0.006)
            g.gain.exponentialRampToValueAtTime(0.0001, t + len)
            o.connect(g).connect(ctx.destination)
            o.start(t)
            o.stop(t + len)
          }
          return Array.from((await ctx.startRendering()).getChannelData(0))
        },
        { notes: tones, clips },
      )
      writeFileSync(dir + '/' + style + '/sound.f32', new Float32Array(samples))
      for (let i = 0; i < 75; i++) {
        await frame((i * 1000) / 30)
        const data = await p.locator('.board canvas').evaluate((canvas) => {
          const out = document.createElement('canvas')
          out.width = out.height = 576
          const c = out.getContext('2d')!
          c.drawImage(canvas as HTMLCanvasElement, 8, 8, 560, 560)
          return out.toDataURL().split(',')[1]
        })
        writeFileSync(dir + '/' + style + '/' + i + '.png', Buffer.from(data, 'base64'))
      }
    } else {
      for (const [label, dt] of [
        ['strike', 80],
        ['flight', Math.round(flightMs * 0.5)],
        ['bounce', flightMs + 110],
      ] as const) {
        await frame(hit + dt)
        if (style === 'flip' || (style === 'scatter' && label === 'flight'))
          await p.screenshot({
            path: 'docs/screenshots/capture-' + (style === 'flip' ? label : style) + '.png',
          })
      }
    }
    await frame(g.ready - at + 1)
    await p.evaluate(() => window.dispatchEvent(new Event('pageshow')))
    await p.waitForSelector('.rollNow')
    assert(!(await p.locator('.fxShake').count()))
    console.log(style, 'captured, scheduled', beats.length, 'tones, both landings aligned, next roll ready')
    await p.close()
  }
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
  await server.close()
}
