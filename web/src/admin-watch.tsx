import { Suspense, useCallback, useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from 'react'
import {
  ArrowDown,
  Clock,
  Eye,
  MessageSquare,
  RefreshCw,
  Search,
  Send,
  ShieldCheck,
  SmilePlus,
  Trash2,
  Users,
  Volume2,
  VolumeX,
} from 'lucide-react'
import {
  reactions,
  staffName,
  type AdminRoom,
  type Cheer,
  type ChatEntry,
  type ChatPage,
  type WatchEvent,
  type View,
} from '../../shared/protocol.ts'
import { type Action, colors } from '../../shared/game.ts'
import { Board, Dice, available, boardCorner } from './board.tsx'
import { Playback } from './playback.ts'
import { Avatar } from './avatar.tsx'
import { Emoji } from './reactions.tsx'
import { address, To } from './admin-shared.tsx'
type Shared = { refresh: () => void }
// Keep the archive and viewer consistent after a moderation action.
export const moderation = new EventTarget()
const none: ChatPage = { items: [], more: false }

type Moderate = { muted: (seat: number) => boolean; toggle: (seat: number) => void }
function useMessages({ refresh }: Shared, room = '', round?: number, moderate?: Moderate, player?: number) {
  const [page, set] = useState(none)
  const [pending, load] = useState(false)
  const [issue, alert] = useState(false)
  const [unread, mark] = useState(0)
  const box = useRef<HTMLDivElement>(null)
  const scroll = useRef<number | 'end' | null>(null)
  const request = useRef(0)
  const term = useRef('')
  const pinned = useRef(true)
  const live = !!room
  function jump() {
    if (box.current) box.current.scrollTop = box.current.scrollHeight
    pinned.current = true
    mark(0)
  }
  useLayoutEffect(() => {
    const el = box.current
    if (!el) return
    if (scroll.current === 'end') jump()
    else if (scroll.current !== null) el.scrollTop = el.scrollHeight - scroll.current
    scroll.current = null
  }, [page])
  useEffect(() => {
    const timer = setInterval(
      () =>
        set((old) => {
          const items = old.items.filter((m) => m.stamp > Date.now() - 604800000)
          return old.items.length === items.length ? old : { ...old, items }
        }),
      60000,
    )
    return () => {
      request.current++
      clearInterval(timer)
    }
  }, [])
  function reset(data: ChatPage = none) {
    request.current++
    load(false)
    alert(false)
    scroll.current = 'end'
    mark(0)
    pinned.current = true
    set(data)
  }
  function append(m: ChatEntry) {
    if (pinned.current) scroll.current = 'end'
    else mark((n) => n + 1)
    set((old) => {
      if (old.items[0]?.id >= m.id) return old
      const items = [m, ...old.items]
      // Bound the live tail. Older messages can be paged back on demand.
      return pinned.current && items.length > 300
        ? { items: items.slice(0, 250), more: true }
        : { ...old, items }
    })
  }
  function discard(id: number) {
    set((p) => ({ ...p, items: p.items.filter((m) => m.id !== id) }))
  }
  async function read(older = false, query = term.current) {
    const ticket = ++request.current
    term.current = query
    load(true)
    alert(false)
    const params = new URLSearchParams(room)
    if (round) params.set('round', String(round))
    if (player) params.set('player', String(player))
    if (older && page.items.length) params.set('before', String(page.items.at(-1)!.id))
    if (query) params.set('q', query)
    try {
      const res = await fetch('/api/admin/chat?' + params, {
        cache: 'no-store',
        signal: AbortSignal.timeout?.(12000),
      })
      if (!res.ok) {
        if (res.status === 401) refresh()
        throw Error()
      }
      const next: ChatPage = await res.json()
      if (ticket !== request.current) return
      if (!older) {
        set(next)
        if (box.current) box.current.scrollTop = 0
      } else {
        const el = box.current
        if (el && live) scroll.current = el.scrollHeight - el.scrollTop
        set((old) => ({ ...next, items: [...old.items, ...next.items] }))
      }
    } catch {
      if (ticket === request.current) alert(true)
    } finally {
      if (ticket === request.current) load(false)
    }
  }
  async function remove(m: ChatEntry) {
    if (!confirm('Delete this message for everyone?' + '\n' + m.name + ' · ' + m.body.slice(0, 120))) return
    try {
      const res = await fetch('/api/admin/delete-message', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ id: m.id }),
      })
      if (!res.ok && res.status !== 404) throw Error()
      discard(m.id)
      moderation.dispatchEvent(new CustomEvent('remove', { detail: m.id }))
      refresh()
    } catch {
      alert(true)
    }
  }
  const more = page.more && (
    <button className="back earlierChat" disabled={pending} onClick={() => read(true)}>
      Earlier messages
    </button>
  )
  const list = (
    <div className="moderation">
      <div
        className="reviewList"
        tabIndex={0}
        ref={box}
        onScroll={(e) => {
          const el = e.currentTarget
          pinned.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40
          if (pinned.current) mark(0)
        }}
      >
        {live && more}
        {!page.items.length && !issue && (
          <p className="reviewEmpty">{pending ? 'Loading…' : 'No messages yet'}</p>
        )}
        {(live ? page.items.slice().reverse() : page.items).map((m) => (
          <article key={m.id} className={m.staff ? 'fromStaff' : undefined}>
            {m.staff ? (
              <span className="staffBadge">
                <ShieldCheck size={19} aria-hidden="true" />
              </span>
            ) : (
              <Avatar i={m.avatar} />
            )}
            <div>
              <header>
                {m.player && !player ? (
                  <To href={address('players', String(m.player))} title="Open player page">
                    <b dir="auto">{m.name}</b>
                  </To>
                ) : (
                  <b dir="auto">{m.name}</b>
                )}
                {!live && <code>{m.code || 'Previous room'}</code>}
                <time title={new Date(m.stamp).toLocaleString('en-GB')}>
                  {new Date(m.stamp).toLocaleString('en-GB', {
                    day: 'numeric',
                    month: 'short',
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </time>
              </header>
              <div dir="auto">{m.body}</div>
            </div>
            {moderate && m.seat !== undefined && (
              <button
                className="deleteEntry muteEntry back"
                title={moderate.muted(m.seat) ? 'Unmute player' : 'Mute player'}
                aria-label={(moderate.muted(m.seat) ? 'Unmute ' : 'Mute ') + m.name}
                onClick={() => moderate.toggle(m.seat!)}
              >
                {moderate.muted(m.seat) ? <Volume2 size={16} /> : <VolumeX size={16} />}
              </button>
            )}
            <button
              className="deleteEntry back"
              title="Delete message"
              aria-label={'Delete message from ' + m.name}
              onClick={() => remove(m)}
            >
              <Trash2 size={16} />
            </button>
          </article>
        ))}
        {!live && more}
      </div>
      {!!unread && (
        <button className="back reviewNew" onClick={jump}>
          <ArrowDown size={16} />
          {unread} new
        </button>
      )}
      {issue && <p role="alert">Could not update messages. Try again.</p>}
    </div>
  )
  return { list, read, reset, append, discard, pending }
}

export function ArchiveList(props: Shared & { round?: number; player?: number }) {
  const [query, search] = useState('')
  const { read, list, pending, discard } = useMessages(props, '', props.round, undefined, props.player)
  const reload = useEffectEvent(() => {
    void read()
  })
  useEffect(() => {
    reload()
    const remove = (e: Event) => discard((e as CustomEvent<number>).detail)
    const clear = () => reload()
    moderation.addEventListener('remove', remove)
    moderation.addEventListener('clear', clear)
    return () => {
      moderation.removeEventListener('remove', remove)
      moderation.removeEventListener('clear', clear)
    }
  }, [])
  return (
    <>
      <form
        className="reviewSearch"
        onSubmit={(e) => {
          e.preventDefault()
          void read(false, query.trim())
        }}
      >
        <input
          type="search"
          value={query}
          maxLength={80}
          onChange={(e) => search(e.target.value)}
          aria-label="Search room messages"
          placeholder={
            props.player
              ? 'Room code or message'
              : props.round
                ? 'Name or message'
                : 'Room code, saved name or message'
          }
        />
        <button className="back" disabled={pending}>
          {query ? <Search size={17} /> : <RefreshCw size={17} />}
          {query ? 'Search' : 'Refresh'}
        </button>
      </form>
      {list}
    </>
  )
}
export function ChatArchive(props: Shared) {
  return (
    <section className="matchStats chatArchive">
      <ArchiveList {...props} />
      <small>Messages from every online room. They are deleted after seven days.</small>
    </section>
  )
}

type Frame = { state: View; offset: number; clock: number }
type Step = { action: Action; name: string }
export function line(a: Action) {
  if (a.kind === 'third') return 'Third six'
  if (a.kind === 'blocked') return 'No move'
  if (a.kind === 'roll') return 'Rolled'
  const target = a.to === 56 ? 'Home' : a.from === -1 ? 'Entered' : 'Moved'
  return target + (a.victims?.length ? ' · ' + 'Captured ' + a.victims.length : '')
}
function WatchClock({ frame }: { frame: Frame }) {
  const [now, tick] = useState(Date.now)
  const end = frame.state.paused || frame.state.game?.deadline
  useEffect(() => {
    if (!end) return
    const id = setInterval(() => tick(Date.now()), 500)
    return () => clearInterval(id)
  }, [end])
  if (!end) return null
  return (
    <span className="watchClock">
      <Clock size={15} />
      {Math.max(0, Math.ceil((end - now - frame.clock) / 1000))}s
    </span>
  )
}

const quick = {
  Welcome: 'Welcome! Have a great match. 👋',
  'Good game': 'Good game, everyone! 🎉',
  'Be friendly': 'Please keep the chat friendly. 🙏',
  'Please wait': 'We are checking a problem. Please wait a moment.',
}
// Everything sent from here is marked as staff. It never takes a seat or touches the turn.
function Composer({ room, refresh, live }: Shared & { room: AdminRoom; live: boolean }) {
  const [value, write] = useState('')
  const [picker, toggle] = useState(false)
  const [busy, wait] = useState(false)
  const [note, tell] = useState('')
  const [cooling, cool] = useState(false)
  const action = useRef<string>(undefined)
  const input = useRef<HTMLInputElement>(null)
  const recent = useRef<number[]>([])
  const timer = useRef(0)
  useEffect(() => () => clearTimeout(timer.current), [])
  const playing = !!room.game && room.game.phase !== 'finished'
  async function post(path: 'say' | 'cheer', data: object) {
    try {
      const res = await fetch('/api/admin/' + path, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ code: room.code, room: room.watch, ...data }),
        signal: AbortSignal.timeout?.(12000),
      })
      if (res.status === 401) refresh()
      tell(
        res.ok
          ? ''
          : res.status === 429
            ? 'Too fast. Try again in a few seconds.'
            : res.status === 409
              ? 'This room has closed or changed.'
              : 'Not sent. Try again.',
      )
      return res.ok
    } catch {
      tell('Not confirmed. Send again to retry. It will not post twice.')
      return false
    }
  }
  async function say(text: string) {
    const body = text.trim()
    if (!body || busy) return
    wait(true)
    // The same text keeps its id until it is confirmed, so a retry is safe.
    const sent = await post('say', { body, action: (action.current ??= crypto.randomUUID()) })
    wait(false)
    if (!sent) return
    action.current = undefined
    write('')
    toggle(false)
    input.current?.focus()
  }
  function edit(text: string) {
    action.current = undefined
    write(text)
    tell('')
  }
  function cheer(emoji: number) {
    const now = Date.now()
    recent.current = [...recent.current.filter((t) => now - t < 4000), now]
    if (recent.current.length >= 3) {
      cool(true)
      timer.current = window.setTimeout(() => cool(false), 4050 - (now - recent.current[0]))
    }
    void post('cheer', { emoji })
  }
  return (
    <div className="staffTools">
      <div className="staffCheers" role="group" aria-label="Show an emoji on the board">
        {reactions.map((emoji, i) => (
          <button
            key={emoji}
            type="button"
            disabled={!live || !playing || cooling}
            title={playing ? 'Show on the board' : 'Emojis show during a match'}
            aria-label={'Show ' + emoji + ' on the board'}
            onClick={() => cheer(i)}
          >
            <Emoji i={i} />
          </button>
        ))}
      </div>
      <div className="staffQuick" role="group" aria-label="Quick messages">
        {Object.entries(quick).map(([label, text]) => (
          <button
            key={label}
            type="button"
            onClick={() => {
              edit(text)
              input.current?.focus()
            }}
          >
            {label}
          </button>
        ))}
      </div>
      {picker && (
        <div className="staffPicker" role="group" aria-label="Add an emoji to the message">
          {[...reactions, '👍', '👋', '🙏', '🤝', '🎲', '⭐'].map((emoji) => (
            <button
              key={emoji}
              type="button"
              onClick={() => {
                if (value.length + emoji.length <= 400) edit(value + emoji)
                input.current?.focus()
              }}
            >
              {emoji}
            </button>
          ))}
        </div>
      )}
      <form
        onSubmit={(e) => {
          e.preventDefault()
          void say(value)
        }}
      >
        <button
          type="button"
          className="back"
          aria-label="Add emoji to message"
          aria-expanded={picker}
          onClick={() => toggle(!picker)}
        >
          <SmilePlus size={19} />
        </button>
        <input
          ref={input}
          value={value}
          maxLength={400}
          enterKeyHint="send"
          placeholder={'Message as ' + staffName}
          aria-label={'Message as ' + staffName}
          onChange={(e) => edit(e.target.value)}
        />
        <button
          className="back primaryAction"
          aria-label="Send message"
          disabled={!live || busy || !value.trim()}
        >
          <Send size={18} />
        </button>
      </form>
      {note ? <p role="alert">{note}</p> : <small>Players see this in room chat and on the board.</small>}
    </div>
  )
}

export function Watch({
  room,
  refresh,
  update,
  mute,
}: Shared & { room: AdminRoom; update: (r: AdminRoom) => void; mute: (seat: number) => void }) {
  const { code, watch } = room
  const query = new URLSearchParams({ code, room: watch }).toString()
  const messages = useMessages({ refresh }, query, undefined, {
    muted: (seat) => !!room.players[seat]?.muted,
    toggle: mute,
  })
  const [flat, mode] = useState(() => !available())
  const fallback = useCallback(() => mode(true), [])
  const [frame, display] = useState<Frame>()
  const [steps, record] = useState<Step[]>([])
  const [connected, status] = useState<'waiting' | 'live' | 'retry' | 'closed'>('waiting')
  const [attempt, reopen] = useState(0)
  const [shown, show] = useState<
    { id: number; i: number; emoji: number; from?: Cheer['from']; name?: string }[]
  >([])
  const serial = useRef(0)
  const fading = useRef(new Set<number>())
  function react(i: number, emoji: number, from?: Cheer['from'], name?: string) {
    if (document.hidden) return
    const id = ++serial.current
    // A seat shows its latest emoji. Cheers may overlap for a moment.
    show((old) => [...old.filter((r) => from || r.from || r.i !== i).slice(-5), { id, i, emoji, from, name }])
    const timer = window.setTimeout(
      () => {
        fading.current.delete(timer)
        show((old) => old.filter((r) => r.id !== id))
      },
      from === 'staff' ? 2600 : from ? 2000 : 1480,
    )
    fading.current.add(timer)
  }
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches
  const event = useEffectEvent((e: WatchEvent) => {
    if (e.kind === 'state') {
      status('live')
      update(e.room)
      if (e.initial) messages.reset(e.initial)
    }
    if (e.kind === 'clear') messages.reset()
    if (e.kind === 'delete') {
      messages.discard(e.id)
      moderation.dispatchEvent(new CustomEvent('remove', { detail: e.id }))
    }
    if (e.kind === 'message') messages.append(e.message)
    if (e.kind === 'reaction') react(e.i, e.emoji)
    if (e.kind === 'cheer') react(-1, e.emoji, e.from, e.name)
    if (e.kind === 'end') {
      status('closed')
      messages.reset()
      refresh()
    }
  })
  useEffect(() => {
    const timers = fading.current
    return () => timers.forEach(clearTimeout)
  }, [])
  useEffect(() => {
    const stream = new EventSource('/api/admin/watch?' + query)
    let match: string | undefined
    const playback = new Playback(
      (state, offset, clock) => {
        display({ state, offset, clock })
        const { game: g } = state
        if (match !== g?.id) {
          match = g?.id
          const previous = g?.previous
          record(
            previous
              ? [{ action: previous, name: state.players[previous.by]?.name ?? colors[previous.by] }]
              : [],
          )
        }
        const action = g?.last
        if (action)
          record((old) =>
            old[0]?.action.at === action.at
              ? old
              : [{ action, name: state.players[action.by]?.name ?? colors[action.by] }, ...old.slice(0, 5)],
          )
      },
      (draw) => {
        const id = requestAnimationFrame(draw)
        return () => cancelAnimationFrame(id)
      },
    )
    stream.onmessage = ({ data }) => {
      const e: WatchEvent = JSON.parse(data)
      if (e.kind === 'end') stream.close()
      if (e.kind === 'state') playback.receive(e.room, e.time, !!e.initial || document.hidden)
      event(e)
    }
    stream.onerror = () => {
      if (stream.readyState === EventSource.CLOSED) event({ kind: 'end' })
      else status('retry')
    }
    return () => {
      stream.close()
      playback.reset()
    }
  }, [query, attempt])
  const r = frame?.state
  const g = r?.game
  const last = g?.last
  const done = g?.phase === 'finished'
  const seat = g ? (done ? g.winner! : g.turn) : 0
  const title = room.expires
    ? 'Offline'
    : r?.paused
      ? 'Paused'
      : done
        ? 'Winner'
        : g?.phase === 'move'
          ? 'Move'
          : 'Roll'
  return (
    <section className="roomWatch" aria-label="Match viewer">
      <div className="watchBar">
        <strong className="watchState" data-state={connected}>
          <Eye size={17} />
          {connected === 'live'
            ? 'Live'
            : connected === 'waiting'
              ? 'Connecting…'
              : connected === 'retry'
                ? 'Reconnecting…'
                : 'Stream ended'}
        </strong>
        <span>{code} · Spectator</span>
        {connected === 'closed' ? (
          <button
            className="back"
            onClick={() => {
              status('waiting')
              reopen((n) => n + 1)
            }}
          >
            Retry
          </button>
        ) : (
          g && (
            <div className="watchModes">
              {[false, true].map((v) => (
                <button
                  className="back"
                  key={String(v)}
                  disabled={!v && !available()}
                  aria-pressed={flat === v}
                  onClick={() => mode(v)}
                >
                  {v ? '2D' : '3D'}
                </button>
              ))}
            </div>
          )
        )}
      </div>
      {connected !== 'closed' && (
        <div className="watchLayout">
          {frame && r && g ? (
            <div className="watchPlay">
              <div className={'watchTurn c' + seat}>
                <span className="die" aria-label={'Last roll' + ' ' + (last?.die ?? '–')}>
                  {last ? (
                    <Suspense fallback={last.die}>
                      <Dice
                        face={last.die}
                        skin={0}
                        at={last.kind === 'move' ? 0 : last.at}
                        offset={frame.offset}
                        reduce={reduce}
                        flat={flat}
                      />
                    </Suspense>
                  ) : (
                    '–'
                  )}
                </span>
                <div>
                  <small>
                    {title} · {colors[seat]}
                  </small>
                  <strong>
                    {done && g.mode === 'teams' ? 'Team ' + (seat % 2 ? 'B' : 'A') : r.players[seat]?.name}
                  </strong>
                </div>
                {!room.expires && <WatchClock frame={frame} />}
              </div>
              <div className="watchBoard">
                <Board
                  game={g}
                  homeNames={r.players.map((p) => p?.name)}
                  me={-1}
                  fixed
                  active={g.turn}
                  ready={false}
                  top
                  onFallback={fallback}
                  offset={frame.offset}
                  flat={flat}
                  reduce={reduce}
                  overlay={
                    shown.length ? (
                      <div className="reactionLayer">
                        {shown.map(({ id, i, emoji, from, name }) =>
                          from ? (
                            <div
                              key={id}
                              className={'cheer ' + from + (reduce ? ' still' : '')}
                              style={from === 'staff' ? undefined : { left: 26 + ((id * 17) % 49) + '%' }}
                            >
                              <span>
                                <Emoji i={emoji} />
                              </span>
                              <b>
                                <bdi>{from === 'staff' ? staffName : (name ?? 'Spectator')}</bdi>
                              </b>
                            </div>
                          ) : (
                            <div
                              key={id}
                              data-corner={boardCorner(i, -1, true)}
                              data-reaction={emoji}
                              className={'emojiFx c' + i + (reduce ? ' still' : '')}
                            >
                              <span>
                                <Emoji i={emoji} />
                              </span>
                              <span className="srOnly">{room.players[i]?.name}</span>
                            </div>
                          ),
                        )}
                      </div>
                    ) : null
                  }
                />
              </div>
              <div className="watchSeats">
                {g.order.map((i) => (
                  <span key={i} className={'c' + i} data-active={seat === i}>
                    <i />
                    <b>{r.players[i]?.name}</b>
                    <small>
                      {g.pawns[i].filter((n) => n === 56).length}/{g.pawns[i].length}
                    </small>
                  </span>
                ))}
              </div>
            </div>
          ) : (
            <div className="watchLobby">
              <Users size={34} />
              <strong>Waiting for the match</strong>
              <span>The board opens here when play starts.</span>
            </div>
          )}
          <div className="watchSide">
            <h4>
              <MessageSquare size={17} />
              Room chat
            </h4>
            {messages.list}
            <Composer room={room} refresh={refresh} live={connected === 'live'} />
            {!!steps.length && (
              <div className="watchSteps">
                <h4>
                  <Clock size={16} />
                  Recent turns
                </h4>
                {steps.map(({ action: a, name }) => (
                  <div key={a.at} className={'c' + a.by}>
                    <b>{name}</b>
                    <span>
                      {line(a)}
                      {a.auto ? ' · ' + 'Auto' : ''}
                    </span>
                    <strong>{a.die}</strong>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  )
}
