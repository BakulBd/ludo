export type Metric =
  | 'rooms'
  | 'guide'
  | 'invites'
  | 'joined'
  | 'pair'
  | 'starts'
  | 'rolls'
  | 'organic'
  | 'managed'
  | 'assisted'
  | 'again'
  | 'computers'
  | 'alone'
  | 'qa'
export type Funnel = {
  today: number
  rows: {
    day: number
    platform: string
    device: string
    lang: string
    mode: string
    event: Metric
    n: number
  }[]
}
export function totals(
  data: Funnel,
  period: number,
  platform: string,
  device: string,
  language: string,
  mode: string,
) {
  const counts: Partial<Record<Metric, number>> = {}
  for (const row of data.rows) {
    const age = data.today - row.day
    if (
      (period === 0
        ? age !== 0
        : period === 1
          ? age < 1 || age > 7
          : period === 2
            ? age < 8 || age > 14
            : age < 0 || age > 89) ||
      (platform && platform !== row.platform) ||
      (device && device !== row.device) ||
      (language && language !== row.lang) ||
      (mode && mode !== row.mode)
    )
      continue
    counts[row.event] = (counts[row.event] ?? 0) + row.n
  }
  return counts
}
// Wilson score interval for a binomial proportion. Descriptive only since
// multiple games may belong to the same group of friends.
export function interval(n: number, t: number) {
  if (!t || n > t) return '—'
  const z = 1.96,
    p = n / t,
    denom = 1 + (z * z) / t,
    mid = (p + (z * z) / (2 * t)) / denom,
    radius = (z * Math.sqrt((p * (1 - p) + (z * z) / (4 * t)) / t)) / denom
  const pct = (x: number) => (100 * x).toFixed(1) + '%'
  return pct(p) + ' (' + pct(Math.max(0, mid - radius)) + ' – ' + pct(Math.min(1, mid + radius)) + ')'
}
