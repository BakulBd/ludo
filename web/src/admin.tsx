import { useEffect, useState } from 'react'
import { Sky } from './sky.tsx'
import { Avatar } from './avatar.tsx'
import type { Report, View } from '../../shared/protocol.ts'
import { colors, count, seats, type Rules } from '../../shared/game.ts'
function api(path: string, body?: object) {
  return fetch(
    '/api/admin/' + path,
    body
      ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }
      : {},
  )
}
export default function Admin() {
  const [data, set] = useState<Report>(),
    [msg, message] = useState(''),
    [query, search] = useState(''),
    [bn, lang] = useState(document.documentElement.lang === 'bn')
  const [activity, seeActivity] = useState(false)
  const [filter, stage] = useState('all')
  const [editing, change] = useState<Report['policy']>()
  const l = (e: string, b: string) => (bn ? b : e)
  const update = async () => {
    try {
      const status = await api('status')
      if (status.ok && !(await status.json()).authenticated) {
        set(undefined)
        return
      }
      const res = status.ok ? await api('report') : status
      if (res.ok) set(await res.json())
      else {
        set(undefined)
        if (res.status === 503) message(l('Set ADMIN_HASH on the server.', 'সার্ভারে ADMIN_HASH দিন।'))
      }
    } catch {
      message(l('Connection interrupted', 'সংযোগ নেই'))
    }
  }
  useEffect(() => {
    void update()
    const id = setInterval(update, 6000)
    return () => clearInterval(id)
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
    })
    message(res.ok ? '' : l('Room changed. Check before retrying.', 'রুম বদলেছে। দেখে আবার চেষ্টা করুন।'))
    await update()
  }
  const savePolicy = async () => {
    if (!editing) return
    const res = await api('policy', editing)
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
    [l('Finished', 'শেষ হয়েছে'), data.finished],
    [l('Captures', 'গুটি কাটা'), data.captures],
    [l('Connections', 'সংযোগ'), data.connections],
    [l('Chat messages · 7d', 'বার্তা · ৭ দিন'), data.archivedMessages],
    [l('Uptime · min', 'চালু আছে · মিনিট'), Math.floor(data.uptime / 60)],
    [l('Home', 'ঘরে পৌঁছেছে'), data.homes],
  ]
  const matches = (text: string) => text.toLowerCase().includes(query.toLowerCase())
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
                await api('logout', {})
                set(undefined)
              }}
            >
              {l('Sign out', 'বের হোন')}
            </button>
          )}
        </header>
        {msg && <p role="alert">{msg}</p>}
        {!data ? (
          <form
            className="panel"
            onSubmit={async (e) => {
              e.preventDefault()
              const res = await api('login', {
                username: new FormData(e.currentTarget).get('username'),
                password: new FormData(e.currentTarget).get('password'),
              })
              if (res.ok) {
                message('')
                void update()
              } else message(l('Access denied or rate limited', 'প্রবেশ করা যায়নি। পরে চেষ্টা করুন'))
            }}
          >
            <input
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
                {l('Refresh', 'রিফ্রেশ')}
              </button>
              <button className="back" onClick={exportStats}>
                {l('Export JSON', 'রিপোর্ট নিন')}
              </button>
              <button className="back" onClick={() => change(editing ? undefined : data.policy)}>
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
              {stat?.map(([k, v]) => (
                <div key={k}>
                  <strong>{v}</strong>
                  <small>{k}</small>
                </div>
              ))}
            </div>
            <input
              className="code"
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
                {data.rooms
                  .slice()
                  .sort(
                    (a, b) =>
                      Number(b.players.some((p) => p?.online)) - Number(a.players.some((p) => p?.online)),
                  )
                  .filter(
                    (r) =>
                      filter === 'all' ||
                      (filter === 'away'
                        ? r.players.some((p) => p && !p.online)
                        : filter ===
                          (r.game ? (r.game.phase === 'finished' ? 'finished' : 'live') : 'lobby')),
                  )
                  .filter((r) => matches(r.code + ' ' + r.players.map((p) => p?.name).join(' ')))
                  .map((r) => (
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
                              <Avatar i={p.avatar} />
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
                                  <button onClick={() => manage(r, 'remove', i)}>
                                    {l('Remove', 'সরান')}
                                  </button>
                                  <button onClick={() => manage(r, 'revoke', i)}>
                                    {l('Revoke session', 'সেশন বাতিল')}
                                  </button>
                                </>
                              )}
                            </div>
                          )
                        )
                      })}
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
                        <button className="back" onClick={() => manage(r, 'close')}>
                          {l('Close room', 'রুম বন্ধ করুন')}
                        </button>
                      </div>
                    </section>
                  ))}
              </>
            )}
            {activity &&
              data.history
                .filter((h) => matches(h.code + ' ' + h.details))
                .map((h, i) => (
                  <div className="log" key={i}>
                    <small>{new Date(h.stamp).toLocaleString()}</small>
                    <b>{h.code}</b>
                    <span>{events[h.activity]}</span>
                    <span>{h.details}</span>
                  </div>
                ))}
          </>
        )}
      </main>
    </>
  )
}
