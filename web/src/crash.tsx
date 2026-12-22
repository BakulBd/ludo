import { Component, type ReactNode } from 'react'
import { House, RefreshCw } from 'lucide-react'

const resumeKey = 'orbit.resumeLocal'
let left = 3
const told = new Set<string>()
// Expected refusals of the browser, and connections that come and go.
const ordinary =
  /^(AbortError|NotAllowedError|NotSupportedError|NetworkError|TimeoutError|InvalidStateError|QuotaExceededError)$/
const network = /failed to fetch|load failed|networkerror|webgl|resizeobserver/i
// Tells the owner that the game failed, with the file position and nothing about the player.
export function tellCrash(error: unknown) {
  if (!(error instanceof Error) || left < 1) return
  if (ordinary.test(error.name) || (network.test(error.message) && !/import|module/i.test(error.message)))
    return
  const at = error.stack?.split('\n').find((line) => line.includes(location.origin + '/')) ?? ''
  // Errors of browser extensions are not ours.
  if (!at) return
  const body = JSON.stringify({
    text: (error.name + ': ' + error.message).slice(0, 400),
    at: at.trim().slice(0, 300),
  })
  if (told.has(body)) return
  told.add(body)
  left--
  void fetch('/api/oops', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    keepalive: true,
    credentials: 'omit',
    body,
  }).catch(() => {})
}
export function watchErrors() {
  addEventListener('error', (e) => tellCrash(e.error))
  addEventListener('unhandledrejection', (e) => tellCrash(e.reason))
}
// A pass-and-play match is saved after every move, so a reload can go straight back to it.
export function resumeAfterCrash() {
  try {
    const wanted = sessionStorage.getItem(resumeKey) === '1'
    sessionStorage.removeItem(resumeKey)
    return wanted
  } catch {
    return false
  }
}
export class CrashScreen extends Component<{ children: ReactNode; embedded: boolean }> {
  state = { bad: false }
  static getDerivedStateFromError() {
    return { bad: true }
  }
  componentDidCatch(error: unknown) {
    tellCrash(error)
  }
  render() {
    if (!this.state.bad) return this.props.children
    const { embedded } = this.props
    return (
      <main className="app crashScreen">
        <section className="panel" role="alert">
          <img src="/orbit.svg" width="60" height="60" alt="" />
          <h1>The game stopped</h1>
          <p>Your match is safe. Reload to continue where you left off.</p>
          <button
            className="gold"
            autoFocus
            onClick={() => {
              try {
                if (location.hash === '#play') sessionStorage.setItem(resumeKey, '1')
              } catch {
                // The home screen still offers the saved match.
              }
              location.reload()
            }}
          >
            <RefreshCw size={18} aria-hidden="true" />
            Reload and resume
          </button>
          {!embedded && (
            <button className="back" onClick={() => location.assign('/')}>
              <House size={18} aria-hidden="true" />
              Go home
            </button>
          )}
        </section>
      </main>
    )
  }
}
