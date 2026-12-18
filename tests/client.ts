import { activityOrigin } from '../shared/discord.ts'
import { io } from 'socket.io-client'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { service } from '../server/service.ts'
import type { Request, Reply, View } from '../shared/protocol.ts'
export const origin = 'http://localhost:5173'
export async function boot(file = ':memory:', retention?: number, clock?: () => number) {
  const server = service(file, origin, retention, false, clock)
  server.http.listen(0, '127.0.0.1')
  await once(server.http, 'listening')
  const addr = server.http.address()
  if (!addr || typeof addr === 'string') throw Error()
  return { url: 'http://127.0.0.1:' + addr.port, close: server.close }
}
export async function client(url: string, prev?: string, ticket?: string, landing?: unknown) {
  const cookie = ticket
    ? ''
    : prev ||
      (await fetch(url + '/api/session', { method: 'POST', headers: { origin } })).headers
        .get('set-cookie')!
        .split(';')[0]
  const s = io(url, {
    extraHeaders: ticket ? { Origin: activityOrigin } : { Cookie: cookie, Origin: origin },
    auth: ticket ? { ticket } : { landing },
    transports: ['websocket'],
    reconnection: false,
  })
  s.on('latencyProbe', (ack: () => void) => ack())
  await new Promise<void>((ok, fail) => {
    s.once('connect', ok)
    s.once('connect_error', fail)
  })
  let view: View
  s.on('state', ({ state }: Reply) => {
    view = state!
  })
  const cmd = async (cmd: Request['cmd'], args: Partial<Request> = {}): Promise<Reply> => {
    const out: Reply = await s.timeout(3000).emitWithAck('command', {
      cmd,
      code: cmd === 'activity' ? undefined : view?.code,
      id: view?.game?.id,
      v: view?.v,
      action: randomUUID(),
      ...args,
    })
    if (out.state) view = out.state
    return out
  }
  return {
    s,
    cookie,
    cmd,
    get v() {
      return view
    },
  }
}
export type Client = Awaited<ReturnType<typeof client>>
export const wait = (ms = 30) => new Promise((resolve) => setTimeout(resolve, ms))
export async function group(url: string, n: number, teams = false) {
  const arr = await Promise.all(Array.from({ length: n }, () => client(url)))
  const h = arr[0]
  await h.cmd('create', { name: 'player0' })
  for (let j = 1; j < n; j++) await arr[j].cmd('join', { code: h.v.code, name: 'player' + j })
  await h.cmd('sync')
  if (teams) await h.cmd('mode', { mode: 'teams' })
  return arr
}
