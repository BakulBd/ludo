import { memo, useCallback, useEffect, useState } from 'react'
import { Board, available } from './board.tsx'
import { coverPosition, coverStep } from './showcase.ts'

type Props = { flat: boolean; low: boolean; reduce: boolean; paused: boolean; bn: boolean }
const opening = coverPosition()

// Start only when the actual renderer is visible. The canvas returns to demand
// rendering after one capture. A new run requires an explicit tap or keypress.
export const Showcase = memo(function Showcase({ flat, low, reduce, paused, bn }: Props) {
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
  const label = bn ? 'পাশা ও গুটির চাল আবার দেখুন' : 'Replay the dice roll and capture'
  return (
    <Board
      hero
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
