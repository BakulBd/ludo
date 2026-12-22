import { useSyncExternalStore } from 'react'

// A stylesheet cannot compare width with height in pixels, and that difference is what
// decides where names, dice and buttons fit while the board stays as large as possible.
export type Layout = 'tall' | 'compact' | 'compact wide' | 'side' | 'side slim'
export function layoutFor(width: number, height: number): Layout {
  const spare = height - width
  if (spare >= 205) return 'tall'
  if (spare <= -300) return 'side'
  if (spare <= -150) return 'side slim'
  return spare <= -70 ? 'compact wide' : 'compact'
}
const now = () => layoutFor(innerWidth, innerHeight)
function watch(change: () => void) {
  window.addEventListener('resize', change)
  return () => window.removeEventListener('resize', change)
}
export const useLayout = () => useSyncExternalStore(watch, now)
