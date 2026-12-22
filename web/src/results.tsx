import { useEffect, useState } from 'react'
import { Swords } from 'lucide-react'
import { ally, colors, goal, marks, progress, type Game } from '../../shared/game.ts'
import type { View } from '../../shared/protocol.ts'
import { placeOf } from '../../shared/standings.ts'
import { Avatar } from './avatar.tsx'
import { Medal } from './medal.tsx'
import './results.css'

type Props = { game: Game; players: View['players']; name: (seat: number) => string; you: number }
const count = (g: Game, i: number) => g.pawns[i].filter((n) => n === 56).length
// Only a clear lead earns the tag.
export function topCapturer(g: Game) {
  const best = Math.max(...g.order.map((i) => g.captures[i]))
  const leaders = g.order.filter((i) => g.captures[i] === best)
  return best > 0 && leaders.length === 1 ? leaders[0] : -1
}
function Facts({ game, seat }: { game: Game; seat: number }) {
  const n = game.captures[seat]
  return (
    <small>
      {marks[seat]} <span className="seatColor">{colors[seat]}</span>
      {topCapturer(game) === seat ? (
        <span className="award">
          <Swords aria-hidden="true" />
          Most captures · {n}
        </span>
      ) : (
        ' · ' + n + (n === 1 ? ' capture' : ' captures')
      )}
    </small>
  )
}
// The winner first and large, or both partners behind one shared tag.
export function Champions({ game, players, name, you }: Props) {
  const team = game.mode === 'teams'
  const winners = game.order.filter((i) => ally(game, i, game.winner!))
  return (
    <div className={'champions' + (team ? ' pair' : '')}>
      {winners.map((i) => (
        <div key={i} className={'champion victor c' + i}>
          <span className="championPhoto metalRing metal1">
            <Avatar i={players[i]!.avatar} photo={players[i]!.photo} />
          </span>
          {!team && <Medal place={1} />}
          {team && (
            <b dir="auto">
              {name(i)}
              {i === you && <em> You</em>}
            </b>
          )}
          <Facts game={game} seat={i} />
        </div>
      ))}
      {team && <Medal place={1} team word />}
    </div>
  )
}
export function OtherPlaces({ game, players, name, you }: Props) {
  const team = game.mode === 'teams'
  const rest = game.order
    .filter((i) => !ally(game, i, game.winner!))
    .sort(
      (a, b) => (placeOf(game, a) || 9) - (placeOf(game, b) || 9) || progress(game, b) - progress(game, a),
    )
  return (
    <div className="ranking">
      {rest.map((i) => (
        <div
          key={i}
          className={'score c' + i + (i === you ? ' mine' : '')}
          data-place={placeOf(game, i) || undefined}
        >
          <Avatar i={players[i]!.avatar} photo={players[i]!.photo} />
          <Medal place={placeOf(game, i)} team={team} />
          <div className="identity">
            <div className="seatName">
              <b dir="auto">{name(i)}</b>
              {i === you && <em>You</em>}
            </div>
            <Facts game={game} seat={i} />
          </div>
          <strong className="homeTotal" title="Pieces home">
            {count(game, i)}/{goal(game.rules)}
            <small>home</small>
          </strong>
        </div>
      ))}
    </div>
  )
}

// Whole seconds left until a moment on this device's clock.
export function Countdown({ to }: { to: number }) {
  const [now, tick] = useState(() => Date.now())
  useEffect(() => {
    const id = setInterval(() => tick(Date.now()), 250)
    return () => clearInterval(id)
  }, [])
  return <b>{Math.max(0, Math.ceil((to - now) / 1000))} s</b>
}
