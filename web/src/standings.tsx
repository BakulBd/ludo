import { useEffect, useState } from 'react'
import { Crown, RefreshCw, Trophy } from 'lucide-react'
import { divisions, type Division, type Standings } from '../../shared/standings.ts'
import { socket } from './net.ts'
import { Avatar } from './avatar.tsx'
import './standings.css'

export function Leaderboard({ l }: { l: (en: string, bn: string) => string }) {
  const [division, select] = useState<Division>('all')
  const [result, show] = useState<Standings>()
  const [error, fail] = useState(false)
  const [loading, wait] = useState(false)
  const [rev, retry] = useState(0)
  useEffect(() => {
    let active: symbol | undefined
    function offline() {
      // A previous socket's late reply must not put its private rank back.
      active = undefined
      wait(false)
      show(undefined)
      fail(true)
    }
    async function load() {
      if (active || document.hidden) return
      if (!socket.connected) return offline()
      const request = Symbol()
      active = request
      wait(true)
      try {
        const page: Standings = await socket.timeout(6000).emitWithAck('standings', division)
        if (active !== request) return
        if (!page) throw Error('unavailable')
        show(page)
        fail(false)
      } catch {
        if (active === request) offline()
      } finally {
        if (active === request) {
          active = undefined
          wait(false)
        }
      }
    }
    void load()
    socket.on('connect', load).on('disconnect', offline)
    const timer = setInterval(load, 20000)
    document.addEventListener('visibilitychange', load)
    return () => {
      active = undefined
      clearInterval(timer)
      socket.off('connect', load).off('disconnect', offline)
      document.removeEventListener('visibilitychange', load)
    }
  }, [division, rev])
  const number = (n: number) => n.toLocaleString(l('en', 'bn'))
  const unit = (n: number, one: string, bn: string) => number(n) + ' ' + l(one + (n === 1 ? '' : 's'), bn)
  const me = result?.me
  const labels = [l('All', 'সব'), l('Classic', 'ক্লাসিক'), l('Sprint', 'স্প্রিন্ট'), l('Teams', 'দল')]
  const points = result?.order !== 'wins'
  return (
    <div className="league">
      <div className="leagueTitle">
        <Trophy aria-hidden />
        <div>
          <h2>{l('Leaderboard', 'লিডারবোর্ড')}</h2>
          <small>
            {l('Last 7 days', 'গত ৭ দিন')}
            {result?.enabled ? ' · ' + unit(result.total, 'player', 'জন') : ''}
          </small>
        </div>
      </div>
      <div className="divisions" role="group" aria-label={l('Game type', 'খেলার ধরন')}>
        {divisions.map((d, i) => (
          <button
            key={d}
            aria-pressed={d === division}
            onClick={() => {
              if (d !== division) {
                show(undefined)
                fail(false)
                select(d)
              }
            }}
          >
            {labels[i]}
          </button>
        ))}
      </div>
      {error && (
        <button className="back retryRank" disabled={loading} onClick={() => retry((n) => n + 1)}>
          <RefreshCw size={16} />
          {l('Could not update · Retry', 'আপডেট হয়নি · আবার চেষ্টা করুন')}
        </button>
      )}
      {!result ? (
        !error && <p role="status">{l('Loading scores…', 'স্কোর আসছে…')}</p>
      ) : !result.enabled ? (
        <p role="status">{l('The leaderboard is paused.', 'লিডারবোর্ড সাময়িক বন্ধ।')}</p>
      ) : (
        <>
          {me && (
            <div className="myPlace">
              <strong>#{number(me.place)}</strong>
              <div>
                <b>{l('Your rank', 'আপনার স্থান')}</b>
                <small>{me.alias}</small>
              </div>
              <span>{points ? unit(me.points, 'pt', 'পয়েন্ট') : unit(me.wins, 'win', 'জয়')}</span>
            </div>
          )}
          {result.rows.length ? (
            <ol className="leagueRows" aria-label={l('Top players', 'সেরা খেলোয়াড়')}>
              {result.rows.map((x, i) => (
                <li key={i} className={'medal' + x.place + (x.self ? ' myself' : '')}>
                  <b className="placeNo">
                    {x.place === 1 ? <Crown aria-label={l('First', 'প্রথম')} size={22} /> : number(x.place)}
                  </b>
                  <Avatar i={x.avatar} />
                  <div>
                    <b>{x.alias}</b>
                    <small>
                      {points ? unit(x.wins, 'win', 'জয়') : unit(x.points, 'pt', 'পয়েন্ট')} ·{' '}
                      {unit(x.games, 'game', 'ম্যাচ')} · {unit(x.captures, 'capture', 'কাটা')}
                    </small>
                  </div>
                  <strong>
                    {number(points ? x.points : x.wins)}
                    <small>
                      {points
                        ? l(x.points === 1 ? 'pt' : 'pts', 'পয়েন্ট')
                        : l(x.wins === 1 ? 'win' : 'wins', 'জয়')}
                    </small>
                  </strong>
                </li>
              ))}
            </ol>
          ) : (
            <div className="leagueEmpty">
              <div aria-hidden>
                <i>2</i>
                <i>
                  <Crown size={23} />1
                </i>
                <i>3</i>
              </div>
              <b>{l('The podium is open', 'প্রথম স্থানটি এখনও খালি')}</b>
              <p>
                {l(
                  'Finish a match with friends online. Each player needs to roll at least once.',
                  'বন্ধুদের সঙ্গে অনলাইন ম্যাচ শেষ করুন। সবাইকে অন্তত একবার নিজে দান দিতে হবে।',
                )}
              </p>
            </div>
          )}
          <p className="leagueRules">
            {l('Minimum', 'অন্তত')} {number(result.minimum)}
            {l(
              ' completed online match' + (result.minimum === 1 ? '' : 'es') + '.',
              'টি সম্পূর্ণ অনলাইন ম্যাচ।',
            )}{' '}
            {l(
              'A win earns 3 points. In ranked Classic and Sprint, other places earn 1 per opponent below them. Both winning teammates earn 3.',
              'জয়ে ৩ পয়েন্ট। ক্লাসিক ও স্প্রিন্টে অন্যরা নিজের নিচের প্রতি প্রতিদ্বন্দ্বীর জন্য ১ পয়েন্ট পান। দল জিতলে দুজনই ৩ পয়েন্ট পান।',
            )}
          </p>
          <small className="leaguePrivacy">
            {l(
              'Friendly online matches count once everyone has rolled and the match ends. Room settings can vary. A missed turn or reconnect is fine. Names here are aliases.',
              'অনলাইনে বন্ধুরা প্রত্যেকে অন্তত একবার দান দিলে ম্যাচ শেষে ফল যোগ হয়। রুমভেদে নিয়ম আলাদা হতে পারে। দান মিস করলে বা ফিরে এলে সমস্যা নেই। এখানে ছদ্মনাম দেখানো হয়।',
            )}
          </small>
        </>
      )}
    </div>
  )
}
