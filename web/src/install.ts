import { useSyncExternalStore } from 'react'

// Browsers that can install the game tell the page once, often before the app has started.
type Prompt = Event & { prompt: () => Promise<unknown>; userChoice: Promise<{ outcome: string }> }
let ready: Prompt | undefined
const listeners = new Set<() => void>()
const tell = () => listeners.forEach((run) => run())
export function watchInstall(embedded: boolean) {
  if (embedded) return
  addEventListener('beforeinstallprompt', (e) => {
    // The button in Settings asks instead of a browser banner over the game.
    e.preventDefault()
    ready = e as Prompt
    tell()
  })
  addEventListener('appinstalled', () => {
    ready = undefined
    tell()
  })
}
const installed = () =>
  matchMedia('(display-mode: standalone)').matches ||
  (navigator as { standalone?: boolean }).standalone === true
// iPhones have no prompt. The share menu is the only way.
// An iPad calls itself a Mac, but no Mac has a touch screen.
const apple = () =>
  (/iPhone|iPad/.test(navigator.userAgent) ||
    (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1)) &&
  !installed()
export function useInstall(): 'ready' | 'share' | undefined {
  return useSyncExternalStore(
    (run) => {
      listeners.add(run)
      return () => listeners.delete(run)
    },
    () =>
      window.self !== window.top || installed() ? undefined : ready ? 'ready' : apple() ? 'share' : undefined,
  )
}
export async function install() {
  const prompt = ready
  if (!prompt) return
  // A prompt can be shown only once. The browser offers a new one later.
  ready = undefined
  try {
    await prompt.prompt()
    await prompt.userChoice
  } catch {
    // Closed by the browser.
  }
  tell()
}
