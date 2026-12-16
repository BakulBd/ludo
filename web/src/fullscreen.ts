import { useEffect, useState } from 'react'
export function useFullscreen(playing: boolean) {
  const [native, setNative] = useState(false)
  const [focus, setFocus] = useState(false)
  useEffect(() => {
    const sync = () => setNative(!!document.fullscreenElement)
    document.addEventListener('fullscreenchange', sync)
    const escape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setFocus(false)
    }
    window.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('fullscreenchange', sync)
      window.removeEventListener('keydown', escape)
    }
  }, [])
  useEffect(() => {
    if (!playing) {
      setFocus(false)
      if (document.fullscreenElement) void document.exitFullscreen().catch(() => {})
    }
  }, [playing])
  async function toggle() {
    if (document.fullscreenElement) {
      await document.exitFullscreen().catch(() => {})
      return
    }
    if (focus) {
      setFocus(false)
      return
    }
    if (document.fullscreenEnabled) {
      try {
        await document.documentElement.requestFullscreen({ navigationUI: 'hide' })
        return
      } catch {
        /* embedded browsers */
      }
    }
    setFocus(true)
  }
  return { toggle, active: native || focus, focus }
}
