import { useEffect, useRef, useState } from 'react'
import { colors, type Game } from '../../shared/game.ts'
import { travelMs, tumbleMs } from '../../shared/timing.ts'
import './fx.css'

// Big moments get a short banner timed to land with the animation on the board.
type Burst = {
  key: number
  tone: 'capture' | 'home' | 'six' | 'lost' | 'turn' | 'rank'
  title: string
  sub?: string
}
const bnColors = ['লাল', 'হলুদ', 'সবুজ', 'নীল']
export function settle(g: Game) {
  const last = g.last
  if (!last || last.kind !== 'move') return 0
  return travelMs(last.from!, last.to!, !!last.victims?.length)
}
export function Fx({
  game: g,
  name,
  you,
  bn,
  reduce,
  offset = 0,
}: {
  game: Game
  name: (i: number) => string
  // The seat this screen plays, or -1 when several people share the device.
  you: number
  bn: boolean
  reduce: boolean
  offset?: number
}) {
  const clock = () => Date.now() + offset
  const l = (en: string, b: string) => (bn ? b : en)
  const [burst, setBurst] = useState<Burst>()
  const streak = useRef({ by: -1, n: 0, turn: '' })
  const seen = useRef(g.last?.at ?? 0)
  const lastTurn = useRef(g.id + g.turn)
  useEffect(() => {
    const last = g.last
    if (!last || last.at === seen.current) return
    seen.current = last.at
    // Ignore stale history when a tab wakes up or a player reconnects.
    if (document.hidden || clock() - last.at > 600) return
    const color = (c: number) => (bn ? bnColors[c] : colors[c])
    let next: Omit<Burst, 'key'> | undefined
    if (last.kind === 'move') {
      const chain = streak.current
      const turnKey = g.id + ':' + last.by
      if (last.victims?.length) {
        chain.n = chain.by === last.by && chain.turn === turnKey ? chain.n + 1 : 1
        chain.by = last.by
        chain.turn = turnKey
        const many = last.victims.length > 1
        next = {
          tone: 'capture',
          title:
            chain.n >= 3
              ? l('Rampage!', 'তাণ্ডব!')
              : chain.n === 2
                ? l('Double cut!', 'ডাবল কাটা!')
                : many
                  ? l('Stack smashed!', 'জোড়া কাটা!')
                  : l('Cut!', 'কাটা!'),
          sub:
            name(last.by) +
            ' → ' +
            [...new Set(last.victims.map(([d]) => d))].map((d) => name(d) || color(d)).join(', ') +
            (last.bonus ? l(' · Roll again', ' · আবার চাল') : ''),
        }
      } else if (last.to === 56) {
        next = {
          tone: 'home',
          title: l('Home!', 'ঘরে!'),
          sub: name(last.by) + (last.bonus ? l(' · Roll again', ' · আবার চাল') : ''),
        }
      } else {
        if (chain.by !== last.by || !last.bonus) chain.n = 0
      }
      if (g.phase === 'finished' || g.ranks.includes(last.color)) {
        const place = g.ranks.indexOf(last.color)
        if (place >= 0 && g.phase !== 'finished')
          next = {
            tone: 'rank',
            title: '#' + (place + 1) + ' ' + name(last.color),
            sub: l('All four home', 'চারটি গুটি ঘরে'),
          }
      }
    } else if (last.kind === 'third') {
      next = { tone: 'lost', title: l('Three sixes!', 'তিনটি ছক্কা!'), sub: l('Turn lost', 'পালা বাতিল') }
      streak.current.n = 0
    } else if (last.die === 6 && last.kind === 'roll') {
      next = {
        tone: 'six',
        title: g.sixes === 2 ? l('Six again!', 'আবার ছক্কা!') : l('Six!', 'ছক্কা!'),
        sub:
          g.sixes === 2 && g.rules.penalty
            ? l('One more six loses the turn', 'আরেকটি ছক্কায় পালা বাতিল')
            : undefined,
      }
    }
    if (g.turn !== last.by) streak.current.n = 0
    if (!next) return
    const wait = Math.max(0, last.at + (last.kind === 'move' ? settle(g) : tumbleMs) - clock())
    const show = window.setTimeout(() => {
      if (!document.hidden) setBurst({ ...next, key: last.at })
    }, wait)
    window.setTimeout(
      () => {
        setBurst((b) => (b?.key === last.at ? undefined : b))
      },
      wait + (next.tone === 'six' ? 900 : 1500),
    )
    // A newer event cancels a banner that has not appeared yet. One already showing still hides on time.
    return () => clearTimeout(show)
  }, [g.last?.at])
  // Shared tables already indicate the turn at the active seat.
  useEffect(() => {
    const key = g.id + g.turn
    if (key === lastTurn.current) return
    lastTurn.current = key
    if (g.phase !== 'roll' || g.turn !== you) return
    const title = l('Your turn!', 'আপনার পালা!')
    const wait = Math.max(0, g.ready - clock())
    const show = window.setTimeout(() => {
      // Never cover a capture or homecoming that is still on screen.
      setBurst((b) =>
        b && b.tone !== 'six' && b.tone !== 'turn' ? b : { key: -clock(), tone: 'turn', title },
      )
      window.setTimeout(() => setBurst((b) => (b?.tone === 'turn' ? undefined : b)), 1100)
    }, wait)
    return () => clearTimeout(show)
  }, [g.id, g.turn])
  if (!burst || (burst.key > 0 && burst.key !== g.last?.at)) return null
  return (
    <div className={'fxBurst fx-' + burst.tone + (reduce ? ' still' : '')} key={burst.key} aria-live="polite">
      <b>{burst.title}</b>
      {burst.sub && <small>{burst.sub}</small>}
    </div>
  )
}
