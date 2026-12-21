import { divisions, type Division } from '../../shared/standings.ts'
type Label = (en: string, bn: string) => string

export function RankModes({
  l,
  value,
  change,
  disabled,
}: {
  l: Label
  value: Division
  change: (next: Division) => void
  disabled?: boolean
}) {
  const labels = {
    all: [l('All', 'সব'), l('Online', 'অনলাইন')],
    classic: [l('Classic', 'ক্লাসিক'), l('4 pieces', '৪ গুটি')],
    sprint: [l('Sprint', 'দ্রুত ম্যাচ'), l('2 pieces', '২ গুটি')],
    teams: [l('Teams', 'দল'), l('2v2', '২ বনাম ২')],
  }
  return (
    <div className="divisions" role="group" aria-label={l('Game type', 'খেলার ধরন')}>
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
