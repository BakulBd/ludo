import { useEffect, useEffectEvent, useState } from 'react'
import { Archive, Bug, Check, Flag, KeyRound, MemoryStick, ServerCrash, type LucideIcon } from 'lucide-react'
import { Avatar } from './avatar.tsx'
import { address, read, To, when, type Desk } from './admin-shared.tsx'
import {
  banDays,
  reasonKeys,
  reasons,
  type AlertKind,
  type Ban,
  type BanDays,
  type BanNotice,
  type Inbox,
  type Reason,
} from '../../shared/safety.ts'

const icons: Record<AlertKind, LucideIcon> = {
  server: ServerCrash,
  crash: Bug,
  signin: KeyRound,
  memory: MemoryStick,
  backup: Archive,
}
const titles: Record<AlertKind, string> = {
  server: 'Server error',
  crash: 'The game crashed for a player',
  signin: 'Failed staff sign-ins',
  memory: 'High memory',
  backup: 'Missing backup',
}
export function useInbox({ data }: Desk) {
  const [done, showDone] = useState(false)
  const [result, set] = useState<{ done: boolean; inbox?: Inbox }>()
  const [again, retry] = useState(0)
  useEffect(() => {
    const abort = new AbortController()
    read<Inbox>('inbox' + (done ? '?done=1' : ''), abort.signal)
      .then((inbox) => set({ done, inbox }))
      .catch(() => !abort.signal.aborted && set((old) => (old?.done === done ? old : { done })))
    return () => abort.abort()
  }, [done, again, data.health.at])
  return { done, showDone, result, reload: () => retry((n) => n + 1) }
}
const times = (n: number) => (n === 1 ? '' : ' · ' + n + ' times')
export function InboxPanel({
  desk,
  done,
  showDone,
  result,
  reload,
}: { desk: Desk } & ReturnType<typeof useInbox>) {
  const [busy, wait] = useState(false)
  const inbox = result?.done === done ? result.inbox : undefined
  async function settle(kind: 'report' | 'alert', id: number, last: number) {
    if (busy) return
    wait(true)
    const res = await desk.api('inbox', { kind, id, last })
    wait(false)
    if (!res?.ok) desk.tell('This changed meanwhile. Check it again.')
    reload()
    await desk.update()
  }
  const doneButton = (kind: 'report' | 'alert', id: number, last: number, about: string) =>
    !done && (
      <button
        type="button"
        className="back"
        disabled={busy}
        aria-label={'Mark as done · ' + about}
        onClick={() => void settle(kind, id, last)}
      >
        <Check size={16} aria-hidden="true" />
        Done
      </button>
    )
  return (
    <div className="inbox">
      {result && !inbox && <p role="alert">Could not load reports and alerts. They retry by themselves.</p>}
      {inbox && inbox.reports.length + inbox.alerts.length > 0 && (
        <ul>
          {inbox.reports.map((r) => (
            <li key={'r' + r.id} data-level="serious">
              <Avatar i={r.avatar} />
              <span>
                <b>
                  <Flag size={14} aria-hidden="true" /> <bdi>{r.name}</bdi> was reported by {r.people}{' '}
                  {r.people === 1 ? 'person' : 'people'}
                </b>
                <small>
                  {reasonKeys
                    .filter((k) => r.reasons[k])
                    .map((k) => reasons[k] + (r.reasons[k]! > 1 ? ' ×' + r.reasons[k] : ''))
                    .join(', ')}
                  {' · Room ' + r.room + ' · ' + when(r.last)}
                </small>
              </span>
              <div className="inboxTools">
                {r.player ? (
                  <To className="back" href={address('players', String(r.player))}>
                    Open player
                  </To>
                ) : (
                  <small>Records expired</small>
                )}
                {doneButton('report', r.id, r.last, r.name)}
              </div>
            </li>
          ))}
          {inbox.alerts.map((a) => {
            const Icon = icons[a.kind]
            return (
              <li key={'a' + a.id} data-level={a.kind === 'crash' ? 'warning' : 'serious'}>
                <Icon size={20} aria-hidden="true" />
                <span>
                  <b>{titles[a.kind] + times(a.n)}</b>
                  <small>
                    {a.text} · {when(a.last)}
                  </small>
                </span>
                <div className="inboxTools">
                  {a.kind === 'signin' && (
                    <To className="back" href={address('system')}>
                      Review
                    </To>
                  )}
                  {doneButton('alert', a.id, a.last, titles[a.kind])}
                </div>
              </li>
            )
          })}
        </ul>
      )}
      {done && inbox && !inbox.reports.length && !inbox.alerts.length && (
        <p>Nothing was marked as done in the last 30 days.</p>
      )}
      <div className="inboxFoot">
        <button type="button" className="textButton" aria-pressed={done} onClick={() => showDone(!done)}>
          {done ? 'Show open items' : 'Show finished items'}
        </button>
        {inbox && !inbox.webhook && !done && (
          <small>Add ADMIN_ALERT_WEBHOOK on the server to get these in Discord too.</small>
        )}
      </div>
    </div>
  )
}
export const banState = ({ until, reason }: BanNotice) =>
  'Banned ' + (until ? 'until ' + when(until) : 'permanently') + ' · ' + reasons[reason]
export async function liftBan(desk: Desk, id: number, name: string) {
  if (!confirm('Let ' + (name || 'this player') + ' play online again?')) return
  const res = await desk.api('unban', { id })
  desk.tell(res?.ok ? 'Ban lifted' : 'Not saved. Try again.')
  await desk.update()
}
const lengths: Record<BanDays, string> = { 1: '1 day', 7: '7 days', 30: '30 days', 0: 'Permanent' }
export function BanForm({
  desk,
  player,
  name,
  guest,
  done,
}: {
  desk: Desk
  player: number
  name: string
  guest: boolean
  done: () => void
}) {
  const [days, last] = useState<BanDays>(1)
  const [reason, because] = useState<Reason>('chat')
  const [busy, wait] = useState(false)
  return (
    <form
      className="banForm"
      onSubmit={async (e) => {
        e.preventDefault()
        if (busy) return
        wait(true)
        const res = await desk.api('ban', { player, days, reason })
        wait(false)
        desk.tell(res?.ok ? name + ' is banned' : 'Not saved. Try again.')
        if (res?.ok) done()
        await desk.update()
      }}
    >
      <fieldset>
        <legend>How long?</legend>
        <div className="tabs">
          {banDays.map((n) => (
            <button
              key={n}
              type="button"
              className={days === n ? 'on' : ''}
              aria-pressed={days === n}
              onClick={() => last(n)}
            >
              {lengths[n]}
            </button>
          ))}
        </div>
      </fieldset>
      <label>
        Reason, shown to the player
        <select value={reason} onChange={(e) => because(e.target.value as Reason)}>
          {reasonKeys.map((k) => (
            <option key={k} value={k}>
              {reasons[k]}
            </option>
          ))}
        </select>
      </label>
      <small>
        They leave their room at once and cannot play or watch online.{' '}
        {guest
          ? 'This is a web guest. A guest who clears the browser’s cookies gets around the ban.'
          : 'The ban follows their Discord account.'}
      </small>
      <button className="gold" disabled={busy}>
        Ban {name}
      </button>
    </form>
  )
}
export function Banned({ desk }: { desk: Desk }) {
  const [items, set] = useState<Ban[] | 'failed'>()
  const load = useEffectEvent((signal?: AbortSignal) =>
    read<{ items: Ban[] }>('bans', signal)
      .then((r) => set(r.items))
      .catch(() => !signal?.aborted && set((old) => (Array.isArray(old) ? old : 'failed'))),
  )
  useEffect(() => {
    const abort = new AbortController()
    void load(abort.signal)
    return () => abort.abort()
  }, [desk.data.health.at])
  if (!items) return <p role="status">Loading…</p>
  if (items === 'failed') return <p role="alert">Could not load bans. Try refresh.</p>
  if (!items.length) return <p className="adminEmpty">Nobody is banned. Open a player to ban them.</p>
  return (
    <ul className="banList">
      {items.map((b) => (
        <li key={b.id}>
          <span>
            <b>{b.name ? <bdi>{b.name}</bdi> : 'Erased player'}</b>
            <small>
              {banState(b)} · since {when(b.created)}
            </small>
          </span>
          {b.player && (
            <To className="back" href={address('players', String(b.player))}>
              Open player
            </To>
          )}
          <button className="back" onClick={() => void liftBan(desk, b.id, b.name).then(() => load())}>
            Lift ban
          </button>
        </li>
      ))}
    </ul>
  )
}
