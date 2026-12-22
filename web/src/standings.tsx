import { useEffect, useState } from 'react'
import { ChevronDown, CircleHelp, Crown, RefreshCw, Trophy } from 'lucide-react'
import { RankModes } from './rank-modes.tsx'
import type { Division, Standings } from '../../shared/standings.ts'
import { socket } from './net.ts'
import { Avatar } from './avatar.tsx'
import './standings.css'

const number = new Intl.NumberFormat('en').format

function RankingHelp({ result }: { result: Standings }) {
  return (
    <details className="rankHelp">
      <summary>
        <CircleHelp size={16} aria-hidden />
        <b>Scoring</b>
        <span>{result.order === 'points' ? 'Ranked by points' : 'Ranked by wins'}</span>
        <ChevronDown size={16} aria-hidden />
      </summary>
      <div>
        <p>
          <b>To qualify</b>{' '}
          {'Finish at least ' +
            number(result.minimum) +
            ' online ' +
            (result.minimum === 1 ? 'match' : 'matches') +
            ' in this category. Everyone must roll at least once. Reconnecting is fine.'}
        </p>
        <p>
          <b>Match points</b> A winner earns 3 points, including each winning teammate. When playing for all
          places, other players get 1 point per player below them.
        </p>
        <div className="rankExample">
          <small>4 players</small>
          <strong>3 · 2 · 1 · 0</strong>
          <small>3 players</small>
          <strong>3 · 1 · 0</strong>
          <small>2 players</small>
          <strong>3 · 0</strong>
        </div>
        <p>
          <b>Shared ranks</b>{' '}
          {result.order === 'points'
            ? 'More wins break a tie on points.'
            : 'More points break a tie on wins.'}{' '}
          Equal points and wins share a rank (=). If two players tie for first, the next is third. Captures do
          not affect rank.
        </p>
        <p>Only aliases appear here. Each score expires after 7 days. Local games stay on your device.</p>
      </div>
    </details>
  )
}

export function Leaderboard({ initial = 'all' }: { initial?: Division }) {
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
  const unit = (n: number, one: string) => number(n) + ' ' + one + (n === 1 ? '' : 's')
  const me = result?.me
  const points = result?.order !== 'wins'
  const more = !!result && result.total > result.rows.length
  const standingsLabel =
    result?.enabled &&
    (more
      ? 'Top ' + number(result.rows.length) + ' of ' + number(result.total)
      : unit(result.total, 'player'))
  const tip = {
    all: '',
    classic: 'Play individually with 4 pieces each.',
    sprint: 'A shorter game with 2 pieces each. For 2v2, see Teams.',
    teams: 'Both partners share the win. Includes 2v2 Sprint.',
  }[division]
  const empty = {
    all: 'No players ranked yet',
    classic: 'No Classic scores yet',
    sprint: 'No Sprint scores yet',
    teams: 'No team scores yet',
  }[division]
  const start = {
    all: 'Finish an online match with friends. Each player needs to roll at least once.',
    classic: 'Select Classic in the lobby and leave Sprint off. Finish the match with friends online.',
    sprint:
      'In a Classic room, the host can turn on Sprint under Advanced settings. Finish the match online to score.',
    teams:
      'Select Teams in the lobby and play online with four people. Each player needs to roll at least once.',
  }[division]
  return (
    <div className="league">
      <div className="leagueTitle">
        <Trophy aria-hidden />
        <div>
          <h2>Leaderboard</h2>
          <small role="status">
            Last 7 days
            {standingsLabel && ' · ' + standingsLabel}
          </small>
        </div>
      </div>
      <RankModes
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
        aria-label="Rankings and scoring"
        aria-busy={loading}
      >
        {tip && <p className="modeTip">{tip}</p>}
        {error ? (
          <button className="back retryRank" disabled={loading} onClick={() => retry((n) => n + 1)}>
            <RefreshCw size={16} />
            Could not update · Retry
          </button>
        ) : !result ? (
          <p role="status">Loading scores…</p>
        ) : !result.enabled ? (
          <p role="status">The leaderboard is paused.</p>
        ) : (
          <>
            {me && (
              <div className="myPlace">
                <strong>#{number(me.place)}</strong>
                <div>
                  <b>{me.tied ? 'Your rank · Tied' : 'Your rank'}</b>
                  <small>{me.alias}</small>
                </div>
                <span>
                  {points ? unit(me.points, 'pt') : unit(me.wins, 'win')}
                  <small>{number(Math.round((100 * me.wins) / me.games))}% wins</small>
                </span>
              </div>
            )}
            {!me &&
              result.minimum > 1 &&
              (result.qualifyingGames === undefined ? (
                <p className="qualifyNote">
                  {'To qualify, finish at least ' + number(result.minimum) + ' matches in this category.'}
                </p>
              ) : (
                <div className="rankProgress">
                  <b>Games to qualify</b>
                  <span>
                    {number(result.qualifyingGames)} / {number(result.minimum)}
                  </span>
                  <progress
                    max={result.minimum}
                    value={result.qualifyingGames}
                    aria-label="Qualifying games"
                  />
                </div>
              ))}
            <RankingHelp result={result} />
            {result.rows.length ? (
              <ol className="leagueRows" aria-label="Top players">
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
                        aria-label={(x.tied ? 'Tied rank ' : 'Rank ') + number(x.place)}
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
                          {points ? unit(x.wins, 'win') : unit(x.points, 'pt')} · {unit(x.games, 'game')} ·{' '}
                          {unit(x.captures, 'capture')}
                        </small>
                      </div>
                      <strong>
                        {number(points ? x.points : x.wins)}
                        <small>
                          {points ? (x.points === 1 ? 'pt' : 'pts') : x.wins === 1 ? 'win' : 'wins'}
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
                <b>{result.minimum > 1 ? 'No one has qualified yet' : empty}</b>
                <p>{start}</p>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  )
}
