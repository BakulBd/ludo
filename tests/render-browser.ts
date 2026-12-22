import { strict as assert } from 'node:assert'
import { chromium } from 'playwright'
import { defaults, roll } from '../shared/game.ts'
import { travelMs } from '../shared/timing.ts'
import { service } from '../server/service.ts'
import { localKey, localStart } from '../web/src/local.ts'

const url = 'http://127.0.0.1:17982'
const server = service(':memory:', url)
const browser = await chromium.launch({
  executablePath: process.env.CHROME || '/usr/bin/google-chrome',
  args: ['--enable-unsafe-swiftshader', '--no-sandbox'],
})
server.http.listen(17982, '127.0.0.1')
const errors: string[] = []
try {
  const p = await browser.newPage({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    deviceScaleFactor: 2,
  })
  p.on('pageerror', (e) => errors.push(e.message))
  p.on('console', (m) => {
    if (m.type() === 'error' && /WebGL|shader|THREE\./i.test(m.text())) errors.push(m.text())
  })
  p.setDefaultTimeout(20000)
  const r = localStart(
    ['Red', 'Amber', 'Jade', 'Blue'].map((name, avatar) => ({ name, avatar })),
    'classic',
    defaults,
  )
  const g = r.game!,
    at = Date.now()
  r.me = g.turn = 0
  g.ready = at - 2500
  g.pawns = [
    [0, 23, -1, -1],
    [29, -1, 7, -1],
    [30, -1, -1, -1],
    [-1, 2, 10, -1],
  ]
  roll(g, 0, 4, g.ready)
  await p.addInitScript(
    ({ r, key, at }) => {
      localStorage.settings = JSON.stringify({
        flat: false,
        reduce: false,
        mute: true,
        auto: false,
        preview: false,
      })
      localStorage[key] = JSON.stringify(r)
      Reflect.set(window, 'clockMs', at)
      Date.now = () => Reflect.get(window, 'clockMs')
      // Count only the game canvas. A clear of the screen starts a new frame. A
      // draw into any other target means that the still table was lit again.
      const meter = { calls: 0, vertices: 0, bakes: 0, frames: 0 }
      let target: unknown = null
      Reflect.set(window, 'meter', meter)
      const proto = WebGL2RenderingContext.prototype
      for (const name of [
        'drawElements',
        'drawArrays',
        'drawElementsInstanced',
        'drawArraysInstanced',
        'clear',
        'bindFramebuffer',
      ] as const) {
        const original = proto[name]
        Reflect.set(proto, name, function (this: WebGL2RenderingContext, ...args: never[]) {
          if (this.canvas instanceof HTMLCanvasElement && this.canvas.closest('.match .board')) {
            if (name === 'bindFramebuffer') target = args[1]
            else if (target) meter.bakes++
            else if (name === 'clear') {
              meter.calls = meter.vertices = 0
              meter.frames++
            } else {
              meter.calls++
              const count = args[name.startsWith('drawElements') ? 1 : 2]
              meter.vertices += count * (name.endsWith('Instanced') ? args.at(-1)! : 1)
            }
          }
          return Reflect.apply(original, this, args)
        })
      }
    },
    { r, key: localKey, at },
  )
  await p.goto(url + '/#play')
  const board = p.locator('.board canvas[data-painted]')
  await board.waitFor()
  // The table light finishes, then never costs anything again.
  await p.locator('.board canvas[data-baked]').waitFor()
  const sample = async (ms: number) => {
    return p.evaluate(async (stamp) => {
      Reflect.set(window, 'clockMs', stamp)
      for (let i = 0; i < 4; i++) await new Promise(requestAnimationFrame)
      return { ...Reflect.get(window, 'meter') }
    }, at + ms)
  }
  async function shot(name: string) {
    if (process.env.SHOTS) await board.screenshot({ path: process.env.SHOTS + '/' + name + '.png' })
  }
  await sample(0)
  await shot('start')
  await p.locator('.choices button').first().tap()
  await p.locator('.choices button').waitFor({ state: 'detached' })
  const move = await sample(340)
  await shot('move')
  const impact = travelMs(0, 4, true)
  const kick = await sample(impact + 95)
  await shot('kick')
  const returnHome = await sample(impact + 450)
  await shot('return')
  const settled = await sample(impact + 1800)
  const idle = await sample(impact + 2000)
  await shot('settled')
  console.log({ move, kick, returnHome, settled, idle })
  // Allow some headroom for renderer differences. The former per-piece
  // renderer sent 114 draws during travel and 126 on impact.
  assert(move.calls > 0 && move.calls <= 14 && move.vertices > 0)
  assert(kick.calls > move.calls && kick.calls <= 17)
  assert(returnHome.calls > move.calls && returnHome.calls <= 17)
  assert(move.bakes >= 1)
  assert.equal(settled.bakes, move.bakes, 'do not light the table again on a capture')
  assert.equal(idle.frames, settled.frames, 'an idle board must stop rendering')
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
  await server.close()
}
