import { Fragment, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { ChevronDown, CircleHelp, Crown, Eye, EyeOff, RefreshCw, Trophy } from 'lucide-react'
import { RankModes } from './rank-modes.tsx'
import { placeLabel } from '../../shared/standings.ts'
import type { Division, Standing, Standings } from '../../shared/standings.ts'
import { socket } from './net.ts'
import { Avatar } from './avatar.tsx'
import { useNameplate, type Face } from './nameplate.tsx'
import './medal.css'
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
        <p>
          <b>Your name</b> Players see your name and photo. From Discord, that is your display name and
          profile photo. Choose Hide me to appear with a made-up name and picture. Your rank and points stay
          the same.
        </p>
        <p>Each score expires after 7 days. Local games stay on your device.</p>
      </div>
    </details>
  )
}

// Rows slide to their new place when a score changes the order.
function useRankMotion(rows?: Standing[]) {
  const list = useRef<HTMLOListElement>(null)
  const before = useRef(new Map<string, { x: number; y: number }>())
  const size = useRef('')
  useLayoutEffect(() => {
    // In another window size every row has another place. Nobody moved up or down then.
    const window = innerWidth + '×' + innerHeight
    const still =
      size.current !== window ||
      !!document.querySelector('.reduce') ||
      matchMedia('(prefers-reduced-motion: reduce)').matches
    size.current = window
    const next = new Map<string, { x: number; y: number }>()
    for (const el of list.current?.children ?? []) {
      if (!(el instanceof HTMLElement)) continue
      const key = el.dataset.key!
      const spot = { x: el.offsetLeft, y: el.offsetTop }
      const old = before.current.get(key)
      next.set(key, spot)
      if (old && !still && (old.x !== spot.x || old.y !== spot.y))
        el.animate(
          [{ transform: `translate(${old.x - spot.x}px, ${old.y - spot.y}px)` }, { transform: 'none' }],
          { duration: 460, easing: 'cubic-bezier(0.22, 0.8, 0.3, 1)' },
        )
    }
    before.current = next
  }, [rows])
  return list
}
// A new key when the notice says something new. Then everybody reads it once more.
const noticeKey = 'rankNames'
// A long name gets smaller letters and a second line instead of being cut off.
const wide = /[\u1100-\uffdc]|\p{Extended_Pictographic}/u
function RankName({ who, step }: { who: Standing; step?: boolean }) {
  let size = 0
  for (const letter of who.name) size += wide.test(letter) ? 2 : /[MWmw@]/.test(letter) ? 1.5 : 1
  const room = step ? 11 : 20
  return (
    <b className={'rankName' + (size > 2 * room ? ' longest' : size > room ? ' long' : '')} title={who.name}>
      <bdi>
        {/* A username continues on the next line after a dot or a dash, not inside a word. */}
        {who.name.split(/(?<=[._-])/).map((part, i) => (
          <Fragment key={i}>
            {i > 0 && <wbr />}
            {part}
          </Fragment>
        ))}
      </bdi>
      {who.tag && !step && <span className="rankTag"> · {who.tag}</span>}
    </b>
  )
}
export function Leaderboard({ initial = 'all', face }: { initial?: Division; face: Face }) {
  const [division, select] = useState<Division>(initial)
  const [result, show] = useState<Standings>()
  const [error, fail] = useState(false)
  const [loading, wait] = useState(false)
  const [rev, retry] = useState(0)
  const plate = useNameplate(face)
  const [noticed, notice] = useState(() => {
    try {
      return !!localStorage[noticeKey]
    } catch {
      return true
    }
  })
  const list = useRankMotion(result?.rows)
  useEffect(() => {
    let active: symbol | undefined
    let again = false
    function offline() {
      // A previous socket's late reply must not put its private rank back.
      active = undefined
      wait(false)
      show(undefined)
      fail(true)
    }
    async function load() {
      if (active) {
        // Scores changed while an older answer was on its way.
        again = true
        return
      }
      if (document.hidden) return
      again = false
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
          if (again) void load()
        }
      }
    }
    // Collapse quick tab switches without retaining the last socket's private score.
    const first = window.setTimeout(load, 100)
    socket.on('connect', load).on('disconnect', offline).on('standings', load)
    const timer = setInterval(load, 20000)
    document.addEventListener('visibilitychange', load)
    return () => {
      active = undefined
      window.clearTimeout(first)
      clearInterval(timer)
      socket.off('connect', load).off('disconnect', offline).off('standings', load)
      document.removeEventListener('visibilitychange', load)
    }
  }, [division, rev])
  function seen() {
    notice(true)
    try {
      localStorage[noticeKey] = '1'
    } catch {
      // Private windows may refuse. The line then returns next time.
    }
  }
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
      'In a Classic room, the host can choose Sprint as the match length. Finish the match online to score.',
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
          <div className="rankSkeleton">
            <span className="srOnly" role="status">
              Loading scores…
            </span>
            {Array.from({ length: 6 }, (_, i) => (
              <i key={i} aria-hidden="true" />
            ))}
          </div>
        ) : !result.enabled ? (
          <p role="status">The leaderboard is paused.</p>
        ) : (
          <>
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
            {result.rows.length ? (
              <ol className="leagueRows" aria-label="Top players" ref={list}>
                {result.rows.map((x, i) => {
                  const step = i < 3
                  const label = (x.tied ? 'Tied rank ' : 'Rank ') + number(x.place)
                  const own = x.self ? ' myself' : ''
                  const score = (
                    <strong>
                      {number(points ? x.points : x.wins)}
                      <small>
                        {points ? (x.points === 1 ? 'pt' : 'pts') : x.wins === 1 ? 'win' : 'wins'}
                      </small>
                    </strong>
                  )
                  return step ? (
                    <li
                      key={x.key}
                      data-key={x.key}
                      value={x.place}
                      className={'step metal' + Math.min(x.place, 4) + own}
                    >
                      <span className="metalRing">
                        <Avatar i={x.avatar} photo={x.photo} />
                      </span>
                      <b className={'finishPlace metal' + Math.min(x.place, 4)} role="img" aria-label={label}>
                        {x.tied ? '=' + number(x.place) : placeLabel(x.place)}
                      </b>
                      <RankName who={x} step />
                      {score}
                    </li>
                  ) : (
                    <li key={x.key} data-key={x.key} value={x.place} className={own.trim() || undefined}>
                      <b className="placeNo" role="img" aria-label={label}>
                        {(x.tied ? '=' : '') + number(x.place)}
                      </b>
                      <Avatar i={x.avatar} photo={x.photo} />
                      <RankName who={x} />
                      {score}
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
            <RankingHelp result={result} />
          </>
        )}
      </div>
      {!error && result?.enabled && me && (
        <div className="myRank">
          {!me.tag && !noticed && (
            <div className="rankNotice" role="status">
              <span>Everyone sees your name and photo here.</span>
              <button
                type="button"
                className="plateButton"
                disabled={plate.busy}
                onClick={() => {
                  seen()
                  plate.choose(false)
                }}
              >
                <EyeOff aria-hidden="true" />
                <span>Hide me</span>
              </button>
              <button type="button" className="plateButton" onClick={seen}>
                Got it
              </button>
            </div>
          )}
          <div className="myPlace">
            <strong role="img" aria-label={(me.tied ? 'Tied rank ' : 'Rank ') + number(me.place)}>
              {(me.tied ? '=' : '#') + number(me.place)}
            </strong>
            <Avatar i={me.avatar} photo={me.photo} />
            <div>
              <b>Your rank</b>
              <RankName who={me} />
            </div>
            {(noticed || !!me.tag) && (
              <button
                type="button"
                className="plateButton"
                disabled={plate.busy}
                aria-label={me.tag ? 'Show my name and photo' : 'Hide me and my photo'}
                onClick={() => {
                  seen()
                  plate.choose(!!me.tag)
                }}
              >
                {me.tag ? <Eye aria-hidden="true" /> : <EyeOff aria-hidden="true" />}
                <span>{me.tag ? 'Show my name' : 'Hide me'}</span>
              </button>
            )}
            <span className="myScore">{points ? unit(me.points, 'pt') : unit(me.wins, 'win')}</span>
          </div>
          {plate.failed && (
            <small className="plateFailed" role="alert">
              Could not save. Try again.
            </small>
          )}
        </div>
      )}
    </div>
  )
}
