import { useEffect, useState } from 'react'
import { interval, totals, type Metric, type Funnel } from '../../shared/metrics.ts'
function Insights({ data, l }: { data: Funnel; l: (en: string, bn: string) => string }) {
  const [filters, filter] = useState<[string, string, string, string]>(['', '', '', ''])
  const all = [0, 1, 2, 3].map((period) => totals(data, period, ...filters))
  const items: [Metric, string][] = [
    ['rooms', l('New rooms', 'নতুন রুম')],
    ['guide', l('From guide', 'গাইড থেকে')],
    ['invites', l('Invite actions', 'আমন্ত্রণ পাঠানোর চেষ্টা')],
    ['joined', l('Link joins', 'লিংকে যোগদান')],
    ['pair', l('Second seat', 'দ্বিতীয় আসন')],
    ['starts', l('Games started', 'ম্যাচ শুরু')],
    ['rolls', l('First roll', 'প্রথম দান')],
    ['organic', l('Unassisted wins', 'স্বাভাবিক ফল')],
    ['assisted', l('Auto or bot play', 'বট বা স্বয়ংক্রিয়')],
    ['managed', l('Admin adjusted', 'পরিবর্তিত')],
    ['again', l('Rematches after unassisted wins', 'স্বাভাবিক ফলের পর রিম্যাচ')],
    ['qa', l('Test rooms', 'পরীক্ষামূলক রুম')],
  ]
  return (
    <>
      <div className="insightFilters">
        {[
          [l('All platforms', 'সব প্ল্যাটফর্ম'), 'Web', 'Discord'],
          [l('All devices', 'সব ডিভাইস'), 'mobile', 'desktop'],
          [l('All languages', 'সব ভাষা'), 'bn', 'en'],
          [l('All modes', 'সব মোড'), 'Classic', '2v2', 'Sprint Classic', 'Sprint 2v2'],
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
        <strong>{l('Room day · UTC', 'রুমের দিন · UTC')}</strong>
        {[l('Today', 'আজ'), l('Last 7d', 'শেষ ৭ দিন'), l('Prior 7d', 'আগের ৭ দিন'), l('90d', '৯০ দিন')].map(
          (text) => (
            <strong key={text}>{text}</strong>
          ),
        )}
        {items
          .filter(
            ([key]) =>
              !filters[3] || ['starts', 'rolls', 'organic', 'assisted', 'managed', 'again'].includes(key),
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
      <small>
        {l(
          'Unassisted finishes per start · approximate 95% interval',
          'প্রতি ম্যাচে স্বাভাবিক সমাপ্তি · আনুমানিক ৯৫% সীমা',
        )}
      </small>
      {[1, 2].map((i) => (
        <p key={i}>
          {i === 1 ? l('Last 7 days', 'শেষ ৭ দিন') : l('Previous 7 days', 'আগের ৭ দিন')} ·{' '}
          {interval(all[i].organic ?? 0, all[i].starts ?? 0)}
        </p>
      ))}
      <small>
        {l(
          'Room creation dates, excluding today in both weekly columns. Invite actions count rooms once. Link joins can also come from a manually shared URL. Filters describe the host at creation. Incomplete weeks and repeated groups can skew results.',
          'রুম খোলার তারিখ অনুযায়ী। দুই সপ্তাহেই আজ বাদ। প্রতি রুমের আমন্ত্রণ একবার গোনা হয়। অন্যভাবে পাঠানো লিংকেও যোগ দেওয়া যায়। ফিল্টার হোস্টের জন্য। অসম্পূর্ণ সপ্তাহ ও একই দলের বারবার খেলা ফলে প্রভাব ফেলতে পারে।',
        )}
      </small>
    </>
  )
}

export function Outcomes({ l }: { l: (en: string, bn: string) => string }) {
  const [open, toggle] = useState(false),
    [data, show] = useState<Funnel>(),
    [error, fail] = useState(false)
  useEffect(() => {
    if (!open) return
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
  }, [open])
  return (
    <details className="matchStats insights" onToggle={(e) => toggle(e.currentTarget.open)}>
      <summary>{l('Invites & outcomes', 'আমন্ত্রণ ও ফলাফল')}</summary>
      {error ? (
        <p role="alert">{l('Unable to refresh', 'আপডেট হয়নি')}</p>
      ) : open && data ? (
        <Insights data={data} l={l} />
      ) : (
        <p>{l('Loading…', 'অপেক্ষা করুন…')}</p>
      )}
    </details>
  )
}
