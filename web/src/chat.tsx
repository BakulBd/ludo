import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { ArrowDown, Send, ShieldCheck, SmilePlus } from 'lucide-react'
import { send, socket } from './net.ts'
import { Avatar } from './avatar.tsx'
import { reactions, type Message } from '../../shared/protocol.ts'
export function Chat({
  code,
  turn,
  phrases,
  muted,
  online,
  draft,
  mutes,
  seated,
  openPerson,
  unmute,
}: {
  mutes: string[]
  seated: { who: string; name: string }[]
  openPerson: (who: string) => void
  unmute: (who: string) => void
  online: boolean
  draft: { value: string; action?: ReturnType<typeof crypto.randomUUID> }
  muted: boolean
  code: string
  turn?: ReactNode
  phrases: string[]
}) {
  const [items, list] = useState<Message[]>([]),
    [value, setValue] = useState(draft.value),
    [error, fail] = useState(''),
    [historyError, historyFailed] = useState(false),
    [pending, setPending] = useState(0),
    [fetching, setFetching] = useState(false),
    [more, setMore] = useState(false),
    [loading, setLoading] = useState(false)
  const [picker, toggle] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const generation = useRef(0)
  const unsure = useRef<{ text: string; action: ReturnType<typeof crypto.randomUUID> }>(undefined)
  const serverOffset = useRef(0)
  const area = useRef<HTMLDivElement>(null)
  const scroll = useRef<number | 'bottom' | null>(null)
  // The socket listeners outlive a render.
  const muteList = useRef(mutes)
  muteList.current = mutes
  function write(text: string) {
    draft.value = text
    draft.action = undefined
    setValue(text)
    fail('')
  }
  function bottom() {
    const el = area.current
    if (el) el.scrollTop = el.scrollHeight
    setPending(0)
  }
  useLayoutEffect(() => {
    const el = area.current
    if (el && scroll.current !== null)
      el.scrollTop = el.scrollHeight - (scroll.current === 'bottom' ? 0 : scroll.current)
    scroll.current = null
  }, [items])
  function append(messages: Message[], older = false) {
    const container = area.current,
      height = container?.scrollHeight || 0
    const cutoff = Date.now() + serverOffset.current - 604800000
    if (older && container) scroll.current = height - container.scrollTop
    else if (
      scroll.current === 'bottom' ||
      !container ||
      height - container.scrollTop - container.clientHeight < 44 ||
      messages.some((m) => m.mine)
    ) {
      scroll.current = 'bottom'
      setPending(0)
    } else {
      const heard = messages.filter((m) => !m.who || !muteList.current.includes(m.who)).length
      if (heard) setPending((n) => n + heard)
    }
    list((prev) =>
      Array.from(
        new Map([...prev, ...messages].filter((m) => m.stamp > cutoff).map((m) => [m.id, m])).values(),
      ).sort((a, b) => a.id - b.id),
    )
  }
  async function load(before?: number) {
    if (!online || !socket.connected) return
    setFetching(true)
    const request = generation.current
    const res = await send({ cmd: 'history', code, before })
    if (request !== generation.current) return
    setFetching(false)
    historyFailed(!!res.error)
    if (res.error) return
    serverOffset.current = res.time - Date.now()
    if (!before) {
      // A moderator may have cleared the room while we were offline.
      // The server's latest page supersedes our pre-disconnect copy.
      list([])
      scroll.current = 'bottom'
      setPending(0)
    }
    append(res.messages || [], !!before)
    setMore(res.messages?.length === 60)
  }
  useEffect(() => {
    const arrive = (e: { message: Message; code: string }) => {
      if (code === e.code) {
        serverOffset.current = e.message.stamp - Date.now()
        append([e.message])
      }
    }
    const remove = (e: { code: string; id: number }) => {
      if (e.code === code) list((items) => items.filter((m) => m.id !== e.id))
    }
    const clear = (c: string) => {
      if (c === code) {
        generation.current++
        list([])
        setPending(0)
        setFetching(false)
        setMore(false)
      }
    }
    // The parent restores room membership first. A socket connection by
    // itself does not grant access to this room's chat history.
    socket.on('clearChat', clear).on('removeChat', remove).on('message', arrive)
    if (online) void load()
    const purge = window.setInterval(() => {
      const cutoff = Date.now() + serverOffset.current - 604800000
      list((prev) => (prev.length && prev[0].stamp <= cutoff ? prev.filter((m) => m.stamp > cutoff) : prev))
    }, 60000)
    return () => {
      generation.current++
      clearInterval(purge)
      socket.off('clearChat', clear).off('removeChat', remove).off('message', arrive)
    }
  }, [code, online])
  const shown = items.filter((m) => m.mine || !m.who || !mutes.includes(m.who))
  const quiet = seated.filter((p) => mutes.includes(p.who))
  async function deliver(body: string, action: ReturnType<typeof crypto.randomUUID>) {
    if (loading || !online || !socket.connected) return
    setLoading(true)
    const res = await send({ cmd: 'chat', code, body }, action)
    setLoading(false)
    fail(res.error || '')
    return !res.error
  }
  // Tapping the same phrase after a lost reply is a retry, not a second message.
  async function quick(text: string) {
    const action = unsure.current?.text === text ? unsure.current.action : crypto.randomUUID()
    unsure.current = { text, action }
    if (await deliver(text, action)) unsure.current = undefined
  }
  return (
    <div className="chat">
      <div className="chatHead">
        <h2>Room chat</h2>
        {turn}
      </div>
      <small>{'Room members & moderators · Up to 7 days'}</small>
      <div
        className="messages"
        role="log"
        aria-live="polite"
        ref={area}
        onScroll={(e) => {
          const el = e.currentTarget
          if (pending && el.scrollHeight - el.scrollTop - el.clientHeight < 32) setPending(0)
        }}
      >
        {online && historyError && (
          <button className="historyLink" onClick={() => load(items[0]?.id)}>
            Retry loading chat
          </button>
        )}
        {more && !historyError && (
          <button className="historyLink" disabled={fetching} onClick={() => load(items[0]?.id)}>
            Earlier messages
          </button>
        )}
        {online && !historyError && !fetching && !shown.length && <p>Say hello to your friends!</p>}
        {shown.map((m) => (
          <div key={m.id} className={m.mine ? 'sent' : m.staff ? 'received fromStaff' : 'received'}>
            {m.staff ? (
              <span className="staffBadge">
                <ShieldCheck size={20} aria-hidden="true" />
              </span>
            ) : !m.mine && seated.some((p) => p.who === m.who) ? (
              <button
                type="button"
                className="faceButton"
                aria-label={'Options for ' + m.name}
                onClick={() => openPerson(m.who!)}
              >
                <Avatar i={m.avatar} photo={m.photo} />
              </button>
            ) : (
              <Avatar i={m.avatar} photo={m.photo} />
            )}
            <div>
              <small>
                {m.mine ? 'You' : m.name} ·{' '}
                <time dateTime={new Date(m.stamp).toISOString()}>
                  {new Date(m.stamp).toLocaleTimeString('en', {
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </time>
              </small>
              <span dir="auto">{m.body}</span>
            </div>
          </div>
        ))}
      </div>
      {quiet.map((p) => (
        <p key={p.who} className="mutedNote">
          <span>
            You muted <b dir="auto">{p.name}</b>
          </span>
          <button type="button" onClick={() => unmute(p.who)}>
            Unmute
          </button>
        </p>
      ))}
      {pending > 0 && (
        <button className="jumpChat" onClick={bottom}>
          <ArrowDown size={16} />
          {pending} new
        </button>
      )}
      {!online ? (
        <small role="status">Reconnecting… Your draft is safe.</small>
      ) : (
        error && (
          <small role="alert">
            {error === 'slow'
              ? 'Sending too quickly. Try again in a few seconds.'
              : 'Message not confirmed. Try again.'}
          </small>
        )
      )}
      {muted ? (
        <small>Messaging is muted for this seat</small>
      ) : (
        <>
          {!picker && !value && (
            <div className="phrases" role="group" aria-label="Quick messages">
              {phrases.map((text) => (
                <button
                  key={text}
                  type="button"
                  disabled={loading || !online}
                  onClick={() => void quick(text)}
                >
                  {text}
                </button>
              ))}
            </div>
          )}
          {picker && (
            <div className="chatEmoji">
              {[...reactions, '👍', '😍', '🤝', '🥳', '😅', '💪', '🚀', '🤩', '🎲', '🤭', '🙏', '⭐'].map(
                (v) => (
                  <button
                    key={v}
                    onClick={() => {
                      if (value.length + v.length <= 400) write(value + v)
                      toggle(false)
                      input.current?.focus()
                    }}
                  >
                    {v}
                  </button>
                ),
              )}
            </div>
          )}
          <form
            onSubmit={async (e) => {
              e.preventDefault()
              if (!value.trim()) return
              const action = (draft.action ??= crypto.randomUUID())
              if ((await deliver(value.trim(), action)) && draft.action === action) write('')
            }}
          >
            <button
              type="button"
              disabled={loading}
              aria-expanded={picker}
              aria-label="Add emoji"
              onClick={() => toggle(!picker)}
            >
              <SmilePlus />
            </button>
            <input
              ref={input}
              enterKeyHint="send"
              placeholder="Message"
              aria-label="Message"
              required
              maxLength={400}
              value={value}
              onChange={(e) => write(e.target.value)}
              readOnly={loading}
            />
            <button
              aria-label="Send"
              disabled={!value.trim() || loading || !online}
              onPointerDown={(e) => e.preventDefault()}
            >
              <Send />
            </button>
          </form>
        </>
      )}
    </div>
  )
}
