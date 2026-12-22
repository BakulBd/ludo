import { useState, type ReactNode } from 'react'
import { RefreshCw } from 'lucide-react'
import type { AdminRoom, Report, ReportPart, Watcher } from '../../shared/protocol.ts'
import type { Rules } from '../../shared/game.ts'

// Each section has its own address and asks the server only for what it shows.
export const sections = {
  overview: { title: 'Overview', parts: ['totals'] },
  live: { title: 'Live rooms', parts: ['rooms'] },
  players: { title: 'Players', parts: ['rooms'] },
  history: { title: 'History', parts: [] },
  chat: { title: 'Chat', parts: [] },
  leaderboard: { title: 'Leaderboard', parts: [] },
  settings: { title: 'Settings', parts: ['rooms', 'dice'] },
  system: { title: 'System', parts: ['totals'] },
} satisfies Record<string, { title: string; parts: ReportPart[] }>
export type Section = keyof typeof sections
export type Place = { section: Section; item: string; query: URLSearchParams }
export function placeOf({ pathname, search }: { pathname: string; search: string }): Place {
  const [, , name = '', item = ''] = pathname.split('/')
  const section = Object.hasOwn(sections, name) ? (name as Section) : 'overview'
  return { section, item: section === name ? item : '', query: new URLSearchParams(search) }
}
export function address(section: Section, item = '', query: Record<string, string> = {}) {
  const search = new URLSearchParams(Object.entries(query).filter(([, v]) => v)).toString()
  return (
    '/admin' + (section === 'overview' ? '' : '/' + section) + (item && '/' + item) + (search && '?' + search)
  )
}
export function open(url: string, replace = false) {
  history[replace ? 'replaceState' : 'pushState'](null, '', url)
  dispatchEvent(new PopStateEvent('popstate'))
}
// A real link, so it can be copied or opened in another tab.
export function To({
  href,
  children,
  ...props
}: { href: string; children: ReactNode } & Omit<React.AnchorHTMLAttributes<HTMLAnchorElement>, 'onClick'>) {
  return (
    <a
      {...props}
      href={href}
      onClick={(e) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
        e.preventDefault()
        open(href)
        scrollTo(0, 0)
      }}
    >
      {children}
    </a>
  )
}
// The arrow turns long enough to be seen, however fast the answer is.
export function Refresh({
  run,
  size = 16,
  children,
  ...props
}: { run?: () => unknown; size?: number } & Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, 'onClick'>) {
  const [turning, turn] = useState(false)
  return (
    <button
      {...props}
      aria-busy={turning}
      onClick={() => {
        turn(true)
        void Promise.allSettled([run?.(), new Promise((done) => setTimeout(done, 500))]).then(() =>
          turn(false),
        )
      }}
    >
      <RefreshCw size={size} className={turning ? 'turning' : undefined} />
      {children}
    </button>
  )
}
export type Desk = {
  data: Report
  interrupted: boolean
  place: Place
  waiting: string
  feedback?: { code: string; text: string }
  watching: string
  watch: (room: string) => void
  receiveRoom: (room: AdminRoom) => void
  api: (path: string, body?: object) => Promise<Response | undefined>
  update: () => Promise<void>
  tell: (text: string) => void
  manage: (
    r: AdminRoom,
    cmd: string,
    a?: number,
    b?: number,
    rules?: Rules,
    watcher?: Watcher,
  ) => Promise<void>
}
export const ruleList: [keyof Rules, string][] = [
  ['sprint', 'Sprint · 2 pieces'],
  ['quick', 'Quick opening'],
  ['pairs', 'Protect pairs'],
  ['blockade', 'Block passing over rival pairs'],
  ['one', 'Entry on 1 too'],
  ['ranked', 'Continue for ranks'],
  ['capture', 'Capture bonus'],
  ['finish', 'Finish bonus'],
  ['penalty', 'Third six penalty'],
]
export function save(name: string, content: string, type = 'text/csv;charset=utf-8') {
  const a = document.createElement('a')
  const href = URL.createObjectURL(new Blob([content], { type }))
  a.href = href
  a.download = 'orbit-' + new Date().toISOString().slice(0, 10) + '-' + name
  a.click()
  setTimeout(() => URL.revokeObjectURL(href), 1000)
}
export function when(time: number) {
  return new Date(time).toLocaleString('en-GB', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  })
}
export async function read<T>(path: string, signal?: AbortSignal): Promise<T> {
  const res = await fetch('/api/admin/' + path, { cache: 'no-store', signal })
  if (!res.ok) throw Error(String(res.status))
  return res.json()
}
