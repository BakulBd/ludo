import { memo, useEffect, useRef } from 'react'
let planetArt: HTMLCanvasElement | undefined
// Fixed-seed procedural starlight and a marbled gas giant, rasterized only on resize.
function paint(el: HTMLCanvasElement) {
  const w = innerWidth,
    h = innerHeight,
    d = Math.min(devicePixelRatio, 2, Math.sqrt(10000000 / (w * h)))
  el.width = w * d
  el.height = h * d
  const c = el.getContext('2d')!
  c.scale(d, d)
  let seed = 115
  const rng = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296
  const noise = Float32Array.from({ length: 65536 }, rng)
  function n(x: number, y: number) {
    const i = Math.floor(x),
      j = Math.floor(y),
      u = x - i,
      v = y - j
    const at = (a: number, b: number) => noise[(a & 255) + 256 * (b & 255)]
    return (
      (at(i, j) * (1 - u) + at(i + 1, j) * u) * (1 - v) + (at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u) * v
    )
  }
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
  const mist = document.createElement('canvas')
  mist.width = 480
  mist.height = Math.min(860, Math.floor((h / w) * 480))
  const m = mist.getContext('2d')!,
    img = m.createImageData(mist.width, mist.height)
  for (let x = 0; x < mist.width; x++)
    for (let y = 0; y < mist.height; y++) {
      const t = y / mist.height + x / 560 - 1.08
      const f =
        n(x * 0.012, y * 0.014) * 0.47 +
        n(x * 0.026, y * 0.026) * 0.3 +
        n(x * 0.082, y * 0.082) * 0.13 +
        n(x * 0.33, y * 0.33) * 0.1
      img.data.set([122, 88, 204, Math.max(0, (f - 0.32) * 158) * Math.exp(-16 * t * t)], (y * 480 + x) * 4)
    }
  m.putImageData(img, 0, 0)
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
  // Its texture never changes with the viewport or the number of stars.
  const size = 2 * Math.ceil(Math.max(220, Math.min(540, r * d)))
  if (!planetArt || planetArt.width < size) {
    seed = 515
    const planet = document.createElement('canvas')
    planet.width = planet.height = size
    const pc = planet.getContext('2d')!,
      data = pc.createImageData(size, size)
    for (let i = 0; i < size; i++)
      for (let j = 0; j < size; j++) {
        const a = (2 * i) / size - 1,
          b = (2 * j) / size - 1,
          s = 1 - a * a - b * b
        if (s <= 0) continue
        const z = Math.sqrt(s),
          k = (a * 0.4 + b * 0.91 + z * 0.22) * 20
        const f = n(a * 9, k * 2) + n(a * 3, k) * 2 + n(a * 20, k * 6) * 0.43
        const band = n(a * 3, k + f * 0.88) + n(a * 8, k * 4 + f * 2) * 0.4 + rng() * 0.11
        const lit = Math.max(0, -a * 0.69 - b * 0.66 + z * 0.2)
        const rim = (1 - z) ** 3
        const v = lit * (0.7 + band * 0.29) + rim * (0.25 + lit * 0.6)
        data.data.set(
          [26 + 152 * v + rim * 37, 21 + 133 * v + rim * 48, 65 + 181 * v + rim * 48, 255],
          (j * size + i) * 4,
        )
      }
    pc.putImageData(data, 0, 0)
    planetArt = planet
  }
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
    let id = 0
    const resize = () => {
      clearTimeout(id)
      id = window.setTimeout(() => paint(el.current!), 130)
    }
    paint(el.current!)
    addEventListener('resize', resize)
    return () => {
      removeEventListener('resize', resize)
      clearTimeout(id)
    }
  }, [])
  return <canvas aria-hidden ref={el} className="sky" />
})
