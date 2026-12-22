import { useEffect, useEffectEvent, useState } from 'react'
import { RefreshCw } from 'lucide-react'
import { RankModes } from './rank-modes.tsx'
import { address, To } from './admin-shared.tsx'
import type { Division, RankingAdmin, RankingRules } from '../../shared/standings.ts'
export function RankingPanel({
  api,
}: {
  api: (path: string, body?: object) => Promise<Response | undefined>
}) {
  const [report, set] = useState<RankingAdmin>()
  const [draft, edit] = useState<RankingRules>()
  const [busy, wait] = useState(false)
  const [notice, say] = useState('')
  const [page, select] = useState(0)
  const [rename, startRename] = useState<{ id: number; name: string; photo: boolean; old: boolean }>()
  const division = report?.division ?? 'all'
  const number = (n: number) => n.toLocaleString('en')
  async function load(n: number, cmd?: object, filter: Division = division) {
    if (busy) return
    say('')
    wait(true)
    try {
      let message = ''
      if (cmd) {
        const res = await api('standings', { ...cmd, revision: report?.rules.revision })
        if (res?.status === 409) message = 'Another change was saved. Review the latest values.'
        else if (!res?.ok) throw Error()
        else message = 'Leaderboard updated'
      }
      const res = await api('standings?page=' + n + '&division=' + filter)
      if (!res?.ok) throw Error()
      const fresh = (await res.json()) as RankingAdmin
      set(fresh)
      select(n)
      edit(undefined)
      startRename(undefined)
      say(message)
    } catch {
      say('Refresh to check the latest scores.')
    } finally {
      wait(false)
    }
  }
  const start = useEffectEvent(() => void load(0))
  useEffect(() => start(), [])
  const rules = draft ?? report?.rules
  function run(n: number, cmd?: object, filter: Division = division) {
    if (draft && (!cmd || !('cmd' in cmd) || cmd.cmd !== 'save') && !confirm('Discard unsaved edits?')) return
    void load(n, cmd, filter)
  }
  return (
    <section id="rankAdmin" className="matchStats">
      <div className="rankSettings">
        <div className="ops">
          <button className="back" disabled={busy} onClick={() => run(page)}>
            <RefreshCw size={16} />
            Refresh
          </button>
          <span role="status">{busy ? 'Loading…' : notice}</span>
        </div>
        {report && rules && (
          <>
            <RankModes value={division} disabled={busy} change={(d) => run(0, undefined, d)} />
            <div className="rankTotals">
              {(
                [
                  ['Matches', report.games],
                  ['Players', report.players],
                  ['Ranked', report.ranked],
                  ['Hidden', report.hidden],
                ] as const
              ).map(([k, v]) => (
                <div key={k}>
                  <small>{k}</small>
                  <strong>{number(v)}</strong>
                </div>
              ))}
            </div>
            <h4>Settings for all modes</h4>
            <div className="rankFields">
              <label>
                Record and show scores
                <input
                  type="checkbox"
                  checked={rules.enabled}
                  disabled={busy}
                  onChange={() => edit({ ...rules, enabled: !rules.enabled })}
                />
              </label>
              <label>
                Rank by
                <select
                  disabled={busy}
                  value={rules.order}
                  onChange={(e) => edit({ ...rules, order: e.target.value === 'points' ? 'points' : 'wins' })}
                >
                  <option value="points">Points</option>
                  <option value="wins">Wins</option>
                </select>
              </label>
              <label>
                Minimum games
                <input
                  type="number"
                  min="1"
                  max="30"
                  disabled={busy}
                  value={rules.minimum || ''}
                  onChange={(e) => edit({ ...rules, minimum: Number(e.target.value) })}
                />
              </label>
            </div>
            <small>
              Pausing hides the board and stops scoring. Friendly matches with saved settings and occasional
              automatic turns count if everyone rolls in person. Tests, awarded wins and abandoned games are
              excluded.
            </small>
            <div className="ops">
              <button
                className="gold"
                disabled={
                  !draft ||
                  busy ||
                  !Number.isInteger(rules.minimum) ||
                  rules.minimum < 1 ||
                  rules.minimum > 30
                }
                onClick={() =>
                  run(0, { cmd: 'save', enabled: rules.enabled, minimum: rules.minimum, order: rules.order })
                }
              >
                Save settings
              </button>
              {draft && (
                <button className="back" disabled={busy} onClick={() => edit(undefined)}>
                  Cancel
                </button>
              )}
              <button
                className="back"
                disabled={busy}
                onClick={() => {
                  if (confirm('Restart scores for all modes from now? You can restore the last seven days.'))
                    run(0, { cmd: 'reset' })
                }}
              >
                Restart scores
              </button>
              {!!rules.cutoff && (
                <button className="back" disabled={busy} onClick={() => run(0, { cmd: 'undo' })}>
                  Restore 7 days
                </button>
              )}
            </div>
            {!!rules.cutoff && (
              <small>{'Counting from ' + new Date(rules.cutoff).toLocaleString('en-GB')}</small>
            )}
            <h4>Player visibility</h4>
            {report.rows.map((x) => (
              <div className="rankRecord" key={x.id}>
                <div>
                  <b>
                    <span className="rankStatus" data-ranked={!!x.place}>
                      {x.hidden
                        ? 'Hidden'
                        : !report.rules.enabled
                          ? 'Paused'
                          : x.place
                            ? (x.tied ? '=' : '#') + number(x.place)
                            : number(x.games) + '/' + number(report.rules.minimum)}
                    </span>{' '}
                    <To href={address('players', String(x.id))} title="Open player page">
                      <bdi>{x.label}</bdi>
                    </To>
                  </b>
                  <small>
                    {'Shown as '}
                    <bdi>{x.name}</bdi>
                    {x.tag && ' · ' + x.tag}
                    {x.private ? ' · Hidden by the player' : x.renamed ? ' · Name replaced' : ''}
                  </small>
                </div>
                <div>
                  {number(x.points)} {x.points === 1 ? 'pt' : 'pts'}
                  <small>
                    {number(x.wins)} {x.wins === 1 ? 'win' : 'wins'} · {number(x.games)}{' '}
                    {x.games === 1 ? 'game' : 'games'} · {number(x.captures)}{' '}
                    {x.captures === 1 ? 'capture' : 'captures'}
                  </small>
                </div>
                <div className="rankActions">
                  <button
                    disabled={busy}
                    className="back"
                    aria-expanded={rename?.id === x.id}
                    onClick={() =>
                      startRename(
                        rename?.id === x.id
                          ? undefined
                          : { id: x.id, name: x.renamed ?? '', photo: !!x.photo, old: !!x.renamed },
                      )
                    }
                  >
                    Replace name
                  </button>
                  <button
                    disabled={busy}
                    className="back"
                    onClick={() => {
                      if (
                        confirm(
                          x.name +
                            ' · ' +
                            (x.hidden
                              ? 'Show scores in all modes again?'
                              : 'Hide in all modes until you restore this player?'),
                        )
                      )
                        run(page, { cmd: 'visibility', id: x.id, hidden: !x.hidden })
                    }}
                  >
                    {x.hidden ? 'Restore' : 'Hide'}
                  </button>
                </div>
                {rename?.id === x.id && (
                  <form
                    className="rankRename"
                    onSubmit={(e) => {
                      e.preventDefault()
                      run(page, {
                        cmd: 'rename',
                        id: x.id,
                        name: rename.name.trim(),
                        photo: rename.photo,
                      })
                    }}
                  >
                    <label>
                      New name on the leaderboard
                      <input
                        autoFocus
                        maxLength={24}
                        value={rename.name}
                        onChange={(e) => startRename({ ...rename, name: e.target.value })}
                      />
                    </label>
                    <label className="rankPhoto">
                      <input
                        type="checkbox"
                        checked={rename.photo}
                        onChange={(e) => startRename({ ...rename, photo: e.target.checked })}
                      />
                      Keep the photo
                    </label>
                    <div className="ops">
                      <button className="gold" disabled={busy || !rename.name.trim()}>
                        Save name
                      </button>
                      {rename.old && (
                        <button
                          type="button"
                          className="back"
                          disabled={busy}
                          onClick={() => run(page, { cmd: 'rename', id: x.id, name: null, photo: true })}
                        >
                          Use own name
                        </button>
                      )}
                    </div>
                  </form>
                )}
              </div>
            ))}
            {!report.total && <small>No eligible matches in this period.</small>}
            {(page > 0 || report.total > 30) && (
              <div className="ops">
                <button className="back" disabled={busy || !page} onClick={() => run(page - 1)}>
                  Previous
                </button>
                {number(page + 1)} / {number(Math.max(1, Math.ceil(report.total / 30)))}
                <button
                  disabled={busy || (page + 1) * 30 >= report.total}
                  className="back"
                  onClick={() => run(page + 1)}
                >
                  Next
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </section>
  )
}
