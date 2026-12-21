import { useState } from 'react'
import { RefreshCw, Trophy } from 'lucide-react'
import { RankModes } from './rank-modes.tsx'
import type { Division, RankingAdmin, RankingRules } from '../../shared/standings.ts'
type L = (en: string, bn: string) => string
export function RankingPanel({
  l,
  api,
}: {
  l: L
  api: (path: string, body?: object) => Promise<Response | undefined>
}) {
  const [report, set] = useState<RankingAdmin>()
  const [draft, edit] = useState<RankingRules>()
  const [busy, wait] = useState(false)
  const [notice, say] = useState('')
  const [page, select] = useState(0)
  const division = report?.division ?? 'all'
  const number = (n: number) => n.toLocaleString(l('en', 'bn'))
  async function load(n: number, cmd?: object, filter: Division = division) {
    if (busy) return
    say('')
    wait(true)
    try {
      let message = ''
      if (cmd) {
        const res = await api('standings', { ...cmd, revision: report?.rules.revision })
        if (res?.status === 409)
          message = l(
            'Another change was saved. Review the latest values.',
            'অন্য পরিবর্তন হয়েছে। বর্তমান মান দেখে আবার চেষ্টা করুন।',
          )
        else if (!res?.ok) throw Error()
        else message = l('Leaderboard updated', 'লিডারবোর্ড আপডেট হয়েছে')
      }
      const res = await api('standings?page=' + n + '&division=' + filter)
      if (!res?.ok) throw Error()
      const fresh = (await res.json()) as RankingAdmin
      set(fresh)
      select(n)
      edit(undefined)
      say(message)
    } catch {
      say(l('Refresh to check the latest scores.', 'আবার লোড করে সর্বশেষ স্কোর দেখুন।'))
    } finally {
      wait(false)
    }
  }
  const rules = draft ?? report?.rules
  function run(n: number, cmd?: object, filter: Division = division) {
    if (
      draft &&
      (!cmd || !('cmd' in cmd) || cmd.cmd !== 'save') &&
      !confirm(l('Discard unsaved edits?', 'অসংরক্ষিত পরিবর্তন বাতিল করবেন?'))
    )
      return
    void load(n, cmd, filter)
  }
  return (
    <details
      id="rankAdmin"
      className="matchStats"
      onToggle={(e) => {
        if (e.currentTarget.open && !draft) void load(0)
      }}
    >
      <summary>
        <Trophy size={17} /> {l('Leaderboard', 'লিডারবোর্ড')} · {l('Last 7 days', 'গত ৭ দিন')}
      </summary>
      <div className="rankSettings">
        <div className="ops">
          <button className="back" disabled={busy} onClick={() => run(page)}>
            <RefreshCw size={16} />
            {l('Refresh', 'আবার দেখুন')}
          </button>
          <span role="status">{busy ? l('Loading…', 'লোড হচ্ছে…') : notice}</span>
        </div>
        {report && rules && (
          <>
            <RankModes l={l} value={division} disabled={busy} change={(d) => run(0, undefined, d)} />
            <div className="rankTotals">
              {(
                [
                  [l('Matches', 'ম্যাচ'), report.games],
                  [l('Players', 'খেলোয়াড়'), report.players],
                  [l('Ranked', 'তালিকায়'), report.ranked],
                  [l('Hidden', 'গোপন'), report.hidden],
                ] as const
              ).map(([k, v]) => (
                <div key={k}>
                  <small>{k}</small>
                  <strong>{number(v)}</strong>
                </div>
              ))}
            </div>
            <h4>{l('Settings for all modes', 'সব বিভাগের সেটিংস')}</h4>
            <div className="rankFields">
              <label>
                {l('Record and show scores', 'স্কোর রাখুন ও দেখান')}
                <input
                  type="checkbox"
                  checked={rules.enabled}
                  disabled={busy}
                  onChange={() => edit({ ...rules, enabled: !rules.enabled })}
                />
              </label>
              <label>
                {l('Rank by', 'ক্রমানুসার')}
                <select
                  disabled={busy}
                  value={rules.order}
                  onChange={(e) => edit({ ...rules, order: e.target.value === 'points' ? 'points' : 'wins' })}
                >
                  <option value="points">{l('Points', 'পয়েন্ট')}</option>
                  <option value="wins">{l('Wins', 'জয়')}</option>
                </select>
              </label>
              <label>
                {l('Minimum games', 'ন্যূনতম ম্যাচ')}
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
              {l(
                'Pausing hides the board and stops scoring. Friendly matches with saved settings and occasional automatic turns count if everyone rolls in person. Tests, awarded wins and abandoned games are excluded.',
                'বন্ধ রাখলে তালিকা ও নতুন স্কোর দুটোই বন্ধ থাকবে। সবাই নিজে দান দিলে সংরক্ষিত সেটিংস বা মাঝে স্বয়ংক্রিয় দানসহ বন্ধুত্বপূর্ণ ম্যাচও গোনা হয়। পরীক্ষা, অসম্পূর্ণ ম্যাচ ও অ্যাডমিনের দেওয়া জয় বাদ থাকে।',
              )}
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
                {l('Save settings', 'সেভ করুন')}
              </button>
              {draft && (
                <button className="back" disabled={busy} onClick={() => edit(undefined)}>
                  {l('Cancel', 'বাতিল')}
                </button>
              )}
              <button
                className="back"
                disabled={busy}
                onClick={() => {
                  if (
                    confirm(
                      l(
                        'Restart scores for all modes from now? You can restore the last seven days.',
                        'সব বিভাগের স্কোর এখন থেকে শুরু করবেন? গত সাত দিনের ফল ফিরিয়ে আনা যাবে।',
                      ),
                    )
                  )
                    run(0, { cmd: 'reset' })
                }}
              >
                {l('Restart scores', 'নতুন করে শুরু')}
              </button>
              {!!rules.cutoff && (
                <button className="back" disabled={busy} onClick={() => run(0, { cmd: 'undo' })}>
                  {l('Restore 7 days', '৭ দিন ফিরিয়ে আনুন')}
                </button>
              )}
            </div>
            {!!rules.cutoff && (
              <small>{l('Counting from ', 'গণনা শুরু ') + new Date(rules.cutoff).toLocaleString()}</small>
            )}
            <h4>{l('Player visibility', 'তালিকায় খেলোয়াড় দেখানো')}</h4>
            {report.rows.map((x) => (
              <div className="rankRecord" key={x.id}>
                <div>
                  <b>
                    <span className="rankStatus" data-ranked={!!x.place}>
                      {x.hidden
                        ? l('Hidden', 'গোপন')
                        : !report.rules.enabled
                          ? l('Paused', 'বন্ধ')
                          : x.place
                            ? (x.tied ? '=' : '#') + number(x.place)
                            : number(x.games) + '/' + number(report.rules.minimum)}
                    </span>{' '}
                    <bdi>{x.label}</bdi>
                  </b>
                  <small>{x.alias}</small>
                </div>
                <div>
                  {number(x.points)} {l(x.points === 1 ? 'pt' : 'pts', 'পয়েন্ট')}
                  <small>
                    {number(x.wins)} {l(x.wins === 1 ? 'win' : 'wins', 'জয়')} · {number(x.games)}{' '}
                    {l(x.games === 1 ? 'game' : 'games', 'ম্যাচ')} · {number(x.captures)}{' '}
                    {l(x.captures === 1 ? 'capture' : 'captures', 'কাটা')}
                  </small>
                </div>
                <button
                  disabled={busy}
                  className="back"
                  onClick={() => {
                    if (
                      confirm(
                        x.alias +
                          ' · ' +
                          (x.hidden
                            ? l('Show scores in all modes again?', 'সব বিভাগে আবার দেখাবেন?')
                            : l('Hide across all modes for seven days?', 'সব বিভাগে সাত দিন লুকিয়ে রাখবেন?')),
                      )
                    )
                      run(page, { cmd: 'visibility', id: x.id, hidden: !x.hidden })
                  }}
                >
                  {x.hidden ? l('Restore', 'ফেরান') : l('Hide', 'লুকান')}
                </button>
              </div>
            ))}
            {!report.total && (
              <small>{l('No eligible matches in this period.', 'এই সময়ে গণনার জন্য কোনো ম্যাচ নেই।')}</small>
            )}
            {(page > 0 || report.total > 30) && (
              <div className="ops">
                <button className="back" disabled={busy || !page} onClick={() => run(page - 1)}>
                  {l('Previous', 'আগের')}
                </button>
                {number(page + 1)} / {number(Math.max(1, Math.ceil(report.total / 30)))}
                <button
                  disabled={busy || (page + 1) * 30 >= report.total}
                  className="back"
                  onClick={() => run(page + 1)}
                >
                  {l('Next', 'পরের')}
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </details>
  )
}
