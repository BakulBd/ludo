import { useEffect, useState, useRef } from 'react'
import { Activity, ChevronDown, Cpu, Database, Signal, Wifi, WifiOff, Users } from 'lucide-react'
import { slowPingMs, type Report, type PlayerLink } from '../../shared/protocol.ts'

type Locale = (en: string, bn: string) => string
const latency = (v: number | null) => (v == null ? '–' : v + ' ms')
export const isSlow = (link: PlayerLink | null) =>
  !!link && (link.ms === null ? link.sampledAt !== null : link.ms >= slowPingMs)
function Trace({ values }: { values: (number | null)[] }) {
  const max = Math.max(1, ...values.map((n) => n ?? 0))
  return (
    <div className="netTrace" aria-hidden="true">
      {Array.from({ length: 12 }, (_, i) => {
        const n = values[i - 12 + values.length]
        return (
          <i
            key={i}
            className={n === null ? 'miss' : n === undefined ? 'empty' : n >= slowPingMs ? 'lag' : ''}
            style={{
              height: n === null ? '100%' : n === undefined ? '15%' : Math.max(16, (n / max) * 100) + '%',
            }}
          />
        )
      })}
    </div>
  )
}
export function PlayerPing({ link, l }: { link: PlayerLink | null; l: Locale }) {
  if (!link)
    return (
      <span className="pingChip muted">
        <WifiOff size={14} /> –
      </span>
    )
  return (
    <details className="playerPing">
      <summary className={'pingChip ' + (isSlow(link) ? 'lag' : link.ms === null ? 'muted' : '')}>
        <Signal size={15} />
        {link.ms === null
          ? link.sampledAt
            ? l('Timeout', 'টাইমআউট')
            : l('Testing', 'মাপছি')
          : latency(link.ms)}
        <ChevronDown size={14} />
      </summary>
      <div className="pingInfo">
        <Trace values={link.samples} />
        <span>
          {link.platform} · {link.sessions} {l(link.sessions === 1 ? 'connection' : 'connections', 'সংযোগ')}
        </span>
        <span>
          {l('Average', 'গড়')} <b>{latency(link.average)}</b>
        </span>
        <span>
          {l('Jitter', 'ওঠানামা')} <b>{latency(link.jitter)}</b>
        </span>
        <span>
          {l('Timeouts', 'টাইমআউট')}{' '}
          <b>
            {link.timeouts}/{link.samples.length}
          </b>
        </span>
        {link.sampledAt !== null && <span>{new Date(link.sampledAt).toLocaleTimeString()}</span>}
      </div>
    </details>
  )
}

export function Health({ data, l, interrupted }: { data: Report; l: Locale; interrupted: boolean }) {
  const [history, record] = useState<(number | null)[]>([])
  const h = data.health
  const running = useRef<AbortController | null>(null)
  useEffect(
    () => () => {
      running.current?.abort()
      running.current = null
    },
    [],
  )
  useEffect(() => {
    if (running.current) return
    const abort = new AbortController()
    running.current = abort
    const start = performance.now()
    const timer = setTimeout(() => abort.abort(), 4000)
    async function measure() {
      let value = null
      try {
        const response = await fetch('/api/admin/ping', { cache: 'no-store', signal: abort.signal })
        if (response.status === 204) value = Math.max(1, Math.round(performance.now() - start))
      } catch {
        /* Keep failed samples visible as gaps. */
      } finally {
        clearTimeout(timer)
      }
      if (running.current === abort) {
        running.current = null
        record((previous) => [...previous.slice(-11), value])
      }
    }
    void measure()
  }, [h.at])
  const ms = history.at(-1)
  const percent = (n: number | null) => (n === null ? '–' : n + '%')
  const mib = (bytes: number) => Math.round(bytes / 1048576) + ' MiB'
  const panels = [
    {
      icon: Wifi,
      title: l('Your ping', 'আপনার পিং'),
      value: interrupted || ms === null ? l('Unavailable', 'সাড়া নেই') : latency(ms ?? null),
      note: <Trace values={history} />,
    },
    {
      icon: Users,
      title: l('Players · median', 'খেলোয়াড় · মধ্যক'),
      value: latency(h.median),
      note: 'P95 · ' + latency(h.p95),
    },
    {
      icon: Cpu,
      title: l('Server CPU', 'সার্ভার CPU'),
      value: percent(h.cpu),
      note: l('Event loop', 'ইভেন্ট লুপ') + ' · ' + percent(h.loop),
    },
    { icon: Database, title: l('Memory', 'মেমোরি'), value: mib(h.rss), note: 'Heap · ' + mib(h.heap) },
  ]
  const days = Math.floor(data.uptime / 86400)
  return (
    <section className="serverVitals">
      <div className="serverTitle">
        <h3>
          <Activity size={20} />
          {l('Server health', 'সার্ভারের অবস্থা')}
        </h3>
        <span className={interrupted ? 'lag' : ''}>
          {l('Updated', 'আপডেট')} · {new Date(h.at).toLocaleTimeString()}
        </span>
      </div>
      <div className="vitalGrid">
        {panels.map(({ icon: Icon, title, value, note }) => (
          <div key={title}>
            <small>
              <Icon size={16} />
              {title}
            </small>
            <strong>{value}</strong>
            <div>{note}</div>
          </div>
        ))}
      </div>
      <details className="healthDetails">
        <summary>
          <span>
            {l('Connections', 'সংযোগ')} · {data.connections}
          </span>
          <span className={h.slow + h.timeouts ? 'lag' : ''}>
            {l('Slow', 'ধীর')} {h.slow} · {l('Timeouts', 'টাইমআউট')} {h.timeouts}
          </span>
          <ChevronDown size={16} />
        </summary>
        <div className="metrics">
          <span>
            Web <b>{data.connections - h.discordConnections}</b>
          </span>
          <span>
            Discord <b>{h.discordConnections}</b>
          </span>
          <span>
            {l('Peak', 'সর্বোচ্চ')} <b>{h.peakConnections}</b>
          </span>
          <span>
            {l('Measured', 'মাপা হয়েছে')}{' '}
            <b>
              {h.measured}/{data.connections}
            </b>
          </span>
          <span>
            {l('Uptime', 'চালু আছে')}{' '}
            <b>
              {days}d {Math.floor(data.uptime / 3600) % 24}h {Math.floor(data.uptime / 60) % 60}m
            </b>
          </span>
        </div>
        <small>
          {l(
            'Your ping measures a round trip to the server over HTTPS. Player ping uses WebSocket replies. Slow starts at 180 ms. A timeout means no reply in 4 seconds. Multiple tabs count separately here. Each seat shows its fastest connection and up to 12 readings.',
            'আপনার পিং HTTPS দিয়ে সার্ভারে যাওয়া ও ফেরার সময়। খেলোয়াড়ের পিং WebSocket দিয়ে মাপা হয়। ১৮০ ms থেকে ধীর ধরা হয়। ৪ সেকেন্ডের মধ্যে উত্তর না এলে টাইমআউট। এখানে প্রতিটি ট্যাব আলাদা সংযোগ। প্রতি আসনে দ্রুততম সংযোগটির সর্বশেষ ১২টি পর্যন্ত নমুনা দেখা যায়।',
          )}
        </small>
        <small>
          {l(
            'CPU is per core. Memory is the server process RSS. P95 covers 95% of current replies.',
            'CPU এক কোরের হিসাবে। মেমোরি সার্ভার প্রসেসের RSS। বর্তমান উত্তরগুলোর ৯৫% P95 সময়ের মধ্যে এসেছে।',
          )}
        </small>
      </details>
    </section>
  )
}
