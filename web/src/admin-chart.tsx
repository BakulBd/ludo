import { useEffect, useId, useRef, useState } from 'react'

export type Series = { label: string; color: string; values: number[] }
const dayMs = 86400000
const dayName = (day: number, long = false) =>
  new Date(day * dayMs).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    ...(long && { weekday: 'short' as const }),
    timeZone: 'UTC',
  })
// Clean steps, so the axis reads 0 / 5 / 10 and never 0 / 7 / 14 or 0 / 2.5 / 5.
function ceiling(max: number) {
  if (max <= 4) return 4
  const unit = 10 ** Math.floor(Math.log10(max))
  return unit * [1, 2, 4, 6, 8, 10].find((n) => n * unit >= max)!
}
const H = 190,
  left = 34,
  right = 10,
  top = 10,
  bottom = 24
// One chart, two forms: lines compare several counts, columns show one.
export function DayChart({
  title,
  note,
  first,
  series,
  form,
}: {
  title: string
  note: string
  first: number
  series: Series[]
  form: 'lines' | 'columns'
}) {
  const id = useId()
  const [at, point] = useState<number>()
  // One unit is one pixel, so labels keep their size in every column width.
  const area = useRef<HTMLDivElement>(null)
  const [W, fit] = useState(560)
  useEffect(() => {
    const watch = new ResizeObserver(([e]) => fit(Math.max(180, Math.round(e.contentRect.width))))
    watch.observe(area.current!)
    return () => watch.disconnect()
  }, [])
  const n = series[0].values.length
  const top_ = ceiling(Math.max(...series.flatMap((s) => s.values)))
  const plot = W - left - right
  const step = plot / (form === 'columns' ? n : n - 1)
  const x = (i: number) => left + (form === 'columns' ? step * (i + 0.5) : step * i)
  const y = (v: number) => top + (H - top - bottom) * (1 - v / top_)
  const ticks = [0, 0.5, 1].map((f) => f * top_)
  const bar = Math.min(24, step - 2)
  const move = (i: number) => point(Math.max(0, Math.min(n - 1, i)))
  const active = at ?? n - 1
  return (
    <figure className="dayChart">
      <figcaption>
        <h3 id={id}>{title}</h3>
        <small>{note}</small>
      </figcaption>
      {series.length > 1 && (
        <ul className="chartKeys">
          {series.map((s) => (
            <li key={s.label}>
              <i style={{ background: s.color }} />
              {s.label}
            </li>
          ))}
        </ul>
      )}
      <div
        ref={area}
        className="chartPlot"
        role="slider"
        tabIndex={0}
        aria-labelledby={id}
        aria-valuemin={0}
        aria-valuemax={n - 1}
        aria-valuenow={active}
        aria-valuetext={
          dayName(first + active, true) +
          ': ' +
          series.map((s) => s.values[active] + ' ' + s.label).join(', ')
        }
        onKeyDown={(e) => {
          const by = { ArrowLeft: -1, ArrowRight: 1 }[e.key]
          if (!by) return
          e.preventDefault()
          move(active + by)
        }}
        onFocus={() => point((i) => i ?? n - 1)}
        onBlur={() => point(undefined)}
        onPointerLeave={(e) => e.pointerType === 'mouse' && point(undefined)}
        onPointerMove={(e) => {
          const box = e.currentTarget.getBoundingClientRect()
          const px = ((e.clientX - box.left) / box.width) * W - left
          move(form === 'columns' ? Math.floor(px / step) : Math.round(px / step))
        }}
        onPointerDown={(e) => {
          const box = e.currentTarget.getBoundingClientRect()
          const px = ((e.clientX - box.left) / box.width) * W - left
          move(form === 'columns' ? Math.floor(px / step) : Math.round(px / step))
        }}
      >
        <svg viewBox={`0 0 ${W} ${H}`} aria-hidden="true">
          {ticks.map((v) => (
            <g key={v}>
              <line className="chartGrid" x1={left} x2={W - right} y1={y(v)} y2={y(v)} />
              <text x={left - 8} y={y(v) + 4} textAnchor="end">
                {v.toLocaleString('en')}
              </text>
            </g>
          ))}
          {[0, Math.floor((n - 1) / 2), n - 1].map((i, k) => (
            <text key={i} x={x(i)} y={H - 6} textAnchor={['start', 'middle', 'end'][k] as 'start'}>
              {k === 2 ? 'Today' : dayName(first + i)}
            </text>
          ))}
          {at !== undefined && form === 'lines' && (
            <line className="chartCross" x1={x(at)} x2={x(at)} y1={top} y2={H - bottom} />
          )}
          {form === 'columns'
            ? series[0].values.map((v, i) => {
                const h = H - bottom - y(v)
                const r = Math.min(4, h, bar / 2)
                return (
                  v > 0 && (
                    <path
                      key={i}
                      fill={series[0].color}
                      opacity={at === undefined || at === i ? 1 : 0.55}
                      d={`M${x(i) - bar / 2} ${H - bottom}v${r - h}q0 ${-r} ${r} ${-r}h${bar - 2 * r}q${r} 0 ${r} ${r}v${h - r}z`}
                    />
                  )
                )
              })
            : series.map((s) => (
                <g key={s.label}>
                  <polyline
                    fill="none"
                    stroke={s.color}
                    strokeWidth="2"
                    strokeLinejoin="round"
                    strokeLinecap="round"
                    points={s.values.map((v, i) => x(i) + ',' + y(v)).join(' ')}
                  />
                  <circle
                    className="chartDot"
                    cx={x(active)}
                    cy={y(s.values[active])}
                    r="4.5"
                    fill={s.color}
                  />
                </g>
              ))}
        </svg>
        {at !== undefined && (
          <div
            className="chartTip"
            data-side={at > n / 2 ? 'left' : 'right'}
            style={{ left: (x(at) / W) * 100 + '%' }}
          >
            <small>{dayName(first + at, true)}</small>
            {series.map((s) => (
              <span key={s.label}>
                <i style={{ background: s.color }} />
                <b>{s.values[at].toLocaleString('en')}</b> {s.label}
              </span>
            ))}
          </div>
        )}
      </div>
      <details className="chartTable">
        <summary>Show as table</summary>
        <div>
          <table>
            <thead>
              <tr>
                <th>Day · UTC</th>
                {series.map((s) => (
                  <th key={s.label}>{s.label}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {Array.from({ length: n }, (_, k) => n - 1 - k).map((i) => (
                <tr key={i}>
                  <td>{dayName(first + i, true)}</td>
                  {series.map((s) => (
                    <td key={s.label}>{s.values[i].toLocaleString('en')}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </figure>
  )
}
