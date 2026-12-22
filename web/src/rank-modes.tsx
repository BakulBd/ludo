import { divisions, type Division } from '../../shared/standings.ts'

export function RankModes({
  value,
  change,
  disabled,
}: {
  value: Division
  change: (next: Division) => void
  disabled?: boolean
}) {
  const labels = {
    all: ['All', 'Online'],
    classic: ['Classic', '4 pieces'],
    sprint: ['Sprint', '2 pieces'],
    teams: ['Teams', '2v2'],
  }
  return (
    <div className="divisions" role="group" aria-label="Game type">
      {divisions.map((d) => {
        const [title, sub] = labels[d]
        return (
          <button
            key={d}
            type="button"
            aria-pressed={d === value}
            disabled={disabled}
            onClick={() => {
              if (d !== value) change(d)
            }}
          >
            {title} <small>{sub}</small>
          </button>
        )
      })}
    </div>
  )
}
