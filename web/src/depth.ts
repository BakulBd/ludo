import { useEffect, type RefObject } from 'react'
import type { Action } from '../../shared/game.ts'
import { travelMs } from '../../shared/timing.ts'

// The finished board picture leans a little toward the pointer while the sky
// stays still. The compositor does this, so nothing is drawn again. It returns
// to exactly flat a moment later, because a resting board must be pin sharp.
const most = 1.8
// A share of the way that is left. On a busy device a frame can carry a time from before the
// pointer moved. Without the lower limit, that threw the board far past its goal.
export const follow = (from: number, to: number, elapsed: number) =>
  from + (to - from) * (1 - Math.exp(-Math.max(0, Math.min(50, elapsed)) / 110))
export function useDepth(board: RefObject<HTMLElement | null>, on: boolean) {
  useEffect(() => {
    const el = board.current
    if (!on || !el) return
    let frame = 0,
      rest = 0,
      before = 0
    const now = { x: 0, y: 0 },
      goal = { x: 0, y: 0 }
    const step = (time: number) => {
      for (const axis of ['x', 'y'] as const) now[axis] = follow(now[axis], goal[axis], time - before)
      before = time
      const still = Math.abs(goal.x - now.x) + Math.abs(goal.y - now.y) < 0.02
      if (still && !goal.x && !goal.y) {
        el.style.transform = ''
        now.x = now.y = frame = 0
        return
      }
      el.style.transform = `perspective(1400px) rotateX(${now.x.toFixed(3)}deg) rotateY(${now.y.toFixed(3)}deg)`
      frame = still ? 0 : requestAnimationFrame(step)
    }
    const go = () => {
      if (frame) return
      before = performance.now()
      frame = requestAnimationFrame(step)
    }
    const relax = () => {
      goal.x = goal.y = 0
      go()
    }
    const lean = (e: PointerEvent) => {
      if (document.hidden || (e.pointerType === 'touch' && !el.contains(e.target as Node))) return
      const limit = (v: number) => Math.max(-1, Math.min(1, v))
      goal.y = most * limit((2 * e.clientX) / innerWidth - 1)
      goal.x = -most * limit((2 * e.clientY) / innerHeight - 1)
      go()
      clearTimeout(rest)
      rest = window.setTimeout(relax, e.pointerType === 'mouse' ? 900 : 350)
    }
    addEventListener('pointermove', lean, { passive: true })
    document.documentElement.addEventListener('pointerleave', relax)
    return () => {
      removeEventListener('pointermove', lean)
      document.documentElement.removeEventListener('pointerleave', relax)
      cancelAnimationFrame(frame)
      clearTimeout(rest)
      el.style.transform = ''
    }
  }, [board, on])
}

// The camera takes a small push at the exact moment of a capture.
export function useImpact(
  board: RefObject<HTMLElement | null>,
  last: Action | undefined,
  offset: number,
  on: boolean,
) {
  useEffect(() => {
    const el = board.current
    if (!on || !el?.animate || last?.kind !== 'move' || !last.victims?.length || document.hidden) return
    const delay = last.at + travelMs(last.from!, last.to!, true) - Date.now() - offset
    if (delay < -60) return
    const power = last.victims.length > 1 ? 1.5 : 1
    const push = el.animate(
      [
        { transform: 'none', easing: 'cubic-bezier(.1,.8,.3,1)' },
        { transform: `scale(${1 + 0.016 * power}) translateY(${-0.35 * power}%)`, offset: 0.2 },
        { transform: `scale(${1 - 0.004 * power})`, offset: 0.62 },
        { transform: 'none' },
      ],
      { duration: 380, delay: Math.max(0, delay), composite: 'add' },
    )
    return () => push.cancel()
  }, [last?.at, on])
}
