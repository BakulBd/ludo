import { Bot, ChevronDown, Minus, Plus, Timer, Zap } from 'lucide-react'
import { defaults, type Rules } from '../../shared/game.ts'
import { levels, type Level } from '../../shared/ai.ts'
import type { View } from '../../shared/protocol.ts'

// Typical minutes by number of players. Full games are the medians of real matches in December 2026.
// Sprint and teams come from simulated matches at a normal pace.
const minutes = { full: [13, 23, 37], sprint: [5, 10, 16], team: { full: 33, sprint: 13 } }
// What a rule is good for, where its name does not say it.
export const hints: Partial<Record<keyof Rules, string>> = { one: 'Fewer turns stuck at the start' }
export function GameLength({
  sprint,
  players,
  team,
  disabled,
  choose,
}: {
  sprint: boolean
  players: number
  team: boolean
  disabled?: boolean
  choose: (sprint: boolean) => void
}) {
  const about = (key: 'full' | 'sprint') =>
    team ? minutes.team[key] : minutes[key][Math.min(4, Math.max(2, players)) - 2]
  return (
    <div className="tabs lengths" role="group" aria-label="Match length">
      {[false, true].map((s) => (
        <button
          type="button"
          key={+s}
          disabled={disabled}
          aria-pressed={sprint === s}
          className={sprint === s ? 'on' : ''}
          onClick={() => sprint !== s && choose(s)}
        >
          {s ? <Zap aria-hidden="true" /> : <Timer aria-hidden="true" />}
          <span>
            <b>
              {s ? 'Sprint' : 'Full game'}
              {s && !sprint && about('full') > 30 && <em>Shorter</em>}
            </b>
            <small>
              {s ? 2 : 4} pieces · {about(s ? 'sprint' : 'full')} min
            </small>
          </span>
        </button>
      ))}
    </div>
  )
}
// What this room plays differently from the usual rules, in a few words each.
export function changes(u: Rules, team: boolean) {
  return [
    u.one && 'Enter on 1 or 6',
    !u.quick && 'No early six',
    !u.pairs && 'One piece captures a stack',
    u.blockade && 'Pairs block the way',
    !u.capture && 'No extra roll for a capture',
    !u.finish && 'No extra roll for finishing',
    !u.penalty && 'Unlimited sixes',
    !u.ranked && !team && 'Ends with the first winner',
    u.seconds !== defaults.seconds && u.seconds + ' seconds per turn',
  ].filter((x): x is string => !!x)
}
export function LobbyRules({
  r,
  team,
  host,
  summary,
  advanced,
  players,
  busy,
  update,
  reset,
}: {
  r: View
  team: boolean
  host: boolean
  summary: string
  advanced: [keyof Rules, string][]
  players: number
  busy?: boolean
  reset?: () => void
  update: (rules: Rules) => void
}) {
  const special = changes(r.rules, team)
  return (
    <>
      <GameLength
        sprint={!!r.rules.sprint}
        players={players}
        team={team}
        disabled={!host || busy}
        choose={(sprint) => update({ ...r.rules, sprint })}
      />
      <div className="ruleChips">
        <b>{special.length ? 'Special rules' : 'Standard rules'}</b>
        {special.map((text) => (
          <span key={text}>{text}</span>
        ))}
      </div>
      <div className="ruleLinks">
        <details className="allRules">
          <summary>
            See all rules <ChevronDown />
          </summary>
          <ul className="summary">
            {summary.split(' • ').map((line) => (
              <li key={line}>{line}</li>
            ))}
            {team && <li>Finish your pieces, then help your partner</li>}
          </ul>
        </details>
        {host && (
          <details>
            <summary>
              Advanced settings <ChevronDown />
            </summary>
            {advanced
              .filter(([k]) => k !== 'sprint' && (k !== 'ranked' || !team))
              .map(([key, label]) => (
                <label key={key}>
                  <span>
                    {label}
                    {hints[key] && <small>{hints[key]}</small>}
                  </span>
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
                  <option key={n} value={n}>
                    {n} seconds
                  </option>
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
      </div>
    </>
  )
}
// The host adds or removes computers and picks how well they play.
export function Computers({
  r,
  busy,
  act,
}: {
  r: View
  busy: boolean
  act: (args: { open?: boolean; level?: Level; a?: number }) => void
}) {
  const seated = r.players.flatMap((p, i) => (p?.bot === undefined ? [] : [i]))
  const free = r.players.findIndex((p) => !p)
  const level = seated.length ? r.players[seated[0]]!.bot! : 1
  if (!seated.length && free < 0) return null
  return (
    <div className="computers">
      <div className="computerCount" role="group" aria-label="Computer players">
        <Bot size={18} aria-hidden="true" />
        <span>Computers</span>
        <button
          type="button"
          aria-label="Remove a computer"
          disabled={busy || !seated.length}
          onClick={() => act({ open: false, a: seated.at(-1) })}
        >
          <Minus />
        </button>
        <b aria-live="polite">{seated.length}</b>
        <button
          type="button"
          aria-label="Add a computer"
          disabled={busy || free < 0}
          onClick={() => act({ open: true, level, a: free })}
        >
          <Plus />
        </button>
      </div>
      {!!seated.length && (
        <>
          <div className="tabs levels" role="group" aria-label="Computer skill">
            {levels.map((label, k) => (
              <button
                type="button"
                key={k}
                disabled={busy}
                aria-pressed={level === k}
                className={level === k ? 'on' : ''}
                onClick={() => act({ level: k as Level })}
              >
                {label}
              </button>
            ))}
          </div>
          <small>Friends who join replace computers. Not ranked.</small>
        </>
      )}
    </div>
  )
}
