import { useEffect, useRef } from 'react'

// Foil in the winner's color and gold falls once behind the result, then the
// canvas is removed. The board itself is already at rest by then.
const life = 3400
export function Victory({ colors }: { colors: string[] }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const el = canvas.current,
      c = el?.getContext('2d')
    if (!el || !c) return
    const scale = Math.min(2, devicePixelRatio || 1)
    const w = el.clientWidth,
      h = el.clientHeight
    el.width = w * scale
    el.height = h * scale
    c.scale(scale, scale)
    const tones = [...colors, '#ffd45e', '#fff3c9', '#ffb938']
    const size = Math.max(6, Math.min(13, Math.min(w, h) / 46))
    const foil = Array.from({ length: w * h > 500_000 ? 130 : 84 }, (_, i) => {
      const side = i % 2 ? 1 : -1
      const power = 0.55 + Math.random() * 0.75
      return {
        // Two bursts from the lower corners, meeting above the panel.
        x: side < 0 ? -10 : w + 10,
        y: h * (0.62 + Math.random() * 0.2),
        dx: -side * w * (0.28 + Math.random() * 0.62) * power,
        dy: -h * (0.95 + Math.random() * 0.75) * power,
        delay: Math.random() * 240 + (i % 3) * 90,
        turn: Math.random() * 7,
        spin: 3 + Math.random() * 7,
        size: size * (0.65 + Math.random() * 0.6),
        ribbon: i % 5 === 0,
        tone: tones[i % tones.length],
      }
    })
    let frame = 0
    const start = performance.now()
    function draw(now: number) {
      if (!c) return
      const age = now - start
      c.clearRect(0, 0, w, h)
      for (const f of foil) {
        const t = (age - f.delay) / 1000
        if (t < 0) continue
        // Air slows the burst quickly. After that the light foil only sinks.
        const drag = (1 - Math.exp(-2.6 * t)) / 2.6
        const x = f.x + f.dx * drag + Math.sin(t * 2.6 + f.turn) * 14
        const y = f.y + f.dy * drag + h * 0.17 * t * t * Math.min(1, t)
        if (y > h + 20) continue
        const flip = Math.cos(f.turn + f.spin * t)
        c.save()
        c.globalAlpha = Math.min(1, Math.max(0, (life - age) / 700))
        c.translate(x, y)
        c.rotate(f.turn + 0.7 * t)
        c.scale(1, Math.max(0.12, Math.abs(flip)))
        c.fillStyle = f.tone
        const height = f.size * (f.ribbon ? 2.4 : 1.15)
        c.fillRect(-f.size / 2, -height / 2, f.size, height)
        // Each flake catches the light once per turn.
        if (flip > 0.72) {
          c.globalAlpha *= (flip - 0.72) * 2.6
          c.fillStyle = '#fff'
          c.fillRect(-f.size / 2, -height / 2, f.size, height)
        }
        c.restore()
      }
      if (age < life && !document.hidden) frame = requestAnimationFrame(draw)
      else c.clearRect(0, 0, w, h)
    }
    frame = requestAnimationFrame(draw)
    return () => cancelAnimationFrame(frame)
  }, [])
  return <canvas ref={canvas} className="victory" aria-hidden="true" />
}
