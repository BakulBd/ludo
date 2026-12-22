import { Crown } from 'lucide-react'
import { placeLabel } from '../../shared/standings.ts'
import './medal.css'

// One metal plate for a place, on the board, the player cards and the results.
// Partners win together, so a team has winners instead of places.
export function Medal({ place, team, word }: { place: number; team?: boolean; word?: boolean }) {
  if (!place || (team && place > 1)) return null
  return (
    <span
      className={'finishPlace metal' + place}
      role="img"
      aria-label={team ? (word ? 'Winners' : 'Winner') : 'Place ' + placeLabel(place)}
    >
      {team ? <Crown aria-hidden="true" /> : placeLabel(place)}
      {team && word && 'Winners'}
    </span>
  )
}
