import { RankingPanel } from './admin-standings.tsx'
import { Outcomes } from './admin-metrics.tsx'
import { StaffView, Verification } from './admin-access.tsx'
import {
  History,
  Eye,
  RefreshCw,
  Download,
  SlidersHorizontal,
  ShieldCheck,
  Radio,
  Users,
  Gamepad2,
  MessageSquare,
  Clock,
  Trophy,
  Dices,
  House,
  DoorOpen,
  Activity,
  Crown,
  LogIn,
  Flag,
  Swords,
  Settings2,
  Network,
} from 'lucide-react'
import './admin.css'
import { MatchHistory } from './admin-history.tsx'
import { ChatArchive, Watch, moderation } from './admin-watch.tsx'
import { Sources, SeatSource, playerSearch } from './admin-sources.tsx'
import { playerCsv } from './admin-export.ts'
import { Health, isSlow, PlayerPing } from './admin-health.tsx'
import { DiceEditor, invalidWeights } from './admin-odds.tsx'
import { chance, totalWeight, weightInput, weightPayload } from '../../shared/odds.ts'
import { useEffect, useState, useRef } from 'react'
import { Sky } from './sky.tsx'
import { Avatar } from './avatar.tsx'
import { AudienceList } from './audience.tsx'
import type { Report, AdminRoom, PlayerStats, Watcher } from '../../shared/protocol.ts'
import { colors, count, seats, defaults, type Rules } from '../../shared/game.ts'
function platforms(room: AdminRoom) {
  const sources = room.arrivals.map(
    (visit, i) =>
      room.links[i]?.platform ?? (visit ? (visit.source === 'Discord' ? 'Discord' : 'Web') : undefined),
  )
  const discord = sources.includes('Discord')
  return discord && sources.includes('Web')
    ? 'Web + Discord'
    : discord
      ? 'Discord'
      : sources.includes('Web')
        ? 'Web'
        : room.discord
          ? 'Discord'
          : 'Web'
}
const statIcons = [
  Radio,
  DoorOpen,
  Gamepad2,
  House,
  LogIn,
  Users,
  Dices,
  Swords,
  Settings2,
  Crown,
  Trophy,
  Flag,
  Network,
  MessageSquare,
  Clock,
  Activity,
]
function requestAdmin(path: string, body?: object) {
  return fetch(
    '/api/admin/' + path,
    body
      ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }
      : { cache: 'no-store', signal: AbortSignal.timeout?.(12000) },
  )
}
type LiveProps = {
  room: AdminRoom
  submit: (data: object) => Promise<boolean>
}
function Distribution({
  stats,
}: {
  stats: Pick<PlayerStats, 'faces' | 'autoRolls' | 'blocked' | 'moves' | 'bonus'>
}) {
  const total = totalWeight(stats.faces)
  const max = Math.max(1, ...stats.faces)
  return (
    <div className="distribution">
      <div className="rollChart">
        {stats.faces.map((n, i) => (
          <div key={i}>
            <span aria-label={String(i + 1)}>{String.fromCodePoint(0x2680 + i)}</span>
            <strong>{n.toLocaleString()}</strong>
            <i>
              <i style={{ width: (n / max) * 100 + '%' }} />
            </i>
            <small>{total ? chance(n, stats.faces) : '–'}</small>
          </div>
        ))}
      </div>
      <div className="metrics">
        {[
          ['Rolls', total],
          ['Auto rolls', stats.autoRolls],
          ['No move', stats.blocked],
          ['Moves', stats.moves],
          ['Bonus', stats.bonus],
        ].map(([label, n]) => (
          <span key={label}>
            {label} <b>{n.toLocaleString()}</b>
          </span>
        ))}
      </div>
    </div>
  )
}
function MatchStats({ room: r }: Pick<LiveProps, 'room'>) {
  const [selected, select] = useState(r.game!.order[0])
  const weights = r.game!.controls?.weights[selected] ?? [1, 1, 1, 1, 1, 1]
  const stats = r.stats?.[selected]
  if (!stats) return null
  return (
    <details className="matchStats">
      <summary>Player statistics · {platforms(r)}</summary>
      <div className="playerPicks">
        {r.game!.order.map((i) => {
          const p = r.players[i]!
          return (
            <button key={i} className={'c' + i} aria-pressed={selected === i} onClick={() => select(i)}>
              <Avatar i={p.avatar} photo={p.photo} />
              <span>{p.name}</span>
            </button>
          )
        })}
      </div>
      <Distribution stats={stats} />
      <div className="metrics">
        <span>
          Six · set <b>{chance(weights[5], weights)}</b>
        </span>
        <span>
          Six · observed <b>{totalWeight(stats.faces) ? chance(stats.faces[5], stats.faces) : '–'}</b>
        </span>
        <span>
          Sixes <b>{stats.faces[5]}</b>
        </span>
      </div>
      <div className="metrics">
        <span>
          Captures <b>{stats.captures}</b>
        </span>
        <span>
          Home <b>{stats.homes}</b>
        </span>
      </div>
      {r.partialStats && <small>Only turns since the update are included.</small>}
    </details>
  )
}
function FutureSettings({ data, submit }: { data: Report } & Pick<LiveProps, 'submit'>) {
  const [subject, pick] = useState('global')
  const [draft, edit] = useState<{ id: string | null; fields: string[] }>()
  const [notice, say] = useState('')
  const [busy, pending] = useState(false)
  const names = new Map([['global', 'Everyone · server default']])
  for (const room of data.rooms)
    room.subjects.forEach((key, i) => {
      if (key) names.set(key, room.players[i]!.name + ' · ' + room.code + ' · ' + key.slice(0, 8))
    })
  for (const row of data.diceDefaults) {
    if (!names.has(row.subject))
      names.set(row.subject, (row.expires ? 'Guest' : 'Discord') + ' · ' + row.subject.slice(0, 8))
  }
  const profile = data.diceDefaults.find((v) => v.subject === subject)
  const global = data.diceDefaults.find((v) => v.subject === 'global')
  const current = profile?.weights ?? global?.weights ?? [10, 10, 10, 10, 10, 10]
  const id = profile?.id ?? null
  const fields = draft?.fields ?? weightInput(current).map(String)
  const values = fields.map(Number)
  const invalid = invalidWeights(fields)
  const stale = (draft && draft.id !== id) || !names.has(subject)
  async function save(row: number[] | null) {
    const changes = row ? row.map((n) => chance(n, row)).join(' / ') : 'Remove saved settings'
    if (stale || busy || !confirm(['Future matches', names.get(subject), changes].join(' · ') + '?')) return
    pending(true)
    const ok = await submit({ subject, id, weights: weightPayload(row) })
    pending(false)
    if (ok) edit(undefined)
    say(ok ? 'Saved for future matches' : 'Settings changed or player unavailable. Check and retry.')
    if (ok && !row && !data.rooms.some((r) => r.subjects.includes(subject))) pick('global')
  }
  return (
    <details className="matchStats defaultsPanel">
      <summary>Future matches · {data.diceDefaults.length} saved</summary>
      <div className="liveGrid">
        <section>
          <select
            disabled={busy}
            aria-label="Future match settings for"
            value={subject}
            onChange={(e) => {
              pick(e.target.value)
              edit(undefined)
              say('')
            }}
          >
            {!names.has(subject) && <option value={subject}>Player unavailable</option>}
            {[...names].map(([key, name]) => (
              <option key={key} value={key}>
                {data.diceDefaults.some((d) => d.subject === key) ? '★ ' : ''}
                {name}
              </option>
            ))}
          </select>
          <DiceEditor
            key={subject}
            future
            fields={fields}
            disabled={busy || !!stale}
            onEdit={(fields) => {
              edit({ id, fields })
              say('')
            }}
          />
          {stale && (
            <button
              className="back"
              onClick={() => {
                edit(undefined)
                pick('global')
              }}
            >
              Selection changed · Reload
            </button>
          )}
          <div className="ops">
            <button
              className="back"
              disabled={busy || invalid || !!stale || (!draft && !!profile)}
              onClick={() => save(values)}
            >
              Save default
            </button>
            <button className="back" disabled={busy || !profile || !!stale} onClick={() => save(null)}>
              Remove default
            </button>
          </div>
        </section>
        <section>
          <h4>{profile ? 'Saved setting' : 'Inherited setting'}</h4>
          <small>
            New online matches and rematches only. A personal setting takes priority over the server default.
            Quick opening can still force a six.
          </small>
          <small>
            A guest is recognized by their browser session. Discord settings follow the account. Matching
            names alone never share settings.
          </small>
          <div className="oddsPreview">
            <div>
              <span>Current</span>
              <span>Preview</span>
            </div>
            {current.map((n, i) => (
              <div key={i}>
                <b>{i + 1}</b>
                <span>{chance(n, current)}</span>
                <div>
                  <i style={{ width: chance(n, current) }} />
                  <i style={{ width: invalid ? '0%' : chance(values[i], values) }} />
                </div>
                <span>{invalid ? '–' : chance(values[i], values)}</span>
              </div>
            ))}
          </div>
          {draft && !stale && (
            <button className="back" disabled={busy} onClick={() => edit(undefined)}>
              Discard edits
            </button>
          )}
          {profile && (
            <small>
              Updated · {new Date(profile.updated).toLocaleString()}
              <br />
              {profile.expires
                ? 'Expires' + ' · ' + new Date(profile.expires).toLocaleString()
                : 'Until removed'}
            </small>
          )}
          {notice && <p role="status">{notice}</p>}
        </section>
      </div>
    </details>
  )
}
function LiveControls({ room: r, submit }: LiveProps) {
  const g = r.game!
  const [seat, choose] = useState(-1)
  const revision = g.controls?.revision ?? 0
  const [edit, setEdit] = useState<{ revision: number; fields: string[] }>()
  const stale = edit && edit.revision !== revision
  const draft = stale ? undefined : edit?.fields
  const setDraft = (fields?: string[]) => setEdit(fields ? { revision, fields } : undefined)
  const [first, setFirst] = useState(g.order[0])
  const [second, setSecond] = useState(g.order[1])
  const [winner, setWinner] = useState(-1)
  const [busy, pending] = useState(false)
  const [notice, say] = useState('')
  const rows = g.controls?.weights
  const mixed = seat === -1 && g.order.some((i) => String(rows?.[i]) !== String(rows?.[g.order[0]]))
  const current = rows?.[seat === -1 ? g.order[0] : seat] ?? [10, 10, 10, 10, 10, 10]
  const fields = draft ?? weightInput(current).map(String)
  const values = fields.map(Number)
  const invalid = invalidWeights(fields)
  const title = (i: number) => colors[i] + ' · ' + r.players[i]!.name
  const all = 'All players'
  const target = seat === -1 ? null : seat
  const scope = target === null ? all : title(target)
  const team = g.mode === 'teams'
  const winnerText = (i: number) =>
    team ? 'Team ' + (i ? 'B' : 'A') + ' · ' + r.players[i]!.name + ' + ' + r.players[i + 2]!.name : title(i)
  async function apply(body: object, label: string) {
    if (busy || !confirm(r.code + ' · ' + label + '?')) return
    say('')
    pending(true)
    const ok = await submit({ ...body, code: r.code, match: g.id, revision: g.controls?.revision ?? 0 })
    pending(false)
    if (ok) {
      setDraft(undefined)
      setWinner(-1)
    }
    say(ok ? 'Saved for this match' : 'Check room and retry')
  }
  const options = g.order.map((i) => (
    <option value={i} key={i}>
      {title(i)}
    </option>
  ))
  return (
    <details className="liveOps">
      <summary>
        Live match controls <span>⌄</span>
      </summary>
      <div className="liveGrid">
        <section>
          <h4>Dice chances</h4>
          <select
            disabled={busy}
            aria-label="Apply to"
            value={seat}
            onChange={(e) => {
              choose(+e.target.value)
              setDraft(undefined)
              say('')
            }}
          >
            <option value={-1}>{all}</option>
            {options}
          </select>
          <small>Changes apply from the next roll and follow the player across color swaps.</small>
          {stale && <small className="warn">Settings changed. Check the player and enter new values.</small>}
          {mixed && !draft && (
            <small className="warn">
              Players have different settings. Choose one player or update everyone.
            </small>
          )}
          <DiceEditor
            key={seat}
            fields={fields}
            mixed={mixed && !draft}
            disabled={busy}
            onEdit={(fields) => {
              setDraft(fields)
              say('')
            }}
          />
          {draft && (
            <button className="back" disabled={busy} onClick={() => setDraft(undefined)}>
              Discard edits
            </button>
          )}
          {target !== null && r.stats && (
            <small>Observed rolls · 1–6 · {r.stats[target].faces.join(' / ')}</small>
          )}
          {g.rules.quick && <small>Quick opening still guarantees a six by roll three.</small>}
          <div className="ops">
            <button
              className="back"
              disabled={busy || invalid || !draft}
              onClick={() =>
                apply(
                  { cmd: 'odds', target, weights: weightPayload(values) },
                  scope + ' · ' + values.map((v) => chance(v, values)).join(' / '),
                )
              }
            >
              Apply odds
            </button>
            <button
              className="back"
              disabled={busy}
              onClick={() =>
                void apply({ cmd: 'odds', target, weights: null }, 'Restore saved defaults for ' + scope)
              }
            >
              Restore defaults
            </button>
          </div>
          <small>
            Restore uses the personal setting first, then the server setting, then equal chances. Choose Equal
            and apply to override for this match.
          </small>
        </section>
        <section>
          <h4>Exchange colors</h4>
          <small>
            Players take over each other’s pieces and scores. Both must be online and nobody ranked.
          </small>
          <select aria-label="First player" value={first} onChange={(e) => setFirst(+e.target.value)}>
            {options}
          </select>
          <select aria-label="Second player" value={second} onChange={(e) => setSecond(+e.target.value)}>
            {options}
          </select>
          <button
            className="back"
            disabled={
              busy ||
              first === second ||
              !r.players[first]?.online ||
              !r.players[second]?.online ||
              !!g.ranks.length
            }
            onClick={() =>
              apply({ cmd: 'exchange', a: first, b: second }, title(first) + ' ↔ ' + title(second))
            }
          >
            Exchange colors
          </button>
          <h4>Declare winner</h4>
          <select aria-label="Winner" value={winner} onChange={(e) => setWinner(+e.target.value)}>
            <option value={-1}>Choose winner</option>
            {(team ? [0, 1] : g.order).map((i) => (
              <option key={i} value={i}>
                {winnerText(i)}
              </option>
            ))}
          </select>
          <small>
            Ends play immediately and replaces provisional rankings. This decision is recorded in the admin
            log.
          </small>
          <button
            className="back danger"
            disabled={busy || winner < 0}
            onClick={() =>
              apply({ cmd: 'award', target: winner }, 'End match and award win to ' + winnerText(winner))
            }
          >
            End and award win
          </button>
        </section>
      </div>
      {notice && <p role="status">{notice}</p>}
    </details>
  )
}

export default function Admin() {
  const [data, set] = useState<Report>(),
    [msg, message] = useState(''),
    [query, search] = useState('')
  const [refreshMs, setRefreshMs] = useState(6000)
  const [limit, show] = useState(12)
  const [watching, watch] = useState('')
  function receiveRoom(room: AdminRoom) {
    set(
      (previous) =>
        previous && {
          ...previous,
          rooms: previous.rooms.map((r) => (r.watch === room.watch && r.v <= room.v ? room : r)),
        },
    )
  }
  const [activity, seeActivity] = useState(false)
  const [filter, stage] = useState('all')
  const [editing, change] = useState<Report['policy']>()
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
    try {
      if (!signedIn.current) {
        const status = await api('status')
        if (!status || request !== sequence.current) return
        if (!status.ok || !(await status.json()).authenticated) {
          if (status.status === 503) message('Set ADMIN_HASH on the server.')
          return
        }
      }
      const res = await api('report')
      if (request !== sequence.current) return
      if (!res) return
      if (res.ok) {
        const next: Report = await res.json()
        if (request !== sequence.current) return
        signedIn.current = true
        // A report requested before a live frame can arrive afterwards.
        set((old) => {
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
        if (res.status === 503) message('Set ADMIN_HASH on the server.')
      }
    } catch {
      connectionLost(true)
    } finally {
      if (request === sequence.current) refreshing.current = false
    }
  }
  useEffect(() => {
    if (!signedIn.current) void update()
    const refresh = () => {
      if (!document.hidden && !refreshing.current) void update()
    }
    const id = refreshMs ? setInterval(refresh, refreshMs) : undefined
    document.addEventListener('visibilitychange', refresh)
    return () => {
      clearInterval(id)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [refreshMs, watching])
  const [waiting, setWaiting] = useState('')
  const [feedback, setFeedback] = useState<{ code: string; text: string }>()
  useEffect(() => {
    if (!feedback) return
    const timer = setTimeout(() => setFeedback(undefined), 7000)
    return () => clearTimeout(timer)
  }, [feedback])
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
        : 'Room changed. Check before retrying.'
    if (res?.ok && cmd === 'clear') moderation.dispatchEvent(new Event('clear'))
    setFeedback({ code: r.code, text })
    if (res) {
      message('')
      await update()
    }
    setWaiting('')
  }
  const savePolicy = async () => {
    if (!editing) return
    const res = await api('policy', editing)
    if (!res) return
    if (!res.ok) {
      message('Could not save settings')
      return
    }
    change(undefined)
    message('Settings saved')
    await update()
  }
  const exportStats = (csv = false) => {
    if (!data) return
    const a = document.createElement('a')
    const href = URL.createObjectURL(
      csv
        ? new Blob([playerCsv(rooms)], { type: 'text/csv;charset=utf-8' })
        : new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }),
    )
    a.href = href
    a.download = 'orbit-' + new Date().toISOString().slice(0, 10) + (csv ? '-players.csv' : '.json')
    a.click()
    setTimeout(() => URL.revokeObjectURL(href), 1000)
  }
  const ruleList: [keyof Rules, string][] = [
    ['sprint', 'Sprint · 2 pieces'],
    ['quick', 'Quick opening'],
    ['pairs', 'Protect pairs'],
    ['blockade', 'Block passing over rival pairs'],
    ['one', 'Entry on 1 too'],
    ['ranked', 'Continue for ranks'],
    ['capture', 'Capture bonus'],
    ['finish', 'Finish bonus'],
    ['penalty', 'Third six penalty'],
  ]
  const stat = data && [
    ['Online', data.online],
    ['Rooms', data.rooms.length],
    ['Live games', data.rooms.filter((r) => r.game && r.game.phase !== 'finished').length],
    ['Rooms created', data.created],
    ['Joins', data.joins],
    ['Guest sessions', data.guests],
    ['Matches', data.matches],
    ['Teams', data.teams],
    ['Custom matches', data.custom],
    ['Wins awarded by admin', data.awarded],
    ['Finished', data.finished],
    ['Captures', data.captures],
    ['Connections', data.connections],
    ['Chat messages · 7d', data.archivedMessages],
    ['Uptime · min', Math.floor(data.uptime / 60)],
    ['Home', data.homes],
  ]
  function statCell([k, v]: (string | number)[], idx: number) {
    const Icon = statIcons[idx]
    return (
      <div key={k}>
        <Icon size={20} aria-hidden="true" />
        <strong>{v.toLocaleString()}</strong>
        <small>{k}</small>
      </div>
    )
  }
  const matches = (text: string) => text.toLowerCase().includes(query.trim().toLowerCase())
  const rooms =
    !activity && data
      ? data.rooms
          .slice()
          .sort((a, b) => Number(b.players.some((p) => p?.online)) - Number(a.players.some((p) => p?.online)))
          .filter(
            (r) =>
              filter === 'all' ||
              (filter === 'slow' && r.links.some(isSlow)) ||
              (filter === 'discord' && (r.discord || platforms(r).includes('Discord'))) ||
              (filter === 'paused' && !!r.paused) ||
              (filter === 'teams' && r.mode === 'teams') ||
              (filter === 'away'
                ? r.players.some((p) => p && !p.online)
                : filter === (r.game ? (r.game.phase === 'finished' ? 'finished' : 'live') : 'lobby')),
          )
          .filter((r) => matches(r.code) || r.players.some((p, i) => p && matches(playerSearch(r, i))))
      : []
  const log = activity && data ? data.history.filter((h) => matches(h.code + ' ' + h.details)) : []
  const total = activity ? log.length : rooms.length
  useEffect(() => {
    show(activity ? 30 : 12)
  }, [activity, query, filter])
  const activityText = (details: string) => {
    const [op, ...rest] = details.split(' · ')
    return Object.hasOwn(names, op) ? [names[op], ...rest].join(' · ') : details
  }
  const events: Record<string, string> = {
    admin: 'Admin',
    created: 'Room created',
    joins: 'Joined',
    matches: 'Match',
    finished: 'Winner',
  }
  return (
    <>
      <Sky />
      <main className="admin app">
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
            <button
              onClick={async () => {
                const res = await api('logout', {})
                if (!res) return
                if (!res.ok && res.status !== 401) {
                  message('Could not sign out. Try again.')
                  return
                }
                ++sequence.current
                signedIn.current = false
                refreshing.current = false
                set(undefined)
                setFeedback(undefined)
                watch('')
                change(undefined)
                search('')
                stage('all')
                seeActivity(false)
                message('')
              }}
            >
              Sign out
            </button>
          )}
        </header>
        {interrupted ? (
          <p role="alert">Connection interrupted. Refresh to verify changes.</p>
        ) : (
          msg && <p role="alert">{msg}</p>
        )}
        {!data ? (
          <form
            className="panel"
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
        ) : data.role !== 'owner' ? (
          <StaffView
            {...{ data, interrupted }}
            refresh={update}
            mute={(room, seat) => manage(room, 'mute', seat)}
          />
        ) : (
          <>
            <div className="ops dashboardActions">
              <button className="back" onClick={update}>
                <RefreshCw size={16} />
                Refresh
              </button>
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
              <button className="back" onClick={() => exportStats()}>
                <Download size={16} />
                Export JSON
              </button>
              <button className="back" onClick={() => change(editing ? undefined : data.policy)}>
                <SlidersHorizontal size={16} />
                Site controls
              </button>
              <span className={data.policy.accepting ? 'accepting' : 'holding'}>
                {data.policy.accepting ? 'Open' : 'Room creation on hold'}
              </span>
            </div>
            {editing && (
              <section id="presetEditor" className="panel editor">
                <label>
                  <input
                    type="checkbox"
                    checked={editing.accepting}
                    onChange={() => change({ ...editing, accepting: !editing.accepting })}
                  />
                  Allow new rooms
                </label>
                <small>Current games and invites stay available.</small>
                <input
                  className="code"
                  maxLength={140}
                  placeholder="Home announcement"
                  value={editing.notice}
                  onChange={(e) => change({ ...editing, notice: e.target.value })}
                />
                <h3>New room defaults</h3>
                <div className="presetFields">
                  {ruleList.map(([key, label]) => (
                    <label key={key}>
                      {label}
                      <input
                        type="checkbox"
                        checked={!!(editing.rules ?? (defaults as Rules))[key]}
                        onChange={(e) =>
                          change({
                            ...editing,
                            rules: { ...defaults, ...editing.rules, [key]: e.target.checked },
                          })
                        }
                      />
                    </label>
                  ))}
                  <label>
                    Decision time
                    <select
                      value={editing.rules?.seconds ?? defaults.seconds}
                      onChange={(e) =>
                        change({
                          ...editing,
                          rules: { ...defaults, ...editing.rules, seconds: +e.target.value },
                        })
                      }
                    >
                      {[15, 30, 60].map((n) => (
                        <option key={n} value={n}>
                          {n}s
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
                <small>
                  Applies to new online rooms and hosts who restore defaults. Existing matches keep their
                  rules.
                </small>
                <button className="back" onClick={() => change({ ...editing, rules: undefined })}>
                  Use original rules
                </button>
                <button className="back" onClick={savePolicy}>
                  Save changes
                </button>
              </section>
            )}
            <nav className="adminNav">
              <button
                onClick={() => {
                  document.querySelector('.directory')?.setAttribute('open', '')
                  document.querySelector('.directory')?.scrollIntoView()
                }}
              >
                <Users size={16} />
                Players
              </button>
              <button
                onClick={() => {
                  seeActivity(false)
                  document.getElementById('find-room')?.scrollIntoView()
                }}
              >
                <Gamepad2 size={16} />
                Manage rooms
              </button>
              <button
                onClick={() => {
                  document.querySelector('.defaultsPanel')?.setAttribute('open', '')
                  document.querySelector('.defaultsPanel')?.scrollIntoView()
                }}
              >
                <Dices size={16} />
                Dice settings
              </button>
              <button
                className="openHistory"
                onClick={() => {
                  const panel = document.getElementById('match-history')
                  panel?.setAttribute('open', '')
                  panel?.scrollIntoView({ block: 'start' })
                }}
              >
                <History size={16} />
                History
              </button>
              <button
                className="openRanks"
                onClick={() => {
                  const panel = document.getElementById('rankAdmin')
                  panel?.setAttribute('open', '')
                  panel?.scrollIntoView({ block: 'start' })
                }}
              >
                <Trophy size={16} />
                Leaderboard
              </button>
              <button
                onClick={() => {
                  change(editing ?? data.policy)
                  requestAnimationFrame(() =>
                    document.getElementById('presetEditor')?.scrollIntoView({ block: 'start' }),
                  )
                }}
              >
                <Settings2 size={16} />
                Room defaults
              </button>
            </nav>
            <div className="stats topStats">
              {stat?.slice(0, 3).map(statCell)}
              {stat && statCell(stat[6], 6)}
            </div>
            <div className="overviewGrid">
              <Health data={data} interrupted={interrupted} />
              <Sources
                data={data}
                open={(code) => {
                  seeActivity(false)
                  stage('all')
                  search(code)
                  requestAnimationFrame(() =>
                    document.getElementById('room-' + code)?.scrollIntoView({ block: 'start' }),
                  )
                }}
              />
            </div>
            <details className="matchStats extraStats">
              <summary>More statistics · Finished {data.finished}</summary>
              <div className="stats">{stat?.map((item, i) => i >= 3 && i !== 6 && statCell(item, i))}</div>
            </details>
            <Outcomes />
            <RankingPanel api={api} />
            <FutureSettings
              data={data}
              submit={async (body) => {
                const res = await api('defaults', body)
                if (!res) return false
                await update()
                return res.ok
              }}
            />
            <details className="matchStats overallStats">
              <summary>Dice statistics · {totalWeight(data.faces).toLocaleString()} rolls</summary>
              <Distribution stats={data} />
              <small>Recorded rolls across online matches, including quick openings and custom games.</small>
            </details>
            <MatchHistory
              key={revision}
              refresh={update}
              now={data.health.at}
              erase={async (player) => {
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
              }}
            />
            <ChatArchive refresh={update} />
            <div className="roomSearch" id="find-room">
              <input
                className="code"
                value={query}
                type="search"
                aria-label="Find a room or player"
                placeholder={activity ? 'Search activity' : 'Room, name, ID or server'}
                onChange={(e) => search(e.target.value)}
              />
              {query && (
                <button className="back" onClick={() => search('')}>
                  Clear search
                </button>
              )}
            </div>
            <div className="tabs">
              <button
                aria-pressed={!activity}
                className={!activity ? 'on' : ''}
                onClick={() => seeActivity(false)}
              >
                Rooms
              </button>
              <button
                aria-pressed={activity}
                className={activity ? 'on' : ''}
                onClick={() => {
                  watch('')
                  seeActivity(true)
                }}
              >
                Recent activity
              </button>
            </div>
            {!activity && (
              <>
                <div className="ops roomFilters">
                  {Object.entries({
                    all: 'All',
                    lobby: 'Lobby',
                    live: 'Playing',
                    finished: 'Finished',
                    away: 'Offline seats',
                    slow: 'Slow or timed out',
                    discord: 'Discord',
                    teams: '2v2',
                    paused: 'Paused',
                  }).map(([k, v]) => (
                    <button className="back" aria-pressed={filter === k} key={k} onClick={() => stage(k)}>
                      {v}
                    </button>
                  ))}
                </div>
                <div className="roomsHeading">
                  <span>Matching rooms · {rooms.length}</span>
                  <button className="back" disabled={!rooms.length} onClick={() => exportStats(true)}>
                    <Download size={16} />
                    Players CSV
                  </button>
                </div>
                {rooms.slice(0, limit).map((r) => (
                  <section
                    key={r.watch}
                    id={'room-' + r.code}
                    className="panel roomPanel"
                    aria-busy={waiting === r.code}
                  >
                    <div className="roomTitle">
                      <h3>
                        {r.code} · {r.mode === 'teams' ? 'Teams' : 'Classic'} ·{' '}
                        {r.game
                          ? r.game.phase === 'finished'
                            ? 'Finished'
                            : r.game.phase === 'roll'
                              ? 'Rolling'
                              : 'Moving'
                          : 'Lobby'}
                      </h3>
                      <small>
                        {r.players.filter((p) => p?.online).length}/{r.players.filter(Boolean).length} online
                        · {platforms(r)}
                        {' · '}
                        {r.viewers ?? 0} watching
                      </small>
                    </div>
                    {r.expires > 0 && <p>Empty room expires · {new Date(r.expires).toLocaleTimeString()}</p>}
                    {r.game && (
                      <p>
                        {r.game.phase === 'finished'
                          ? 'Winner' +
                            ' · ' +
                            (r.mode === 'teams'
                              ? r.game.winner! % 2
                                ? 'B'
                                : 'A'
                              : r.players[r.game.winner!]?.name)
                          : 'Turn' + ' · ' + r.players[r.game.turn]?.name}{' '}
                        · 🎲 {r.game.last?.die || '–'}
                      </p>
                    )}
                    <div className="roomControls">
                      <button
                        className="back watchToggle"
                        aria-expanded={watching === r.watch}
                        onClick={() => {
                          if (watching !== r.watch) stage('all')
                          watch(watching === r.watch ? '' : r.watch)
                        }}
                      >
                        <Eye size={17} />
                        {watching === r.watch ? 'Close viewer' : 'Spectate & chat'}
                      </button>
                      {!r.locked && (
                        <button
                          className="back"
                          onClick={() => manage(r, r.noSpectators ? 'enableSpectators' : 'disableSpectators')}
                        >
                          {r.noSpectators ? 'Allow spectators' : 'Stop spectators'}
                        </button>
                      )}
                      {!r.locked && !r.noSpectators && (
                        <button
                          className="back"
                          onClick={() => manage(r, r.quietAudience ? 'allowAudience' : 'quietAudience')}
                        >
                          {r.quietAudience ? 'Allow spectator emojis' : 'Stop spectator emojis'}
                        </button>
                      )}
                      {!r.game && (
                        <button
                          className="back primaryAction"
                          disabled={
                            r.players.some((p) => p && !p.online) ||
                            r.players.filter(Boolean).length < (r.mode === 'teams' ? 4 : 2)
                          }
                          onClick={() => manage(r, 'start')}
                        >
                          Start match
                        </button>
                      )}
                      {r.game && r.game.phase !== 'finished' && (
                        <>
                          <button
                            className="back primaryAction"
                            disabled={!!r.expires || (!r.adminPause && !!r.paused)}
                            onClick={() => manage(r, r.adminPause ? 'resume' : 'pause')}
                          >
                            {r.adminPause ? 'Resume now' : 'Pause 60s'}
                          </button>
                          <button
                            className="back"
                            disabled={!!r.expires || !!r.paused || !r.players[r.game.turn]?.online}
                            onClick={() => manage(r, 'resetClock')}
                          >
                            Reset timer · {r.rules.seconds}s
                          </button>
                        </>
                      )}
                      {r.players.some((p) => p && !p.muted) && (
                        <button className="back" onClick={() => manage(r, 'muteAll')}>
                          Mute everyone
                        </button>
                      )}
                      {r.players.some((p) => p?.muted) && (
                        <button className="back" onClick={() => manage(r, 'unmuteAll')}>
                          Unmute everyone
                        </button>
                      )}
                    </div>
                    {watching === r.watch && (
                      <Watch
                        key={r.watch}
                        room={r}
                        refresh={update}
                        update={receiveRoom}
                        mute={(seat) => manage(r, 'mute', seat)}
                      />
                    )}
                    {!!r.audience?.length && (
                      <div className="roomAudience">
                        <h4>Watching</h4>
                        <AudienceList
                          people={r.audience}
                          remove={(p) => void manage(r, 'dismiss', 0, 0, undefined, p)}
                        />
                      </div>
                    )}
                    {!!r.paused && (
                      <p>
                        {r.adminPause ? 'Admin pause until' : 'Reconnecting until'} ·{' '}
                        {new Date(r.paused).toLocaleTimeString()}
                      </p>
                    )}
                    {feedback?.code === r.code && <small role="status">{feedback.text}</small>}
                    {seats.map((i) => {
                      const p = r.players[i]
                      return (
                        p && (
                          <div
                            className={
                              'adminSeat c' +
                              i +
                              (r.game && r.game.phase !== 'finished' && r.game.turn === i
                                ? ' currentSeat'
                                : '')
                            }
                            key={i}
                          >
                            <div className="seatIdentity">
                              <Avatar i={p.avatar} photo={p.photo} />
                              <span>
                                {p.host ? '♛ ' : ''}
                                {p.name}
                                <small>
                                  {colors[i]} {r.mode === 'teams' && ' · ' + (i % 2 ? 'B' : 'A')} ·{' '}
                                  {p.left ? 'Left' : p.online ? 'Online' : 'Offline'}
                                  {p.muted && ' · Muted'}
                                  {r.game?.turn === i &&
                                    r.game.phase !== 'finished' &&
                                    (r.autoAt ? ' · Bot' : ' · Turn')}
                                </small>
                              </span>
                            </div>
                            <SeatSource r={r} i={i} />
                            <PlayerPing link={r.links[i]} />
                            <div className="seatActions">
                              <button onClick={() => manage(r, 'mute', i)}>
                                {p.muted ? 'Unmute' : 'Mute chat & reactions'}
                              </button>
                              {r.game ? (
                                <span>
                                  {count(r.game, i)}/{r.game.pawns[i].length} · {r.game.captures[i]} captures
                                </span>
                              ) : (
                                <>
                                  <select
                                    value={i}
                                    aria-label="Seat"
                                    onChange={(e) => manage(r, 'swap', i, +e.target.value)}
                                  >
                                    {colors.map((c, j) => (
                                      <option key={c} value={j}>
                                        {c} · {j % 2 ? 'B' : 'A'}
                                      </option>
                                    ))}
                                  </select>
                                  <button disabled={p.host || !p.online} onClick={() => manage(r, 'host', i)}>
                                    Make host
                                  </button>
                                  <button onClick={() => manage(r, 'remove', i)}>Remove</button>
                                  <button onClick={() => manage(r, 'revoke', i)}>Revoke session</button>
                                </>
                              )}
                            </div>
                          </div>
                        )
                      )
                    })}
                    {r.game && <MatchStats key={'stats-' + r.game.id} room={r} />}
                    {r.game?.controls && (
                      <small>
                        {r.game.controls.awarded ? 'Winner declared by admin' : 'Custom match'} · #
                        {r.game.controls.revision}
                      </small>
                    )}
                    {r.game && r.game.phase !== 'finished' && (
                      <LiveControls
                        key={'controls-' + r.game.id}
                        room={r}
                        submit={async (data) => {
                          const res = await api('match', data)
                          if (!res) return false
                          await update()
                          return res.ok
                        }}
                      />
                    )}
                    {!r.game && (
                      <details>
                        <summary>Lobby rules</summary>
                        {ruleList
                          .filter(([key]) => key !== 'ranked' || r.mode !== 'teams')
                          .map(([key, label]) => (
                            <label key={key}>
                              {label}
                              <input
                                type="checkbox"
                                checked={!!r.rules[key]}
                                onChange={() =>
                                  manage(r, 'rules', 0, 0, { ...r.rules, [key]: !r.rules[key] })
                                }
                              />
                            </label>
                          ))}
                        <label>
                          Decision time
                          <select
                            value={r.rules.seconds}
                            onChange={(e) =>
                              manage(r, 'rules', 0, 0, { ...r.rules, seconds: +e.target.value })
                            }
                          >
                            {[15, 30, 60].map((n) => (
                              <option key={n} value={n}>
                                {n}s
                              </option>
                            ))}
                          </select>
                        </label>
                        <button
                          className="back"
                          onClick={() => manage(r, 'rules', 0, 0, { ...defaults, ...data.policy.rules })}
                        >
                          Restore room defaults
                        </button>
                      </details>
                    )}
                    <div className="ops">
                      {!r.game && (
                        <button className="back" onClick={() => manage(r, 'lock')}>
                          {r.locked ? 'Unlock lobby' : 'Lock lobby'}
                        </button>
                      )}
                      {!r.game && r.mode === 'teams' && r.players.every((p) => p?.online) && (
                        <button className="back" onClick={() => manage(r, 'shuffle')}>
                          Shuffle teams
                        </button>
                      )}
                      <button className="back" onClick={() => manage(r, 'clear')}>
                        Clear chat
                      </button>
                      {!r.game && (
                        <button className="back" onClick={() => manage(r, 'mode')}>
                          Switch mode
                        </button>
                      )}
                      <button className="back danger" onClick={() => manage(r, 'close')}>
                        Close room
                      </button>
                    </div>
                  </section>
                ))}
              </>
            )}
            {activity &&
              log.slice(0, limit).map((h, i) => (
                <div className="log" key={i}>
                  <small>{new Date(h.stamp).toLocaleString()}</small>
                  <b>{h.code}</b>
                  <span>{events[h.activity]}</span>
                  <span>{h.activity === 'admin' ? activityText(h.details) : h.details}</span>
                </div>
              ))}
            {total > limit && (
              <button className="back loadMore" onClick={() => show(limit + (activity ? 30 : 12))}>
                Show more · {limit}/{total}
              </button>
            )}
            {!total && (
              <p role="status" className="adminEmpty">
                {activity ? 'No matching activity' : 'No matching rooms'}
              </p>
            )}
          </>
        )}
      </main>
    </>
  )
}
