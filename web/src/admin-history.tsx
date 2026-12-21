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

type Label = (en: string, bn: string) => string
type Props = { erase: (player: PastPlayer) => void; l: Label; refresh: () => void; now: number }
function when(time: number, l: Label) {
  return new Date(time).toLocaleString(l('en-GB', 'bn-BD'), {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  })
}
function duration(row: Round, l: Label) {
  const seconds = Math.max(0, Math.round(((row.ended || row.updated) - (row.started || row.created)) / 1000))
  return Math.floor(seconds / 60) + l('m ', 'মি ') + (seconds % 60) + l('s', 'সে')
}
function title(p: PastPlayer) {
  return p.username ? '@' + p.username : p.name
}
const stages: RoundState[] = ['playing', 'finished', 'closed', 'lobby']
function label(key: RoundState, l: Label) {
  return {
    playing: l('In progress', 'চলছে'),
    lobby: l('Lobby', 'লবি'),
    closed: l('Closed', 'বন্ধ'),
    finished: l('Finished', 'শেষ'),
  }[key]
}
function PlaceBadge({ place, l }: { place: number; l: Label }) {
  return (
    <span className="pastPlace" data-place={place}>
      {place === 1 && <Crown aria-hidden size={13} />}
      {placeLabel(place, l)}
    </span>
  )
}
function color(seat: number, l: Label) {
  return marks[seat] + ' ' + l(colors[seat], ['লাল', 'হলুদ', 'সবুজ', 'নীল'][seat])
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
  l,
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
          {label(row.status, l)} · {when(row.ended, l)} · {l('Available until ', 'দেখা যাবে ')}
          {when(row.ended + week, l)}
          {l('', ' পর্যন্ত')}
        </small>
      )}
      <div className="pastTabs">
        {[
          ['players', <Users key="p" size={15} />, l('Players', 'খেলোয়াড়')],
          ...(game ? [['moves', <Dices key="m" size={15} />, l('Moves', 'চাল')]] : []),
          ['chat', <MessagesSquare key="c" size={15} />, l('Chat', 'চ্যাট')],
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
                  bn={l('en', 'bn') === 'bn'}
                />
              </div>
              <small>
                {row.awarded
                  ? l('Result set by admin', 'অ্যাডমিন নির্ধারিত ফল')
                  : row.status === 'finished'
                    ? l('Final board', 'শেষ বোর্ড')
                    : l('Last recorded board', 'সর্বশেষ বোর্ড')}
              </small>
              {detail.scored !== undefined && (
                <div className="pastCredit" data-counted={detail.scored}>
                  <Trophy size={15} />
                  {detail.scored
                    ? l('Leaderboard points recorded', 'লিডারবোর্ডে ফল যোগ হয়েছে')
                    : l('No leaderboard points recorded', 'লিডারবোর্ডে ফল যোগ হয়নি')}
                </div>
              )}
              <div className="pastRules">
                {[
                  rules.sprint && l('Sprint · 2 pieces each', 'দ্রুত ম্যাচ · জনপ্রতি ২ গুটি'),
                  rules.seconds + l('s turn', ' সে দান'),
                  rules.quick && l('Quick start', 'দ্রুত শুরু'),
                  rules.pairs && l('Protected pairs', 'সুরক্ষিত জোড়া'),
                  rules.one && l('1 or 6', '১ বা ৬'),
                  rules.blockade && l('Blockades', 'বাধা'),
                  row.mode !== 'teams' && rules.ranked && l('Ranked finish', 'সবার স্থান'),
                  rules.capture && l('Capture bonus', 'কাটার বোনাস'),
                  rules.finish && l('Home bonus', 'ঘরের বোনাস'),
                  rules.penalty && l('Triple six penalty', 'তিন ছক্কার শাস্তি'),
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
                        {!!p.place && <PlaceBadge place={p.place} l={l} />}
                        <bdi dir="auto">{title(p)}</bdi>
                      </strong>
                      <span>
                        {color(p.seat, l)}
                        {row.mode === 'teams' ? ' · ' + (p.seat % 2 ? 'B' : 'A') : ''}
                        {p.host ? ' · ' + l('Host', 'হোস্ট') : ''}
                        {p.departed || p.left ? ' · ' + l('Left', 'চলে গেছেন') : ''}
                      </span>
                    </div>
                    <button
                      title={l('All matches by this player', 'এই খেলোয়াড়ের সব ম্যাচ')}
                      aria-label={l('Player history for ', 'খেলোয়াড়ের ইতিহাস · ') + title(p)}
                      onClick={() => choose(p)}
                    >
                      <History size={17} />
                    </button>
                  </div>
                  {!!row.ended && (
                    <button className="eraseHistory" onClick={() => erase(p)}>
                      {l('Erase player records', 'খেলোয়াড়ের তথ্য মুছুন')}
                    </button>
                  )}
                  <small>
                    {p.arrival?.source || l('Unknown', 'অজানা')}
                    {p.arrival &&
                      ' · ' +
                        {
                          create: l('Created room', 'রুম খুলেছেন'),
                          join: l('Room code', 'রুম কোড'),
                          invite: l('Invite link', 'আমন্ত্রণ লিংক'),
                          activity: l('Activity', 'অ্যাক্টিভিটি'),
                        }[p.arrival.entry]}
                    {p.server && (
                      <>
                        {' '}
                        · <bdi>{p.server}</bdi>
                      </>
                    )}{' '}
                    · {l('Joined ', 'যোগদান ')}
                    {when(p.joined, l)}
                  </small>
                  {p.reconnects > 0 && (
                    <small>
                      {l('Reconnections', 'পুনঃসংযোগ')} · {p.reconnects}
                    </small>
                  )}
                  {stat && (
                    <>
                      <div className="pastNumbers">
                        {[
                          [l('Rolls', 'দান'), stat.faces.reduce((n, v) => n + v, 0)],
                          [l('Moves', 'চাল'), stat.moves],
                          [l('Captures', 'কাটা'), stat.captures],
                          [l('Home', 'ঘরে'), stat.homes],
                        ].map(([what, n]) => (
                          <div key={what}>
                            <b>{n}</b>
                            <small>{what}</small>
                          </div>
                        ))}
                      </div>
                      <small>
                        {l('Rolls 1–6', 'দান ১–৬')} · {stat.faces.join(' / ')}
                      </small>
                      <small>
                        {l('Auto', 'স্বয়ংক্রিয়')} {stat.autoRolls} · {l('Bonus', 'বোনাস')} {stat.bonus} ·{' '}
                        {l('Blocked', 'চাল নেই')} {stat.blocked}
                      </small>
                    </>
                  )}
                </div>
              )
            })}
            {detail.partial && (
              <small>{l('Earlier moves were not recorded.', 'আগের সব চাল রেকর্ড করা হয়নি।')}</small>
            )}
          </div>
        </div>
      )}
      {tab === 'moves' && (
        <div className="pastMoves">
          {!steps.length && <p>{l('No moves recorded yet.', 'এখনও কোনো চাল নেই।')}</p>}
          {steps
            .filter((v) => v.action.at > now - week)
            .map(({ id, name, action: a }) => (
              <div key={id} className={'pastStep c' + a.by}>
                <b>{a.die}</b>
                <span>
                  <strong>
                    <bdi>{name}</bdi> · {color(a.by, l)}
                  </strong>
                  <small>
                    {line(a, l)}
                    {a.token !== undefined
                      ? ' · ' +
                        color(a.color, l) +
                        ' #' +
                        (a.token + 1) +
                        ' · ' +
                        (a.from === -1 ? l('Yard', 'বাড়ি') : a.from) +
                        ' → ' +
                        a.to
                      : ''}
                    {a.auto ? ' · ' + l('Auto', 'স্বয়ংক্রিয়') : ''}
                  </small>
                </span>
                <time>{new Date(a.at).toLocaleTimeString(l('en-GB', 'bn-BD'))}</time>
              </div>
            ))}
          {error && <p role="alert">{l('Could not load earlier moves.', 'আগের চাল লোড করা যায়নি।')}</p>}
          {more && (
            <button className="back" disabled={busy} onClick={earlier}>
              {l('Earlier moves', 'আগের চাল')}
            </button>
          )}
        </div>
      )}
      {tab === 'chat' && <ArchiveList round={row.id} l={l} refresh={refresh} />}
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
    <p>
      {!result
        ? props.l('Loading…', 'লোড হচ্ছে…')
        : props.l('Unavailable or expired. Refresh the list.', 'মেয়াদ শেষ বা তথ্য নেই। তালিকা রিফ্রেশ করুন।')}
    </p>
  )
}

function Browse(props: Props) {
  const { l, now } = props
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
          {l('All online rooms', 'সকল অনলাইন রুম')} · {days} {l(days === '1' ? 'day' : 'days', 'দিন')}
        </small>
        <button
          className="pastRefresh"
          onClick={() => {
            reset((n) => n + 1)
            start()
          }}
        >
          <RefreshCw size={15} />
          {l('Refresh', 'রিফ্রেশ')}
        </button>
      </div>
      {page && (
        <div className="pastTotals">
          {[
            [l('Players', 'খেলোয়াড়'), page.totals.players],
            [l('Matches', 'ম্যাচ'), page.totals.matches],
            [l('Finished', 'শেষ'), page.totals.finished],
            [l('Messages', 'বার্তা'), page.totals.messages],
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
          placeholder={l('Room, player or server', 'রুম, খেলোয়াড় বা সার্ভার')}
          title={l(
            'Search by room code, name, Discord username, server or source',
            'রুম কোড, নাম, Discord ইউজারনেম, সার্ভার বা উৎস দিয়ে খুঁজুন',
          )}
          aria-label={l('Search match history', 'ম্যাচের ইতিহাস খুঁজুন')}
          onChange={(e) => {
            edit(e.target.value)
            if (!e.target.value) {
              submit('')
              start()
            }
          }}
        />
        <button aria-label={l('Search matches', 'ম্যাচ খুঁজুন')}>
          <Search size={19} />
        </button>
      </form>
      <div className="pastFilters">
        <select
          aria-label={l('Time range', 'সময়সীমা')}
          value={days}
          onChange={(e) => {
            period(e.target.value)
            start()
          }}
        >
          <option value="7">{l('7 days', '৭ দিন')}</option>
          <option value="3">{l('3 days', '৩ দিন')}</option>
          <option value="1">{l('24 hours', '২৪ ঘণ্টা')}</option>
        </select>
        <select
          aria-label={l('Match status', 'ম্যাচের অবস্থা')}
          value={state}
          onChange={(e) => {
            status(e.target.value)
            start()
          }}
        >
          <option value="">{l('All states', 'সব অবস্থা')}</option>
          {stages.map((v) => (
            <option key={v} value={v}>
              {label(v, l)}
            </option>
          ))}
        </select>
        <select
          aria-label={l('Match mode', 'ম্যাচের ধরন')}
          value={mode}
          onChange={(e) => {
            kind(e.target.value)
            start()
          }}
        >
          <option value="">{l('All modes', 'সব ধরন')}</option>
          <option value="classic">{l('Classic · 4 pieces', 'ক্লাসিক · ৪ গুটি')}</option>
          <option value="sprint">{l('Sprint · 2 pieces', 'দ্রুত ম্যাচ · ২ গুটি')}</option>
          <option value="teams">{l('Teams', 'দল')}</option>
        </select>
      </div>
      {(player || q || mode || state) && (
        <button className="pastClear" onClick={() => choose()}>
          <X size={16} />
          {player ? <bdi>{title(player)}</bdi> : l('Clear filters', 'ফিল্টার সরান')}
        </button>
      )}
      {!result ? (
        <p role="status">{l('Loading…', 'লোড হচ্ছে…')}</p>
      ) : !page ? (
        <p role="alert">{l('Could not load history. Try refresh.', 'ইতিহাস পাওয়া যায়নি। রিফ্রেশ করুন।')}</p>
      ) : !rows?.length ? (
        <p>{l('No matching rooms in this period.', 'এই সময়ে কোনো রুম পাওয়া যায়নি।')}</p>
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
                  <em data-status={r.status}>{label(r.status, l)}</em>
                  <small>
                    {r.mode === 'teams'
                      ? r.sprint
                        ? l('Teams · Sprint', 'দল · দ্রুত ম্যাচ')
                        : l('Teams', 'দল')
                      : r.sprint
                        ? l('Sprint', 'দ্রুত ম্যাচ')
                        : l('Classic', 'ক্লাসিক')}
                  </small>
                </span>
                {names.some((p) => p.place) ? (
                  <span className="pastPlaces">
                    {names.map((p) => (
                      <span key={p.id} className={'pastEntry c' + p.seat} title={title(p)}>
                        {p.place ? (
                          <PlaceBadge place={p.place} l={l} />
                        ) : (
                          <i>{r.status === 'playing' ? l('Playing', 'চলছে') : l('Unplaced', 'স্থান নেই')}</i>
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
                  {when(r.started || r.created, l)} <Timer size={13} />
                  {duration(r, l)} <MessagesSquare size={13} />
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
            {l('Newer', 'নতুন')}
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
            {l('Older', 'আগের')}
            <ChevronRight size={15} />
          </button>
        </div>
      )}
      <small>
        {l(
          'Online records expire after seven days. Local games stay on the device.',
          'অনলাইন রেকর্ড সাত দিন পর মুছে যায়। স্থানীয় খেলা ডিভাইসেই থাকে।',
        )}
      </small>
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
          {props.l('Match history · 7 days', 'ম্যাচের ইতিহাস · ৭ দিন')}
        </span>
      </summary>
      {open && <Browse {...props} />}
    </details>
  )
}
