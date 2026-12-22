import { useEffect, useRef, useState } from 'react'
import { socket } from './net.ts'

export type Face = { name: string; avatar: number }
// The player's own choice to appear on the leaderboard with a name and photo.
export function useNameplate(face: Face) {
  const [shown, set] = useState<boolean>()
  const [busy, wait] = useState(false)
  const [failed, fail] = useState(false)
  const live = useRef(true)
  async function send(show?: boolean) {
    if (show !== undefined) wait(true)
    try {
      const reply: { shown: boolean } | null = await socket
        .timeout(6000)
        .emitWithAck('nameplate', show ? { show, ...face } : { show })
      if (!live.current) return
      if (reply) set(reply.shown)
      fail(!reply && show !== undefined)
    } catch {
      if (live.current && show !== undefined) fail(true)
    } finally {
      if (live.current && show !== undefined) wait(false)
    }
  }
  useEffect(() => {
    live.current = true
    const read = () => void send()
    if (socket.connected) read()
    socket.on('connect', read)
    return () => {
      live.current = false
      socket.off('connect', read)
    }
  }, [])
  return { shown, busy, failed, choose: (show: boolean) => void send(show) }
}
// Shown in Settings while the player is connected.
export function NameSwitch({ face }: { face: Face }) {
  const { shown, busy, failed, choose } = useNameplate(face)
  if (shown === undefined) return null
  return (
    <>
      <label>
        Show my name and photo on the leaderboard
        <input type="checkbox" checked={shown} disabled={busy} onChange={() => choose(!shown)} />
      </label>
      {failed && <small role="alert">Could not save. Try again.</small>}
    </>
  )
}
