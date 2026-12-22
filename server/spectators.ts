import type { Server, Socket } from 'socket.io'
import type { Cheer, View, Watcher } from '../shared/protocol.ts'
import type { RecordRoom } from './service.ts'

// Who is watching, as a player in the room may see them.
export type Visitor = { uid: string; name: string; avatar: number; portrait?: string }
// A place in line for the next match. A reload or a short loss of connection keeps
// it for a minute (`away` is when that ends), but no seat is given meanwhile.
export type Waiting = Visitor & {
  arrival: NonNullable<RecordRoom['players'][number]>['arrival']
  away?: number
}

// Separate transport room: no player messages, chat history, receipts,
// admin events or reconnect rights are ever broadcast to this audience.
export function spectators(
  io: Server,
  clock: () => number,
  project: (r: RecordRoom) => View,
  find: (code: string) => RecordRoom | undefined,
  hash: (s: string) => string,
  photo: (path: string) => string,
  changed: (r: RecordRoom) => void,
) {
  const key = (code: string) => 'spectators/' + code
  const badge = (r: RecordRoom, uid: string) => hash('watcher/' + r.channel + uid).slice(0, 16)
  function sockets(code: string) {
    const list: Socket[] = []
    for (const id of io.sockets.adapter.rooms.get(key(code)) ?? []) {
      const s = io.sockets.sockets.get(id)
      if (s) list.push(s)
    }
    return list
  }
  // Several tabs of one person count once.
  function visitors(code: string) {
    return new Map(sockets(code).map((s) => [String(s.data.uid), s.data.visitor as Visitor]))
  }
  const count = (code: string) => visitors(code).size
  function people(r: RecordRoom): Watcher[] {
    const line = r.queue?.filter((w) => !w.away) ?? []
    return Array.from(visitors(r.code).values(), (p) => {
      const place = line.findIndex((w) => w.uid === p.uid)
      return {
        id: badge(r, p.uid),
        name: p.name,
        avatar: p.avatar,
        photo: p.portrait ? photo(p.portrait) : undefined,
        next: place < 0 ? undefined : place + 1,
      }
    })
  }
  function notify(code: string) {
    const r = find(code)
    if (!r) return
    const list = people(r)
    io.to(code).to(key(code)).emit('audience', { code, count: list.length, people: list })
    changed(r)
  }
  function detach(s: Socket, code: string) {
    delete s.data.spectating
    s.leave(key(code))
  }
  function leave(s: Socket, lost = false) {
    const code = s.data.spectating
    if (!code) return
    detach(s, code)
    const r = find(code)
    if (r?.queue && !visitors(code).has(s.data.uid))
      r.queue = r.queue.flatMap((w) =>
        w.uid !== s.data.uid ? [w] : lost ? [{ ...w, away: clock() + 60000 }] : [],
      )
    notify(code)
  }
  function close(code: string) {
    const list = sockets(code)
    if (!list.length) return
    io.to(key(code)).emit('gone', code)
    for (const s of list) detach(s, code)
    const r = find(code)
    if (r) delete r.queue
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
    people,
    badge,
    leave,
    close,
    notify,
    allowed(r: RecordRoom, s: Socket) {
      if (r.removed?.includes(badge(r, s.data.uid))) return 'removed'
      if (r.locked || r.noSpectators) return 'private'
      if (s.data.spectating && s.data.spectating !== r.code) return 'seat'
      if (s.data.spectating !== r.code && sockets(r.code).length >= 32) return 'audienceFull'
    },
    enter(s: Socket, r: RecordRoom, visitor: Visitor) {
      const old = s.data.visitor as Visitor | undefined
      const renamed = old?.name !== visitor.name || old?.portrait !== visitor.portrait
      s.data.visitor = visitor
      if (s.data.spectating !== r.code) {
        s.data.spectating = r.code
        s.join(key(r.code))
        r.queue = r.queue?.flatMap((w) =>
          w.uid === s.data.uid
            ? w.away && w.away <= clock()
              ? []
              : [{ ...w, ...visitor, away: undefined }]
            : [w],
        )
        notify(r.code)
      } else if (renamed) notify(r.code)
      return { ...state(r), audience: people(r), watchId: badge(r, visitor.uid) }
    },
    // Move spectators who just received a seat to the players' side.
    seat(r: RecordRoom) {
      let moved = false
      for (const s of sockets(r.code)) {
        if (!r.players.some((p) => p?.uid === s.data.uid && !p!.left)) continue
        detach(s, r.code)
        s.join(r.code)
        moved = true
      }
      return moved
    },
    // The person keeps the message, everyone else sees a shorter list.
    dismiss(r: RecordRoom, id: string) {
      const gone = sockets(r.code).filter((s) => badge(r, s.data.uid) === id)
      if (!gone.length) return false
      r.queue = r.queue?.filter((w) => badge(r, w.uid) !== id)
      r.removed = [...(r.removed ?? []).filter((x) => x !== id), id].slice(-64)
      for (const s of gone) {
        s.emit('gone', r.code, 'removed')
        detach(s, r.code)
      }
      notify(r.code)
      return true
    },
    publish(r: RecordRoom) {
      if (!sockets(r.code).length) return
      if (r.locked || r.noSpectators) return close(r.code)
      io.to(key(r.code)).emit('state', { state: state(r), time: clock() })
    },
    react(code: string, i: number, emoji: number, at: number) {
      io.to(key(code)).emit('reaction', { code, i, emoji, at })
    },
    // One event for players and spectators, so everyone sees a cheer at the same moment.
    cheer(code: string, cheer: Cheer) {
      io.to(code)
        .to(key(code))
        .emit('cheer', { code, ...cheer })
    },
  }
}
