import { Dice1, Dice2, Dice3, Dice4, Dice5, Dice6 } from 'lucide-react'
import { useState } from 'react'
import { playableWeights, chance, splitChance, totalWeight } from '../../shared/odds.ts'

const dice = [Dice1, Dice2, Dice3, Dice4, Dice5, Dice6]
export const invalidWeights = (fields: string[]) =>
  fields.some((v) => !v.trim() || +v < 0 || +v > 100 || !Number.isInteger(Number(v) * 10)) ||
  !playableWeights(fields.map((n) => Math.round(Number(n) * 10)))

type Props = {
  fields: string[]
  onEdit: (next: string[]) => void
  disabled: boolean
  future?: boolean
  mixed?: boolean
}
export function DiceEditor({ fields, onEdit, disabled, future, mixed }: Props) {
  const [face, select] = useState(6)
  const weights = fields.map(Number)
  const invalid = invalidWeights(fields)
  const unavailable = invalid || mixed
  const ratio = unavailable ? 0 : +((weights[face - 1] * 100) / totalWeight(weights)).toFixed(2)
  const setPercent = (percent: number) => {
    if (percent >= 1 && percent <= 95 && +percent.toFixed(2) === percent)
      onEdit(splitChance(face, percent).map(String))
    else onEdit(fields.map((v, i) => (i + 1 === face ? '' : v)))
  }
  const label = future ? 'Future chance for ' : 'Chance for '
  return (
    <div className="diceEditor">
      <div className="faceRow" role="group" aria-label="Choose a die face">
        {dice.map((Face, i) => (
          <button
            key={i}
            aria-label={'Select face ' + (i + 1)}
            type="button"
            aria-pressed={i + 1 === face}
            disabled={disabled}
            onClick={() => select(i + 1)}
          >
            <Face aria-hidden="true" size={26} />
          </button>
        ))}
      </div>
      <div className="chanceRow">
        <strong>{'Chance of rolling ' + face + ''}</strong>
        <label>
          <input
            type="number"
            min="1"
            max="95"
            step="0.01"
            inputMode="decimal"
            disabled={disabled}
            aria-label={label + face + ' (%)'}
            placeholder={unavailable ? '–' : String(ratio)}
            value={unavailable ? '' : ratio}
            onFocus={(e) => e.target.select()}
            onChange={(e) => setPercent(e.target.valueAsNumber)}
          />
          %
        </label>
      </div>
      <input
        type="range"
        min="1"
        max="95"
        step="1"
        disabled={disabled}
        value={Math.round(ratio)}
        aria-label={label + face + ' slider'}
        aria-valuetext={unavailable ? '–' : ratio + '%'}
        style={{ backgroundSize: Math.round(ratio) + '% 100%' }}
        onChange={(e) => setPercent(e.target.valueAsNumber)}
      />
      <div className="quickOdds">
        <button disabled={disabled} onClick={() => onEdit(weights.map(() => '10'))}>
          Equal
        </button>
        {[20, 25, 33, 50].map((n) => (
          <button key={n} disabled={disabled} onClick={() => setPercent(n)}>
            {n}%
          </button>
        ))}
      </div>
      <small>
        Set a percentage such as 22.67 to split the rest equally, or edit the six relative weights below.
      </small>
      <div className={'weightGrid' + (future ? ' futureGrid' : '')}>
        {fields.map((value, i) => (
          <div key={i} className={i + 1 === face ? 'selectedFace' : ''}>
            <span aria-hidden="true">{String.fromCodePoint(0x2680 + i)}</span>
            <input
              type="number"
              min="0.1"
              max="100"
              step="0.1"
              inputMode="decimal"
              aria-label={(future ? 'Future weight for ' : 'Weight for ') + (i + 1)}
              value={mixed ? '' : value}
              placeholder="–"
              disabled={disabled}
              onFocus={(e) => e.target.select()}
              onChange={(e) => {
                const next = mixed ? fields.map(() => '10') : [...fields]
                next[i] = e.target.value
                onEdit(next)
              }}
            />
            <output>{unavailable ? '–' : chance(weights[i], weights, 2)}</output>
          </div>
        ))}
      </div>
      {invalid ? (
        <small className="warn">
          Each face needs at least a 1% chance. Use weights up to 100 with one decimal place.
        </small>
      ) : null}
    </div>
  )
}
