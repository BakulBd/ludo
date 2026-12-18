import { detectSource, webSource } from '../../shared/source.ts'

// Keep the landing source across a reload of this tab, including a room URL.
// A fresh external navigation or tagged invitation starts a new attribution.
export function webLanding() {
  const observed = detectSource(document.referrer, location.href)
  let result = observed
  try {
    const nav = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined
    if (
      observed.method === 'unknown' &&
      (nav?.type === 'reload' ||
        nav?.type === 'back_forward' ||
        document.referrer.startsWith(location.origin + '/'))
    ) {
      result = webSource(JSON.parse(sessionStorage.getItem('orbit.source') || 'null'))
    }
    sessionStorage.setItem('orbit.source', JSON.stringify(result))
  } catch {
    /* Optional tab storage. */
  }
  return { ...result, invite: location.pathname.startsWith('/r/') }
}
