import { io } from 'socket.io-client'
import type { Reply, Request, ResumeMatch } from '../../shared/protocol.ts'
export const socket = io({ autoConnect: false, transports: ['websocket'] })
// After a lost connection the next try can be five seconds away. The network is back, so go now.
// A try that is under way finishes by itself. A second one would open two connections.
export function connect() {
  if (socket.active && socket.io._readyState !== 'closed') return
  if (socket.active) socket.disconnect()
  socket.connect()
}
export async function fetchMatches(bootstrap: boolean) {
  const res = await fetch(bootstrap ? '/api/session' : '/api/resume', {
    method: bootstrap ? 'POST' : 'GET',
    signal: AbortSignal.timeout?.(8000),
  })
  if (!res.ok) throw Error(res.status === 401 ? 'session' : 'slow')
  const { matches, time } = (await res.json()) as { matches: ResumeMatch[]; time: number }
  return matches.map((m) => ({ ...m, expires: m.expires ? Date.now() + m.expires - time : 0 }))
}
export async function send(q: Omit<Request, 'action'>, action = crypto.randomUUID()): Promise<Reply> {
  const packet = { ...q, action }
  for (let i = 0; i < 2; i++) {
    try {
      return await socket.timeout(4200).emitWithAck('command', packet)
    } catch {
      /* same receipt on retry */
    }
  }
  return { error: 'server', time: Date.now() }
}
