import { useEffect, useSyncExternalStore } from 'react'
import { Governor, Pacer, rates, type Graphics } from './quality.ts'

// Read once at startup, because the address changes when a match opens.
export const testing = new URLSearchParams(location.search).has('diagnostics')

// One clock and one plan for the board and the die.
const governor = new Governor()
const pacer = new Pacer()
const waiting = new Set<() => void>()
const listeners = new Set<() => void>()
let frame = 0
let timer = 0
let skipped = 0
let still = true
let state = { plan: governor.plan, best: 60 }
const clock = () => performance.now() + skipped

function refresh() {
  governor.best = Math.max(governor.best, pacer.rate)
  const plan = governor.update(clock(), still)
  pacer.fps = plan.fps
  const best = Math.min(governor.best, governor.limit)
  if (plan !== state.plan || best !== state.best) {
    state = { plan, best }
    for (const notify of listeners) notify()
  }
  if (governor.busy && !document.hidden) timer ||= window.setInterval(refresh, 1000)
  else {
    clearInterval(timer)
    timer = 0
  }
}
function tick(now: number) {
  pacer.tick(now)
  if (!pacer.next(now)) {
    frame = requestAnimationFrame(tick)
    return
  }
  frame = 0
  const ready = [...waiting]
  waiting.clear()
  for (const draw of ready) draw()
}
let counted = 0
const spans: number[] = []
// Ask for another frame from inside the current one. It lands on the next
// screen refresh that the chosen frame rate should use.
export function nextFrame(draw: () => void) {
  const now = Number(document.timeline?.currentTime ?? performance.now())
  pacer.tick(now)
  const gap = pacer.draw(now)
  if (gap) {
    spans.push(gap)
    if (spans.length > 240) spans.shift()
    governor.frame(gap, clock())
    if (++counted % 45 === 0) refresh()
  }
  if (!frame && pacer.next(now)) draw()
  else {
    waiting.add(draw)
    frame ||= requestAnimationFrame(tick)
  }
}
export const recentFrames = () => spans.splice(0)
export function lost3D() {
  governor.drop(clock())
  refresh()
}
export function setStill(value: boolean) {
  still = value
  if (still) refresh()
}
addEventListener('orbit-thermal', (e) => {
  governor.heat((e as CustomEvent<number>).detail, clock())
  refresh()
})
document.addEventListener('visibilitychange', refresh)
export const step = () => governor.step
// Browser tests cannot wait minutes for a phone to cool.
export function skipTime(ms: number) {
  skipped += ms
  refresh()
}
function subscribe(notify: () => void) {
  listeners.add(notify)
  return () => listeners.delete(notify)
}
export function useQuality(graphics: Graphics, fps: number) {
  useEffect(() => {
    governor.configure(graphics, fps, clock())
    refresh()
  }, [graphics, fps])
  return useSyncExternalStore(subscribe, () => state)
}
export const offeredRates = (best: number) => rates.filter((rate) => rate <= best)
