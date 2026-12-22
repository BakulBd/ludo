// Takes the picture of the board that the home page shows until the live board is ready.
// It is the real board at the first moment of the showcase, so nothing moves when the live
// one takes over. Run it again after a change to the board: npm run build && node scripts/cover.ts
import { once } from 'node:events'
import { mkdirSync, writeFileSync } from 'node:fs'
import { chromium } from 'playwright'
import { service } from '../server/service.ts'

const app = service(':memory:', 'http://127.0.0.1', 900000)
app.http.listen(0, '127.0.0.1')
await once(app.http, 'listening')
const { port } = app.http.address() as { port: number }
const browser = await chromium.launch({
  executablePath: process.env.CHROME || '/usr/bin/google-chrome',
  args: ['--no-sandbox', '--enable-gpu', '--use-angle=gl-egl', '--ignore-gpu-blocklist'],
})
const side = 1280
const page = await browser.newPage({ viewport: { width: side, height: side }, deviceScaleFactor: 2 })
await page.addInitScript(() => {
  localStorage.settings = JSON.stringify({ reduce: true, mute: true, graphics: 'ultra' })
})
await page.goto('http://127.0.0.1:' + port + '/?diagnostics=1')
await page.addStyleTag({
  content: `html, body { background: transparent !important }
    body *:not(:has(.hero)):not(.hero):not(.hero *) { display: none !important }
    .hero { position: fixed !important; inset: 0 !important; width: ${side}px !important; max-width: none !important;
      height: ${side}px !important; margin: 0 !important; filter: none !important }
    .hero .coverPicture { display: none !important }`,
})
await page.locator('.hero canvas[data-painted]').waitFor()
// The lights and reflections are refined for a moment after the first frame.
await page.waitForTimeout(4000)
const shot = await page.screenshot({ omitBackground: true })
const folder = new URL('../web/src/cover/', import.meta.url)
mkdirSync(folder, { recursive: true })
const maker = await browser.newPage()
for (const width of [32, 640, 1280]) {
  const data = await maker.evaluate(
    async ([png, width]) => {
      const picture = await createImageBitmap(await (await fetch('data:image/png;base64,' + png)).blob(), {
        resizeWidth: width,
        resizeHeight: width,
        resizeQuality: 'high',
      })
      const canvas = document.createElement('canvas')
      canvas.width = canvas.height = width
      canvas.getContext('2d')!.drawImage(picture, 0, 0)
      return canvas.toDataURL('image/webp', width > 1000 ? 0.74 : 0.7).split(',')[1]
    },
    [shot.toString('base64'), width] as const,
  )
  const bytes = Buffer.from(data, 'base64')
  writeFileSync(new URL('board-' + width + '.webp', folder), bytes)
  console.log('board-' + width + '.webp', Math.round(bytes.length / 1024) + ' KB')
}
await browser.close()
process.exit()
