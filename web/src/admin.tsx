import {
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
import { chance, totalWeight } from '../../shared/odds.ts'
import { useEffect, useState } from 'react'
import { Sky } from './sky.tsx'
import { Avatar } from './avatar.tsx'
import type { Report, View } from '../../shared/protocol.ts'
import { colors, count, seats, type Rules } from '../../shared/game.ts'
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
      : {},
  )
}
type LiveProps = {
  room: View
  l: (en: string, bn: string) => string
  submit: (data: object) => Promise<boolean>
}
function LiveControls({ room: r, l, submit }: LiveProps) {
  const g = r.game!
  const [seat, choose] = useState(-1)
  const [draft, setDraft] = useState<string[]>()
  const [first, setFirst] = useState(g.order[0])
  const [second, setSecond] = useState(g.order[1])
  const [winner, setWinner] = useState(-1)
  const [busy, pending] = useState(false)
  const [notice, say] = useState('')
  const rows = g.controls?.weights
  const mixed = seat === -1 && g.order.some((i) => String(rows?.[i]) !== String(rows?.[g.order[0]]))
  const current = rows?.[seat === -1 ? g.order[0] : seat] ?? [10, 10, 10, 10, 10, 10]
  const fields = draft ?? current.map(String)
  const values = fields.map(Number)
  const invalid =
    fields.some((x) => x === '' || !Number.isInteger(+x) || +x > 100 || +x < 0) || totalWeight(values) === 0
  const title = (i: number) => l(colors[i], ['লাল', 'হলুদ', 'সবুজ', 'নীল'][i]) + ' · ' + r.players[i]!.name
  const all = l('All colors', 'সব রং')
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
              'Set weights from 0 to 100. Percentages update automatically. Everyone sees changes.',
              '০ থেকে ১০০ লিখুন। শতকরা হার নিজে থেকেই বদলাবে। সবাই পরিবর্তন দেখবেন।',
            )}
          </small>
          {mixed && !draft && (
            <small className="warn">
              {l(
                'Colors differ. Pick a color to inspect or edit all together.',
                'প্রতি রঙের হার আলাদা। একটি রং বাছুন অথবা একসঙ্গে বদলান।',
              )}
            </small>
          )}
          <div className="weightGrid">
            {fields.map((value, i) => (
              <div key={i}>
                <span aria-hidden="true">{String.fromCodePoint(0x2680 + i)}</span>
                <input
                  type="number"
                  min="0"
                  max="100"
                  step="1"
                  inputMode="numeric"
                  aria-label={l('Weight for ', 'মান ') + (i + 1)}
                  value={mixed && !draft ? '' : value}
                  placeholder="–"
                  onChange={(e) => {
                    const next = mixed && !draft ? fields.map(() => '10') : [...fields]
                    next[i] = e.target.value
                    setDraft(next)
                    say('')
                  }}
                />
                <output>{invalid || (mixed && !draft) ? '–' : chance(values[i], values)}</output>
              </div>
            ))}
          </div>
          {invalid && (
            <small className="warn">
              {l(
                'Use six whole numbers from 0 to 100, with at least one above zero.',
                '০ থেকে ১০০ পর্যন্ত ছয়টি পূর্ণসংখ্যা দিন। অন্তত একটি শূন্যের বেশি হতে হবে।',
              )}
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
          {values.some((v) => !v) && (
            <small className="warn">
              {l(
                'Zero can prevent entry or finishing. Reset to resume.',
                'শূন্য দিলে গুটি আটকে যেতে পারে। প্রয়োজনে রিসেট করুন।',
              )}
            </small>
          )}
          <div className="ops">
            <button
              className="back"
              disabled={busy || invalid || !draft}
              onClick={() =>
                apply(
                  { cmd: 'odds', target, weights: values },
                  scope + ' · ' + values.map((v) => chance(v, values)).join(' / '),
                )
              }
            >
              {l('Apply odds', 'প্রয়োগ করুন')}
            </button>
            <button
              className="back"
              disabled={busy || !(mixed || rows?.[seat === -1 ? g.order[0] : seat] || draft)}
              onClick={() => {
                if (!mixed && !rows?.[seat === -1 ? g.order[0] : seat]) setDraft(undefined)
                else
                  void apply(
                    { cmd: 'odds', target, weights: null },
                    l('Reset odds', 'সমান সম্ভাবনা') + ' · ' + scope,
                  )
              }}
            >
              {l('Reset odds', 'রিসেট')}
            </button>
          </div>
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
              'Ends play immediately. This replaces any provisional rankings and marks the result as an admin decision.',
              'খেলা শেষ হবে। আগের অবস্থানের পরিবর্তে অ্যাডমিনের সিদ্ধান্ত সবাই দেখবেন।',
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
  const [limit, show] = useState(12)
  const [activity, seeActivity] = useState(false)
  const [filter, stage] = useState('all')
  const [editing, change] = useState<Report['policy']>()
  const l = (e: string, b: string) => (bn ? b : e)
  const [interrupted, connectionLost] = useState(false)
  async function api(path: string, body?: object) {
    try {
      const response = await requestAdmin(path, body)
      connectionLost(false)
      return response
    } catch {
      connectionLost(true)
      return
    }
  }
  const update = async () => {
    try {
      const status = await api('status')
      if (!status) return
      if (status.ok && !(await status.json()).authenticated) {
        set(undefined)
        return
      }
      const res = status.ok ? await api('report') : status
      if (!res) return
      if (res.ok) set(await res.json())
      else {
        set(undefined)
        if (res.status === 503) message(l('Set ADMIN_HASH on the server.', 'সার্ভারে ADMIN_HASH দিন।'))
      }
    } catch {
      connectionLost(true)
    }
  }
  useEffect(() => {
    void update()
    const refresh = () => {
      if (!document.hidden) void update()
    }
    const id = setInterval(refresh, 6000)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      clearInterval(id)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [])
  async function manage(r: View, cmd: string, a = 0, b = 0, rules?: Rules) {
    if (
      !confirm(
        l('Confirm action', 'নিশ্চিত করুন') +
          ' · ' +
          r.code +
          ' · ' +
          cmd +
          (['remove', 'revoke', 'mute', 'host'].includes(cmd) ? ' · ' + r.players[a]?.name : '') +
          '?',
      )
    )
      return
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
    if (!res) return
    message(res.ok ? '' : l('Room changed. Check before retrying.', 'রুম বদলেছে। দেখে আবার চেষ্টা করুন।'))
    await update()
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
  const exportStats = () => {
    if (!data) return
    const a = document.createElement('a')
    const href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }))
    a.href = href
    a.download = 'orbit-' + new Date().toISOString().slice(0, 10) + '.json'
    a.click()
    setTimeout(() => URL.revokeObjectURL(href), 1000)
  }
  const ruleList: [keyof Rules, string][] = [
    ['quick', l('Quick opening', 'দ্রুত শুরু')],
    ['pairs', l('Protect pairs', 'জোড়া সুরক্ষা')],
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
  const matches = (text: string) => text.toLowerCase().includes(query.toLowerCase())
  const rooms =
    !activity && data
      ? data.rooms
          .slice()
          .sort((a, b) => Number(b.players.some((p) => p?.online)) - Number(a.players.some((p) => p?.online)))
          .filter(
            (r) =>
              filter === 'all' ||
              (filter === 'away'
                ? r.players.some((p) => p && !p.online)
                : filter === (r.game ? (r.game.phase === 'finished' ? 'finished' : 'live') : 'lobby')),
          )
          .filter((r) => matches(r.code + ' ' + r.players.map((p) => p?.name).join(' ')))
      : []
  const log = activity && data ? data.history.filter((h) => matches(h.code + ' ' + h.details)) : []
  const total = activity ? log.length : rooms.length
  useEffect(() => {
    show(activity ? 30 : 12)
  }, [activity, query, filter])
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
                set(undefined)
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
        ) : (
          <>
            <div className="ops">
              <button className="back" onClick={update}>
                <RefreshCw size={16} />
                {l('Refresh', 'রিফ্রেশ')}
              </button>
              <button className="back" onClick={exportStats}>
                <Download size={16} />
                {l('Export JSON', 'রিপোর্ট নিন')}
              </button>
              <button className="back" onClick={() => change(editing ? undefined : data.policy)}>
                <SlidersHorizontal size={16} />
                {l('Site controls', 'সাইটের সেটিংস')}
              </button>
              <span>
                {data.policy.accepting ? l('Open', 'চালু') : l('Room creation on hold', 'নতুন রুম বন্ধ')}
              </span>
            </div>
            {editing && (
              <section className="panel editor">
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
                <button className="back" onClick={savePolicy}>
                  {l('Save changes', 'সেভ করুন')}
                </button>
              </section>
            )}
            <div className="stats">
              {stat?.map(([k, v], idx) => {
                const Icon = statIcons[idx]
                return (
                  <div key={k}>
                    {Icon && <Icon size={20} aria-hidden="true" />}
                    <strong>{v}</strong>
                    <small>{k}</small>
                  </div>
                )
              })}
            </div>
            <input
              className="code"
              type="search"
              aria-label={l('Find a room or player', 'রুম বা খেলোয়াড় খুঁজুন')}
              placeholder={l('Find a room or player', 'রুম বা খেলোয়াড় খুঁজুন')}
              onChange={(e) => search(e.target.value)}
            />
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
                onClick={() => seeActivity(true)}
              >
                {l('Recent activity', 'সাম্প্রতিক কার্যক্রম')}
              </button>
            </div>
            {!activity && (
              <>
                <div className="ops">
                  {Object.entries({
                    all: l('All', 'সব'),
                    lobby: l('Lobby', 'লবি'),
                    live: l('Playing', 'চলছে'),
                    finished: l('Finished', 'শেষ'),
                    away: l('Offline seats', 'অফলাইন আসন'),
                  }).map(([k, v]) => (
                    <button className="back" aria-pressed={filter === k} key={k} onClick={() => stage(k)}>
                      {v}
                    </button>
                  ))}
                </div>
                {rooms.slice(0, limit).map((r) => (
                  <section key={r.code} className="panel">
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
                    {seats.map((i) => {
                      const p = r.players[i]
                      return (
                        p && (
                          <div className={'score c' + i} key={i}>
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
                              </small>
                            </span>
                            <button onClick={() => manage(r, 'mute', i)}>
                              {p.muted
                                ? l('Unmute', 'চ্যাট চালু')
                                : l('Mute chat & reactions', 'চ্যাট ও ইমোজি বন্ধ')}
                            </button>
                            {r.game ? (
                              <span>
                                {count(r.game, i)}/4 · {r.game.captures[i]} {l('captures', 'কেটেছেন')}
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
                                <button onClick={() => manage(r, 'remove', i)}>{l('Remove', 'সরান')}</button>
                                <button onClick={() => manage(r, 'revoke', i)}>
                                  {l('Revoke session', 'সেশন বাতিল')}
                                </button>
                              </>
                            )}
                          </div>
                        )
                      )
                    })}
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
                        key={r.game.id}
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
                  <span>{h.details}</span>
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
