import { useState, useEffect } from 'react'
import { writeClipboard } from './invite.tsx'
import { Check, Copy, Download, Share2 } from 'lucide-react'
import { ally, colors, marks, type Game } from '../../shared/game.ts'
import { topCapturer } from './results.tsx'
import { website } from '../../shared/discord.ts'

// An allowlist, independent of the DOM and seat/profile data.
export function resultData(g: Game) {
  const seats = g.order.filter((i) => g.winner !== null && ally(g, i, g.winner))
  const lead = topCapturer(g)
  return {
    seats,
    lead: seats.includes(lead),
    team: g.mode === 'teams',
    sprint: !!g.rules.sprint,
    captures: seats.reduce((sum, i) => sum + g.captures[i], 0),
  }
}
const theme = ['#ff626d', '#ffce5a', '#36e3b1', '#61b6ff']
async function render(data: ReturnType<typeof resultData>) {
  const canvas = document.createElement('canvas')
  canvas.width = 1200
  canvas.height = 630
  const ctx = canvas.getContext('2d')
  if (!ctx) throw Error()
  const { seats, captures, team, sprint, lead } = data
  const edge = theme[seats[0]]
  const wash = ctx.createRadialGradient(962, 296, 20, 962, 296, 890)
  wash.addColorStop(0, edge + 'a1')
  wash.addColorStop(0.56, '#312650')
  wash.addColorStop(1, '#110f28')
  ctx.fillStyle = '#0f0d25'
  ctx.fillRect(0, 0, 1200, 630)
  ctx.fillStyle = wash
  ctx.fillRect(0, 0, 1200, 630)
  ctx.strokeStyle = '#ffffff50'
  ctx.lineWidth = 2
  for (let i = 0; i < 4; i++) {
    ctx.beginPath()
    ctx.ellipse(949, 303, 205 + i * 83, 162 + i * 54, -0.6, 0, Math.PI * 2)
    ctx.stroke()
  }
  const draw = (line: string, x: number, y: number, size: number, fill = '#fff') => {
    ctx.fillStyle = fill
    ctx.font = '800 ' + size + 'px "Nunito Variable", sans-serif'
    ctx.fillText(line, x, y, 670)
  }
  draw('ORBIT  LUDO', 72, 98, 42, '#ffc962')
  draw(team ? (sprint ? '2 × 2 · Sprint' : '2 × 2') : sprint ? 'Sprint' : 'Classic', 72, 235, 39, '#dad3ff')
  const names = seats.map((i) => colors[i]).join(' + ')
  draw(names, 70, 335, 77)
  const line = captures + (captures === 1 ? ' capture' : ' captures')
  // The same gold plate as on the board and the results.
  const word = team ? 'Winners' : '1st'
  ctx.font = '900 44px "Nunito Variable", sans-serif'
  const plate = ctx.measureText(word).width + 56
  const metal = ctx.createLinearGradient(0, 376, 0, 444)
  metal.addColorStop(0, '#fffbdc')
  metal.addColorStop(0.4, '#ffd55f')
  metal.addColorStop(0.55, '#e09a28')
  metal.addColorStop(0.9, '#ffd55f')
  ctx.beginPath()
  ctx.roundRect(72, 376, plate, 68, 22)
  ctx.fillStyle = metal
  ctx.fill()
  ctx.strokeStyle = '#8a5410'
  ctx.lineWidth = 3
  ctx.stroke()
  draw(word, 100, 426, 44, '#3d2204')
  draw((lead ? 'Most captures · ' : '') + line, 72 + plate + 26, 424, 38)
  draw('ludo.cloudclone.io', 72, 556, 34, '#e9e6ff')
  ctx.textAlign = 'center'
  seats.forEach((seat, i) => {
    const x = 930 + (i - (seats.length - 1) / 2) * 163,
      y = 300 + (i - (seats.length - 1) / 2) * 80
    const ball = ctx.createRadialGradient(x - 38, y - 51, 5, x, y, 107)
    ball.addColorStop(0, '#fff')
    ball.addColorStop(0.27, theme[seat])
    ball.addColorStop(0.68, theme[seat])
    ball.addColorStop(1, '#17152e')
    ctx.fillStyle = ball
    ctx.beginPath()
    ctx.arc(x, y, 105, 0, Math.PI * 2)
    ctx.fill()
    ctx.strokeStyle = '#ffd27a'
    ctx.lineWidth = 5
    ctx.stroke()
    draw(marks[seat], x, y + 26, 70, '#1a1831')
  })
  return new Promise<File>((resolve, reject) =>
    canvas.toBlob((blob) =>
      blob ? resolve(new File([blob], 'orbit-ludo.png', { type: 'image/png' })) : reject(),
    ),
  )
}
export function ResultShare({ game, embedded }: { game: Game; embedded: boolean }) {
  const [card, set] = useState<{ file: File; url: string }>()
  const [status, report] = useState(''),
    [manual, show] = useState(false)
  const { seats, captures } = resultData(game)
  const title =
    seats.map((i) => colors[i]).join(' + ') +
    ' won' +
    ' · ' +
    captures +
    (captures === 1 ? ' capture' : ' captures')
  const text = 'Orbit Ludo · ' + title + ' ' + website + '/'
  useEffect(() => {
    let live = true,
      objectUrl = ''
    void render(resultData(game))
      .then((file) => {
        if (!live) return
        objectUrl = URL.createObjectURL(file)
        set({ file, url: objectUrl })
      })
      .catch(() => {
        if (live) show(true)
      })
    return () => {
      live = false
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [game.id])
  const data = { files: card ? [card.file] : [], title: 'Orbit Ludo', text }
  const native = !!card && !embedded && !!navigator.canShare?.(data)
  const copyResult = async () => {
    if (await writeClipboard(text)) report('Copied')
    else show(true)
  }
  return (
    <div className="resultPreview">
      <h2>Share your result</h2>
      {card && <img src={card.url} alt={title} width={1200} height={630} />}
      <p>Only colors, captures and the public game link are shared.</p>
      {manual && (
        <textarea
          rows={3}
          readOnly
          aria-label="Copy result manually"
          onFocus={(e) => e.target.select()}
          value={text}
        />
      )}
      <div className="foot">
        {card &&
          !embedded &&
          (native ? (
            <button
              className="gold"
              onClick={async () => {
                try {
                  await navigator.share(data)
                } catch (e) {
                  if ((e as Error).name !== 'AbortError') show(true)
                }
              }}
            >
              <Share2 size={18} />
              Share card
            </button>
          ) : (
            <a className="gold" download={card.file.name} href={card.url}>
              <Download size={18} />
              Save card
            </a>
          ))}
        <button className={embedded ? 'gold' : 'back'} onClick={copyResult}>
          {status ? <Check size={17} /> : <Copy size={17} />}
          {status || 'Copy text'}
        </button>
      </div>
      <span className="srOnly" role="status">
        {status}
      </span>
    </div>
  )
}
