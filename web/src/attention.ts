import { cue } from './sound.ts'

// Calls back somebody who switched to another tab or window when their turn comes.
// Browsers may show a notification. Inside Discord only the sound is possible.
const tag = 'orbit-turn'
export const canNotify = (embedded: boolean) => !embedded && 'Notification' in window
export async function askToNotify() {
  try {
    return (await Notification.requestPermission()) === 'granted'
  } catch {
    return false
  }
}
export async function callBack(embedded: boolean, mute: boolean, seconds: number) {
  if (!mute) cue('turn', true)
  if (!canNotify(embedded) || Notification.permission !== 'granted') return
  const text = {
    body: 'Your friends are waiting. You have ' + seconds + ' seconds.',
    icon: '/orbit_ludo.png',
    tag,
  }
  try {
    // Phones only allow notifications from the service worker.
    const worker = await navigator.serviceWorker?.getRegistration()
    if (worker?.active) await worker.showNotification('It’s your turn', text)
    else {
      const note = new Notification('It’s your turn', text)
      note.onclick = () => {
        window.focus()
        note.close()
      }
    }
  } catch {
    // The sound and the tab title still tell them.
  }
}
export async function clearCall() {
  try {
    const worker = await navigator.serviceWorker?.getRegistration()
    for (const note of (await worker?.getNotifications({ tag })) ?? []) note.close()
  } catch {
    // Nothing to clear.
  }
}

// Keeps the screen on until the returned function is called. The browser drops the
// lock whenever the page is hidden, so it is taken again on return.
export function keepAwake() {
  let lock: WakeLockSentinel | undefined
  let over = false
  const take = async () => {
    if (over || document.hidden || !navigator.wakeLock) return
    try {
      const next = await navigator.wakeLock.request('screen')
      if (over) void next.release()
      else lock = next
    } catch {
      // Low battery, or not allowed inside this window.
    }
  }
  void take()
  document.addEventListener('visibilitychange', take)
  return () => {
    over = true
    document.removeEventListener('visibilitychange', take)
    void lock?.release().catch(() => {})
  }
}
