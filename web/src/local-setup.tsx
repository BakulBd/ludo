import { useState } from 'react'
import { Shuffle, Play, ChevronDown, Plus } from 'lucide-react'
import { defaults, marks, colors, type Rules } from '../../shared/game.ts'
import { Avatar } from './avatar.tsx'
import { localStart, randomBelow, type Profile } from './local.ts'
import type { View } from '../../shared/protocol.ts'
export function LocalSetup({
  bn,
  first,
  saved,
  begin,
  advanced,
  offlineReady,
}: {
  bn: boolean
  first: Profile
  saved?: View
  begin: (view: View) => void
  advanced: [keyof Rules, string][]
  offlineReady: boolean
}) {
  const l = (en: string, bnText: string) => (bn ? bnText : en)
  const [party, setParty] = useState<Profile[]>(() =>
    [3, 1, 0, 2].map((seat, i) => {
      const old = saved?.players[seat]
      if (old) return { name: old.name, avatar: old.avatar }
      return i === 0 ? first : { name: l('Player ', 'খেলোয়াড় ') + (i + 1), avatar: (first.avatar + i) % 8 }
    }),
  )
  const [mode, setMode] = useState(saved?.mode === 'teams' ? 5 : saved?.game?.order.length || 2)
  const [edit, pick] = useState<number>(),
    [rules, setRules] = useState<Rules>(saved?.rules || defaults)
  const count = Math.min(mode, 4),
    team = mode === 5
  function patch(i: number, change: Partial<Profile>) {
    setParty(party.map((p, j) => (i === j ? { ...p, ...change } : p)))
  }
  const active = party.slice(0, count)
  const valid =
    active.every((p) => p.name.trim()) &&
    new Set(active.map((p) => p.name.trim().toLowerCase())).size === count
  const replace = saved?.game && saved.game.phase !== 'finished'
  return (
    <div className="localSetup">
      <h2>{l('Pass & play', 'এক ফোনে খেলুন')}</h2>
      <small>{l('One screen · No timer · Auto-save', 'একই স্ক্রিন · সময়সীমা নেই · নিজে থেকেই সেভ হবে')}</small>
      <div className="tabs">
        {[2, 3, 4, 5].map((n) => (
          <button
            key={n}
            aria-pressed={n === mode}
            className={n === mode ? 'on' : ''}
            onClick={() => {
              setMode(n)
              pick(undefined)
            }}
          >
            {n === 5 ? '2v2' : n + l('P', ' জন')}
          </button>
        ))}
      </div>
      {active.map((p, i) => {
        const c = [3, 1, 0, 2][i]
        return (
          <div key={i}>
            <div className={'localPlayer c' + c}>
              <button
                className="pickAvatar"
                aria-label={l('Avatar for player ', 'অ্যাভাটার বাছুন ') + (i + 1)}
                onClick={() => pick(edit === i ? undefined : i)}
              >
                <Avatar i={p.avatar} />
                <Plus size={14} />
              </button>
              <label>
                <small>
                  {marks[c]} {l(colors[c], ['লাল', 'হলুদ', 'সবুজ', 'নীল'][c])}{' '}
                  {team && ' · ' + l('Team ', 'দল ') + (c % 2 ? 'B' : 'A')}
                </small>
                <input
                  maxLength={24}
                  value={p.name}
                  aria-label={l('Player ', 'খেলোয়াড় ') + (i + 1)}
                  onFocus={(e) => e.target.select()}
                  onChange={(e) => patch(i, { name: e.target.value })}
                />
              </label>
            </div>
            {i === edit && (
              <div className="avatars">
                {Array.from({ length: 8 }, (_, j) => (
                  <button
                    key={j}
                    className={j === p.avatar ? 'chosen' : ''}
                    aria-label={l('Avatar ', 'অ্যাভাটার ') + (j + 1)}
                    onClick={() => {
                      patch(i, { avatar: j })
                      pick(undefined)
                    }}
                  >
                    <Avatar i={j} />
                  </button>
                ))}
              </div>
            )}
          </div>
        )
      })}
      {team && (
        <button
          className="localShuffle"
          onClick={() => {
            const next = [...party],
              j = 2 + randomBelow(2)
            ;[next[1], next[j]] = [next[j], next[1]]
            setParty(next)
            pick(undefined)
          }}
        >
          <Shuffle size={18} />
          {l('Shuffle teams', 'দল বদলান')}
        </button>
      )}
      <details>
        <summary>
          {l('Game rules', 'খেলার নিয়ম')} <ChevronDown />
        </summary>
        {advanced
          .filter(([k]) => k !== 'ranked' || !team)
          .map(([k, label]) => (
            <label key={k}>
              {label}
              <input
                type="checkbox"
                checked={!!rules[k]}
                onChange={() => setRules({ ...rules, [k]: !rules[k] })}
              />
            </label>
          ))}
      </details>
      <small>
        {rules.quick
          ? l('A six within your first three rolls.', 'প্রথম তিন দানে অন্তত একবার ৬।')
          : l('Every face has an equal chance.', 'প্রতি দানে সব সংখ্যার সমান সম্ভাবনা।')}
      </small>
      {!valid && <small role="alert">{l('Give everyone a distinct name.', 'সবার জন্য আলাদা নাম দিন।')}</small>}
      <button
        className="gold"
        disabled={!valid}
        onClick={() => {
          if (
            replace &&
            !confirm(
              l('Replace the saved game on this device?', 'আগের সেভ করা খেলার বদলে নতুন খেলা শুরু করবেন?'),
            )
          )
            return
          begin(localStart(active, team ? 'teams' : 'classic', rules))
        }}
      >
        <Play />
        {l('Start game', 'খেলা শুরু করুন')}
      </button>
      {offlineReady && <small>{l('Ready to reopen offline', 'ইন্টারনেট ছাড়াই আবার খুলতে পারবেন')}</small>}
    </div>
  )
}
