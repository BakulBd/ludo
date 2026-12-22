import { ArrowRight, Check, Eye, UserPlus, UserX } from 'lucide-react'
import type { Watcher } from '../../shared/protocol.ts'
import { Avatar } from './avatar.tsx'

export const inLine = (people: Watcher[]) => people.filter((p) => p.next).sort((a, b) => a.next! - b.next!)
// "Aria", "Aria and Kai", "Aria, Kai and 2 more"
export function listNames(names: string[]) {
  if (names.length < 3) return names.join(' and ')
  return names.slice(0, 2).join(', ') + ' and ' + (names.length - 2) + ' more'
}
// One button to ask for a seat and to give the place up again.
export function NextSeat({
  place,
  free,
  small,
  disabled,
  ask,
}: {
  place?: number
  free?: boolean
  small?: boolean
  disabled: boolean
  ask: (open: boolean) => void
}) {
  return (
    <button
      type="button"
      className={(small ? 'nextSeat small' : 'nextSeat gold') + (place ? ' waiting' : '')}
      disabled={disabled}
      aria-pressed={!!place}
      title={place ? 'Tap to leave the line' : undefined}
      onClick={() => ask(!place)}
    >
      {place ? <Check aria-hidden="true" /> : <UserPlus aria-hidden="true" />}
      <span>
        {place
          ? small
            ? 'In line'
            : 'You are number ' + place + ' in line'
          : free
            ? 'Take a seat'
            : small
              ? 'Join next'
              : 'Join next match'}
      </span>
      {place && small && <b>{place}</b>}
    </button>
  )
}
export function AudienceList({
  people,
  self,
  remove,
}: {
  people: Watcher[]
  self?: string
  remove?: (person: Watcher) => void
}) {
  if (!people.length) return <p className="noAudience">Nobody is watching yet.</p>
  return (
    <ul className="audienceList" aria-label="People watching" tabIndex={0}>
      {people.map((p) => (
        <li key={p.id}>
          <Avatar i={p.avatar} photo={p.photo} />
          <span>
            <b dir="auto">{p.name}</b>
            {p.id === self && <em> You</em>}
            {p.next && (
              <small>
                <ArrowRight aria-hidden="true" /> Next match · {p.next}
              </small>
            )}
          </span>
          {remove && (
            <button type="button" className="icon" aria-label={'Remove ' + p.name} onClick={() => remove(p)}>
              <UserX aria-hidden="true" />
            </button>
          )}
        </li>
      ))}
    </ul>
  )
}
// Tells the players who will take a free seat when they start again.
export function LineNote({ people, free }: { people: Watcher[]; free: number }) {
  const next = inLine(people)
  if (!next.length) return null
  const names = listNames(next.map((p) => p.name))
  return (
    <div className="lineNote" role="status">
      <span className="lineFaces" aria-hidden="true">
        {next.slice(0, 3).map((p) => (
          <Avatar key={p.id} i={p.avatar} photo={p.photo} />
        ))}
      </span>
      <span>
        <b dir="auto">{names}</b>{' '}
        {free > 0
          ? next.length === 1
            ? 'joins the next match'
            : 'want to join the next match'
          : next.length === 1
            ? 'is waiting for a free seat'
            : 'are waiting for a free seat'}
      </span>
      <Eye size={16} aria-hidden="true" />
    </div>
  )
}
