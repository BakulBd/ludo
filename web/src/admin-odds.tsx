import { Dice1, Dice2, Dice3, Dice4, Dice5, Dice6 } from 'lucide-react'
import { useState } from 'react'
import { chance, splitChance, totalWeight } from '../../shared/odds.ts'

const dice = [Dice1, Dice2, Dice3, Dice4, Dice5, Dice6]
export const invalidWeights = (fields: string[]) =>
  fields.some((v) => !v.trim() || +v < 0 || +v > 100 || !Number.isInteger(Number(v) * 10)) ||
  !totalWeight(fields.map(Number))

type Props = {
  l: (en: string, bn: string) => string
  fields: string[]
  onEdit: (next: string[]) => void
  disabled: boolean
  future?: boolean
  mixed?: boolean
}
export function DiceEditor({ l, fields, onEdit, disabled, future, mixed }: Props) {
  const [face, select] = useState(6)
  const weights = fields.map(Number)
  const invalid = invalidWeights(fields)
  const unavailable = invalid || mixed
  const ratio = unavailable ? 0 : +((weights[face - 1] * 100) / totalWeight(weights)).toFixed(1)
  const setPercent = (percent: number) => {
    if (Number.isInteger(percent) && percent >= 0 && percent <= 100)
      onEdit(splitChance(face, percent).map(String))
    else onEdit(fields.map((v, i) => (i + 1 === face ? '' : v)))
  }
  const label = future ? l('Future chance for ', 'পরের ম্যাচে সম্ভাবনা ') : l('Chance for ', 'সম্ভাবনা ')
  return (
    <div className="diceEditor">
      <div className="faceRow" role="group" aria-label={l('Choose a die face', 'পাশার মুখ বাছুন')}>
        {dice.map((Face, i) => (
          <button
            key={i}
            aria-label={l('Select face ', 'মুখ বাছুন ') + (i + 1)}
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
        <strong>{l('Chance of rolling ', 'পাশায় ') + face + l('', ' আসার সম্ভাবনা')}</strong>
        <label>
          <input
            type="number"
            min="0"
            max="100"
            step="1"
            inputMode="numeric"
            disabled={disabled}
            aria-label={label + face + ' (%)'}
            placeholder={unavailable ? '–' : String(ratio)}
            value={unavailable || !Number.isInteger(ratio) ? '' : ratio}
            onFocus={(e) => e.target.select()}
            onChange={(e) => setPercent(e.target.valueAsNumber)}
          />
          %
        </label>
      </div>
      <input
        type="range"
        min="0"
        max="100"
        step="1"
        disabled={disabled}
        value={Math.round(ratio)}
        aria-label={label + face + l(' slider', ' স্লাইডার')}
        aria-valuetext={unavailable ? '–' : ratio + '%'}
        style={{ backgroundSize: Math.round(ratio) + '% 100%' }}
        onChange={(e) => setPercent(e.target.valueAsNumber)}
      />
      <div className="quickOdds">
        <button disabled={disabled} onClick={() => onEdit(weights.map(() => '10'))}>
          {l('Equal', 'সমান')}
        </button>
        {[20, 25, 33, 50].map((n) => (
          <button key={n} disabled={disabled} onClick={() => setPercent(n)}>
            {n}%
          </button>
        ))}
      </div>
      <small>
        {l(
          'Set a whole percentage to split the rest equally, or edit the six relative weights below.',
          'পূর্ণ শতাংশ দিলে বাকি পাঁচটি মুখে সমান ভাগ হবে। চাইলে নিচে প্রতিটির আপেক্ষিক মান বদলান।',
        )}
      </small>
      <div className={'weightGrid' + (future ? ' futureGrid' : '')}>
        {fields.map((value, i) => (
          <div key={i} className={i + 1 === face ? 'selectedFace' : ''}>
            <span aria-hidden="true">{String.fromCodePoint(0x2680 + i)}</span>
            <input
              type="number"
              min="0"
              max="100"
              step="0.1"
              inputMode="decimal"
              aria-label={
                (future ? l('Future weight for ', 'পরের ম্যাচে মান ') : l('Weight for ', 'মান ')) + (i + 1)
              }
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
            <output>{unavailable ? '–' : chance(weights[i], weights)}</output>
          </div>
        ))}
      </div>
      {invalid ? (
        <small className="warn">
          {l(
            'Enter six values from 0 to 100 with up to one decimal place and a positive total.',
            '০ থেকে ১০০ পর্যন্ত ছয়টি মান দিন। দশমিকের পরে এক ঘর পর্যন্ত চলবে। মোট মান শূন্যের বেশি হতে হবে।',
          )}
        </small>
      ) : (
        !mixed &&
        weights.some((n) => !n) && (
          <small className="warn">
            {l(
              'Zero can prevent entry or finishing. Reset to resume.',
              'শূন্য দিলে গুটি আটকে যেতে পারে। প্রয়োজনে রিসেট করুন।',
            )}
          </small>
        )
      )}
    </div>
  )
}
