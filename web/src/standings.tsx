import { useEffect, useState } from 'react'
import { ChevronDown, CircleHelp, Crown, RefreshCw, Trophy } from 'lucide-react'
import { RankModes } from './rank-modes.tsx'
import type { Division, Standings } from '../../shared/standings.ts'
import { socket } from './net.ts'
import { Avatar } from './avatar.tsx'
import './standings.css'

type Label = (en: string, bn: string) => string
const formats = { en: new Intl.NumberFormat('en'), bn: new Intl.NumberFormat('bn') }

function RankingHelp({ result, l }: { result: Standings; l: Label }) {
  const number = (l('en', 'bn') === 'bn' ? formats.bn : formats.en).format
  return (
    <details className="rankHelp">
      <summary>
        <CircleHelp size={16} aria-hidden />
        <b>{l('Scoring', 'পয়েন্টের নিয়ম')}</b>
        <span>
          {result.order === 'points'
            ? l('Ranked by points', 'পয়েন্ট অনুযায়ী')
            : l('Ranked by wins', 'জয় অনুযায়ী')}
        </span>
        <ChevronDown size={16} aria-hidden />
      </summary>
      <div>
        <p>
          <b>{l('To qualify', 'তালিকায় উঠতে')}</b>{' '}
          {l(
            'Finish at least ' +
              number(result.minimum) +
              ' online ' +
              (result.minimum === 1 ? 'match' : 'matches') +
              ' in this category. Everyone must roll at least once. Reconnecting is fine.',
            'এই বিভাগে অন্তত ' +
              number(result.minimum) +
              'টি অনলাইন ম্যাচ শেষ করুন। সবাইকে অন্তত একবার নিজে দান দিতে হবে। সংযোগ বিচ্ছিন্ন হলে আবার যোগ দেওয়া যায়।',
          )}
        </p>
        <p>
          <b>{l('Match points', 'ম্যাচের পয়েন্ট')}</b>{' '}
          {l(
            'A winner earns 3 points, including each winning teammate. When playing for all places, other players get 1 point per player below them.',
            'জিতলে ৩ পয়েন্ট। দলে জিতলে দুজনই ৩ করে পান। সবার স্থান নির্ধারণ করলে বাকিরা নিজের নিচের প্রতি খেলোয়াড়ের জন্য ১ পয়েন্ট পান।',
          )}
        </p>
        <div className="rankExample">
          <small>{l('4 players', '৪ জন')}</small>
          <strong>{l('3 · 2 · 1 · 0', '৩ · ২ · ১ · ০')}</strong>
          <small>{l('3 players', '৩ জন')}</small>
          <strong>{l('3 · 1 · 0', '৩ · ১ · ০')}</strong>
          <small>{l('2 players', '২ জন')}</small>
          <strong>{l('3 · 0', '৩ · ০')}</strong>
        </div>
        <p>
          <b>{l('Shared ranks', 'যৌথ স্থান')}</b>{' '}
          {result.order === 'points'
            ? l('More wins break a tie on points.', 'পয়েন্ট সমান হলে বেশি জয় এগিয়ে রাখে।')
            : l('More points break a tie on wins.', 'জয় সমান হলে বেশি পয়েন্ট এগিয়ে রাখে।')}{' '}
          {l(
            'Equal points and wins share a rank (=). If two players tie for first, the next is third. Captures do not affect rank.',
            'পয়েন্ট ও জয় দুটোই সমান হলে স্থানও সমান (=)। দুজন প্রথম হলে পরের জন তৃতীয়। গুটি কাটা র‍্যাঙ্কে প্রভাব ফেলে না।',
          )}
        </p>
        <p>
          {l(
            'Only aliases appear here. Each score expires after 7 days. Local games stay on your device.',
            'এখানে শুধু ছদ্মনাম দেখানো হয়। প্রতিটি ফল ৭ দিন পর বাদ যায়। অফলাইন খেলার ফল ফোন বা কম্পিউটারেই থাকে।',
          )}
        </p>
      </div>
    </details>
  )
}

export function Leaderboard({ l, initial = 'all' }: { l: Label; initial?: Division }) {
  const [division, select] = useState<Division>(initial)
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
    // Collapse quick tab switches without retaining the last socket's private score.
    const first = window.setTimeout(load, 100)
    socket.on('connect', load).on('disconnect', offline)
    const timer = setInterval(load, 20000)
    document.addEventListener('visibilitychange', load)
    return () => {
      active = undefined
      window.clearTimeout(first)
      clearInterval(timer)
      socket.off('connect', load).off('disconnect', offline)
      document.removeEventListener('visibilitychange', load)
    }
  }, [division, rev])
  const number = (l('en', 'bn') === 'bn' ? formats.bn : formats.en).format
  const unit = (n: number, one: string, bn: string) => number(n) + ' ' + l(one + (n === 1 ? '' : 's'), bn)
  const me = result?.me
  const points = result?.order !== 'wins'
  const more = !!result && result.total > result.rows.length
  const standingsLabel =
    result?.enabled &&
    (more
      ? l(
          'Top ' + number(result.rows.length) + ' of ' + number(result.total),
          number(result.total) + ' জনের মধ্যে সেরা ' + number(result.rows.length),
        )
      : unit(result.total, 'player', 'জন'))
  const tip = {
    all: '',
    classic: l('Play individually with 4 pieces each.', 'প্রত্যেকে ৪টি গুটি নিয়ে এককভাবে খেলেন।'),
    sprint: l(
      'A shorter game with 2 pieces each. For 2v2, see Teams.',
      'দ্রুত ম্যাচে জনপ্রতি ২টি গুটি। ২ বনাম ২-এর ফল দেখুন দল বিভাগে।',
    ),
    teams: l(
      'Both partners share the win. Includes 2v2 Sprint.',
      'দুই সঙ্গী একসঙ্গে জেতেন। দ্রুত ম্যাচের ২ বনাম ২-ও এখানে।',
    ),
  }[division]
  const empty = {
    all: l('No players ranked yet', 'এখনও কেউ তালিকায় ওঠেননি'),
    classic: l('No Classic scores yet', 'ক্লাসিকে এখনও কোনো ফল নেই'),
    sprint: l('No Sprint scores yet', 'দ্রুত ম্যাচে এখনও কোনো ফল নেই'),
    teams: l('No team scores yet', 'দলীয় খেলায় এখনও কোনো ফল নেই'),
  }[division]
  const start = {
    all: l(
      'Finish an online match with friends. Each player needs to roll at least once.',
      'বন্ধুদের সঙ্গে অনলাইন ম্যাচ শেষ করুন। সবাইকে অন্তত একবার নিজে দান দিতে হবে।',
    ),
    classic: l(
      'Select Classic in the lobby and leave Sprint off. Finish the match with friends online.',
      'লবিতে ক্লাসিক বেছে দ্রুত ম্যাচ বন্ধ রাখুন। বন্ধুদের সঙ্গে অনলাইনে খেলা শেষ করুন।',
    ),
    sprint: l(
      'In a Classic room, the host can turn on Sprint under Advanced settings. Finish the match online to score.',
      'ক্লাসিক রুমে হোস্ট “অতিরিক্ত সেটিংস” থেকে “দ্রুত ম্যাচ” চালু করতে পারেন। পয়েন্ট পেতে অনলাইনে ম্যাচ শেষ করুন।',
    ),
    teams: l(
      'Select Teams in the lobby and play online with four people. Each player needs to roll at least once.',
      'লবিতে দল বেছে চারজন অনলাইনে খেলুন। সবাইকে অন্তত একবার নিজে দান দিতে হবে।',
    ),
  }[division]
  return (
    <div className="league">
      <div className="leagueTitle">
        <Trophy aria-hidden />
        <div>
          <h2>{l('Leaderboard', 'লিডারবোর্ড')}</h2>
          <small role="status">
            {l('Last 7 days', 'গত ৭ দিন')}
            {standingsLabel && ' · ' + standingsLabel}
          </small>
        </div>
      </div>
      <RankModes
        l={l}
        value={division}
        change={(d) => {
          show(undefined)
          fail(false)
          select(d)
        }}
      />
      <div
        className="leagueBody"
        key={division}
        tabIndex={0}
        role="region"
        aria-label={l('Rankings and scoring', 'স্থান ও পয়েন্টের নিয়ম')}
        aria-busy={loading}
      >
        {tip && <p className="modeTip">{tip}</p>}
        {error ? (
          <button className="back retryRank" disabled={loading} onClick={() => retry((n) => n + 1)}>
            <RefreshCw size={16} />
            {l('Could not update · Retry', 'আপডেট হয়নি · আবার চেষ্টা করুন')}
          </button>
        ) : !result ? (
          <p role="status">{l('Loading scores…', 'স্কোর আসছে…')}</p>
        ) : !result.enabled ? (
          <p role="status">{l('The leaderboard is paused.', 'লিডারবোর্ড সাময়িক বন্ধ।')}</p>
        ) : (
          <>
            {me && (
              <div className="myPlace">
                <strong>#{number(me.place)}</strong>
                <div>
                  <b>{me.tied ? l('Your rank · Tied', 'আপনার যৌথ স্থান') : l('Your rank', 'আপনার স্থান')}</b>
                  <small>{me.alias}</small>
                </div>
                <span>
                  {points ? unit(me.points, 'pt', 'পয়েন্ট') : unit(me.wins, 'win', 'জয়')}
                  <small>
                    {number(Math.round((100 * me.wins) / me.games))}
                    {l('% wins', '% জয়')}
                  </small>
                </span>
              </div>
            )}
            {!me &&
              result.minimum > 1 &&
              (result.qualifyingGames === undefined ? (
                <p className="qualifyNote">
                  {l(
                    'To qualify, finish at least ' + number(result.minimum) + ' matches in this category.',
                    'তালিকায় উঠতে এই বিভাগে অন্তত ' + number(result.minimum) + 'টি ম্যাচ শেষ করুন।',
                  )}
                </p>
              ) : (
                <div className="rankProgress">
                  <b>{l('Games to qualify', 'তালিকায় উঠতে প্রয়োজন')}</b>
                  <span>
                    {number(result.qualifyingGames)} / {number(result.minimum)}
                  </span>
                  <progress
                    max={result.minimum}
                    value={result.qualifyingGames}
                    aria-label={l('Qualifying games', 'গণনা করা ম্যাচ')}
                  />
                </div>
              ))}
            <RankingHelp result={result} l={l} />
            {result.rows.length ? (
              <ol className="leagueRows" aria-label={l('Top players', 'সেরা খেলোয়াড়')}>
                {result.rows.map((x, i) => {
                  const [name, tag] = x.alias.split(' · ')
                  return (
                    <li
                      key={x.alias + '-' + i}
                      value={x.place}
                      className={'medal' + x.place + (x.self ? ' myself' : '')}
                    >
                      <b
                        className="placeNo"
                        role="img"
                        aria-label={
                          (x.tied ? l('Tied rank ', 'যৌথ স্থান ') : l('Rank ', 'স্থান ')) + number(x.place)
                        }
                      >
                        {x.place === 1 && !x.tied ? (
                          <Crown aria-hidden size={22} />
                        ) : (
                          (x.tied ? '=' : '') + number(x.place)
                        )}
                      </b>
                      <Avatar i={x.avatar} />
                      <div>
                        <b>
                          {name} <span className="rankTag">· {tag}</span>
                        </b>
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
                  )
                })}
              </ol>
            ) : (
              <div className="leagueEmpty">
                <div aria-hidden>
                  <i>{number(2)}</i>
                  <i>
                    <Crown size={23} />
                    {number(1)}
                  </i>
                  <i>{number(3)}</i>
                </div>
                <b>
                  {result.minimum > 1
                    ? l('No one has qualified yet', 'এখনও কেউ প্রয়োজনীয় ম্যাচ শেষ করেননি')
                    : empty}
                </b>
                <p>{start}</p>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  )
}
