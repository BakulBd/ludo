import { ChevronDown } from 'lucide-react'
import type { Rules } from '../../shared/game.ts'
import type { View } from '../../shared/protocol.ts'
export function LobbyRules({
  r,
  team,
  host,
  summary,
  advanced,
  update,
  reset,
}: {
  r: View
  team: boolean
  host: boolean
  summary: string
  advanced: [keyof Rules, string][]
  reset?: () => void
  update: (rules: Rules) => void
}) {
  return (
    <>
      <b>How we play</b>
      <p className="summary">
        {summary}
        {team && ' · Finish your pieces, then help your partner.'}
      </p>
      {host && (
        <details>
          <summary>
            Advanced settings <ChevronDown />
          </summary>
          {advanced
            .filter(([k]) => k !== 'ranked' || !team)
            .map(([key, label]) => (
              <label key={key}>
                {label}
                <input
                  type="checkbox"
                  checked={!!r.rules[key]}
                  onChange={() => update({ ...r.rules, [key]: !r.rules[key] })}
                />
              </label>
            ))}
          <label>
            Turn timer
            <select
              value={r.rules.seconds}
              onChange={(e) => update({ ...r.rules, seconds: +e.target.value })}
            >
              {[15, 30, 60].map((n) => (
                <option key={n}>{n}</option>
              ))}
            </select>
          </label>
          {reset && (
            <button type="button" className="back" onClick={reset}>
              Restore room defaults
            </button>
          )}
        </details>
      )}
    </>
  )
}
