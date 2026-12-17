import { memo, useEffect, useRef } from 'react'

type Pixels = ReturnType<typeof import('./sky-fallback.ts').pixels>
type Viewport = { w: number; h: number; d: number; size: number; height: number }
function texture(bytes: Uint8ClampedArray<ArrayBuffer>, width: number) {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = bytes.length / (4 * width)
  canvas.getContext('2d')!.putImageData(new ImageData(bytes, width), 0, 0)
  return canvas
}
function paint(
  el: HTMLCanvasElement,
  { w, h, d }: Viewport,
  mist: HTMLCanvasElement,
  planetArt: HTMLCanvasElement,
) {
  el.width = w * d
  el.height = h * d
  const c = el.getContext('2d')!
  c.scale(d, d)
  let seed = 3182493811 // RNG state after generating the 256 × 256 noise field
  const rng = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296
  function glow(x: number, y: number, r: number, colors: string[]) {
    const g = c.createRadialGradient(x, y, 0, x, y, r)
    colors.forEach((s, i) => g.addColorStop(i / (colors.length - 1), s))
    c.fillStyle = g
    c.fillRect(x - r, y - r, 2 * r, 2 * r)
  }
  c.fillStyle = '#07091f'
  c.fillRect(0, 0, w, h)
  glow(w * 0.67, h * 0.48, w * 0.65 + h * 0.17, ['#323372', '#201d4d', '#10123277', '#10143600'])
  glow(0, h * 0.98, h * 0.58, ['#3b235b99', '#110b2a00'])
  c.drawImage(mist, 0, 0, w, h)
  for (let i = 0; i < (w * h) / 1140; i++) {
    const x = rng() * w,
      y = rng() * h,
      s = rng() ** 5 * 1.08 + 0.27
    c.globalAlpha = 0.2 + rng() * 0.74
    c.fillStyle = i % 4 ? '#e2e1ff' : '#ffdd98'
    c.beginPath()
    c.arc(x, y, s, 0, Math.PI * 2)
    c.fill()
    if (i % 52 === 0) {
      glow(x, y, 10, ['#ffdb8e50', '#ffd78400'])
      c.fillStyle = '#fff0c7'
      c.beginPath()
      for (let j = 0; j < 8; j++) {
        const a = (j * Math.PI) / 4,
          b = j % 2 ? 1 : j % 4 === 0 ? 4 : 6
        c.lineTo(x + b * Math.cos(a), y + b * Math.sin(a))
      }
      c.fill()
    }
  }
  c.globalAlpha = 1
  function arc(x: number, y: number, rx: number, ry: number, a: number, t: number) {
    c.strokeStyle = '#f6cc9060'
    c.lineWidth = 0.78
    c.beginPath()
    c.ellipse(x, y, rx, ry, a, 0, 7)
    c.stroke()
    const px = x + rx * Math.cos(t) * Math.cos(a) - ry * Math.sin(t) * Math.sin(a),
      py = y + rx * Math.cos(t) * Math.sin(a) + ry * Math.sin(t) * Math.cos(a)
    glow(px, py, 16, ['#ffbd7a80', '#ffbd7a00'])
    glow(px, py, 3.6, ['#fffde9', '#fbb979'])
  }
  arc(w * 0.57, h * 0.49, w * 0.66, h * 0.31, -0.37, 1.13)
  arc(w * 0.49, h * 0.47, w * 0.61, h * 0.49, -0.28, 2.06)
  const portrait = w < h
  const r = Math.max(60, Math.min(w * 0.112, h * 0.19)),
    x = portrait ? w * 0.97 : w * 0.885,
    y = portrait ? h * 0.245 : h * 0.22
  glow(x, y, r * 1.72, ['#9b81ecaa', '#8969ed55', '#7861de00'])
  c.imageSmoothingQuality = 'high'
  c.drawImage(planetArt, x - r, y - r, 2 * r, 2 * r)
  c.strokeStyle = '#ffdfb977'
  c.lineWidth = 0.9
  c.beginPath()
  c.ellipse(x, y, r * 1.56, r * 0.34, -0.38, -0.8, Math.PI + 0.8)
  c.stroke()
}
export const Sky = memo(function Sky() {
  const el = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    let id = 0,
      job = 0
    let worker: Worker | undefined
    let mist: HTMLCanvasElement | undefined, planet: HTMLCanvasElement | undefined
    const update = () => {
      const w = Math.max(1, innerWidth),
        h = Math.max(1, innerHeight)
      const d = Math.min(devicePixelRatio, 2, Math.sqrt(10000000 / (w * h)))
      const radius = Math.max(60, Math.min(w * 0.112, h * 0.19))
      const size = 2 * Math.ceil(Math.max(220, Math.min(540, radius * d)))
      const height = Math.max(1, Math.min(860, Math.floor((h / w) * 480)))
      const view = { w, h, d, height, size }
      const index = ++job
      const request = {
        height: mist?.height === height ? 0 : height,
        size: planet && planet.width >= size ? 0 : size,
      }
      const draw = (pixels?: Pixels) => {
        if (!el.current || index !== job) return
        if (pixels?.cloud.length) mist = texture(pixels.cloud, 480)
        if (pixels?.planet.length) planet = texture(pixels.planet, size)
        if (mist && planet) paint(el.current, view, mist, planet)
      }
      if (!request.size && !request.height) return draw()
      if (worker) {
        worker.onmessage = ({ data }) => {
          if (data.index !== index) return
          if (data.unavailable) {
            worker?.terminate()
            worker = undefined
            update()
          } else draw(data)
        }
        worker.postMessage({ ...request, index })
      } else {
        void import('./sky-fallback.ts').then(({ pixels }) => {
          if (index === job) draw(pixels(request.height, request.size))
        })
      }
    }
    try {
      worker = new Worker(new URL('./sky-worker.ts', import.meta.url), { type: 'module' })
      worker.onerror = (event) => {
        event.preventDefault()
        worker?.terminate()
        worker = undefined
        update()
      }
    } catch {
      /* Restricted browser. Use the same textures on the main thread. */
    }
    const resize = () => {
      clearTimeout(id)
      id = window.setTimeout(update, 130)
    }
    update()
    addEventListener('resize', resize)
    return () => {
      job++
      worker?.terminate()
      removeEventListener('resize', resize)
      clearTimeout(id)
    }
  }, [])
  return <canvas aria-hidden ref={el} className="sky" />
})
