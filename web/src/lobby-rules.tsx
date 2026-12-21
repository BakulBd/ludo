import { ChevronDown } from 'lucide-react'
import type { Rules } from '../../shared/game.ts'
import type { View } from '../../shared/protocol.ts'
type L = (en: string, bn: string) => string
export function LobbyRules({
  r,
  team,
  host,
  summary,
  advanced,
  l,
  update,
  reset,
}: {
  r: View
  team: boolean
  host: boolean
  summary: string
  advanced: [keyof Rules, string][]
  l: L
  reset?: () => void
  update: (rules: Rules) => void
}) {
  return (
    <>
      <b>{l('How we play', 'যেভাবে খেলব')}</b>
      <p className="summary">
        {summary}
        {team && l(' · Finish your pieces, then help your partner.', ' · সব ঘরে নিলে সঙ্গীর গুটি চালান।')}
      </p>
      {host && (
        <details>
          <summary>
            {l('Advanced settings', 'অতিরিক্ত সেটিংস')} <ChevronDown />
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
            {l('Turn timer', 'চালের সময়')}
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
              {l('Restore room defaults', 'রুমের মূল নিয়ম ফিরিয়ে আনুন')}
            </button>
          )}
        </details>
      )}
    </>
  )
}
