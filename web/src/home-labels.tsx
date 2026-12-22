import { marks, type Game } from '../../shared/game.ts'
import { placeOf } from '../../shared/standings.ts'
import { Medal } from './medal.tsx'
import './home-labels.css'

// Keep positions in board units. The camera uses an orthographic projection.
// The label stays upright when a spectator changes their viewing seat.
export const boardTilt = 0.26
export const boardSpan = 16.2
export function homeCenter(corner: number, sprint: boolean, flat: boolean, top: boolean) {
  const span = flat ? 16 : boardSpan
  const angle = flat || top ? 0 : boardTilt
  const x = corner === 1 || corner === 2 ? 4.5 : -4.5
  // In Sprint, horizontal pairs occupy the middle of their home.
  const y = (corner < 2 ? -1 : 1) * (sprint && corner % 2 === 0 ? 6.05 : 4.5)
  return {
    left: 50 + (100 * x) / span + '%',
    top: 50 + (100 * (y * Math.cos(angle) - 0.61 * Math.sin(angle))) / span + '%',
  }
}

export function shownPlace(g: Game, seat: number, settling: boolean) {
  const last = g.last
  // The arriving piece settles before the rank, including the last remaining seat.
  if (settling && last?.kind === 'move' && last.to === 56) {
    if (last.color === seat || (g.phase === 'finished' && (g.mode === 'teams' || g.ranks.at(-1) === seat)))
      return 0
  }
  return placeOf(g, seat)
}
export type HomeLabelsProps = {
  homeNames?: (string | undefined)[]
  settling?: boolean
}
export function HomeLabels({
  game,
  homeNames,
  rot,
  flat,
  top,
  active,
  settling,
}: HomeLabelsProps & {
  game: Game
  rot: number
  flat: boolean
  top: boolean
  active?: number
}) {
  return (
    <div className="yardLabels" aria-hidden="true">
      {game.order.map((seat) => {
        const name = homeNames?.[seat]
        if (!name) return null
        const corner = (seat + rot) % 4
        const team = game.mode === 'teams'
        const place = shownPlace(game, seat, !!settling)
        const medal = place > 0 && (!team || place === 1)
        const current = game.phase !== 'finished' && active === seat
        return (
          <span
            key={seat}
            className={'yardLabel c' + seat}
            data-corner={corner}
            data-active={current || undefined}
            data-place={medal ? place : undefined}
            style={homeCenter(corner, !!game.rules.sprint, flat, top)}
          >
            {medal ? (
              <Medal place={place} team={team} />
            ) : current ? (
              <span className="yardPointer" />
            ) : (
              <span className="yardMark">{marks[seat]}</span>
            )}
            <bdi dir="auto">{name}</bdi>
          </span>
        )
      })}
    </div>
  )
}
