import {
  Activity,
  ArrowRight,
  Bot,
  CircleCheck,
  Gamepad2,
  DoorClosed,
  Pause,
  Signal,
  Trophy,
  Wrench,
  TriangleAlert,
  Users,
  Zap,
  type LucideIcon,
} from 'lucide-react'
import { DayChart } from './admin-chart.tsx'
import { Outcomes, useFunnel } from './admin-metrics.tsx'
import { Sources } from './admin-sources.tsx'
import { Distribution } from './admin-live.tsx'
import { InboxPanel, useInbox } from './admin-inbox.tsx'
import { address, To, when, type Desk } from './admin-shared.tsx'
import { totalWeight } from '../../shared/odds.ts'
import type { Funnel, Metric } from '../../shared/metrics.ts'
import type { Report } from '../../shared/protocol.ts'

const days = 30
const ended: Metric[] = ['organic', 'assisted', 'managed']
function perDay(funnel: Funnel, events: Metric[], mode = '') {
  const values = Array<number>(days).fill(0)
  for (const row of funnel.rows) {
    const i = days - 1 - (funnel.today - row.day)
    if (i >= 0 && events.includes(row.event) && row.mode.startsWith(mode)) values[i] += row.n
  }
  return values
}
const sum = (values: number[]) => values.reduce((a, b) => a + b, 0)
type Notice = { icon: LucideIcon; level: 'warning' | 'serious'; text: string; href: string; action: string }
function attention({ policy, health, tables }: Report): Notice[] {
  const list: Notice[] = []
  const add = (when: boolean, notice: Notice) => when && list.push(notice)
  add((health.cpu ?? 0) >= 85 || (health.loop ?? 0) >= 70, {
    icon: Activity,
    level: 'serious',
    text: 'The server is very busy',
    href: address('system'),
    action: 'Open system',
  })
  const m = policy.maintenance
  add(!!m && m.end > health.at, {
    icon: Wrench,
    level: 'warning',
    text: m ? 'Maintenance ' + (m.at > health.at ? 'starts ' + when(m.at) : 'until ' + when(m.end)) : '',
    href: address('settings'),
    action: 'Open settings',
  })
  add(!policy.accepting, {
    icon: TriangleAlert,
    level: 'warning',
    text: 'New rooms are on hold. Players cannot start a room.',
    href: address('settings'),
    action: 'Open settings',
  })
  add(tables.paused > 0, {
    icon: Pause,
    level: 'warning',
    text: tables.paused + (tables.paused === 1 ? ' match is paused' : ' matches are paused'),
    href: address('live', '', { show: 'paused' }),
    action: 'Show',
  })
  const slow = health.slow + health.timeouts
  add(slow > 0, {
    icon: Signal,
    level: 'warning',
    text: slow + (slow === 1 ? ' connection is slow' : ' connections are slow') + ' right now',
    href: address('live', '', { show: 'slow' }),
    action: 'Show',
  })
  return list
}
function Tile({
  icon: Icon,
  label,
  value,
  note,
  href,
}: {
  icon: LucideIcon
  label: string
  value: string
  note: string
  href?: string
}) {
  const body = (
    <>
      <small>
        <Icon size={17} aria-hidden="true" />
        {label}
      </small>
      <strong>{value}</strong>
      <span>{note}</span>
    </>
  )
  return href ? (
    <To className="tile" href={href}>
      {body}
    </To>
  ) : (
    <div className="tile">{body}</div>
  )
}
export function Overview({ desk }: { desk: Desk }) {
  const { data } = desk
  const funnel = useFunnel()
  const notices = attention(data)
  const inbox = useInbox(desk)
  const rooms = funnel.data && perDay(funnel.data, ['rooms'])
  const starts = funnel.data && perDay(funnel.data, ['starts'])
  const finished = funnel.data && perDay(funnel.data, ended)
  const computers = funnel.data && perDay(funnel.data, ['computers'])
  const sprints = funnel.data && perDay(funnel.data, ['starts'], 'Sprint')
  const alone = funnel.data && perDay(funnel.data, ['alone'])
  const joins = Array<number>(days).fill(0)
  const today = Math.floor(data.health.at / 86400000)
  for (const row of data.traffic) {
    const i = days - 1 - (today - row.day)
    if (i >= 0 && i < days) joins[i] += row.n
  }
  // Whole days only, so an unfinished today never looks like a drop.
  const week = (values?: number[]) => (values ? sum(values.slice(-8, -1)) : undefined)
  const before = (values?: number[]) => (values ? sum(values.slice(-15, -8)) : undefined)
  const change = (values?: number[]) => {
    const now = week(values),
      old = before(values)
    if (now === undefined || old === undefined) return 'Loading…'
    if (!old) return 'Last 7 full days'
    const diff = Math.round((100 * (now - old)) / old)
    return (diff > 0 ? '+' : diff < 0 ? '−' : '±') + Math.abs(diff) + '% on the 7 days before'
  }
  const number = (n?: number) => (n === undefined ? '–' : n.toLocaleString('en'))
  const part = (some?: number[], all?: number[]) =>
    week(all) ? Math.round((100 * week(some)!) / week(all)!) + '%' : '–'
  const share = part(finished, starts)
  return (
    <>
      <section className="attention" aria-labelledby="attention">
        <h3 id="attention">Needs attention</h3>
        {!notices.length && !data.inbox && (
          <p>
            <CircleCheck size={19} aria-hidden="true" />
            Nothing right now. Everything is running normally.
          </p>
        )}
        <InboxPanel desk={desk} {...inbox} />
        {notices.length > 0 && (
          <ul>
            {notices.map(({ icon: Icon, level, text, href, action }) => (
              <li key={text} data-level={level}>
                <Icon size={19} aria-hidden="true" />
                <span>{text}</span>
                <To href={href}>
                  {action}
                  <ArrowRight size={15} aria-hidden="true" />
                </To>
              </li>
            ))}
          </ul>
        )}
      </section>
      <div className="tiles topStats">
        <Tile
          icon={Users}
          label="Online now"
          value={number(data.online)}
          note={data.tables.open + (data.tables.open === 1 ? ' room open' : ' rooms open')}
          href={address('players')}
        />
        <Tile
          icon={Gamepad2}
          label="Playing now"
          value={number(data.tables.playing)}
          note={data.tables.playing === 1 ? 'live match' : 'live matches'}
          href={address('live', '', { show: 'live' })}
        />
        <Tile
          icon={Activity}
          label="Matches · 7 days"
          value={number(week(starts))}
          note={change(starts)}
          href={address('history')}
        />
        <Tile
          icon={Trophy}
          label="Played to the end"
          value={share}
          note="of matches in the last 7 full days"
        />
      </div>
      <div className="tiles playStats">
        <Tile
          icon={Bot}
          label="With computers"
          value={number(week(computers))}
          note={part(computers, starts) + ' of matches · 7 days'}
        />
        <Tile
          icon={Zap}
          label="Sprint"
          value={number(week(sprints))}
          note={part(sprints, starts) + ' of matches · 7 days'}
        />
        <Tile
          icon={DoorClosed}
          label="Closed by a lone host"
          value={number(week(alone))}
          note={part(alone, rooms) + ' of rooms · 7 days'}
        />
      </div>
      {rooms && starts && finished ? (
        <div className="chartGridRow">
          <DayChart
            title="Rooms and matches"
            note="Last 30 days, by the day the room was created"
            form="lines"
            first={funnel.data!.today - days + 1}
            series={[
              { label: 'Rooms', color: '#338ced', values: rooms },
              { label: 'Matches started', color: '#e76624', values: starts },
              { label: 'Matches finished', color: '#00a888', values: finished },
            ]}
          />
          <DayChart
            title="Players joining rooms"
            note="Last 30 days, including hosts and returning players"
            form="columns"
            first={today - days + 1}
            series={[{ label: 'joins', color: '#338ced', values: joins }]}
          />
        </div>
      ) : (
        <p role="status">
          {funnel.error ? 'Charts are unavailable. They retry by themselves.' : 'Loading charts…'}
        </p>
      )}
      <Sources data={data} />
      <Outcomes {...funnel} />
      <details className="matchStats extraStats">
        <summary>
          All-time numbers · {number(data.finished)} {data.finished === 1 ? 'match' : 'matches'} finished
        </summary>
        <div className="stats">
          {(
            [
              ['Rooms created', data.created],
              ['Joins', data.joins],
              ['Guest sessions', data.guests],
              ['Matches', data.matches],
              ['Finished', data.finished],
              ['Team matches', data.teams],
              ['With changed dice', data.custom],
              ['Wins awarded by staff', data.awarded],
              ['Captures', data.captures],
              ['Pieces home', data.homes],
              ['Messages · 7 days', data.archivedMessages],
            ] as const
          ).map(([label, value]) => (
            <div key={label}>
              <strong>{value.toLocaleString('en')}</strong>
              <small>{label}</small>
            </div>
          ))}
        </div>
      </details>
      <details className="matchStats overallStats">
        <summary>Dice statistics · {totalWeight(data.faces).toLocaleString('en')} rolls</summary>
        <Distribution stats={data} />
        <small>Recorded rolls across online matches, including quick openings and custom games.</small>
      </details>
    </>
  )
}
