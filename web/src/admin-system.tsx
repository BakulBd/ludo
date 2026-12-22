import { useCallback, useEffect, useRef, useState } from 'react'
import { Download, KeyRound, LogOut } from 'lucide-react'
import { Health } from './admin-health.tsx'
import { csv } from './admin-export.ts'
import { read, Refresh, save, when, type Desk } from './admin-shared.tsx'
import type { Activity, SignIns } from '../../shared/protocol.ts'

const outcomes = {
  ok: 'Signed in',
  failed: 'Wrong name or password',
  blocked: 'Blocked after too many tries',
  confirmed: 'Password confirmed',
}
const roles = { owner: 'Owner', moderator: 'Moderator', viewer: 'Viewer' }
function StaffSignIns({ desk }: { desk: Desk }) {
  const { data, api, update, tell } = desk
  const [report, set] = useState<SignIns>()
  const [error, fail] = useState(false)
  const [filter, choose] = useState<'all' | 'problems'>('all')
  const [limit, more] = useState(8)
  const load = useCallback(async (signal?: AbortSignal) => {
    try {
      const next = await read<SignIns>('signins', signal)
      if (signal?.aborted) return
      set(next)
      fail(false)
    } catch {
      if (!signal?.aborted) fail(true)
    }
  }, [])
  useEffect(() => {
    const abort = new AbortController()
    void load(abort.signal)
    return () => abort.abort()
  }, [load, data.health.at])
  async function end(id?: string) {
    if (
      !confirm(
        id
          ? 'Sign out this session?'
          : 'Sign out everywhere? This ends every staff session, including this one.',
      )
    )
      return
    const res = await api('signout', id ? { id } : {})
    tell(res?.ok ? 'Signed out' : 'Could not sign out. Try again.')
    await update()
    if (res?.ok) await load()
  }
  const rows = report?.log.filter((r) => filter === 'all' || r.result === 'failed' || r.result === 'blocked')
  return (
    <section className="matchStats signIns">
      <div className="serverTitle">
        <h3>
          <KeyRound size={20} aria-hidden="true" />
          Staff sign-ins
        </h3>
        <button className="back danger" disabled={!report} onClick={() => void end()}>
          <LogOut size={16} />
          Sign out everywhere
        </button>
      </div>
      {error && <p role="alert">Could not refresh sign-ins.</p>}
      {report?.sessions.map((s) => (
        <div className="signIn" key={s.id}>
          <span>
            <b>
              {roles[s.role]} {s.current && <em>This device</em>}
            </b>
            <small>
              {s.device} · Network {s.network}
            </small>
          </span>
          <small>
            Since {when(s.started)}
            <br />
            Ends {when(s.expires)}
          </small>
          {!s.current && (
            <button className="back" onClick={() => void end(s.id)}>
              Sign out
            </button>
          )}
        </div>
      ))}
      <div className="roomsHeading">
        <div className="ops roomFilters">
          {(['all', 'problems'] as const).map((k) => (
            <button key={k} className="back" aria-pressed={filter === k} onClick={() => choose(k)}>
              {k === 'all' ? 'All tries' : 'Failed only'}
            </button>
          ))}
        </div>
        <button
          className="back"
          disabled={!rows?.length}
          onClick={() =>
            save(
              'sign-ins.csv',
              csv([
                ['Time UTC', 'Result', 'Account', 'Device', 'Network'],
                ...rows!.map((r) => [
                  new Date(r.stamp).toISOString(),
                  outcomes[r.result],
                  r.role && roles[r.role],
                  r.device,
                  r.network,
                ]),
              ]),
            )
          }
        >
          <Download size={16} />
          CSV
        </button>
      </div>
      {rows?.slice(0, limit).map((r) => (
        <div className="log" key={r.id} data-problem={r.result === 'failed' || r.result === 'blocked'}>
          <small>{when(r.stamp)}</small>
          <b>{r.role ? roles[r.role] : 'Unknown name'}</b>
          <span>{outcomes[r.result]}</span>
          <span>
            {r.device} · Network {r.network}
          </span>
        </div>
      ))}
      {rows && !rows.length && <p className="adminEmpty">No sign-ins to show</p>}
      {rows && rows.length > limit && (
        <button className="back loadMore" onClick={() => more(limit + 20)}>
          Show more · {limit}/{rows.length}
        </button>
      )}
      <small className="adminNote">
        Kept for 30 days. A session lasts 8 hours and survives an update of the game. Changing the password
        ends it. Network is a code for the internet connection, not its address.
      </small>
    </section>
  )
}
const kinds = {
  '': 'Everything',
  admin: 'Staff actions',
  created: 'Rooms created',
  joins: 'Joins',
  matches: 'Matches started',
  finished: 'Winners',
}
const events: Record<string, string> = {
  admin: 'Staff',
  created: 'Room created',
  joins: 'Joined',
  matches: 'Match',
  finished: 'Winner',
}
function ActivityLog({ names }: { names: Record<string, string> }) {
  const [kind, pick] = useState('')
  const [search, edit] = useState('')
  const [result, set] = useState<{ items: Activity[]; more: boolean }>()
  const [error, fail] = useState(false)
  const ticket = useRef(0)
  const q = search.trim()
  const load = useCallback(async (kind: string, q: string, before?: number) => {
    const mine = ++ticket.current
    try {
      const next = await read<{ items: Activity[]; more: boolean }>(
        'activity?' + new URLSearchParams({ kind, q, ...(before && { before: String(before) }) }),
      )
      if (mine !== ticket.current) return
      set((old) => (before && old ? { ...next, items: [...old.items, ...next.items] } : next))
      fail(false)
    } catch {
      if (mine === ticket.current) fail(true)
    }
  }, [])
  useEffect(() => {
    const timer = setTimeout(() => void load(kind, q), q ? 300 : 0)
    return () => {
      clearTimeout(timer)
      ticket.current++
    }
  }, [load, kind, q])
  const text = ({ activity, details }: Activity) => {
    const [op, ...rest] = details.split(' · ')
    return activity === 'admin' && Object.hasOwn(names, op) ? [names[op], ...rest].join(' · ') : details
  }
  async function download() {
    try {
      const all = await read<{ items: Activity[] }>('activity?' + new URLSearchParams({ kind, q, all: '1' }))
      save(
        'activity.csv',
        csv([
          ['Time UTC', 'Room', 'Event', 'Details'],
          ...all.items.map((h) => [
            new Date(h.stamp).toISOString(),
            h.code,
            events[h.activity] ?? h.activity,
            text(h),
          ]),
        ]),
      )
    } catch {
      fail(true)
    }
  }
  return (
    <section className="matchStats activityLog">
      <div className="serverTitle">
        <h3>Activity · 7 days</h3>
        <button className="back" disabled={!result?.items.length} onClick={() => void download()}>
          <Download size={16} />
          CSV
        </button>
      </div>
      <div className="lookup">
        <input
          type="search"
          value={search}
          maxLength={80}
          placeholder="Room, name or action"
          aria-label="Search activity"
          onChange={(e) => edit(e.target.value)}
        />
        <select aria-label="Kind of activity" value={kind} onChange={(e) => pick(e.target.value)}>
          {Object.entries(kinds).map(([k, label]) => (
            <option key={k} value={k}>
              {label}
            </option>
          ))}
        </select>
        <Refresh className="back" run={() => load(kind, q)}>
          Refresh
        </Refresh>
      </div>
      {error && <p role="alert">Could not load activity. Try again.</p>}
      {result?.items.map((h) => (
        <div className="log" key={h.id}>
          <small>{when(h.stamp)}</small>
          <b>{h.code}</b>
          <span>{events[h.activity] ?? h.activity}</span>
          <span>{text(h)}</span>
        </div>
      ))}
      {result && !result.items.length && (
        <p className="adminEmpty" role="status">
          No matching activity
        </p>
      )}
      {result?.more && (
        <button className="back loadMore" onClick={() => void load(kind, q, result.items.at(-1)!.id)}>
          Earlier activity
        </button>
      )}
    </section>
  )
}
export function System({ desk, names }: { desk: Desk; names: Record<string, string> }) {
  const { data, interrupted, api, tell } = desk
  return (
    <>
      <Health data={data} interrupted={interrupted} />
      <StaffSignIns desk={desk} />
      <ActivityLog names={names} />
      <section className="matchStats">
        <h3>Full report</h3>
        <small>
          Live rooms, all-time numbers, saved dice settings and recent activity in one file for your own
          analysis.
        </small>
        <div className="ops">
          <button
            className="back"
            onClick={async () => {
              const res = await api('report')
              if (res?.ok) save('report.json', JSON.stringify(await res.json(), null, 2), 'application/json')
              else tell('Could not create the report. Try again.')
            }}
          >
            <Download size={16} />
            Export JSON
          </button>
        </div>
      </section>
    </>
  )
}
