// The browser replaces the entire vibration pattern on every call. A chat
// notification must never interrupt the landing beat of a capture.
let busyUntil = 0
export function pulse(pattern: number[], soft = false) {
  const now = performance.now()
  if (!navigator.vibrate || document.hidden || (soft && now < busyUntil)) return
  try {
    if (navigator.vibrate(pattern)) busyUntil = now + pattern.reduce((sum, ms) => sum + ms, 0)
  } catch {
    // An embedded browser can expose vibrate but deny access to it.
  }
}
export function stopPulse() {
  if (performance.now() < busyUntil) {
    busyUntil = 0
    try {
      navigator.vibrate?.(0)
    } catch {
      // Vibration permission may have changed during a pattern.
    }
  }
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden) stopPulse()
})
