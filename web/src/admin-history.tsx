import { useEffect, useRef, useState } from 'react'
import {
  ChevronRight,
  ChevronLeft,
  Crown,
  History,
  MessagesSquare,
  Search,
  RefreshCw,
  X,
  Users,
  Trophy,
  Timer,
  Dices,
} from 'lucide-react'
import { placeLabel } from '../../shared/standings.ts'
import { colors, marks } from '../../shared/game.ts'
import {
  week,
  type ArchivePage,
  type RoundDetail,
  type Round,
  type PastPlayer,
  type RoundState,
} from '../../shared/history.ts'
import { ArchiveList, line, moderation } from './admin-watch.tsx'
import { Avatar } from './avatar.tsx'
import { Board } from './board.tsx'
import './admin-history.css'

type Props = { erase: (player: PastPlayer) => void; refresh: () => void; now: number }
function when(time: number) {
  return new Date(time).toLocaleString('en-GB', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  })
}
function duration(row: Round) {
  const seconds = Math.max(0, Math.round(((row.ended || row.updated) - (row.started || row.created)) / 1000))
  return Math.floor(seconds / 60) + 'm ' + (seconds % 60) + 's'
}
function title(p: PastPlayer) {
  return p.username ? '@' + p.username : p.name
}
const stages: RoundState[] = ['playing', 'finished', 'closed', 'lobby']
function label(key: RoundState) {
  return {
    playing: 'In progress',
    lobby: 'Lobby',
    closed: 'Closed',
    finished: 'Finished',
  }[key]
}
function PlaceBadge({ place }: { place: number }) {
  return (
    <span className="pastPlace" data-place={place}>
      {place === 1 && <Crown aria-hidden size={13} />}
      {placeLabel(place)}
    </span>
  )
}
function color(seat: number) {
  return marks[seat] + ' ' + colors[seat]
}

// Only fetch when the history panel is open. An older response can never
// replace a new selection, including on back/forward pagination.
function useArchive<T>(url: string, reload: number) {
  const [result, set] = useState<{ key: string; data?: T }>()
  const key = url + '#' + reload
  // Keep the current search, open round and chat tab when a message is removed.
  const [revision, revalidate] = useState(0)
  useEffect(() => {
    if (!url.startsWith('?')) return
    const changed = () => revalidate((n) => n + 1)
    moderation.addEventListener('remove', changed)
    moderation.addEventListener('clear', changed)
    return () => {
      moderation.removeEventListener('remove', changed)
      moderation.removeEventListener('clear', changed)
    }
  }, [url])
  useEffect(() => {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 15000)
    let active = true
    void fetch('/api/admin/history' + url, { cache: 'no-store', signal: controller.signal })
      .then(async (response) => {
        const data = response.ok ? await response.json() : undefined
        if (active) set({ key, data })
      })
      .catch(() => {
        if (active) set({ key })
      })
      .finally(() => clearTimeout(timer))
    return () => {
      active = false
      controller.abort()
      clearTimeout(timer)
    }
  }, [key, url, revision])
  return result?.key === key ? result : null
}

function Tabs({
  detail,
  choose,
  refresh,
  erase,
  now,
}: { detail: RoundDetail; choose: (p: PastPlayer) => void } & Props) {
  const { row, game, rules } = detail
  const [tab, show] = useState('players')
  const [steps, setSteps] = useState(detail.actions)
  const [more, hasMore] = useState(detail.more)
  const [busy, wait] = useState(false)
  const [error, warn] = useState(false)
  async function earlier() {
    if (busy || !steps.length) return
    wait(true)
    warn(false)
    try {
      const res = await fetch('/api/admin/history/detail?id=' + row.id + '&before=' + steps.at(-1)!.id, {
        cache: 'no-store',
        signal: AbortSignal.timeout?.(12000),
      })
      if (!res.ok) throw Error()
      const data: RoundDetail = await res.json()
      setSteps((old) => [...old, ...data.actions])
      hasMore(data.more)
    } catch {
      warn(true)
    } finally {
      wait(false)
    }
  }
  return (
    <>
      {row.ended > 0 && (
        <small className="pastExpiry">
          {label(row.status)} · {when(row.ended)} · {'Available until '}
          {when(row.ended + week)}
        </small>
      )}
      <div className="pastTabs">
        {[
          ['players', <Users key="p" size={15} />, 'Players'],
          ...(game ? [['moves', <Dices key="m" size={15} />, 'Moves']] : []),
          ['chat', <MessagesSquare key="c" size={15} />, 'Chat'],
        ].map(([value, icon, text]) => (
          <button key={String(value)} aria-pressed={tab === value} onClick={() => show(String(value))}>
            {icon}
            {text}
          </button>
        ))}
      </div>
      {tab === 'players' && (
        <div className={'pastSummary' + (game ? ' withBoard' : '')}>
          {game && (
            <div className="pastBoard">
              <div className="watchBoard">
                <Board
                  game={game}
                  me={-1}
                  fixed
                  flat
                  top
                  ready
                  reduce
                  homeNames={[0, 1, 2, 3].map((i) => {
                    const p = row.players.find((x) => !x.departed && x.seat === i)
                    return p && title(p)
                  })}
                />
              </div>
              <small>
                {row.awarded
                  ? 'Result set by admin'
                  : row.status === 'finished'
                    ? 'Final board'
                    : 'Last recorded board'}
              </small>
              {detail.scored !== undefined && (
                <div className="pastCredit" data-counted={detail.scored}>
                  <Trophy size={15} />
                  {detail.scored ? 'Leaderboard points recorded' : 'No leaderboard points recorded'}
                </div>
              )}
              <div className="pastRules">
                {[
                  rules.sprint && 'Sprint · 2 pieces each',
                  rules.seconds + 's turn',
                  rules.quick && 'Quick start',
                  rules.pairs && 'Protected pairs',
                  rules.one && '1 or 6',
                  rules.blockade && 'Blockades',
                  row.mode !== 'teams' && rules.ranked && 'Ranked finish',
                  rules.capture && 'Capture bonus',
                  rules.finish && 'Home bonus',
                  rules.penalty && 'Triple six penalty',
                ]
                  .filter(Boolean)
                  .map((v) => (
                    <span key={String(v)}>{v}</span>
                  ))}
              </div>
            </div>
          )}
          <div className="pastRoster">
            {row.players.map((p) => {
              const stat = p.stats
              return (
                <div key={p.id} className={'pastMember c' + p.seat}>
                  <div className="pastName">
                    <Avatar i={p.avatar} />
                    <div>
                      <strong>
                        {!!p.place && <PlaceBadge place={p.place} />}
                        <bdi dir="auto">{title(p)}</bdi>
                      </strong>
                      <span>
                        {color(p.seat)}
                        {row.mode === 'teams' ? ' · ' + (p.seat % 2 ? 'B' : 'A') : ''}
                        {p.host ? ' · ' + 'Host' : ''}
                        {p.departed || p.left ? ' · ' + 'Left' : ''}
                      </span>
                    </div>
                    <button
                      title="All matches by this player"
                      aria-label={'Player history for ' + title(p)}
                      onClick={() => choose(p)}
                    >
                      <History size={17} />
                    </button>
                  </div>
                  {!!row.ended && (
                    <button className="eraseHistory" onClick={() => erase(p)}>
                      Erase player records
                    </button>
                  )}
                  <small>
                    {p.arrival?.source || 'Unknown'}
                    {p.arrival &&
                      ' · ' +
                        {
                          create: 'Created room',
                          join: 'Room code',
                          invite: 'Invite link',
                          activity: 'Activity',
                        }[p.arrival.entry]}
                    {p.server && (
                      <>
                        {' '}
                        · <bdi>{p.server}</bdi>
                      </>
                    )}{' '}
                    · {'Joined '}
                    {when(p.joined)}
                  </small>
                  {p.reconnects > 0 && <small>Reconnections · {p.reconnects}</small>}
                  {stat && (
                    <>
                      <div className="pastNumbers">
                        {[
                          ['Rolls', stat.faces.reduce((n, v) => n + v, 0)],
                          ['Moves', stat.moves],
                          ['Captures', stat.captures],
                          ['Home', stat.homes],
                        ].map(([what, n]) => (
                          <div key={what}>
                            <b>{n}</b>
                            <small>{what}</small>
                          </div>
                        ))}
                      </div>
                      <small>Rolls 1–6 · {stat.faces.join(' / ')}</small>
                      <small>
                        Auto {stat.autoRolls} · Bonus {stat.bonus} · Blocked {stat.blocked}
                      </small>
                    </>
                  )}
                </div>
              )
            })}
            {detail.partial && <small>Earlier moves were not recorded.</small>}
          </div>
        </div>
      )}
      {tab === 'moves' && (
        <div className="pastMoves">
          {!steps.length && <p>No moves recorded yet.</p>}
          {steps
            .filter((v) => v.action.at > now - week)
            .map(({ id, name, action: a }) => (
              <div key={id} className={'pastStep c' + a.by}>
                <b>{a.die}</b>
                <span>
                  <strong>
                    <bdi>{name}</bdi> · {color(a.by)}
                  </strong>
                  <small>
                    {line(a)}
                    {a.token !== undefined
                      ? ' · ' +
                        color(a.color) +
                        ' #' +
                        (a.token + 1) +
                        ' · ' +
                        (a.from === -1 ? 'Yard' : a.from) +
                        ' → ' +
                        a.to
                      : ''}
                    {a.auto ? ' · ' + 'Auto' : ''}
                  </small>
                </span>
                <time>{new Date(a.at).toLocaleTimeString('en-GB')}</time>
              </div>
            ))}
          {error && <p role="alert">Could not load earlier moves.</p>}
          {more && (
            <button className="back" disabled={busy} onClick={earlier}>
              Earlier moves
            </button>
          )}
        </div>
      )}
      {tab === 'chat' && <ArchiveList round={row.id} refresh={refresh} />}
    </>
  )
}
function PastView({
  id,
  choose,
  reload,
  ...props
}: { id: number; choose: (p: PastPlayer) => void; reload: number } & Props) {
  const result = useArchive<RoundDetail>('/detail?id=' + id, reload)
  return result?.data && result.data.row.updated > props.now - week ? (
    <Tabs detail={result.data} choose={choose} {...props} />
  ) : (
    <p>{!result ? 'Loading…' : 'Unavailable or expired. Refresh the list.'}</p>
  )
}

function Browse(props: Props) {
  const { now } = props
  const top = useRef<HTMLDivElement>(null)
  const [search, edit] = useState('')
  const [q, submit] = useState('')
  const [state, status] = useState('')
  const [mode, kind] = useState('')
  const [days, period] = useState('7')
  const [player, focus] = useState<PastPlayer>()
  const [pages, paginate] = useState<number[]>([])
  const [selected, pick] = useState<number>()
  const [reload, reset] = useState(0)
  const params = new URLSearchParams({ q, days })
  if (state) params.set('state', state)
  if (mode) params.set('mode', mode)
  if (player) params.set('player', String(player.id))
  if (pages.length) params.set('before', String(pages.at(-1)))
  const result = useArchive<ArchivePage>('?' + params, reload)
  const page = result?.data
  const rows = page?.items.filter((r) => r.updated > now - Number(days) * 86400000)
  function start() {
    paginate([])
    pick(undefined)
  }
  function jump() {
    requestAnimationFrame(() => top.current?.scrollIntoView({ block: 'start' }))
  }
  function choose(p?: PastPlayer) {
    focus(p)
    start()
    edit('')
    submit('')
    status('')
    kind('')
    period('7')
    jump()
  }
  return (
    <div className="historyArea" ref={top}>
      <div className="pastTop">
        <small>
          All online rooms · {days} {days === '1' ? 'day' : 'days'}
        </small>
        <button
          className="pastRefresh"
          onClick={() => {
            reset((n) => n + 1)
            start()
          }}
        >
          <RefreshCw size={15} />
          Refresh
        </button>
      </div>
      {page && (
        <div className="pastTotals">
          {[
            ['Players', page.totals.players],
            ['Matches', page.totals.matches],
            ['Finished', page.totals.finished],
            ['Messages', page.totals.messages],
          ].map(([t, n]) => (
            <div key={t}>
              <b>{n.toLocaleString()}</b>
              <small>{t}</small>
            </div>
          ))}
        </div>
      )}
      <form
        className="pastSearch"
        onSubmit={(e) => {
          e.preventDefault()
          submit(search.trim())
          start()
          reset((n) => n + 1)
        }}
      >
        <input
          type="search"
          value={search}
          maxLength={80}
          placeholder="Room, player or server"
          title="Search by room code, name, Discord username, server or source"
          aria-label="Search match history"
          onChange={(e) => {
            edit(e.target.value)
            if (!e.target.value) {
              submit('')
              start()
            }
          }}
        />
        <button aria-label="Search matches">
          <Search size={19} />
        </button>
      </form>
      <div className="pastFilters">
        <select
          aria-label="Time range"
          value={days}
          onChange={(e) => {
            period(e.target.value)
            start()
          }}
        >
          <option value="7">7 days</option>
          <option value="3">3 days</option>
          <option value="1">24 hours</option>
        </select>
        <select
          aria-label="Match status"
          value={state}
          onChange={(e) => {
            status(e.target.value)
            start()
          }}
        >
          <option value="">All states</option>
          {stages.map((v) => (
            <option key={v} value={v}>
              {label(v)}
            </option>
          ))}
        </select>
        <select
          aria-label="Match mode"
          value={mode}
          onChange={(e) => {
            kind(e.target.value)
            start()
          }}
        >
          <option value="">All modes</option>
          <option value="classic">Classic · 4 pieces</option>
          <option value="sprint">Sprint · 2 pieces</option>
          <option value="teams">Teams</option>
        </select>
      </div>
      {(player || q || mode || state) && (
        <button className="pastClear" onClick={() => choose()}>
          <X size={16} />
          {player ? <bdi>{title(player)}</bdi> : 'Clear filters'}
        </button>
      )}
      {!result ? (
        <p role="status">Loading…</p>
      ) : !page ? (
        <p role="alert">Could not load history. Try refresh.</p>
      ) : !rows?.length ? (
        <p>No matching rooms in this period.</p>
      ) : null}
      {rows?.map((r) => {
        const names = r.players.filter((p) => !p.departed)
        return (
          <article className="pastRound" key={r.id}>
            <button
              className="pastTitle"
              aria-expanded={selected === r.id}
              onClick={() => pick(selected === r.id ? undefined : r.id)}
            >
              <span className="pastInfo">
                <span>
                  <code>{r.code}</code>
                  <em data-status={r.status}>{label(r.status)}</em>
                  <small>
                    {r.mode === 'teams'
                      ? r.sprint
                        ? 'Teams · Sprint'
                        : 'Teams'
                      : r.sprint
                        ? 'Sprint'
                        : 'Classic'}
                  </small>
                </span>
                {names.some((p) => p.place) ? (
                  <span className="pastPlaces">
                    {names.map((p) => (
                      <span key={p.id} className={'pastEntry c' + p.seat} title={title(p)}>
                        {p.place ? (
                          <PlaceBadge place={p.place} />
                        ) : (
                          <i>{r.status === 'playing' ? 'Playing' : 'Unplaced'}</i>
                        )}
                        <bdi dir="auto">{title(p)}</bdi>
                      </span>
                    ))}
                  </span>
                ) : (
                  <strong>
                    <bdi>{(names.length ? names : r.players).map(title).join(' · ')}</bdi>
                  </strong>
                )}
                <small>
                  {when(r.started || r.created)} <Timer size={13} />
                  {duration(r)} <MessagesSquare size={13} />
                  {r.messages}
                </small>
              </span>
              <span className="pastFaces" aria-hidden="true">
                {(names.length ? names : r.players).slice(0, 4).map((p) => (
                  <Avatar key={p.id} i={p.avatar} />
                ))}
              </span>
              <ChevronRight size={17} />
            </button>
            {selected === r.id && (
              <div className="pastDetail">
                <PastView {...props} choose={choose} id={r.id} reload={reload} />
              </div>
            )}
          </article>
        )
      })}
      {(pages.length > 0 || page?.more) && (
        <div className="pastPages">
          <button
            disabled={!pages.length}
            onClick={() => {
              paginate(pages.slice(0, -1))
              pick(undefined)
              jump()
            }}
          >
            <ChevronLeft size={15} />
            Newer
          </button>
          {pages.length + 1}
          <button
            disabled={!page?.more}
            onClick={() => {
              paginate([...pages, page!.items.at(-1)!.id])
              pick(undefined)
              jump()
            }}
          >
            Older
            <ChevronRight size={15} />
          </button>
        </div>
      )}
      <small>Online records expire after seven days. Local games stay on the device.</small>
    </div>
  )
}
export function MatchHistory(props: Props) {
  const [open, show] = useState(false)
  return (
    <details className="matchStats pastPanel" id="match-history" onToggle={(e) => show(e.currentTarget.open)}>
      <summary>
        <span>
          <History size={18} />
          {'Match history · 7 days'}
        </span>
      </summary>
      {open && <Browse {...props} />}
    </details>
  )
}
