import { useEffect, useEffectEvent, useState } from 'react'
import { Megaphone, Wrench } from 'lucide-react'
import { roomsOpen, type Policy } from '../../shared/protocol.ts'

const minute = 60000
const clockTime = (at: number) =>
  new Date(at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
export function countdown(ms: number) {
  const s = Math.max(0, Math.ceil(ms / 1000))
  if (s >= 5400) return Math.round(s / 3600) + ' hours'
  if (s > 600) return Math.ceil(s / 60) + ' minutes'
  return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0')
}
// What the policy says right now. The server's clock decides, and the page only
// wakes up when something changes.
export function usePolicy(policy: Policy, skew: number) {
  const [, wake] = useState(0)
  const now = Date.now() + skew
  const { maintenance: m, until } = policy
  const changes = [until, m?.at, m?.end].filter((t): t is number => !!t && t > now)
  const next = Math.min(...changes)
  useEffect(() => {
    if (!Number.isFinite(next)) return
    const timer = setTimeout(() => wake((n) => n + 1), Math.min(next - Date.now() - skew + 50, 2 ** 31 - 1))
    return () => clearTimeout(timer)
  })
  return {
    rules: policy.rules,
    open: roomsOpen(policy, now),
    notice: !until || until > now ? policy.notice : '',
    maintenance: m && m.end > now ? m : undefined,
  }
}
export function Upkeep({
  at,
  end,
  skew,
  playing,
}: {
  at: number
  end: number
  skew: number
  playing?: boolean
}) {
  const [now, tick] = useState(() => Date.now() + skew)
  const left = at - now
  useEffect(() => {
    const timer = setInterval(() => tick(Date.now() + skew), left > 11 * minute ? 20000 : 1000)
    return () => clearInterval(timer)
  }, [left > 11 * minute, skew])
  return (
    <p className="upkeep" role="note">
      <Wrench aria-hidden="true" />
      <span>
        {left > 0 ? (
          <>
            Maintenance in <b>{countdown(left)}</b>.{' '}
            {playing ? 'Your match is saved.' : 'No new rooms after that. Matches are saved.'}
          </>
        ) : (
          <>
            Maintenance until about <b>{clockTime(end - skew)}</b>.{' '}
            {playing ? 'Your match is saved.' : 'New rooms are paused.'}
          </>
        )}
      </span>
    </p>
  )
}
export function Announcement({ text }: { text: string }) {
  return (
    <p className="upkeep announcement" role="note">
      <Megaphone aria-hidden="true" />
      <span dir="auto">{text}</span>
    </p>
  )
}
// During a match a short message is enough: when it is planned, five minutes before and one minute before.
export function useUpkeepWarnings(
  maintenance: { at: number; end: number } | undefined,
  skew: number,
  active: boolean,
  say: (text: string) => void,
) {
  const warn = useEffectEvent((left: number) =>
    say('Maintenance in ' + countdown(left) + '. Your match is saved.'),
  )
  const at = maintenance?.at
  useEffect(() => {
    if (!at || !active) return
    const left = at - Date.now() - skew
    if (left <= 0) return
    const timers = [left, 5 * minute, minute]
      .filter((ms, i) => ms <= left && (i > 0 || left < 60 * minute))
      .map((ms) => setTimeout(() => warn(ms), Math.max(400, left - ms)))
    return () => timers.forEach(clearTimeout)
  }, [at, skew, active])
}
