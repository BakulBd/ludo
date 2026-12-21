import { Suspense, useCallback, useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from 'react'
import { ArrowDown, Clock, Eye, MessageSquare, RefreshCw, Search, Trash2, Users } from 'lucide-react'
import {
  reactions,
  type AdminRoom,
  type ChatEntry,
  type ChatPage,
  type WatchEvent,
  type View,
} from '../../shared/protocol.ts'
import { type Action, colors } from '../../shared/game.ts'
import { Board, Dice, available } from './board.tsx'
import { Playback } from './playback.ts'
import { Avatar } from './avatar.tsx'
type Label = (en: string, bn: string) => string
type Shared = { l: Label; refresh: () => void }
// Keep the archive and viewer consistent after a moderation action.
export const moderation = new EventTarget()
const none: ChatPage = { items: [], more: false }

function useMessages({ l, refresh }: Shared, room = '', round?: number) {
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
    if (
      !confirm(
        l('Delete this message for everyone?', 'সবার জন্য বার্তাটি মুছবেন?') +
          '\n' +
          m.name +
          ' · ' +
          m.body.slice(0, 120),
      )
    )
      return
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
      {l('Earlier messages', 'আগের বার্তা')}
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
          <p className="reviewEmpty">
            {pending ? l('Loading…', 'লোড হচ্ছে…') : l('No messages yet', 'এখনো কোনো বার্তা নেই')}
          </p>
        )}
        {(live ? page.items.slice().reverse() : page.items).map((m) => (
          <article key={m.id}>
            <Avatar i={m.avatar} />
            <div>
              <header>
                <b dir="auto">{m.name}</b>
                {!live && <code>{m.code || l('Previous room', 'পুরোনো রুম')}</code>}
                <time title={new Date(m.stamp).toLocaleString()}>
                  {new Date(m.stamp).toLocaleString(l('en-GB', 'bn-BD'), {
                    day: 'numeric',
                    month: 'short',
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </time>
              </header>
              <div dir="auto">{m.body}</div>
            </div>
            <button
              className="deleteEntry back"
              title={l('Delete message', 'বার্তা মুছুন')}
              aria-label={l('Delete message from ', 'বার্তা মুছুন · ') + m.name}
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
          {unread} {l('new', 'নতুন')}
        </button>
      )}
      {issue && (
        <p role="alert">{l('Could not update messages. Try again.', 'বার্তা আপডেট হয়নি। আবার চেষ্টা করুন।')}</p>
      )}
    </div>
  )
  return { list, read, reset, append, discard, pending }
}

export function ArchiveList(props: Shared & { round?: number }) {
  const { l } = props
  const [query, search] = useState('')
  const { read, list, pending, discard } = useMessages(props, '', props.round)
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
          aria-label={l('Search room messages', 'রুমের বার্তা খুঁজুন')}
          placeholder={
            props.round
              ? l('Name or message', 'নাম বা বার্তা')
              : l('Room code, saved name or message', 'রুম কোড, সংরক্ষিত নাম বা বার্তা')
          }
        />
        <button className="back" disabled={pending}>
          {query ? <Search size={17} /> : <RefreshCw size={17} />}
          {query ? l('Search', 'খুঁজুন') : l('Refresh', 'রিফ্রেশ')}
        </button>
      </form>
      {list}
    </>
  )
}
export function ChatArchive(props: Shared) {
  const [open, toggle] = useState(false)
  return (
    <details className="matchStats chatArchive" onToggle={(e) => toggle(e.currentTarget.open)}>
      <summary>{props.l('Room messages · Last 7 days', 'রুমের বার্তা · গত ৭ দিন')}</summary>
      {open && <ArchiveList {...props} />}
    </details>
  )
}

type Frame = { state: View; offset: number; clock: number }
type Step = { action: Action; name: string }
export function line(a: Action, l: Label) {
  if (a.kind === 'third') return l('Third six', 'তৃতীয় ছয়')
  if (a.kind === 'blocked') return l('No move', 'চাল নেই')
  if (a.kind === 'roll') return l('Rolled', 'দান')
  const target =
    a.to === 56 ? l('Home', 'ঘরে') : a.from === -1 ? l('Entered', 'গুটি বের হলো') : l('Moved', 'চাল')
  return target + (a.victims?.length ? ' · ' + l('Captured ', 'কাটা ') + a.victims.length : '')
}
function WatchClock({ frame, l }: { frame: Frame; l: Label }) {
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
      {Math.max(0, Math.ceil((end - now - frame.clock) / 1000))}
      {l('s', 'সে')}
    </span>
  )
}

export function Watch({
  room,
  l,
  refresh,
  update,
}: Shared & { room: AdminRoom; update: (r: AdminRoom) => void }) {
  const { code, watch } = room
  const query = new URLSearchParams({ code, room: watch }).toString()
  const messages = useMessages({ l, refresh }, query)
  const [flat, mode] = useState(() => !available())
  const fallback = useCallback(() => mode(true), [])
  const [frame, display] = useState<Frame>()
  const [steps, record] = useState<Step[]>([])
  const [connected, status] = useState<'waiting' | 'live' | 'retry' | 'closed'>('waiting')
  const [attempt, reopen] = useState(0)
  const [reaction, react] = useState<{ i: number; emoji: number }>()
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
    if (e.kind === 'reaction') react(e)
    if (e.kind === 'end') {
      status('closed')
      messages.reset()
      refresh()
    }
  })
  useEffect(() => {
    if (!reaction) return
    const t = setTimeout(() => react(undefined), 3000)
    return () => clearTimeout(t)
  }, [reaction])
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
    ? l('Offline', 'অফলাইন')
    : r?.paused
      ? l('Paused', 'বিরতি')
      : done
        ? l('Winner', 'জয়ী')
        : g?.phase === 'move'
          ? l('Move', 'চালের পালা')
          : l('Roll', 'পাশার পালা')
  return (
    <section className="roomWatch" aria-label={l('Match viewer', 'লাইভ বোর্ড')}>
      <div className="watchBar">
        <strong className="watchState" data-state={connected}>
          <Eye size={17} />
          {connected === 'live'
            ? l('Live', 'লাইভ')
            : connected === 'waiting'
              ? l('Connecting…', 'সংযোগ হচ্ছে…')
              : connected === 'retry'
                ? l('Reconnecting…', 'ফিরছে…')
                : l('Stream ended', 'সংযোগ শেষ')}
        </strong>
        <span>
          {code} · {l('Spectator', 'দর্শক')}
        </span>
        {connected === 'closed' ? (
          <button
            className="back"
            onClick={() => {
              status('waiting')
              reopen((n) => n + 1)
            }}
          >
            {l('Retry', 'আবার চেষ্টা')}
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
                <span className="die" aria-label={l('Last roll', 'শেষ দান') + ' ' + (last?.die ?? '–')}>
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
                    {title} · {l(colors[seat], ['লাল', 'হলুদ', 'সবুজ', 'নীল'][seat])}
                  </small>
                  <strong>
                    {done && g.mode === 'teams'
                      ? l('Team ', 'দল ') + (seat % 2 ? 'B' : 'A')
                      : r.players[seat]?.name}
                  </strong>
                </div>
                {!room.expires && <WatchClock frame={frame} l={l} />}
              </div>
              <div className="watchBoard">
                <Board
                  game={g}
                  homeNames={r.players.map((p) => p?.name)}
                  bn={l('en', 'bn') === 'bn'}
                  me={-1}
                  fixed
                  active={g.turn}
                  ready={false}
                  top
                  onFallback={fallback}
                  offset={frame.offset}
                  flat={flat}
                  reduce={reduce}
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
              <strong>{l('Waiting for the match', 'ম্যাচ শুরুর অপেক্ষায়')}</strong>
              <span>{l('The board opens here when play starts.', 'খেলা শুরু হলে এখানে বোর্ড দেখা যাবে।')}</span>
            </div>
          )}
          <div className="watchSide">
            <h4>
              <MessageSquare size={17} />
              {l('Room chat', 'রুমের চ্যাট')}
              {reaction && (
                <span>
                  {room.players[reaction.i]?.name} {reactions[reaction.emoji]}
                </span>
              )}
            </h4>
            {messages.list}
            {!!steps.length && (
              <div className="watchSteps">
                <h4>
                  <Clock size={16} />
                  {l('Recent turns', 'সাম্প্রতিক চাল')}
                </h4>
                {steps.map(({ action: a, name }) => (
                  <div key={a.at} className={'c' + a.by}>
                    <b>{name}</b>
                    <span>
                      {line(a, l)}
                      {a.auto ? ' · ' + l('Auto', 'অটো') : ''}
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
