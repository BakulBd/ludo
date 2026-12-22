import { useEffect, useState } from 'react'
import { interval, totals, type Metric, type Funnel } from '../../shared/metrics.ts'
function Insights({ data }: { data: Funnel }) {
  const [filters, filter] = useState<[string, string, string, string]>(['', '', '', ''])
  const all = [0, 1, 2, 3].map((period) => totals(data, period, ...filters))
  const items: [Metric, string][] = [
    ['rooms', 'New rooms'],
    ['guide', 'From guide'],
    ['invites', 'Invite actions'],
    ['joined', 'Link joins'],
    ['pair', 'Second seat'],
    ['alone', 'Closed by a lone host'],
    ['starts', 'Games started'],
    ['computers', 'Started with computers'],
    ['rolls', 'First roll'],
    ['organic', 'Unassisted wins'],
    ['assisted', 'Auto or bot play'],
    ['managed', 'Admin adjusted'],
    ['again', 'Rematches after unassisted wins'],
    ['qa', 'Test rooms'],
  ]
  return (
    <>
      <div className="insightFilters">
        {[
          ['All platforms', 'Web', 'Discord'],
          ['All devices', 'mobile', 'desktop'],
          ['All modes', 'Classic', '2v2', 'Sprint Classic', 'Sprint 2v2'],
        ].map(([name, ...options], i) => (
          <select
            key={i}
            aria-label={name}
            value={filters[i]}
            onChange={(e) => {
              const next = filters.slice() as typeof filters
              next[i] = e.target.value
              filter(next)
            }}
          >
            <option value="">{name}</option>
            {options.map((v) => (
              <option key={v}>{v}</option>
            ))}
          </select>
        ))}
      </div>
      <div className="insightGrid">
        <strong>Room day · UTC</strong>
        {['Today', 'Last 7d', 'Prior 7d', '90d'].map((text) => (
          <strong key={text}>{text}</strong>
        ))}
        {items
          .filter(
            ([key]) =>
              !filters[3] ||
              ['starts', 'computers', 'rolls', 'organic', 'assisted', 'managed', 'again'].includes(key),
          )
          .map(([key, label]) => (
            <div key={key}>
              <span>{label}</span>
              {all.map((counts, i) => (
                <b key={i}>{(counts[key] ?? 0).toLocaleString()}</b>
              ))}
            </div>
          ))}
      </div>
      <small>Unassisted finishes per start · approximate 95% interval</small>
      {[1, 2].map((i) => (
        <p key={i}>
          {i === 1 ? 'Last 7 days' : 'Previous 7 days'} · {interval(all[i].organic ?? 0, all[i].starts ?? 0)}
        </p>
      ))}
      <small>
        Room creation dates, excluding today in both weekly columns. Invite actions count rooms once. Link
        joins can also come from a manually shared URL. Filters describe the host at creation. Incomplete
        weeks and repeated groups can skew results. A lone host is one who left without a second player and
        without starting a match. A match that only uses a saved dice setting counts as normal. Admin adjusted
        means someone changed the match itself.
      </small>
    </>
  )
}

export function useFunnel() {
  const [data, show] = useState<Funnel>(),
    [error, fail] = useState(false)
  useEffect(() => {
    const controller = new AbortController()
    const load = async () => {
      try {
        const res = await fetch('/api/admin/outcomes', { cache: 'no-store', signal: controller.signal })
        if (!res.ok) throw Error()
        show(await res.json())
        fail(false)
      } catch {
        if (!controller.signal.aborted) fail(true)
      }
    }
    void load()
    const poll = setInterval(load, 30000)
    return () => {
      controller.abort()
      clearInterval(poll)
    }
  }, [])
  return { data, error }
}
export function Outcomes({ data, error }: ReturnType<typeof useFunnel>) {
  return (
    <details className="matchStats insights">
      <summary>Invites & outcomes</summary>
      {error ? <p role="alert">Unable to refresh</p> : data ? <Insights data={data} /> : <p>Loading…</p>}
    </details>
  )
}
