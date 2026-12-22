import { useState } from 'react'
import { DiceEditor, invalidWeights } from './admin-odds.tsx'
import { chance, weightInput, weightPayload } from '../../shared/odds.ts'
import type { Report } from '../../shared/protocol.ts'
import { defaults, type Rules } from '../../shared/game.ts'
import { ruleList, when, type Desk } from './admin-shared.tsx'
function FutureSettings({
  data,
  submit,
  first,
}: {
  data: Report
  first?: string
  submit: (data: object) => Promise<boolean>
}) {
  const [subject, pick] = useState(first ?? 'global')
  const [draft, edit] = useState<{ id: string | null; fields: string[] }>()
  const [notice, say] = useState('')
  const [busy, pending] = useState(false)
  const names = new Map([['global', 'Everyone · all games']])
  for (const room of data.rooms)
    room.subjects.forEach((key, i) => {
      if (key) names.set(key, room.players[i]!.name + ' · ' + room.code + ' · ' + key.slice(0, 8))
    })
  for (const row of data.diceDefaults) {
    if (!names.has(row.subject))
      names.set(row.subject, (row.expires ? 'Guest' : 'Discord') + ' · ' + row.subject.slice(0, 8))
  }
  const profile = data.diceDefaults.find((v) => v.subject === subject)
  const global = data.diceDefaults.find((v) => v.subject === 'global')
  const current = profile?.weights ?? global?.weights ?? [10, 10, 10, 10, 10, 10]
  const id = profile?.id ?? null
  const fields = draft?.fields ?? weightInput(current).map(String)
  const values = fields.map(Number)
  const invalid = invalidWeights(fields)
  const stale = (draft && draft.id !== id) || !names.has(subject)
  async function save(row: number[] | null) {
    const changes = row ? row.map((n) => chance(n, row, 2)).join(' / ') : 'Remove saved settings'
    if (stale || busy || !confirm(['Future matches', names.get(subject), changes].join(' · ') + '?')) return
    pending(true)
    const ok = await submit({ subject, id, weights: weightPayload(row) })
    pending(false)
    if (ok) edit(undefined)
    say(ok ? 'Saved for future matches' : 'Settings changed or player unavailable. Check and retry.')
    if (ok && !row && !data.rooms.some((r) => r.subjects.includes(subject))) pick('global')
  }
  return (
    <section className="matchStats defaultsPanel">
      <h3>Dice for future matches · {data.diceDefaults.length} saved</h3>
      <div className="liveGrid">
        <section>
          <select
            disabled={busy}
            aria-label="Future match settings for"
            value={subject}
            onChange={(e) => {
              pick(e.target.value)
              edit(undefined)
              say('')
            }}
          >
            {!names.has(subject) && <option value={subject}>Player unavailable</option>}
            {[...names].map(([key, name]) => (
              <option key={key} value={key}>
                {data.diceDefaults.some((d) => d.subject === key) ? '★ ' : ''}
                {name}
              </option>
            ))}
          </select>
          <DiceEditor
            key={subject}
            future
            fields={fields}
            disabled={busy || !!stale}
            onEdit={(fields) => {
              edit({ id, fields })
              say('')
            }}
          />
          {stale && (
            <button
              className="back"
              onClick={() => {
                edit(undefined)
                pick('global')
              }}
            >
              Selection changed · Reload
            </button>
          )}
          <div className="ops">
            <button
              className="back"
              disabled={busy || invalid || !!stale || (!draft && !!profile)}
              onClick={() => save(values)}
            >
              Save default
            </button>
            <button className="back" disabled={busy || !profile || !!stale} onClick={() => save(null)}>
              Remove default
            </button>
          </div>
        </section>
        <section>
          <h4>{profile ? 'Saved setting' : subject === 'global' ? 'Equal chances' : 'Same as everyone'}</h4>
          <small>
            {subject === 'global'
              ? 'Used in every new match and rematch: online, vs Computer and Pass & play. A device without a connection keeps the last setting it received.'
              : 'Used in this player’s new online matches and rematches, before the setting for everyone. vs Computer and Pass & play always use the setting for everyone.'}{' '}
            Quick opening can still force a six.
          </small>
          {subject !== 'global' && (
            <small>
              A guest is recognized by their browser session. Discord settings follow the account. Matching
              names alone never share settings.
            </small>
          )}
          <div className="oddsPreview">
            <div>
              <span>Current</span>
              <span>Preview</span>
            </div>
            {current.map((n, i) => (
              <div key={i}>
                <b>{i + 1}</b>
                <span>{chance(n, current, 2)}</span>
                <div>
                  <i style={{ width: chance(n, current) }} />
                  <i style={{ width: invalid ? '0%' : chance(values[i], values) }} />
                </div>
                <span>{invalid ? '–' : chance(values[i], values, 2)}</span>
              </div>
            ))}
          </div>
          {draft && !stale && (
            <button className="back" disabled={busy} onClick={() => edit(undefined)}>
              Discard edits
            </button>
          )}
          {profile && (
            <small>
              Updated · {new Date(profile.updated).toLocaleString('en-GB')}
              <br />
              {profile.expires
                ? 'Expires' + ' · ' + new Date(profile.expires).toLocaleString('en-GB')
                : 'Until removed'}
            </small>
          )}
          {notice && <p role="status">{notice}</p>}
        </section>
      </div>
    </section>
  )
}
const hour = 3600000
const ends = [
  ['In 1 hour', hour],
  ['In 6 hours', 6 * hour],
  ['In 1 day', 24 * hour],
  ['In 3 days', 72 * hour],
  ['In 7 days', 168 * hour],
] as const
const length = (minutes: number) =>
  minutes < 60 ? minutes + ' minutes' : minutes / 60 + (minutes === 60 ? ' hour' : ' hours')
export function Settings({ desk }: { desk: Desk }) {
  const { data, api, update, tell } = desk
  const [draft, change] = useState<Report['policy']>()
  const [busy, wait] = useState(false)
  const [delay, starts] = useState(15)
  const [lasts, takes] = useState(30)
  const [start] = useState(() => data.health.at)
  const [skew] = useState(() => data.health.at - Date.now())
  const editing = draft ?? data.policy
  const now = data.health.at
  const planned = editing.maintenance && editing.maintenance.end > now ? editing.maintenance : undefined
  const dirty = !!draft && JSON.stringify(draft) !== JSON.stringify(data.policy)
  async function savePolicy() {
    wait(true)
    const res = await api('policy', {
      ...editing,
      until: editing.notice.trim() ? editing.until : undefined,
      maintenance: planned,
    })
    wait(false)
    if (!res) return
    if (!res.ok) return tell('Could not save settings')
    await update()
    change(undefined)
    tell('Settings saved')
  }
  return (
    <>
      <section id="presetEditor" className="panel editor">
        <h3>New rooms and announcement</h3>
        <label>
          <input
            type="checkbox"
            checked={editing.accepting}
            onChange={() => change({ ...editing, accepting: !editing.accepting })}
          />
          Allow new rooms
        </label>
        <small>Current games and invites stay available.</small>
        <input
          className="code"
          maxLength={140}
          placeholder="Home announcement"
          aria-label="Home announcement"
          value={editing.notice}
          onChange={(e) => change({ ...editing, notice: e.target.value })}
        />
        <label>
          Announcement ends
          <select
            value={editing.until ?? 0}
            disabled={!editing.notice.trim()}
            onChange={(e) => change({ ...editing, until: +e.target.value || undefined })}
          >
            <option value={0}>When I remove it</option>
            {editing.until && <option value={editing.until}>{when(editing.until)}</option>}
            {ends.map(([label, ms]) => (
              <option key={ms} value={start + ms}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <h3>Maintenance</h3>
        {planned ? (
          <>
            <p className="upkeepPlan">
              {planned.at > now ? 'Starts ' : 'Started '}
              <b>{when(planned.at)}</b>, ends <b>{when(planned.end)}</b>
              {dirty && ' · not saved yet'}
            </p>
            <button className="back" onClick={() => change({ ...editing, maintenance: undefined })}>
              {planned.at > now ? 'Cancel maintenance' : 'End maintenance now'}
            </button>
          </>
        ) : (
          <div className="presetFields">
            <label>
              Starts in
              <select value={delay} onChange={(e) => starts(+e.target.value)}>
                {[5, 15, 30, 60, 120, 720].map((n) => (
                  <option key={n} value={n}>
                    {length(n)}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Takes about
              <select value={lasts} onChange={(e) => takes(+e.target.value)}>
                {[10, 30, 60, 120, 240].map((n) => (
                  <option key={n} value={n}>
                    {length(n)}
                  </option>
                ))}
              </select>
            </label>
            <button
              className="back"
              onClick={() => {
                const at = Date.now() + skew + delay * 60000
                change({ ...editing, maintenance: { at, end: at + lasts * 60000 } })
              }}
            >
              Plan maintenance
            </button>
          </div>
        )}
        <small>
          Everyone online sees a countdown. New rooms pause and open again by themselves. Open rooms go on.
        </small>
        <h3>New room defaults</h3>
        <div className="presetFields">
          {ruleList.map(([key, label]) => (
            <label key={key}>
              {label}
              <input
                type="checkbox"
                checked={!!(editing.rules ?? (defaults as Rules))[key]}
                onChange={(e) =>
                  change({
                    ...editing,
                    rules: { ...defaults, ...editing.rules, [key]: e.target.checked },
                  })
                }
              />
            </label>
          ))}
          <label>
            Decision time
            <select
              value={editing.rules?.seconds ?? defaults.seconds}
              onChange={(e) =>
                change({
                  ...editing,
                  rules: { ...defaults, ...editing.rules, seconds: +e.target.value },
                })
              }
            >
              {[15, 30, 60].map((n) => (
                <option key={n} value={n}>
                  {n}s
                </option>
              ))}
            </select>
          </label>
        </div>
        <small>
          Applies to new online rooms and hosts who restore defaults. Existing matches keep their rules.
        </small>
        <button className="back" onClick={() => change({ ...editing, rules: undefined })}>
          Use original rules
        </button>

        {dirty && (
          <div className="ops saveBar">
            <button className="gold" disabled={busy} onClick={savePolicy}>
              Save changes
            </button>
            <button className="back" disabled={busy} onClick={() => change(undefined)}>
              Discard changes
            </button>
          </div>
        )}
      </section>
      <FutureSettings
        key={desk.place.item}
        data={data}
        first={desk.place.item || undefined}
        submit={async (body) => {
          const res = await api('defaults', body)
          if (!res) return false
          await update()
          return res.ok
        }}
      />
    </>
  )
}
