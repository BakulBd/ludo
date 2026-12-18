import { performance } from 'node:perf_hooks'
import type { Server, Socket } from 'socket.io'
import { slowPingMs, type ServerHealth, type PlayerLink } from '../shared/protocol.ts'

const interval = 5000
const timeout = 4000
type Link = {
  started: number
  sampledAt: number | null
  samples: (number | null)[]
}
const recent = (link: Link) => performance.now() - link.started <= interval * 3
const current = (link: Link) => (recent(link) ? (link.samples.at(-1) ?? null) : null)
const average = (values: number[]) =>
  values.length ? Math.round(values.reduce((a, b) => a + b, 0) / values.length) : null

// Snapshot one session, not a blend of different tabs or networks.
export function describeLink(samples: (number | null)[]) {
  const valid: number[] = [],
    changes: number[] = []
  samples.forEach((value, i) => {
    if (value === null) return
    valid.push(value)
    const previous = samples[i - 1]
    if (previous != null) changes.push(Math.abs(value - previous))
  })
  return { average: average(valid), jitter: average(changes), timeouts: samples.length - valid.length }
}

export function monitor(io: Server) {
  const sockets = io.sockets.sockets
  const links = new WeakMap<Socket, Link>()
  let peakConnections = 0,
    watchingUntil = 0
  let at = performance.now(),
    usage = process.cpuUsage(),
    loop = performance.eventLoopUtilization()
  let cpuPercent: number | null = null,
    loopPercent: number | null = null
  function probe(s: Socket, link: Link) {
    const start = performance.now()
    if (start - link.started < timeout + 500) return
    // Expire the history after idle periods. Never trust a client-supplied time.
    if (!recent(link)) {
      link.samples = []
      link.sampledAt = null
    }
    link.started = start
    s.timeout(timeout).emit('latencyProbe', (error: Error | null) => {
      if (!s.connected || link.started !== start) return
      link.samples.push(error ? null : Math.max(1, Math.round(performance.now() - start)))
      if (link.samples.length > 12) link.samples.shift()
      link.sampledAt = Date.now()
    })
  }
  function sampleProcess(now: number) {
    // Polls from multiple dashboards share one process sample and one probe stream.
    if (now - at >= 1000) {
      const nextCpu = process.cpuUsage(),
        nextLoop = performance.eventLoopUtilization()
      cpuPercent = +((nextCpu.user - usage.user + nextCpu.system - usage.system) / ((now - at) * 10)).toFixed(
        1,
      )
      loopPercent = +(100 * performance.eventLoopUtilization(nextLoop, loop).utilization).toFixed(1)
      usage = nextCpu
      loop = nextLoop
      at = now
    }
  }
  const timer = setInterval(() => {
    sampleProcess(performance.now())
    if (performance.now() > watchingUntil) return
    for (const s of sockets.values()) {
      const link = links.get(s)
      if (link) probe(s, link)
    }
  }, interval).unref()
  return {
    close() {
      clearInterval(timer)
    },
    connect(s: Socket) {
      const link: Link = { started: -Infinity, sampledAt: null, samples: [] }
      links.set(s, link)
      peakConnections = Math.max(peakConnections, sockets.size)
      probe(s, link)
    },
    health(): ServerHealth {
      const now = performance.now()
      if (cpuPercent === null) sampleProcess(now)
      const { rss, heapUsed: heap } = process.memoryUsage()
      const delays: number[] = []
      let timeouts = 0,
        discordConnections = 0,
        slow = 0
      for (const s of sockets.values()) {
        if (s.data.activity) discordConnections++
        const link = links.get(s)
        if (!link) continue
        if (!recent(link)) probe(s, link)
        const ms = current(link)
        if (ms !== null) {
          delays.push(ms)
          if (ms >= slowPingMs) slow++
        } else if (link.sampledAt !== null) timeouts++
      }
      watchingUntil = now + 20000
      delays.sort((a, b) => a - b)
      const percentile = (q: number) => delays[Math.ceil(delays.length * q) - 1] ?? null
      return {
        at: Date.now(),
        peakConnections,
        discordConnections,
        cpu: cpuPercent,
        loop: loopPercent,
        rss,
        heap,
        measured: delays.length,
        median: percentile(0.5),
        p95: percentile(0.95),
        slow,
        timeouts,
      }
    },
    seat(code: string, uid: string): PlayerLink | null {
      let best: { s: Socket; link: Link } | undefined
      let sessions = 0
      for (const id of io.sockets.adapter.rooms.get(code) ?? []) {
        const s = sockets.get(id)
        if (!s || s.data.uid !== uid) continue
        const link = links.get(s)
        if (!link) continue
        sessions++
        if (!best || (current(link) ?? Infinity) < (current(best.link) ?? Infinity)) best = { s, link }
      }
      if (!best) return null
      const { s, link } = best
      return {
        sessions,
        connectedAt: s.handshake.issued,
        discord: s.data.activity
          ? {
              username: s.data.activity.username,
              channelId: s.data.activity.channelId,
              channelName: s.data.channelName,
            }
          : undefined,
        platform: s.data.activity ? 'Discord' : 'Web',
        ms: current(link),
        sampledAt: link.sampledAt,
        samples: link.samples,
        ...describeLink(link.samples),
      }
    },
  }
}
