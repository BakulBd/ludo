import { strict as assert } from 'node:assert'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { DatabaseSync } from 'node:sqlite'
import { chromium, firefox, webkit } from 'playwright'
import { service, type RecordRoom } from '../server/service.ts'
import { boot, group } from './client.ts'
import { roll } from '../shared/game.ts'
import { tumbleMs, moveMs, stepMs } from '../shared/timing.ts'

// A fresh browser at each seat. Yellow advances three squares while Blue watches.
const dir = mkdtempSync(tmpdir() + '/orbit-live-')
const file = dir + '/test.sqlite'
const seed = await boot(file)
const cases = []
const engine = process.env.ENGINE || 'chrome'
// Without a graphics chip one picture can take longer than the whole walk. Two spare
// matches let the 3D board try again when the machine was too slow to judge it.
for (const { flat, reduce, spare } of [
  { flat: false, reduce: false, spare: 2 },
  { flat: false, reduce: false, spare: 1 },
  { flat: false, reduce: false, spare: 0 },
  { flat: false, reduce: true, spare: 2 },
  { flat: false, reduce: true, spare: 1 },
  { flat: false, reduce: true, spare: 0 },
  { flat: true, reduce: false, spare: 0 },
  { flat: true, reduce: true, spare: 0 },
]) {
  if (!flat && engine !== 'chrome') continue
  const [blue, yellow] = await group(seed.url, 2)
  await blue.cmd('start')
  cases.push({
    flat,
    reduce,
    spare,
    code: blue.v.code,
    watch: blue.cookie.split('=')[1],
    play: yellow.cookie.split('=')[1],
  })
}
await seed.close()
const db = new DatabaseSync(file)
for (const { code, flat } of cases) {
  const r: RecordRoom = JSON.parse(String(db.prepare('SELECT body FROM rooms WHERE code=?').get(code)!.body))
  const g = r.game!
  g.turn = 1
  g.pawns[1] = [1, -1, -1, -1]
  if (flat) {
    // Also check a remote capture. Disable the capture bonus so Blue rolls next.
    g.pawns[3][0] = 30
    g.rules.capture = r.rules.capture = false
  }
  g.ready = Date.now() - 3000
  roll(g, 1, 3, g.ready)
  g.opening[3] = 2
  r.leftMs = 300000
  r.held = ''
  r.paused = 0
  db.prepare('UPDATE rooms SET body=? WHERE code=?').run(JSON.stringify(r), code)
}
db.close()
const port = 17991 + ['chrome', 'firefox', 'webkit'].indexOf(engine)
const url = 'http://127.0.0.1:' + port,
  app = service(file, url)
app.http.listen(port, '127.0.0.1')
const browser = await (engine === 'webkit'
  ? webkit.launch({ executablePath: process.env.WEBKIT })
  : engine === 'firefox'
    ? firefox.launch()
    : chromium.launch({
        executablePath: process.env.CHROME || '/usr/bin/google-chrome',
        args: ['--no-sandbox', '--enable-unsafe-swiftshader'],
      }))
const errors: string[] = []
const judged = new Set<string>()
try {
  for (const { flat, reduce, spare, code, watch, play } of cases) {
    const view = `flat=${flat} reduced=${reduce}`
    if (judged.has(view)) continue
    let held = false,
      flushed = false
    const [blue, yellow] = await Promise.all(
      [watch, play].map(async (value, i) => {
        const p = await browser.newPage({
          viewport: { width: 360, height: 760 },
          hasTouch: true,
          isMobile: engine !== 'firefox',
          // Full 3D drawn without a graphics chip shows too few frames at a phone's density.
          deviceScaleFactor: i > 0 ? 1 : flat || reduce ? 2.75 : 1.5,
          reducedMotion: i === 0 && reduce ? 'reduce' : 'no-preference',
        })
        p.setDefaultTimeout(25000)
        p.on('pageerror', (e) => errors.push(e.message))
        await p.context().addCookies([{ url, name: 'orbit', value, httpOnly: true }])
        await p.addInitScript(
          ({ flat, low }) => {
            // Use the OS default, including on the first visit with no saved motion preference.
            localStorage.settings = JSON.stringify({ flat, auto: false, low, top: true })
            if (!flat) {
              const check = () => {
                const board = document.querySelector('.playing .board')
                const canvas = board?.querySelector('canvas[data-painted]')
                if (canvas && getComputedStyle(canvas).visibility === 'visible') return
                if (board && !board.querySelector('.flat')) Reflect.set(window, 'blankBoard', true)
                requestAnimationFrame(check)
              }
              requestAnimationFrame(check)
            }
            const original = HTMLCanvasElement.prototype.getContext
            Object.defineProperty(HTMLCanvasElement.prototype, 'getContext', {
              value: function (type: string, params: object) {
                return Reflect.apply(original, this, [
                  type,
                  type === 'webgl2' ? { ...params, preserveDrawingBuffer: true } : params,
                ])
              },
            })
          },
          { flat: flat || i === 1, low: reduce },
        )
        // Simulate congestion on the return path. Deliver Blue's roll and move
        // together, with a duplicate state between them.
        if (i === 1)
          await p.routeWebSocket('**/socket.io/**', (route) => {
            const server = route.connectToServer()
            let rollPacket = ''
            server.onMessage((data) => {
              const last =
                typeof data === 'string' && data.startsWith('42["state",')
                  ? JSON.parse(data.slice(2))[1].state.game?.last
                  : undefined
              if (last?.by === 3 && last.kind === 'roll') {
                held = true
                rollPacket = String(data)
                return
              }
              if (rollPacket && last?.by === 3 && last.kind === 'move') {
                route.send(rollPacket)
                route.send(rollPacket)
                rollPacket = ''
                flushed = true
              }
              route.send(data)
            })
          })
        await p.goto(url + '/r/' + code)
        await p.waitForSelector(flat || i === 1 ? '.board .flat' : '.die canvas[data-painted]')
        return p
      }),
    )
    await yellow.waitForSelector('.choices button')
    await blue.waitForSelector('.turn.c1')
    if (!flat) {
      await blue.waitForSelector('.board canvas[data-painted]')
      assert(
        !(await blue.evaluate(() => Reflect.get(window, 'blankBoard'))),
        'blank board during GPU startup',
      )
    }
    await blue.waitForTimeout(flat ? 150 : 2400)
    assert.equal(await blue.locator('.playing.reduce').count(), Number(reduce))
    await blue.evaluate((flat) => {
      const ys: number[] = []
      const at: number[] = []
      Reflect.set(window, 'ys', ys)
      Reflect.set(window, 'at', at)
      const returnPath = new Set<string>()
      Reflect.set(window, 'returnPath', returnPath)
      const src = document.querySelector<HTMLCanvasElement>('.board canvas')
      const ctx = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!
      const measure = () => {
        if (flat) {
          const el = document.querySelector('.board [data-piece="1-0"]')?.lastElementChild
          const y = Number(el?.getAttribute('transform')?.match(/translate\([^ ]+ ([^)]*)/)?.[1])
          if (Number.isFinite(y)) ys.push(y)
          const victim = document.querySelector('.board [data-piece="3-0"]')?.lastElementChild
          const pos = victim?.getAttribute('transform')
          if (pos) returnPath.add(pos)
        } else if (src) {
          // Sample the yellow pawn between the start and the bend. Exclude the gold home lane and center.
          const w = src.width,
            unit = w / 16.2,
            x = w / 2 + unit
          ctx.drawImage(src, x - 0.35 * unit, w / 2 - 5.65 * unit, 0.7 * unit, 3.8 * unit, 0, 0, 12, 76)
          const pix = ctx.getImageData(0, 0, 12, 76).data
          let sum = 0,
            n = 0
          for (let k = 0; k < pix.length; k += 4)
            if (pix[k] > 165 && pix[k + 1] > 72 && pix[k + 2] < 70) {
              n++
              sum += Math.floor(k / 48)
            }
          if (n > 5) ys.push(1.35 + sum / n / 20)
        }
        if (ys.length > at.length) at.push(performance.now())
        if (ys.length < 400 && !Reflect.get(window, 'stopMeasuring')) requestAnimationFrame(measure)
      }
      measure()
    }, flat)
    await yellow.locator('.choices button').first().tap()
    await blue.waitForSelector('.rollNow')
    await blue.waitForTimeout(180)
    const { ys, at } = await blue.evaluate(() => {
      Reflect.set(window, 'stopMeasuring', true)
      return { ys: Reflect.get(window, 'ys') as number[], at: Reflect.get(window, 'at') as number[] }
    })
    if (flat) {
      const path = await blue.evaluate(() => Array.from(Reflect.get(window, 'returnPath') as Set<string>))
      assert(path.length > 8, 'opponent capture should visibly travel back to the yard')
      assert.match(path[0], /^translate\(8 5\)/)
      assert.match(path.at(-1)!, /^translate\(1.25 12.75\)/)
      console.log('Capture return', path.length, 'poses')
    }
    const mids = new Set(
      ys.filter((y) => y > ys[0] + 0.15 && y < ys.at(-1)! - 0.15).map((y) => Math.round(y * 10)),
    )
    console.log(
      flat ? 'SVG' : 'WebGL',
      reduce ? 'reduced' : 'full',
      'observer',
      ys.length,
      'samples',
      Array.from(new Set(ys.map((y) => y.toFixed(2))))
        .slice(0, 40)
        .join(','),
    )
    // The pawn may never be further along than time allows, so a jump to the end shows at
    // any frame rate. What is seen now was drawn after the last look, and what was seen
    // then after the one before, so the time runs over two looks. Three places in between
    // are only asked of a machine that drew enough pictures to show them.
    const began = ys.findIndex((y) => y > ys[0] + 0.15),
      landed = ys.findIndex((y) => y >= ys.at(-1)! - 0.15),
      drawn = landed - began
    const steps = ys.slice(1).map((y, i) => ({ far: y - ys[i], ms: at[i + 1] - (at[i - 1] ?? at[i]) }))
    const leap = Math.max(...steps.map((s) => s.far - s.ms / stepMs))
    const { ms: wait } = steps.reduce((a, b) => (b.far > a.far ? b : a))
    console.log('On the way', { drawn, places: mids.size, ahead: +leap.toFixed(2), wait: Math.round(wait) })
    const short = ys.at(-1)! - ys[0] < 1.7
    if (leap > 0.6 || short || mids.size < Math.max(1, Math.min(3, Math.floor(drawn / 2)))) {
      if (spare && leap <= 0.6 && !short && wait > stepMs) {
        console.log('The pictures came too slowly to judge. Trying again with another match.')
        await blue.close()
        await yellow.close()
        continue
      }
      errors.push('pawn skipped intermediate positions ' + view)
    }
    judged.add(view)
    await yellow.evaluate(() => {
      const frames = { roll: 0, slide: 0, firstMove: 0, firstRoll: 0 }
      Reflect.set(window, 'motionSamples', frames)
      const die = document.querySelector('.die svg')!
      const token = document.querySelector('[data-piece="3-0"]')!.lastElementChild!
      const observe = (el: Element, key: 'roll' | 'slide') =>
        new MutationObserver(() => {
          const field = key === 'roll' ? 'firstRoll' : 'firstMove'
          frames[field] ||= performance.now()
          frames[key]++
        }).observe(el, { attributes: true, attributeFilter: key === 'roll' ? ['style'] : ['transform'] })
      observe(die, 'roll')
      observe(token, 'slide')
    })
    await blue.evaluate(() => {
      const turn = document.querySelector('.turn')!
      new MutationObserver(() => {
        if (turn.classList.contains('c1')) Reflect.set(window, 'wrongTurn', true)
      }).observe(turn, { attributes: true, attributeFilter: ['class'] })
    })
    await blue.locator('.rollNow').tap()
    await blue.waitForSelector('.choices button')
    await blue.locator('.choices button').first().tap()
    await yellow.waitForSelector('.turn.c3')
    await blue.waitForSelector('.rollNow')
    assert(held && flushed)
    await yellow.waitForFunction(() => Reflect.get(window, 'motionSamples').slide > 5)
    await yellow.waitForTimeout(moveMs(-1, 0, false))
    const frames = await yellow.evaluate(() => Reflect.get(window, 'motionSamples'))
    console.log('Remote roll and release under congestion', frames)
    assert(frames.roll > 5 && frames.slide > 5)
    assert(frames.firstMove - frames.firstRoll > tumbleMs - 180)
    assert(
      !(await blue.evaluate(() => Reflect.get(window, 'wrongTurn'))),
      'the previous actor reappeared during a bonus turn',
    )

    await blue.close()
    await yellow.close()
  }
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
  await app.close()
  rmSync(dir, { recursive: true, force: true })
}
