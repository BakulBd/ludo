import { useEffect, useRef, useState } from 'react'
import { Send, SmilePlus } from 'lucide-react'
import { send, socket } from './net.ts'
import { Avatar } from './avatar.tsx'
import { reactions, type Message } from '../../shared/protocol.ts'
export function Chat({
  code,
  bn,
  turn,
  muted,
}: {
  muted: boolean
  code: string
  bn: boolean
  turn?: string
}) {
  const [items, list] = useState<Message[]>([]),
    [value, write] = useState(''),
    [error, fail] = useState(false),
    [more, setMore] = useState(false),
    [loading, setLoading] = useState(false)
  const [picker, toggle] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const area = useRef<HTMLDivElement>(null)
  const l = (en: string, b: string) => (bn ? b : en)
  function append(messages: Message[], older = false) {
    const container = area.current,
      height = container?.scrollHeight || 0
    list((prev) =>
      Array.from(
        new Map(
          [...prev, ...messages].filter((m) => m.stamp > Date.now() - 604800000).map((m) => [m.id, m]),
        ).values(),
      ).sort((a, b) => a.id - b.id),
    )
    requestAnimationFrame(() => {
      if (container) container.scrollTop = container.scrollHeight - (older ? height : 0)
    })
  }
  async function load(before?: number) {
    const res = await send({ cmd: 'history', code, before })
    if (res.error) {
      fail(true)
      return
    }
    fail(false)
    append(res.messages || [], !!before)
    setMore(res.messages?.length === 60)
  }
  useEffect(() => {
    const arrive = (e: { message: Message; code: string }) => {
      if (code === e.code) append([e.message])
    }
    const sync = () => {
      void load()
    }
    const clear = (c: string) => {
      if (c === code) {
        list([])
        setMore(false)
      }
    }
    socket.on('clearChat', clear).on('message', arrive).on('connect', sync)
    sync()
    return () => {
      socket.off('clearChat', clear).off('message', arrive).off('connect', sync)
    }
  }, [code])
  return (
    <div className="chat">
      <h2>{l('Room chat', 'রুমের চ্যাট')}</h2>
      {turn && <strong>{turn}</strong>}
      <small>
        {l('Visible to room members · Saved for 7 days', 'রুমের সবাই দেখতে পাবেন · ৭ দিন সংরক্ষিত থাকবে')}
      </small>
      <div className="messages" ref={area}>
        {more && <button onClick={() => load(items[0]?.id)}>{l('Earlier messages', 'আগের বার্তা')}</button>}
        {!items.length && <p>{l('Say hello to your friends!', 'বন্ধুদের হ্যালো বলুন!')}</p>}
        {items.map((m) => (
          <div key={m.id}>
            <Avatar i={m.avatar} />
            <div>
              <small>
                {m.name} · {new Date(m.stamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
              </small>
              <span dir="auto">{m.body}</span>
            </div>
          </div>
        ))}
      </div>
      {error && (
        <small role="alert">
          {l('Unable to send or load. Try again shortly.', 'সমস্যা হয়েছে। একটু পরে আবার চেষ্টা করুন।')}
        </small>
      )}
      {muted ? (
        <small>{l('Messaging has been muted by an admin', 'অ্যাডমিন বার্তা পাঠানো বন্ধ করেছেন')}</small>
      ) : (
        <>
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
              if (!value.trim() || loading) return
              setLoading(true)
              const res = await send({ cmd: 'chat', code, body: value.trim() })
              setLoading(false)
              fail(!!res.error)
              if (!res.error) write('')
            }}
          >
            <button
              type="button"
              aria-label={l('Add emoji', 'ইমোজি যোগ করুন')}
              onClick={() => toggle(!picker)}
            >
              <SmilePlus />
            </button>
            <input
              ref={input}
              placeholder={l('Message', 'বার্তা লিখুন')}
              aria-label={l('Message', 'বার্তা')}
              required
              maxLength={400}
              value={value}
              onChange={(e) => write(e.target.value)}
              readOnly={loading}
            />
            <button aria-label={l('Send', 'পাঠান')} disabled={!value.trim() || loading}>
              <Send />
            </button>
          </form>
        </>
      )}
    </div>
  )
}
