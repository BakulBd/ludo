import { useEffect, useRef, useState } from 'react'
import { colors, type Game } from '../../shared/game.ts'
import { travelMs, tumbleMs } from '../../shared/timing.ts'
import './fx.css'

// Big moments get a short banner timed to land with the animation on the board.
type Burst = {
  key: number
  tone: 'capture' | 'home' | 'six' | 'lost' | 'turn'
  title: string
  sub?: string
}
export function settle(g: Game) {
  const last = g.last
  if (!last || last.kind !== 'move') return 0
  return travelMs(last.from!, last.to!, !!last.victims?.length)
}
export function Fx({
  game: g,
  name,
  you,
  reduce,
  offset = 0,
}: {
  game: Game
  name: (i: number) => string
  // The seat this screen plays, or -1 when several people share the device.
  you: number
  reduce: boolean
  offset?: number
}) {
  const clock = () => Date.now() + offset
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
    const color = (c: number) => colors[c]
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
          title: chain.n >= 3 ? 'Rampage!' : chain.n === 2 ? 'Double cut!' : many ? 'Stack smashed!' : 'Cut!',
          sub:
            name(last.by) +
            ' → ' +
            [...new Set(last.victims.map(([d]) => d))].map((d) => name(d) || color(d)).join(', ') +
            (last.bonus ? ' · Roll again' : ''),
        }
      } else if (last.to === 56) {
        next = {
          tone: 'home',
          title: 'Home!',
          sub: name(last.by) + (last.bonus ? ' · Roll again' : ''),
        }
      } else {
        if (chain.by !== last.by || !last.bonus) chain.n = 0
      }
      // The player nameplate receives the medal as the last piece lands.
      if (g.ranks.includes(last.color)) next = undefined
    } else if (last.kind === 'third') {
      next = { tone: 'lost', title: 'Three sixes!', sub: 'Turn lost' }
      streak.current.n = 0
    } else if (last.die === 6 && last.kind === 'roll') {
      next = {
        tone: 'six',
        title: g.sixes === 2 ? 'Six again!' : 'Six!',
        sub: g.sixes === 2 && g.rules.penalty ? 'One more six loses the turn' : undefined,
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
    const title = 'Your turn!'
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
