import { useEffect, useState } from 'react'
import { Sky } from './sky.tsx'
import { Avatar } from './avatar.tsx'
import type { Report, View } from '../../shared/protocol.ts'
import { colors, count, seats } from '../../shared/game.ts'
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
  async function manage(r: View, cmd: string, a = 0, b = 0) {
    if (!confirm(l('Confirm action', 'নিশ্চিত করুন') + ' · ' + r.code + ' · ' + cmd + '?')) return
    const res = await api('manage', { code: r.code, v: r.v, cmd, a, b })
    message(res.ok ? '' : l('Room changed. Check before retrying.', 'রুম বদলেছে। দেখে আবার চেষ্টা করুন।'))
    await update()
  }
  const stat = data && [
    [l('Online', 'অনলাইন'), data.online],
    [l('Rooms', 'বর্তমান রুম'), data.rooms.length],
    [l('Rooms created', 'মোট রুম'), data.created],
    [l('Joins', 'অংশগ্রহণ'), data.joins],
    [l('Guest sessions', 'গেস্ট সেশন'), data.guests],
    [l('Matches', 'ম্যাচ'), data.matches],
    [l('Teams', 'দলীয় ম্যাচ'), data.teams],
    [l('Finished', 'শেষ হয়েছে'), data.finished],
    [l('Captures', 'গুটি কাটা'), data.captures],
    [l('Home', 'ঘরে পৌঁছেছে'), data.homes],
  ]
  const matches = (text: string) => text.toLowerCase().includes(query.toLowerCase())
  const events: Record<string, string> = {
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
            {data.rooms
              .filter((r) => matches(r.code + ' ' + r.players.map((p) => p?.name).join(' ')))
              .map((r) => (
                <section key={r.code} className="panel">
                  <h3>
                    {r.code} · {r.mode} · {r.game?.phase || 'lobby'}
                  </h3>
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
                              {colors[i]} · {i % 2 ? 'B' : 'A'} ·{' '}
                              {p.left
                                ? l('Left', 'চলে গেছেন')
                                : p.online
                                  ? l('Online', 'অনলাইন')
                                  : l('Offline', 'অফলাইন')}
                            </small>
                          </span>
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
                  <div className="tools">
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
            <h2>{l('Recent activity', 'সাম্প্রতিক কার্যক্রম')}</h2>
            {data.history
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
