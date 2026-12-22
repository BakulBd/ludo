import { memo, useCallback, useEffect, useState } from 'react'
import { Board, available } from './board.tsx'
import { coverPosition, coverStep } from './showcase.ts'
import tiny from './cover/board-32.webp?inline'
import small from './cover/board-640.webp'
import large from './cover/board-1280.webp'

type Props = { flat: boolean; low: boolean; reduce: boolean; paused: boolean }
const opening = coverPosition()
// The same board at the same moment, taken by scripts/cover.ts. It fills the place of the live
// board until that one has drawn its first frame. On a slow line it would only delay the script,
// so a tiny copy inside the script comes first and the real picture is fetched when that has arrived.
const picture = (
  <picture
    className="coverPicture"
    style={{ backgroundImage: `url(${tiny})` }}
    onLoad={(e) => (e.currentTarget.style.backgroundImage = 'none')}
  >
    <source media="(max-width: 600px)" srcSet={small} />
    <img src={large} alt="" width={1280} height={1280} fetchPriority="high" />
  </picture>
)

// Start only when the actual renderer is visible. The canvas returns to demand
// rendering after one capture. A new run requires an explicit tap or keypress.
export const Showcase = memo(function Showcase({ flat, low, reduce, paused }: Props) {
  const [painted, setPainted] = useState(false)
  const onPaint = useCallback(() => setPainted(true), [])
  const [game, show] = useState(opening)
  const [run, replay] = useState(0)
  const [idle, setIdle] = useState(false)
  const ready = flat || !available() || painted
  const still =
    reduce ||
    low ||
    !('IntersectionObserver' in window) ||
    !!(navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData
  useEffect(() => {
    if (still || !ready) return
    const board = document.querySelector('.hero')
    if (!board) return
    let timer = 0,
      inView = false
    const sync = () => {
      clearTimeout(timer)
      if (document.hidden || !inView || paused) return
      if (game.last?.kind === 'move') {
        timer = window.setTimeout(() => setIdle(true), Math.max(0, game.ready - Date.now()))
        return
      }
      const wait = game.last ? Math.max(0, game.ready - Date.now()) : run ? 60 : 480
      timer = window.setTimeout(() => show(coverStep(game, Math.max(game.ready, Date.now()))), wait)
    }
    const observer = new IntersectionObserver(([entry]) => {
      inView = entry.isIntersecting
      sync()
    })
    observer.observe(board)
    document.addEventListener('visibilitychange', sync)
    return () => {
      clearTimeout(timer)
      observer.disconnect()
      document.removeEventListener('visibilitychange', sync)
    }
  }, [game, ready, run, still, paused])
  const label = 'Replay the dice roll and capture'
  return (
    <Board
      hero
      cover={picture}
      game={still ? opening : game}
      onPaint={onPaint}
      ready={idle}
      low={low}
      flat={flat}
      reduce={reduce}
      overlay={
        idle &&
        !still &&
        !paused && (
          <button
            className="replayCover"
            type="button"
            aria-label={label}
            title={label}
            onClick={() => {
              setIdle(false)
              show(opening)
              replay((n) => n + 1)
            }}
          />
        )
      }
    />
  )
})
