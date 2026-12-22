import type { Server, Socket } from 'socket.io'
import type { Cheer, View } from '../shared/protocol.ts'
import type { RecordRoom } from './service.ts'

// Separate transport room: no player messages, chat history, receipts,
// admin events or reconnect rights are ever broadcast to this audience.
export function spectators(io: Server, clock: () => number, project: (r: RecordRoom) => View) {
  const key = (code: string) => 'spectators/' + code
  const count = (code: string) => io.sockets.adapter.rooms.get(key(code))?.size ?? 0
  function notify(code: string) {
    io.to(code)
      .to(key(code))
      .emit('audience', { code, count: count(code) })
  }
  function leave(s: Socket) {
    const code = s.data.spectating
    if (!code) return
    delete s.data.spectating
    s.leave(key(code))
    notify(code)
  }
  function close(code: string) {
    if (!count(code)) return
    io.to(key(code)).emit('gone', code)
    for (const id of io.sockets.adapter.rooms.get(key(code)) ?? []) {
      const s = io.sockets.sockets.get(id)
      if (s) delete s.data.spectating
    }
    io.in(key(code)).socketsLeave(key(code))
    notify(code)
  }
  function state(r: RecordRoom): View {
    const v = project(r)
    return {
      ...v,
      me: -1,
      spectating: true,
      viewers: count(r.code),
      players: v.players.map((p) => p && { ...p, muted: undefined, vote: false }),
    }
  }
  return {
    count,
    leave,
    close,
    allowed(r: RecordRoom, s: Socket) {
      if (r.locked || r.noSpectators) return 'private'
      if (s.data.spectating && s.data.spectating !== r.code) return 'seat'
      if (s.data.spectating !== r.code && count(r.code) >= 32) return 'audienceFull'
    },
    enter(s: Socket, r: RecordRoom) {
      if (s.data.spectating !== r.code) {
        s.data.spectating = r.code
        s.join(key(r.code))
        notify(r.code)
      }
      return state(r)
    },
    publish(r: RecordRoom) {
      if (!count(r.code)) return
      if (r.locked || r.noSpectators) return close(r.code)
      io.to(key(r.code)).emit('state', { state: state(r), time: clock() })
    },
    react(code: string, i: number, emoji: number, at: number) {
      if (count(code)) io.to(key(code)).emit('reaction', { code, i, emoji, at })
    },
    // One event for players and spectators, so everyone sees a cheer at the same moment.
    cheer(code: string, cheer: Cheer) {
      io.to(code)
        .to(key(code))
        .emit('cheer', { code, ...cheer })
    },
  }
}
