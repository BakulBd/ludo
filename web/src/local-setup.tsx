import { useState } from 'react'
import { Shuffle, Play, ChevronDown, Plus, Bot, User } from 'lucide-react'
import { defaults, marks, colors, type Rules } from '../../shared/game.ts'
import { Avatar } from './avatar.tsx'
import { localStart, randomBelow, loadRoster, saveRoster, type Profile } from './local.ts'
import type { View } from '../../shared/protocol.ts'
const cpuNames: [string, string][] = [
  ['Nova', 'নোভা'],
  ['Blaze', 'ব্লেজ'],
  ['Pixel', 'পিক্সেল'],
  ['Atlas', 'অ্যাটলাস'],
]
export function LocalSetup({
  bn,
  first,
  saved,
  begin,
  advanced,
  offlineReady,
  cpu = false,
  rename,
}: {
  bn: boolean
  first: Profile
  saved?: View
  begin: (view: View) => void
  advanced: [keyof Rules, string][]
  offlineReady: boolean
  cpu?: boolean
  // Seat 1 is this device's own player. A new name there becomes the device nickname.
  rename?: (name: string, avatar: number) => void
}) {
  const l = (en: string, bnText: string) => (bn ? bnText : en)
  const robot = (i: number) => l('CPU ' + cpuNames[i][0], cpuNames[i][1])
  const human = (i: number) => l('Player ', 'খেলোয়াড় ') + (i + 1)
  // People who played here before, so names need typing only once per device.
  const [roster] = useState(loadRoster)
  const person = (i: number): Profile => {
    if (i === 0) return first
    const known = roster[i]
    if (known) return known
    const old = saved?.players[[3, 1, 0, 2][i]]
    if (old && old.bot === undefined) return { name: old.name, avatar: old.avatar }
    return { name: human(i), avatar: (first.avatar + i) % 8 }
  }
  const [party, setParty] = useState<Profile[]>(() =>
    [0, 1, 2, 3].map((i) =>
      cpu && i > 0 ? { name: robot(i), avatar: (first.avatar + i * 2) % 8, bot: 1 } : person(i),
    ),
  )
  const [level, setLevel] = useState<0 | 1 | 2>(
    () => saved?.players.find((p) => p?.bot !== undefined)?.bot ?? 1,
  )
  const [mode, setMode] = useState(cpu ? 4 : saved?.mode === 'teams' ? 5 : saved?.game?.order.length || 2)
  const [edit, pick] = useState<number>(),
    [rules, setRules] = useState<Rules>(saved?.rules || defaults)
  const count = Math.min(mode, 4),
    team = mode === 5
  function patch(i: number, change: Partial<Profile>) {
    setParty(party.map((p, j) => (i === j ? { ...p, ...change } : p)))
  }
  const active = party.slice(0, count)
  const people = active.filter((p) => p.bot === undefined).length
  const valid =
    people > 0 &&
    active.every((p) => p.name.trim()) &&
    new Set(active.map((p) => p.name.trim().toLowerCase())).size === count
  function flip(i: number) {
    const p = party[i]
    patch(
      i,
      p.bot === undefined
        ? { bot: level, name: p.name === person(i).name || !p.name.trim() ? robot(i) : p.name }
        : { bot: undefined, ...(p.name === robot(i) ? person(i) : { name: p.name }) },
    )
  }
  const replace = saved?.game && saved.game.phase !== 'finished'
  return (
    <div className="localSetup">
      <h2>{cpu ? l('Play vs Computer', 'কম্পিউটারের সঙ্গে খেলুন') : l('Pass & play', 'এক ফোনে খেলুন')}</h2>
      <small>
        {l('Works offline · No timer · Auto-save', 'ইন্টারনেট ছাড়াই · সময়সীমা নেই · নিজে থেকেই সেভ হবে')}
      </small>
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
      <div className="participants">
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
                <button
                  type="button"
                  className={'seatKind' + (p.bot === undefined ? '' : ' cpu')}
                  aria-pressed={p.bot !== undefined}
                  aria-label={
                    (p.bot === undefined ? l('Person', 'মানুষ') : l('Computer', 'কম্পিউটার')) +
                    ' · ' +
                    l('tap to switch', 'বদলাতে চাপুন')
                  }
                  onClick={() => flip(i)}
                >
                  {p.bot === undefined ? <User size={17} /> : <Bot size={17} />}
                  <span>{p.bot === undefined ? l('Person', 'মানুষ') : l('CPU', 'সিপিইউ')}</span>
                </button>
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
      </div>
      {active.some((p) => p.bot !== undefined) && (
        <div className="tabs levels" role="group" aria-label={l('Computer skill', 'কম্পিউটারের দক্ষতা')}>
          {([l('Easy', 'সহজ'), l('Normal', 'মাঝারি'), l('Hard', 'কঠিন')] as const).map((label, k) => (
            <button
              type="button"
              key={k}
              aria-pressed={level === k}
              className={level === k ? 'on' : ''}
              onClick={() => {
                const next = k as 0 | 1 | 2
                setLevel(next)
                setParty(party.map((p) => (p.bot === undefined ? p : { ...p, bot: next })))
              }}
            >
              {label}
            </button>
          ))}
        </div>
      )}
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
        {rules.sprint && l('Sprint · 2 pieces each. ', 'দ্রুত ম্যাচে জনপ্রতি ২ গুটি। ')}
        {rules.quick
          ? l('A six within your first three rolls.', 'প্রথম তিন দানে অন্তত একবার ৬।')
          : l('Every face has an equal chance.', 'প্রতি দানে সব সংখ্যার সমান সম্ভাবনা।')}
      </small>
      {!valid && (
        <small role="alert">
          {people
            ? l('Give everyone a distinct name.', 'সবার জন্য আলাদা নাম দিন।')
            : l('At least one person must play.', 'অন্তত একজন মানুষকে খেলতে হবে।')}
        </small>
      )}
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
          saveRoster(active)
          if (active[0].bot === undefined) rename?.(active[0].name.trim(), active[0].avatar)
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
