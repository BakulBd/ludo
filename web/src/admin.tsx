import { useCallback, useEffect, useRef, useState } from 'react'
import {
  History,
  LayoutDashboard,
  LogOut,
  MessageSquare,
  Radio,
  Server,
  Settings2,
  ShieldCheck,
  Trophy,
  Users,
} from 'lucide-react'
import './admin.css'
import './admin-panel.css'
import { RankingPanel } from './admin-standings.tsx'
import { StaffView, Verification } from './admin-access.tsx'
import { MatchHistory } from './admin-history.tsx'
import { ChatArchive, moderation } from './admin-watch.tsx'
import { LiveRooms } from './admin-live.tsx'
import { Overview } from './admin-overview.tsx'
import { Players } from './admin-players.tsx'
import { Settings } from './admin-settings.tsx'
import { System } from './admin-system.tsx'
import { address, placeOf, Refresh, sections, To, type Desk, type Section } from './admin-shared.tsx'
import { Sky } from './sky.tsx'
import {
  roomsOpen,
  type Report,
  type ReportPart,
  type AdminRoom,
  type Watcher,
} from '../../shared/protocol.ts'
import type { Rules } from '../../shared/game.ts'
function requestAdmin(path: string, body?: object) {
  return fetch(
    '/api/admin/' + path,
    body
      ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }
      : { cache: 'no-store', signal: AbortSignal.timeout?.(12000) },
  )
}
const icons = {
  overview: LayoutDashboard,
  live: Radio,
  players: Users,
  history: History,
  chat: MessageSquare,
  leaderboard: Trophy,
  settings: Settings2,
  system: Server,
}
const names: Record<string, string> = {
  enableSpectators: 'Allow spectators',
  disableSpectators: 'Close public viewing for this room',
  start: 'Start this match',
  pause: 'Pause for up to one minute',
  resume: 'Resume play',
  resetClock: 'Restart the current decision timer',
  dismiss: 'Remove this spectator from the room for good',
  quietAudience: 'Stop spectator emojis',
  allowAudience: 'Allow spectator emojis',
  muteAll: 'Mute all occupied seats',
  unmuteAll: 'Enable chat for all occupied seats',
  clear: 'Delete the chat history for everyone',
  close: 'End this room for everyone',
  remove: 'Remove this player',
  revoke: 'Revoke player session',
  host: 'Transfer host role',
  swap: 'Change player color',
  mode: 'Switch mode',
  shuffle: 'Shuffle teams',
  rules: 'Update lobby rules',
}
export default function Admin() {
  const [place, move] = useState(() => placeOf(location))
  const section = place.section
  // On a phone the menu slides sideways. The open section stays in sight.
  const menu = useCallback(
    (nav: HTMLElement | null) => {
      const item = nav?.querySelector<HTMLElement>('.nav-' + section)
      if (nav && item) nav.scrollLeft = item.offsetLeft - (nav.clientWidth - item.offsetWidth) / 2
    },
    [section],
  )
  useEffect(() => {
    const read = () => move(placeOf(location))
    addEventListener('popstate', read)
    return () => removeEventListener('popstate', read)
  }, [])
  useEffect(() => {
    document.title = sections[section].title + ' · Orbit Ludo admin'
  }, [section])
  const [data, set] = useState<Report>()
  const [loaded, have] = useState<ReadonlySet<ReportPart>>(new Set())
  const [msg, message] = useState('')
  const [refreshMs, setRefreshMs] = useState(6000)
  const [watching, watch] = useState('')
  const receiveRoom = useCallback((room: AdminRoom) => {
    set(
      (previous) =>
        previous && {
          ...previous,
          rooms: previous.rooms.map((r) => (r.watch === room.watch && r.v <= room.v ? room : r)),
        },
    )
  }, [])
  const [interrupted, connectionLost] = useState(false)
  const [challenge, confirmAccess] = useState<{ resolve: (ok: boolean) => void }>()
  const [revision, bump] = useState(0)
  async function api(path: string, body?: object) {
    try {
      let response = await requestAdmin(path, body)
      if (response.status === 428 && data?.role === 'owner') {
        const ok = await new Promise<boolean>((resolve) =>
          confirmAccess((previous) => {
            previous?.resolve(false)
            return { resolve }
          }),
        )
        if (ok) response = await requestAdmin(path, body)
      }
      connectionLost(false)
      return response
    } catch {
      connectionLost(true)
      return
    }
  }
  const sequence = useRef(0)
  const signedIn = useRef(false)
  const refreshing = useRef(false)
  const update = async () => {
    refreshing.current = true
    const request = ++sequence.current
    const parts: ReportPart[] = sections[placeOf(location).section].parts
    try {
      if (!signedIn.current) {
        const status = await api('status')
        if (!status || request !== sequence.current) return
        if (!status.ok || !(await status.json()).authenticated) {
          if (status.status === 503) message('Set ADMIN_HASH on the server.')
          return
        }
      }
      const res = await api('report?parts=' + parts.join(','))
      if (request !== sequence.current) return
      if (!res) return
      if (res.ok) {
        const next: Report = await res.json()
        if (request !== sequence.current) return
        signedIn.current = true
        have((old) => (parts.every((p) => old.has(p)) ? old : new Set([...old, ...parts])))
        set((old) => {
          // Rooms from another section stay until this one asks for them again.
          if (old && next.role === 'owner' && !parts.includes('rooms')) return { ...next, rooms: old.rooms }
          // A report requested before a live frame can arrive afterwards.
          const current = old?.rooms.find((r) => r.watch === watching)
          if (current)
            next.rooms = next.rooms.map((r) => {
              if (r.watch !== current.watch) return r
              const behind =
                r.v < current.v ||
                (r.v === current.v &&
                  (r.game?.controls?.revision ?? 0) < (current.game?.controls?.revision ?? 0))
              return behind ? current : r
            })
          return next
        })
      } else {
        signedIn.current = false
        set(undefined)
        have(new Set())
        if (res.status === 503) message('Set ADMIN_HASH on the server.')
      }
    } catch {
      connectionLost(true)
    } finally {
      if (request === sequence.current) refreshing.current = false
    }
  }
  useEffect(() => {
    void update()
    const refresh = () => {
      if (!document.hidden && !refreshing.current) void update()
    }
    const id = refreshMs ? setInterval(refresh, refreshMs) : undefined
    document.addEventListener('visibilitychange', refresh)
    return () => {
      clearInterval(id)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [refreshMs, watching, section])
  const [waiting, setWaiting] = useState('')
  const [feedback, setFeedback] = useState<{ code: string; text: string }>()
  useEffect(() => {
    if (!feedback) return
    const timer = setTimeout(() => setFeedback(undefined), 7000)
    return () => clearTimeout(timer)
  }, [feedback])
  useEffect(() => {
    if (!msg || !data) return
    const timer = setTimeout(() => message(''), 9000)
    return () => clearTimeout(timer)
  }, [msg, data])
  async function manage(r: AdminRoom, cmd: string, a = 0, b = 0, rules?: Rules, watcher?: Watcher) {
    const description =
      cmd === 'mute'
        ? r.players[a]?.muted
          ? 'Unmute'
          : 'Mute'
        : cmd === 'lock'
          ? r.locked
            ? 'Unlock lobby'
            : 'Lock lobby'
          : names[cmd] || cmd
    if (
      waiting ||
      !confirm(
        r.code +
          ' · ' +
          description +
          (['remove', 'revoke', 'mute', 'host'].includes(cmd) ? ' · ' + r.players[a]?.name : '') +
          (watcher ? ' · ' + watcher.name : '') +
          '?',
      )
    )
      return
    setWaiting(r.code)
    setFeedback(undefined)
    const res = await api('manage', {
      code: r.code,
      v: r.v,
      cmd,
      a,
      b,
      rules,
      match: r.game?.id,
      watcher: watcher?.id,
      muted: !!r.players[a]?.muted,
      swaps: r.game?.controls?.swaps ?? 0,
    })
    const text = !res
      ? 'Connection interrupted. Refresh to verify.'
      : res.ok
        ? 'Saved' + ' · ' + description
        : res.status === 428
          ? 'Not confirmed. Nothing was changed.'
          : 'Room changed. Check before retrying.'
    if (res?.ok && cmd === 'clear') moderation.dispatchEvent(new Event('clear'))
    setFeedback({ code: r.code, text })
    if (res) {
      message('')
      await update()
    }
    setWaiting('')
  }
  async function signOut() {
    const res = await api('logout', {})
    if (!res) return
    if (!res.ok && res.status !== 401) return message('Could not sign out. Try again.')
    ++sequence.current
    signedIn.current = false
    refreshing.current = false
    set(undefined)
    have(new Set())
    setFeedback(undefined)
    watch('')
    message('')
  }
  const ready = sections[section].parts.every((p: ReportPart) => loaded.has(p))
  const desk: Desk | undefined = data && {
    data,
    interrupted,
    place,
    waiting,
    feedback,
    watching,
    watch,
    receiveRoom,
    api,
    update,
    tell: message,
    manage,
  }
  async function erase(player: { id: number }) {
    if (
      !confirm(
        'Verified request? Erase this identity and its chat across archived matches? This cannot be undone.',
      )
    )
      return
    const response = await api('erase', { id: player.id })
    if (response?.ok) {
      bump((v) => v + 1)
      moderation.dispatchEvent(new Event('clear'))
      await update()
    } else message('Erasure unavailable. Check for an active seat and retry.')
  }
  const notice = interrupted ? (
    <p role="alert">Connection interrupted. Refresh to verify changes.</p>
  ) : (
    msg && <p role="alert">{msg}</p>
  )
  return (
    <>
      <Sky />
      <main className={'admin app' + (data?.role === 'owner' ? ' withNav' : '')}>
        {challenge && (
          <Verification
            submit={async (body) => (await requestAdmin('reauth', body)).ok}
            done={(ok) => {
              confirmAccess(undefined)
              challenge.resolve(ok)
            }}
          />
        )}
        <header>
          <h2>
            Orbit <em>Ludo</em> · Admin
          </h2>
          {data && (
            <div className="adminTools">
              <span className={roomsOpen(data.policy, data.health.at) ? 'accepting' : 'holding'}>
                {roomsOpen(data.policy, data.health.at) ? 'Open' : 'Room creation on hold'}
              </span>
              <select
                aria-label="Auto refresh"
                value={refreshMs}
                onChange={(e) => setRefreshMs(+e.target.value)}
              >
                {[3000, 6000, 15000, 0].map((rate) => (
                  <option key={rate} value={rate}>
                    {rate ? 'Every ' + rate / 1000 + 's' : 'Manual'}
                  </option>
                ))}
              </select>
              <Refresh aria-label="Refresh" title="Refresh" size={17} run={update} />
              <button aria-label="Sign out" title="Sign out" onClick={() => void signOut()}>
                <LogOut size={17} />
              </button>
            </div>
          )}
        </header>
        {!data || !desk ? (
          <>
            {notice}
            <form
              className="panel signInForm"
              onSubmit={async (e) => {
                e.preventDefault()
                const res = await api('login', {
                  username: new FormData(e.currentTarget).get('username'),
                  password: new FormData(e.currentTarget).get('password'),
                })
                if (!res) return
                if (res.ok) {
                  message('')
                  void update()
                } else message('Access denied or rate limited')
              }}
            >
              <h3 className="adminTitle">
                <ShieldCheck />
                Admin sign in
              </h3>
              <input
                aria-label="Username"
                className="code"
                name="username"
                placeholder="Username"
                autoComplete="username"
                required
              />
              <input
                type="password"
                className="code"
                name="password"
                aria-label="Admin password"
                autoComplete="current-password"
                placeholder="Admin password"
                required
              />
              <button className="gold">Sign in</button>
            </form>
          </>
        ) : data.role !== 'owner' ? (
          <>
            {notice}
            <StaffView
              {...{ data, interrupted, feedback }}
              refresh={update}
              mute={(room, seat) => manage(room, 'mute', seat)}
            />
          </>
        ) : (
          <>
            <nav className="adminNav" aria-label="Admin sections" ref={menu}>
              {(Object.keys(sections) as Section[]).map((key) => {
                const Icon = icons[key]
                return (
                  <To
                    key={key}
                    href={address(key)}
                    aria-current={key === section ? 'page' : undefined}
                    className={'nav-' + key}
                  >
                    <Icon size={18} aria-hidden="true" />
                    {sections[key].title}
                    {key === 'overview' && data.inbox > 0 && (
                      <b className="navBadge" aria-label={data.inbox + ' to review'}>
                        {data.inbox > 99 ? '99+' : data.inbox}
                      </b>
                    )}
                  </To>
                )
              })}
            </nav>
            <div className="adminBody" data-section={section}>
              <h1>{sections[section].title}</h1>
              {notice}
              {!ready ? (
                <p role="status">Loading…</p>
              ) : section === 'overview' ? (
                <Overview desk={desk} />
              ) : section === 'live' ? (
                <LiveRooms desk={desk} />
              ) : section === 'players' ? (
                <Players desk={desk} />
              ) : section === 'history' ? (
                <section className="matchStats">
                  <MatchHistory key={revision} refresh={update} now={data.health.at} erase={erase} />
                </section>
              ) : section === 'chat' ? (
                <ChatArchive refresh={update} />
              ) : section === 'leaderboard' ? (
                <RankingPanel api={api} />
              ) : section === 'settings' ? (
                <Settings desk={desk} />
              ) : (
                <System desk={desk} names={names} />
              )}
            </div>
          </>
        )}
      </main>
    </>
  )
}
