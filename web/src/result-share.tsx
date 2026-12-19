import { useState, useEffect } from 'react'
import { writeClipboard } from './invite.tsx'
import { Copy, Download, Share2 } from 'lucide-react'
import { ally, colors, marks, type Game } from '../../shared/game.ts'
import { website } from '../../shared/discord.ts'

type Label = (en: string, bn: string) => string
// An allowlist, independent of the DOM and seat/profile data.
export function resultData(g: Game) {
  const seats = g.order.filter((i) => g.winner !== null && ally(g, i, g.winner))
  return {
    seats,
    team: g.mode === 'teams',
    sprint: !!g.rules.sprint,
    captures: seats.reduce((sum, i) => sum + g.captures[i], 0),
  }
}
const theme = ['#ff626d', '#ffce5a', '#36e3b1', '#61b6ff']
async function render(data: ReturnType<typeof resultData>, l: Label) {
  const canvas = document.createElement('canvas')
  canvas.width = 1200
  canvas.height = 630
  const ctx = canvas.getContext('2d')
  if (!ctx) throw Error()
  const { seats, captures, team, sprint } = data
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
    ctx.font = '800 ' + size + 'px "Nunito Variable", "Noto Sans Bengali Variable", sans-serif'
    ctx.fillText(line, x, y, 670)
  }
  draw('ORBIT  LUDO', 72, 98, 42, '#ffc962')
  draw(
    team
      ? sprint
        ? l('2 × 2 · Sprint', '২ × ২ · দ্রুত ম্যাচ')
        : '2 × 2'
      : sprint
        ? l('Sprint', 'দ্রুত ম্যাচ')
        : l('Classic', 'ক্লাসিক'),
    72,
    235,
    39,
    '#dad3ff',
  )
  const names = seats.map((i) => l(colors[i], ['লাল', 'হলুদ', 'সবুজ', 'নীল'][i])).join(' + ')
  draw(names, 70, 335, 77)
  draw(l('Victory', 'জয়') + '   ·   ' + captures + l(' captures', 'টি কেটেছেন'), 72, 418, 42)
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
export function ResultShare({ game, l, embedded }: { game: Game; l: Label; embedded: boolean }) {
  const [card, set] = useState<{ file: File; url: string }>()
  const [status, report] = useState(''),
    [manual, show] = useState(false)
  const { seats, captures } = resultData(game)
  const title =
    seats.map((i) => l(colors[i], ['লাল', 'হলুদ', 'সবুজ', 'নীল'][i])).join(' + ') +
    l(' won', ' জিতেছে') +
    ' · ' +
    captures +
    l(' captures', 'টি কেটেছেন')
  const text = 'Orbit Ludo · ' + title + ' ' + website + '/'
  useEffect(() => {
    let live = true,
      objectUrl = ''
    void render(resultData(game), l)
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
    if (await writeClipboard(text)) report(l('Copied', 'কপি হয়েছে'))
    else show(true)
  }
  return (
    <div className="resultPreview">
      <h2>{l('Share your result', 'ফল শেয়ার করুন')}</h2>
      {card && <img src={card.url} alt={title} width={1200} height={630} />}
      <p>
        {l(
          'Only colors, captures and the public game link are shared.',
          'শুধু রং, কাটার সংখ্যা ও গেমের সাধারণ লিংক শেয়ার হবে।',
        )}
      </p>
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
            {l('Share card', 'কার্ড শেয়ার করুন')}
          </button>
        ) : (
          <a className="gold" download={card.file.name} href={card.url}>
            <Download size={18} />
            {l('Save card', 'কার্ড সেভ করুন')}
          </a>
        ))}
      <button className={embedded ? 'gold' : 'back'} onClick={copyResult}>
        <Copy size={17} />
        {l('Copy result & link', 'ফল ও লিংক কপি')}
      </button>
      {manual && (
        <textarea
          rows={3}
          readOnly
          aria-label={l('Copy result manually', 'ফল কপি করুন')}
          onFocus={(e) => e.target.select()}
          value={text}
        />
      )}
      {status && <small role="status">{status}</small>}
    </div>
  )
}
