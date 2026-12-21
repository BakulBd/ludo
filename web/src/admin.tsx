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
import type { Report, AdminRoom, PlayerStats } from '../../shared/protocol.ts'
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
  l: (en: string, bn: string) => string
  submit: (data: object) => Promise<boolean>
}
function Distribution({
  stats,
  l,
}: {
  stats: Pick<PlayerStats, 'faces' | 'autoRolls' | 'blocked' | 'moves' | 'bonus'>
  l: LiveProps['l']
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
          [l('Rolls', 'দান'), total],
          [l('Auto rolls', 'স্বয়ংক্রিয় দান'), stats.autoRolls],
          [l('No move', 'চাল হয়নি'), stats.blocked],
          [l('Moves', 'চাল'), stats.moves],
          [l('Bonus', 'বোনাস'), stats.bonus],
        ].map(([label, n]) => (
          <span key={label}>
            {label} <b>{n.toLocaleString()}</b>
          </span>
        ))}
      </div>
    </div>
  )
}
function MatchStats({ room: r, l }: Pick<LiveProps, 'room' | 'l'>) {
  const [selected, select] = useState(r.game!.order[0])
  const weights = r.game!.controls?.weights[selected] ?? [1, 1, 1, 1, 1, 1]
  const stats = r.stats?.[selected]
  if (!stats) return null
  return (
    <details className="matchStats">
      <summary>
        {l('Player statistics', 'খেলোয়াড়ের পরিসংখ্যান')} · {platforms(r)}
      </summary>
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
      <Distribution stats={stats} l={l} />
      <div className="metrics">
        <span>
          {l('Six · set', 'ছয় · নির্ধারিত')} <b>{chance(weights[5], weights)}</b>
        </span>
        <span>
          {l('Six · observed', 'ছয় · প্রাপ্ত')}{' '}
          <b>{totalWeight(stats.faces) ? chance(stats.faces[5], stats.faces) : '–'}</b>
        </span>
        <span>
          {l('Sixes', 'ছক্কা')} <b>{stats.faces[5]}</b>
        </span>
      </div>
      <div className="metrics">
        <span>
          {l('Captures', 'গুটি কাটা')} <b>{stats.captures}</b>
        </span>
        <span>
          {l('Home', 'ঘরে পৌঁছেছে')} <b>{stats.homes}</b>
        </span>
      </div>
      {r.partialStats && (
        <small>{l('Only turns since the update are included.', 'আপডেটের পরের দানগুলো গণনা করা হয়েছে।')}</small>
      )}
    </details>
  )
}
function FutureSettings({ data, l, submit }: { data: Report } & Pick<LiveProps, 'l' | 'submit'>) {
  const [subject, pick] = useState('global')
  const [draft, edit] = useState<{ id: string | null; fields: string[] }>()
  const [notice, say] = useState('')
  const [busy, pending] = useState(false)
  const names = new Map([['global', l('Everyone · server default', 'সবার জন্য · সার্ভারের মূল সেটিংস')]])
  for (const room of data.rooms)
    room.subjects.forEach((key, i) => {
      if (key) names.set(key, room.players[i]!.name + ' · ' + room.code + ' · ' + key.slice(0, 8))
    })
  for (const row of data.diceDefaults) {
    if (!names.has(row.subject))
      names.set(
        row.subject,
        (row.expires ? l('Guest', 'অতিথি') : 'Discord') + ' · ' + row.subject.slice(0, 8),
      )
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
    const changes = row
      ? row.map((n) => chance(n, row)).join(' / ')
      : l('Remove saved settings', 'সেভ করা হার মুছুন')
    if (
      stale ||
      busy ||
      !confirm([l('Future matches', 'পরের ম্যাচগুলো'), names.get(subject), changes].join(' · ') + '?')
    )
      return
    pending(true)
    const ok = await submit({ subject, id, weights: weightPayload(row) })
    pending(false)
    if (ok) edit(undefined)
    say(
      ok
        ? l('Saved for future matches', 'পরের ম্যাচের জন্য সেভ হয়েছে')
        : l(
            'Settings changed or player unavailable. Check and retry.',
            'সেটিংস বদলেছে অথবা খেলোয়াড় নেই। যাচাই করে আবার চেষ্টা করুন।',
          ),
    )
    if (ok && !row && !data.rooms.some((r) => r.subjects.includes(subject))) pick('global')
  }
  return (
    <details className="matchStats defaultsPanel">
      <summary>
        {l('Future matches', 'পরের ম্যাচগুলো')} · {data.diceDefaults.length} {l('saved', 'সেভ করা')}
      </summary>
      <div className="liveGrid">
        <section>
          <select
            disabled={busy}
            aria-label={l('Future match settings for', 'পরের ম্যাচে কার জন্য')}
            value={subject}
            onChange={(e) => {
              pick(e.target.value)
              edit(undefined)
              say('')
            }}
          >
            {!names.has(subject) && <option value={subject}>{l('Player unavailable', 'খেলোয়াড় নেই')}</option>}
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
            l={l}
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
              {l('Selection changed · Reload', 'পরিবর্তন হয়েছে · আবার দেখুন')}
            </button>
          )}
          <div className="ops">
            <button
              className="back"
              disabled={busy || invalid || !!stale || (!draft && !!profile)}
              onClick={() => save(values)}
            >
              {l('Save default', 'সেভ করুন')}
            </button>
            <button className="back" disabled={busy || !profile || !!stale} onClick={() => save(null)}>
              {l('Remove default', 'মুছুন')}
            </button>
          </div>
        </section>
        <section>
          <h4>{profile ? l('Saved setting', 'সেভ করা হার') : l('Inherited setting', 'ডিফল্ট হার')}</h4>
          <small>
            {l(
              'New online matches and rematches only. A personal setting takes priority over the server default. Quick opening can still force a six.',
              'নতুন অনলাইন ম্যাচ ও রিম্যাচে প্রযোজ্য। ব্যক্তিগত হার আগে কার্যকর হবে। দ্রুত শুরুর নিয়মে ছয় নিশ্চিত থাকতে পারে।',
            )}
          </small>
          <small>
            {l(
              'A guest is recognized by their browser session. Discord settings follow the account. Matching names alone never share settings.',
              'অতিথির সেটিংস ব্রাউজারের সেশন পর্যন্ত থাকে। Discord-এ অ্যাকাউন্ট দিয়ে চেনা হয়। শুধু নাম মিললে এক হবে না।',
            )}
          </small>
          <div className="oddsPreview">
            <div>
              <span>{l('Current', 'বর্তমান')}</span>
              <span>{l('Preview', 'প্রস্তাবিত')}</span>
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
              {l('Discard edits', 'সম্পাদনা বাতিল')}
            </button>
          )}
          {profile && (
            <small>
              {l('Updated', 'আপডেট')} · {new Date(profile.updated).toLocaleString()}
              <br />
              {profile.expires
                ? l('Expires', 'মেয়াদ') + ' · ' + new Date(profile.expires).toLocaleString()
                : l('Until removed', 'মুছে দেওয়ার আগ পর্যন্ত')}
            </small>
          )}
          {notice && <p role="status">{notice}</p>}
        </section>
      </div>
    </details>
  )
}
function LiveControls({ room: r, l, submit }: LiveProps) {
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
  const title = (i: number) => l(colors[i], ['লাল', 'হলুদ', 'সবুজ', 'নীল'][i]) + ' · ' + r.players[i]!.name
  const all = l('All players', 'সব খেলোয়াড়')
  const target = seat === -1 ? null : seat
  const scope = target === null ? all : title(target)
  const team = g.mode === 'teams'
  const winnerText = (i: number) =>
    team
      ? l('Team ', 'দল ') + (i ? 'B' : 'A') + ' · ' + r.players[i]!.name + ' + ' + r.players[i + 2]!.name
      : title(i)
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
    say(
      ok
        ? l('Saved for this match', 'এই ম্যাচে সেভ হয়েছে')
        : l('Check room and retry', 'রুম দেখে আবার চেষ্টা করুন'),
    )
  }
  const options = g.order.map((i) => (
    <option value={i} key={i}>
      {title(i)}
    </option>
  ))
  return (
    <details className="liveOps">
      <summary>
        {l('Live match controls', 'চলতি ম্যাচের নিয়ন্ত্রণ')} <span>⌄</span>
      </summary>
      <div className="liveGrid">
        <section>
          <h4>{l('Dice chances', 'পাশার সম্ভাবনা')}</h4>
          <select
            disabled={busy}
            aria-label={l('Apply to', 'কার জন্য')}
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
          <small>
            {l(
              'Changes apply from the next roll and follow the player across color swaps.',
              'পরের দান থেকে নতুন হার কার্যকর হবে। রং বদলালেও খেলোয়াড়ের হার একই থাকবে।',
            )}
          </small>
          {stale && (
            <small className="warn">
              {l(
                'Settings changed. Check the player and enter new values.',
                'সেটিংস বদলেছে। খেলোয়াড় দেখে নতুন মান দিন।',
              )}
            </small>
          )}
          {mixed && !draft && (
            <small className="warn">
              {l(
                'Players have different settings. Choose one player or update everyone.',
                'খেলোয়াড়দের হার আলাদা। একজনকে বাছুন অথবা একসঙ্গে বদলান।',
              )}
            </small>
          )}
          <DiceEditor
            key={seat}
            fields={fields}
            mixed={mixed && !draft}
            disabled={busy}
            l={l}
            onEdit={(fields) => {
              setDraft(fields)
              say('')
            }}
          />
          {draft && (
            <button className="back" disabled={busy} onClick={() => setDraft(undefined)}>
              {l('Discard edits', 'সম্পাদনা বাতিল')}
            </button>
          )}
          {target !== null && r.stats && (
            <small>
              {l('Observed rolls · 1–6', 'প্রাপ্ত দান · ১–৬')} · {r.stats[target].faces.join(' / ')}
            </small>
          )}
          {g.rules.quick && (
            <small>
              {l(
                'Quick opening still guarantees a six by roll three.',
                'দ্রুত শুরুর নিয়মে প্রথম তিন দানে ছক্কা নিশ্চিত থাকবে।',
              )}
            </small>
          )}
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
              {l('Apply odds', 'প্রয়োগ করুন')}
            </button>
            <button
              className="back"
              disabled={busy}
              onClick={() =>
                void apply(
                  { cmd: 'odds', target, weights: null },
                  l('Restore saved defaults for ', 'সংরক্ষিত হার ফিরিয়ে আনুন · ') + scope,
                )
              }
            >
              {l('Restore defaults', 'মূল হার ফিরিয়ে আনুন')}
            </button>
          </div>
          <small>
            {l(
              'Restore uses the personal setting first, then the server setting, then equal chances. Choose Equal and apply to override for this match.',
              'প্রথমে ব্যক্তিগত, এরপর সার্ভারের হার ফিরবে। দুটোই না থাকলে সমান হার। শুধু এই ম্যাচে সমান করতে সমান বেছে প্রয়োগ করুন।',
            )}
          </small>
        </section>
        <section>
          <h4>{l('Exchange colors', 'রং বদল')}</h4>
          <small>
            {l(
              'Players take over each other’s pieces and scores. Both must be online and nobody ranked.',
              'দুজন পরস্পরের গুটি ও স্কোর নেবেন। দুজনকেই অনলাইনে থাকতে হবে। কেউ স্থান পেলে বদল বন্ধ।',
            )}
          </small>
          <select
            aria-label={l('First player', 'প্রথম খেলোয়াড়')}
            value={first}
            onChange={(e) => setFirst(+e.target.value)}
          >
            {options}
          </select>
          <select
            aria-label={l('Second player', 'দ্বিতীয় খেলোয়াড়')}
            value={second}
            onChange={(e) => setSecond(+e.target.value)}
          >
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
            {l('Exchange colors', 'রং বদলান')}
          </button>
          <h4>{l('Declare winner', 'বিজয়ী ঘোষণা')}</h4>
          <select
            aria-label={l('Winner', 'বিজয়ী')}
            value={winner}
            onChange={(e) => setWinner(+e.target.value)}
          >
            <option value={-1}>{l('Choose winner', 'বিজয়ী বাছুন')}</option>
            {(team ? [0, 1] : g.order).map((i) => (
              <option key={i} value={i}>
                {winnerText(i)}
              </option>
            ))}
          </select>
          <small>
            {l(
              'Ends play immediately and replaces provisional rankings. This decision is recorded in the admin log.',
              'খেলা এখনই শেষ হবে এবং আগের অবস্থান বদলাবে। সিদ্ধান্তটি অ্যাডমিন লগে থাকবে।',
            )}
          </small>
          <button
            className="back danger"
            disabled={busy || winner < 0}
            onClick={() =>
              apply(
                { cmd: 'award', target: winner },
                l('End match and award win to ', 'ম্যাচ শেষ করে বিজয়ী করুন ') + winnerText(winner),
              )
            }
          >
            {l('End and award win', 'বিজয়ী ঘোষণা করে শেষ করুন')}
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
    [query, search] = useState(''),
    [bn, lang] = useState(document.documentElement.lang === 'bn')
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
  const l = (e: string, b: string) => (bn ? b : e)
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
          if (status.status === 503) message(l('Set ADMIN_HASH on the server.', 'সার্ভারে ADMIN_HASH দিন।'))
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
        if (res.status === 503) message(l('Set ADMIN_HASH on the server.', 'সার্ভারে ADMIN_HASH দিন।'))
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
    enableSpectators: l('Allow spectators', 'দর্শক প্রবেশ চালু করুন'),
    disableSpectators: l('Close public viewing for this room', 'এই রুমে দর্শক প্রবেশ বন্ধ করুন'),
    start: l('Start this match', 'ম্যাচ শুরু করুন'),
    pause: l('Pause for up to one minute', 'সর্বোচ্চ এক মিনিট বিরতি দিন'),
    resume: l('Resume play', 'খেলা চালু করুন'),
    resetClock: l('Restart the current decision timer', 'বর্তমান দানের সময় আবার শুরু করুন'),
    muteAll: l('Mute all occupied seats', 'সবার চ্যাট বন্ধ করুন'),
    unmuteAll: l('Enable chat for all occupied seats', 'সবার চ্যাট চালু করুন'),
    clear: l('Delete the chat history for everyone', 'সবার চ্যাট মুছুন'),
    close: l('End this room for everyone', 'সবার জন্য রুম বন্ধ করুন'),
    remove: l('Remove this player', 'খেলোয়াড় সরান'),
    revoke: l('Revoke player session', 'সেশন বাতিল করুন'),
    host: l('Transfer host role', 'হোস্ট বদলান'),
    swap: l('Change player color', 'রং বদলান'),
    mode: l('Switch mode', 'মোড বদলান'),
    shuffle: l('Shuffle teams', 'দল বদলান'),
    rules: l('Update lobby rules', 'নিয়ম বদলান'),
  }
  async function manage(r: AdminRoom, cmd: string, a = 0, b = 0, rules?: Rules) {
    const description =
      cmd === 'mute'
        ? r.players[a]?.muted
          ? l('Unmute', 'চ্যাট চালু')
          : l('Mute', 'চ্যাট বন্ধ')
        : cmd === 'lock'
          ? r.locked
            ? l('Unlock lobby', 'লবি খুলুন')
            : l('Lock lobby', 'লবি লক করুন')
          : names[cmd] || cmd
    if (
      waiting ||
      !confirm(
        r.code +
          ' · ' +
          description +
          (['remove', 'revoke', 'mute', 'host'].includes(cmd) ? ' · ' + r.players[a]?.name : '') +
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
      muted: !!r.players[a]?.muted,
      swaps: r.game?.controls?.swaps ?? 0,
    })
    const text = !res
      ? l('Connection interrupted. Refresh to verify.', 'সংযোগ নেই। আবার দেখে নিন।')
      : res.ok
        ? l('Saved', 'সেভ হয়েছে') + ' · ' + description
        : l('Room changed. Check before retrying.', 'রুম বদলেছে। দেখে আবার চেষ্টা করুন।')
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
      message(l('Could not save settings', 'সেটিংস সেভ করা যায়নি'))
      return
    }
    change(undefined)
    message(l('Settings saved', 'সেভ হয়েছে'))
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
    ['sprint', l('Sprint · 2 pieces', 'দ্রুত ম্যাচ · ২ গুটি')],
    ['quick', l('Quick opening', 'দ্রুত শুরু')],
    ['pairs', l('Protect pairs', 'জোড়া সুরক্ষা')],
    ['blockade', l('Block passing over rival pairs', 'প্রতিপক্ষের জোড়া টপকানো বন্ধ')],
    ['one', l('Entry on 1 too', '১ পেলেও বের হবে')],
    ['ranked', l('Continue for ranks', 'সবার স্থান নির্ধারণ')],
    ['capture', l('Capture bonus', 'কাটলে বোনাস')],
    ['finish', l('Finish bonus', 'ঘরে নিলে বোনাস')],
    ['penalty', l('Third six penalty', 'তৃতীয় ৬ বাতিল')],
  ]
  const stat = data && [
    [l('Online', 'অনলাইন'), data.online],
    [l('Rooms', 'বর্তমান রুম'), data.rooms.length],
    [l('Live games', 'চলমান খেলা'), data.rooms.filter((r) => r.game && r.game.phase !== 'finished').length],
    [l('Rooms created', 'মোট রুম'), data.created],
    [l('Joins', 'অংশগ্রহণ'), data.joins],
    [l('Guest sessions', 'গেস্ট সেশন'), data.guests],
    [l('Matches', 'ম্যাচ'), data.matches],
    [l('Teams', 'দলীয় ম্যাচ'), data.teams],
    [l('Custom matches', 'পরিবর্তিত ম্যাচ'), data.custom],
    [l('Wins awarded by admin', 'ফল ঘোষণা'), data.awarded],
    [l('Finished', 'শেষ হয়েছে'), data.finished],
    [l('Captures', 'গুটি কাটা'), data.captures],
    [l('Connections', 'সংযোগ'), data.connections],
    [l('Chat messages · 7d', 'বার্তা · ৭ দিন'), data.archivedMessages],
    [l('Uptime · min', 'চালু আছে · মিনিট'), Math.floor(data.uptime / 60)],
    [l('Home', 'ঘরে পৌঁছেছে'), data.homes],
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
          .filter((r) => matches(r.code) || r.players.some((p, i) => p && matches(playerSearch(r, i, l))))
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
    admin: l('Admin', 'অ্যাডমিন'),
    created: l('Room created', 'রুম খুলেছেন'),
    joins: l('Joined', 'যোগ দিয়েছেন'),
    matches: l('Match', 'ম্যাচ'),
    finished: l('Winner', 'জয়ী'),
  }
  return (
    <>
      <Sky />
      <main className="admin app">
        {challenge && (
          <Verification
            l={l}
            submit={async (body) => (await requestAdmin('reauth', body)).ok}
            done={(ok) => {
              confirmAccess(undefined)
              challenge.resolve(ok)
            }}
          />
        )}
        <header>
          <h2>
            Orbit <em>Ludo</em> · {l('Admin', 'অ্যাডমিন')}
          </h2>
          <button onClick={() => lang(!bn)}>{l('বাংলা', 'EN')}</button>
          {data && (
            <button
              onClick={async () => {
                const res = await api('logout', {})
                if (!res) return
                if (!res.ok && res.status !== 401) {
                  message(l('Could not sign out. Try again.', 'সাইন আউট হয়নি। আবার চেষ্টা করুন।'))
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
              {l('Sign out', 'বের হোন')}
            </button>
          )}
        </header>
        {interrupted ? (
          <p role="alert">
            {l(
              'Connection interrupted. Refresh to verify changes.',
              'সংযোগ নেই। পরিবর্তন যাচাই করতে রিফ্রেশ করুন।',
            )}
          </p>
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
              } else message(l('Access denied or rate limited', 'প্রবেশ করা যায়নি। পরে চেষ্টা করুন'))
            }}
          >
            <h3 className="adminTitle">
              <ShieldCheck />
              {l('Admin sign in', 'অ্যাডমিন লগইন')}
            </h3>
            <input
              aria-label={l('Username', 'ব্যবহারকারীর নাম')}
              className="code"
              name="username"
              placeholder={l('Username', 'ব্যবহারকারীর নাম')}
              autoComplete="username"
              required
            />
            <input
              type="password"
              className="code"
              name="password"
              aria-label={l('Admin password', 'অ্যাডমিন পাসওয়ার্ড')}
              autoComplete="current-password"
              placeholder={l('Admin password', 'অ্যাডমিন পাসওয়ার্ড')}
              required
            />
            <button className="gold">{l('Sign in', 'প্রবেশ করুন')}</button>
          </form>
        ) : data.role !== 'owner' ? (
          <StaffView
            {...{ data, l, interrupted }}
            refresh={update}
            mute={(room, seat) => manage(room, 'mute', seat)}
          />
        ) : (
          <>
            <div className="ops dashboardActions">
              <button className="back" onClick={update}>
                <RefreshCw size={16} />
                {l('Refresh', 'রিফ্রেশ')}
              </button>
              <select
                aria-label={l('Auto refresh', 'স্বয়ংক্রিয় আপডেট')}
                value={refreshMs}
                onChange={(e) => setRefreshMs(+e.target.value)}
              >
                {[3000, 6000, 15000, 0].map((rate) => (
                  <option key={rate} value={rate}>
                    {rate ? l('Every ', 'প্রতি ') + rate / 1000 + l('s', ' সেকেন্ড') : l('Manual', 'ম্যানুয়াল')}
                  </option>
                ))}
              </select>
              <button className="back" onClick={() => exportStats()}>
                <Download size={16} />
                {l('Export JSON', 'রিপোর্ট নিন')}
              </button>
              <button className="back" onClick={() => change(editing ? undefined : data.policy)}>
                <SlidersHorizontal size={16} />
                {l('Site controls', 'সাইটের সেটিংস')}
              </button>
              <span className={data.policy.accepting ? 'accepting' : 'holding'}>
                {data.policy.accepting ? l('Open', 'চালু') : l('Room creation on hold', 'নতুন রুম বন্ধ')}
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
                  {l('Allow new rooms', 'নতুন রুম খোলা যাবে')}
                </label>
                <small>
                  {l('Current games and invites stay available.', 'চলতি খেলা ও আমন্ত্রণ চালু থাকবে।')}
                </small>
                <input
                  className="code"
                  maxLength={140}
                  placeholder={l('Home announcement', 'হোমপেজের ঘোষণা')}
                  value={editing.notice}
                  onChange={(e) => change({ ...editing, notice: e.target.value })}
                />
                <h3>{l('New room defaults', 'নতুন রুমের মূল নিয়ম')}</h3>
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
                    {l('Decision time', 'চালের সময়')}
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
                  {l(
                    'Applies to new online rooms and hosts who restore defaults. Existing matches keep their rules.',
                    'নতুন অনলাইন রুমে এবং হোস্ট নিয়ম রিসেট করলে প্রযোজ্য। চালু ম্যাচে নিয়ম অপরিবর্তিত থাকবে।',
                  )}
                </small>
                <button className="back" onClick={() => change({ ...editing, rules: undefined })}>
                  {l('Use original rules', 'গেমের মূল নিয়ম নিন')}
                </button>
                <button className="back" onClick={savePolicy}>
                  {l('Save changes', 'সেভ করুন')}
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
                {l('Players', 'খেলোয়াড়')}
              </button>
              <button
                onClick={() => {
                  seeActivity(false)
                  document.getElementById('find-room')?.scrollIntoView()
                }}
              >
                <Gamepad2 size={16} />
                {l('Manage rooms', 'রুম নিয়ন্ত্রণ')}
              </button>
              <button
                onClick={() => {
                  document.querySelector('.defaultsPanel')?.setAttribute('open', '')
                  document.querySelector('.defaultsPanel')?.scrollIntoView()
                }}
              >
                <Dices size={16} />
                {l('Dice settings', 'পাশার সেটিংস')}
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
                {l('History', 'ইতিহাস')}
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
                {l('Leaderboard', 'লিডারবোর্ড')}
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
                {l('Room defaults', 'রুমের নিয়ম')}
              </button>
            </nav>
            <div className="stats topStats">
              {stat?.slice(0, 3).map(statCell)}
              {stat && statCell(stat[6], 6)}
            </div>
            <div className="overviewGrid">
              <Health data={data} l={l} interrupted={interrupted} />
              <Sources
                data={data}
                l={l}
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
              <summary>
                {l('More statistics', 'আরও পরিসংখ্যান')} · {l('Finished', 'শেষ হয়েছে')} {data.finished}
              </summary>
              <div className="stats">{stat?.map((item, i) => i >= 3 && i !== 6 && statCell(item, i))}</div>
            </details>
            <Outcomes l={l} />
            <RankingPanel l={l} api={api} />
            <FutureSettings
              data={data}
              l={l}
              submit={async (body) => {
                const res = await api('defaults', body)
                if (!res) return false
                await update()
                return res.ok
              }}
            />
            <details className="matchStats overallStats">
              <summary>
                {l('Dice statistics', 'পাশার পরিসংখ্যান')} · {totalWeight(data.faces).toLocaleString()}{' '}
                {l('rolls', 'দান')}
              </summary>
              <Distribution stats={data} l={l} />
              <small>
                {l(
                  'Recorded rolls across online matches, including quick openings and custom games.',
                  'দ্রুত শুরু ও পরিবর্তিত ম্যাচসহ সব অনলাইন খেলার রেকর্ড করা দান।',
                )}
              </small>
            </details>
            <MatchHistory
              key={revision}
              l={l}
              refresh={update}
              now={data.health.at}
              erase={async (player) => {
                if (
                  !confirm(
                    l(
                      'Verified request? Erase this identity and its chat across archived matches? This cannot be undone.',
                      'অনুরোধ যাচাই করেছেন? সংরক্ষিত সব ম্যাচ থেকে এই পরিচয় ও তার চ্যাট স্থায়ীভাবে মুছবেন?',
                    ),
                  )
                )
                  return
                const response = await api('erase', { id: player.id })
                if (response?.ok) {
                  bump((v) => v + 1)
                  moderation.dispatchEvent(new Event('clear'))
                  await update()
                } else
                  message(
                    l(
                      'Erasure unavailable. Check for an active seat and retry.',
                      'সক্রিয় আসন আছে কি দেখুন। আবার চেষ্টা করুন।',
                    ),
                  )
              }}
            />
            <ChatArchive l={l} refresh={update} />
            <div className="roomSearch" id="find-room">
              <input
                className="code"
                value={query}
                type="search"
                aria-label={l('Find a room or player', 'রুম বা খেলোয়াড় খুঁজুন')}
                placeholder={
                  activity
                    ? l('Search activity', 'কার্যক্রম খুঁজুন')
                    : l('Room, name, ID or server', 'রুম, নাম, আইডি বা সার্ভার')
                }
                onChange={(e) => search(e.target.value)}
              />
              {query && (
                <button className="back" onClick={() => search('')}>
                  {l('Clear search', 'খোঁজা বাতিল')}
                </button>
              )}
            </div>
            <div className="tabs">
              <button
                aria-pressed={!activity}
                className={!activity ? 'on' : ''}
                onClick={() => seeActivity(false)}
              >
                {l('Rooms', 'রুম')}
              </button>
              <button
                aria-pressed={activity}
                className={activity ? 'on' : ''}
                onClick={() => {
                  watch('')
                  seeActivity(true)
                }}
              >
                {l('Recent activity', 'সাম্প্রতিক কার্যক্রম')}
              </button>
            </div>
            {!activity && (
              <>
                <div className="ops roomFilters">
                  {Object.entries({
                    all: l('All', 'সব'),
                    lobby: l('Lobby', 'লবি'),
                    live: l('Playing', 'চলছে'),
                    finished: l('Finished', 'শেষ'),
                    away: l('Offline seats', 'অফলাইন আসন'),
                    slow: l('Slow or timed out', 'ধীর বা টাইমআউট'),
                    discord: 'Discord',
                    teams: '2v2',
                    paused: l('Paused', 'বিরতিতে'),
                  }).map(([k, v]) => (
                    <button className="back" aria-pressed={filter === k} key={k} onClick={() => stage(k)}>
                      {v}
                    </button>
                  ))}
                </div>
                <div className="roomsHeading">
                  <span>
                    {l('Matching rooms', 'মিলে যাওয়া রুম')} · {rooms.length}
                  </span>
                  <button className="back" disabled={!rooms.length} onClick={() => exportStats(true)}>
                    <Download size={16} />
                    {l('Players CSV', 'খেলোয়াড়দের CSV')}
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
                        {r.code} · {r.mode === 'teams' ? l('Teams', 'দল') : l('Classic', 'ক্লাসিক')} ·{' '}
                        {r.game
                          ? r.game.phase === 'finished'
                            ? l('Finished', 'শেষ')
                            : r.game.phase === 'roll'
                              ? l('Rolling', 'পাশার পালা')
                              : l('Moving', 'চালের পালা')
                          : l('Lobby', 'লবি')}
                      </h3>
                      <small>
                        {r.players.filter((p) => p?.online).length}/{r.players.filter(Boolean).length}{' '}
                        {l('online', 'অনলাইন')} · {platforms(r)}
                        {' · '}
                        {r.viewers ?? 0} {l('watching', 'দর্শক')}
                      </small>
                    </div>
                    {r.expires > 0 && (
                      <p>
                        {l('Empty room expires', 'খালি রুম বন্ধ হবে')} ·{' '}
                        {new Date(r.expires).toLocaleTimeString()}
                      </p>
                    )}
                    {r.game && (
                      <p>
                        {r.game.phase === 'finished'
                          ? l('Winner', 'জয়ী') +
                            ' · ' +
                            (r.mode === 'teams'
                              ? r.game.winner! % 2
                                ? 'B'
                                : 'A'
                              : r.players[r.game.winner!]?.name)
                          : l('Turn', 'পালা') + ' · ' + r.players[r.game.turn]?.name}{' '}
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
                        {watching === r.watch
                          ? l('Close viewer', 'লাইভ বন্ধ করুন')
                          : l('Spectate & chat', 'লাইভ বোর্ড ও চ্যাট')}
                      </button>
                      {!r.locked && (
                        <button
                          className="back"
                          onClick={() => manage(r, r.noSpectators ? 'enableSpectators' : 'disableSpectators')}
                        >
                          {r.noSpectators
                            ? l('Allow spectators', 'দর্শক চালু')
                            : l('Stop spectators', 'দর্শক বন্ধ')}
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
                          {l('Start match', 'ম্যাচ শুরু')}
                        </button>
                      )}
                      {r.game && r.game.phase !== 'finished' && (
                        <>
                          <button
                            className="back primaryAction"
                            disabled={!!r.expires || (!r.adminPause && !!r.paused)}
                            onClick={() => manage(r, r.adminPause ? 'resume' : 'pause')}
                          >
                            {r.adminPause
                              ? l('Resume now', 'এখন চালু করুন')
                              : l('Pause 60s', '৬০ সেকেন্ড বিরতি')}
                          </button>
                          <button
                            className="back"
                            disabled={!!r.expires || !!r.paused || !r.players[r.game.turn]?.online}
                            onClick={() => manage(r, 'resetClock')}
                          >
                            {l('Reset timer', 'সময় রিসেট')} · {r.rules.seconds}s
                          </button>
                        </>
                      )}
                      {r.players.some((p) => p && !p.muted) && (
                        <button className="back" onClick={() => manage(r, 'muteAll')}>
                          {l('Mute everyone', 'সবার চ্যাট বন্ধ')}
                        </button>
                      )}
                      {r.players.some((p) => p?.muted) && (
                        <button className="back" onClick={() => manage(r, 'unmuteAll')}>
                          {l('Unmute everyone', 'সবার চ্যাট চালু')}
                        </button>
                      )}
                    </div>
                    {watching === r.watch && (
                      <Watch key={r.watch} room={r} l={l} refresh={update} update={receiveRoom} />
                    )}
                    {!!r.paused && (
                      <p>
                        {r.adminPause
                          ? l('Admin pause until', 'অ্যাডমিনের বিরতি শেষ')
                          : l('Reconnecting until', 'ফেরার সময়')}{' '}
                        · {new Date(r.paused).toLocaleTimeString()}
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
                                  {l(colors[i], ['লাল', 'হলুদ', 'সবুজ', 'নীল'][i])}{' '}
                                  {r.mode === 'teams' && ' · ' + (i % 2 ? 'B' : 'A')} ·{' '}
                                  {p.left
                                    ? l('Left', 'চলে গেছেন')
                                    : p.online
                                      ? l('Online', 'অনলাইন')
                                      : l('Offline', 'অফলাইন')}
                                  {p.muted && l(' · Muted', ' · চ্যাট বন্ধ')}
                                  {r.game?.turn === i &&
                                    r.game.phase !== 'finished' &&
                                    (r.autoAt ? l(' · Bot', ' · বট') : l(' · Turn', ' · পালা'))}
                                </small>
                              </span>
                            </div>
                            <SeatSource r={r} i={i} l={l} />
                            <PlayerPing link={r.links[i]} l={l} />
                            <div className="seatActions">
                              <button onClick={() => manage(r, 'mute', i)}>
                                {p.muted
                                  ? l('Unmute', 'চ্যাট চালু')
                                  : l('Mute chat & reactions', 'চ্যাট ও ইমোজি বন্ধ')}
                              </button>
                              {r.game ? (
                                <span>
                                  {count(r.game, i)}/{r.game.pawns[i].length} · {r.game.captures[i]}{' '}
                                  {l('captures', 'কেটেছেন')}
                                </span>
                              ) : (
                                <>
                                  <select
                                    value={i}
                                    aria-label={l('Seat', 'আসন')}
                                    onChange={(e) => manage(r, 'swap', i, +e.target.value)}
                                  >
                                    {colors.map((c, j) => (
                                      <option key={c} value={j}>
                                        {c} · {j % 2 ? 'B' : 'A'}
                                      </option>
                                    ))}
                                  </select>
                                  <button disabled={p.host || !p.online} onClick={() => manage(r, 'host', i)}>
                                    {l('Make host', 'হোস্ট করুন')}
                                  </button>
                                  <button onClick={() => manage(r, 'remove', i)}>
                                    {l('Remove', 'সরান')}
                                  </button>
                                  <button onClick={() => manage(r, 'revoke', i)}>
                                    {l('Revoke session', 'সেশন বাতিল')}
                                  </button>
                                </>
                              )}
                            </div>
                          </div>
                        )
                      )
                    })}
                    {r.game && <MatchStats key={'stats-' + r.game.id} room={r} l={l} />}
                    {r.game?.controls && (
                      <small>
                        {r.game.controls.awarded
                          ? l('Winner declared by admin', 'অ্যাডমিন বিজয়ী ঘোষণা করেছেন')
                          : l('Custom match', 'পরিবর্তিত ম্যাচ')}{' '}
                        · #{r.game.controls.revision}
                      </small>
                    )}
                    {r.game && r.game.phase !== 'finished' && (
                      <LiveControls
                        key={'controls-' + r.game.id}
                        room={r}
                        l={l}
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
                        <summary>{l('Lobby rules', 'লবির নিয়ম')}</summary>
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
                          {l('Decision time', 'চালের সময়')}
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
                          {l('Restore room defaults', 'রুমের মূল নিয়ম ফিরিয়ে আনুন')}
                        </button>
                      </details>
                    )}
                    <div className="ops">
                      {!r.game && (
                        <button className="back" onClick={() => manage(r, 'lock')}>
                          {r.locked ? l('Unlock lobby', 'লবি খুলুন') : l('Lock lobby', 'লবি লক করুন')}
                        </button>
                      )}
                      {!r.game && r.mode === 'teams' && r.players.every((p) => p?.online) && (
                        <button className="back" onClick={() => manage(r, 'shuffle')}>
                          {l('Shuffle teams', 'দল বদলান')}
                        </button>
                      )}
                      <button className="back" onClick={() => manage(r, 'clear')}>
                        {l('Clear chat', 'চ্যাট মুছুন')}
                      </button>
                      {!r.game && (
                        <button className="back" onClick={() => manage(r, 'mode')}>
                          {l('Switch mode', 'মোড বদলান')}
                        </button>
                      )}
                      <button className="back danger" onClick={() => manage(r, 'close')}>
                        {l('Close room', 'রুম বন্ধ করুন')}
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
                {l('Show more', 'আরও দেখুন')} · {limit}/{total}
              </button>
            )}
            {!total && (
              <p role="status" className="adminEmpty">
                {activity
                  ? l('No matching activity', 'কোনো কার্যক্রম মেলেনি')
                  : l('No matching rooms', 'কোনো রুম মেলেনি')}
              </p>
            )}
          </>
        )}
      </main>
    </>
  )
}
