import { Leaderboard } from './standings.tsx'
import { shownPlace } from './home-labels.tsx'
import { divisionFor, placeLabel } from '../../shared/standings.ts'
import { ResultShare } from './result-share.tsx'
import { LobbyRules } from './lobby-rules.tsx'
import { InviteLink, writeClipboard, shareLink } from './invite.tsx'
import { webLanding } from './source.ts'
import { Playback } from './playback.ts'
import { activityOrigin, website } from '../../shared/discord.ts'
import type { Activity } from './discord.ts'
import { lazy as ReactLazy, useCallback, useEffect, useState, useRef, Suspense, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import {
  BookOpen,
  Eye,
  EyeOff,
  Sparkles,
  Star,
  Gamepad2,
  Grid3X3,
  Smartphone,
  Maximize,
  Minimize,
  House,
  CodeXml,
  MessageCircle,
  ChevronsLeft,
  ChevronsRight,
  Volume2,
  VolumeX,
  Settings,
  Plus,
  LogIn,
  X,
  Copy,
  Share2,
  Crown,
  Shuffle,
  Check,
  ArrowLeft,
  Globe2,
  Dices,
  UsersRound,
  Pencil,
  RefreshCw,
  SmilePlus,
  Layers,
  Trophy,
  ArrowRightLeft,
  Link2,
  Bot,
  WifiOff,
} from 'lucide-react'
import {
  defaults,
  goal,
  colors,
  marks,
  seats,
  legal,
  count,
  progress,
  moving,
  ally,
  type Rules,
} from '../../shared/game.ts'
import {
  normalize,
  alphabet,
  reactions,
  type ResumeMatch,
  type Request,
  type Reply,
  type View,
  type Policy,
  type Message,
} from '../../shared/protocol.ts'
import { tumbleMs, forcedMoveMs } from '../../shared/timing.ts'
import { pulse, stopPulse } from './haptics.ts'
import { buzz } from './soundtrack.ts'
import { socket, send, silence, sound, cue, voice, unlock, muteAudio, fetchMatches } from './net.ts'
import { choose } from '../../shared/ai.ts'
import { Fx } from './fx.tsx'
import { Board, Dice, available, boardCorner, moveOptions } from './board.tsx'
import { useFullscreen } from './fullscreen.ts'
import { LocalSetup } from './local-setup.tsx'
import { loadLocal, localKey, localCode, localStep, humans } from './local.ts'
import { Avatar } from './avatar.tsx'
import { Chat } from './chat.tsx'
import { skins, pips } from './skins.ts'
import { Showcase } from './cover.tsx'
import { Sky } from './sky.tsx'
import '@fontsource-variable/nunito'
import '@fontsource-variable/baloo-2'
import '@fontsource-variable/noto-sans-bengali'
import './style.css'
import './mobile.css'
import './finish.css'
import './spectators.css'

// Some embedded and privacy browsers block storage even on property access.
function readSetting(key: string) {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}
function remember(key: string, value: string | number) {
  try {
    localStorage.setItem(key, String(value))
  } catch {
    /* Keep preferences in React for this tab. */
  }
}
function storedSettings() {
  try {
    return JSON.parse(readSetting('settings') || '{}')
  } catch {
    return {}
  }
}
function context() {
  let guide = false
  try {
    const url = new URL(document.referrer)
    guide = url.origin === location.origin && url.pathname === '/guide'
  } catch {
    /* Direct open */
  }
  return {
    guide,
    lang: document.documentElement.lang === 'bn' ? 'bn' : 'en',
    device: matchMedia('(pointer:coarse)').matches ? 'mobile' : 'desktop',
    qa: navigator.webdriver,
  }
}
const baseTitle = document.title
const embedded = location.origin === activityOrigin
const landing = embedded || location.pathname === '/admin' ? undefined : webLanding()
let activity: Activity | undefined
const random = (a: string[]) => a[Math.floor(Math.random() * a.length)]
const guest =
  readSetting('nick') ||
  random(['Sunny', 'Cosmic', 'Misty', 'Swift', 'Lucky', 'Starry']) +
    ' ' +
    random(['Fox', 'Panda', 'Tiger', 'Cat', 'Bear'])
// Keep the generated name, so this device shows up under the same name every visit.
remember('nick', guest)
const initial =
  !embedded && location.pathname.startsWith('/r/')
    ? normalize(location.pathname.slice(3).replace(/%20/gi, ' '))
    : ''
const watchInvite = (s: string) => /[?&]watch=1(?:[&#]|$)/.test(s)
const watchingURL = !!initial && watchInvite(location.search)
const errors: Record<string, [string, string]> = {
  discordTimeout: [
    'Discord is taking a while. Reopen this Activity or retry.',
    'Discord সাড়া দিচ্ছে না। আবার চেষ্টা করুন।',
  ],
  discordConsent: [
    'Discord authorization was cancelled or unavailable. Try again with basic access.',
    'Discord অনুমোদন বাতিল হয়েছে অথবা পাওয়া যায়নি। সীমিত অনুমতি দিয়ে আবার চেষ্টা করুন।',
  ],
  discordAccess: [
    'Could not verify this Discord session. Reopen the Activity.',
    'Discord সংযোগ যাচাই হয়নি। Activity আবার খুলুন।',
  ],
  discordSetup: ['Discord access is not configured on this server.', 'এই সার্ভারে Discord সেটআপ সম্পূর্ণ হয়নি।'],
  muted: ['Chat and reactions are muted for this seat', 'এই আসনের চ্যাট ও ইমোজি বন্ধ আছে'],
  viewEnded: ['Viewing has ended', 'দেখা শেষ হয়েছে'],
  observer: ['Spectators can only watch', 'দর্শকেরা শুধু খেলা দেখতে পারেন'],
  audienceFull: ['The spectator area is full', 'দর্শকের সব জায়গা পূর্ণ'],
  private: ['Spectators are disabled in this room', 'এই রুমে দর্শক প্রবেশ বন্ধ'],
  playing: ['You have a seat here. Resume the match instead.', 'এখানে আপনার আসন আছে। খেলায় ফিরুন।'],
  locked: ['The lobby is locked', 'লবিতে নতুন করে যোগ দেওয়া বন্ধ'],
  maintenance: ['New rooms are temporarily paused', 'আপাতত নতুন রুম খোলা বন্ধ'],
  teamFull: ['This team is full. Choose the other team.', 'এই দলে জায়গা নেই। অন্য দল বাছুন।'],
  expired: ['Room not found or expired', 'রুম পাওয়া যায়নি বা মেয়াদ শেষ'],
  seat: ['Your seat is unavailable', 'আপনার আসনটি আর নেই'],
  invalid: ['Enter a valid six-character code', 'সঠিক ছয় অক্ষরের কোড দিন'],
  host: ['Only the host can do that', 'শুধু হোস্ট এটি করতে পারবেন'],
  full: ['Room is full', 'রুমে আর জায়গা নেই'],
  started: ['Match already started', 'খেলা শুরু হয়ে গেছে'],
  slow: ['Too many attempts. Try again shortly.', 'একটু পরে আবার চেষ্টা করুন'],
  stale: ['Table updated. Try again.', 'বোর্ড বদলেছে। আবার চেষ্টা করুন'],
  server: ['Connection interrupted. Try again.', 'সংযোগে সমস্যা। আবার চেষ্টা করুন'],
  turn: ['Wait for your turn', 'আপনার পালার জন্য অপেক্ষা করুন'],
  illegal: ['Choose a highlighted piece', 'চিহ্নিত গুটি বাছুন'],
  players: ['More players needed', 'আরও খেলোয়াড় দরকার'],
  name: ['Enter a nickname', 'একটি ডাকনাম দিন'],
  offline: ['Waiting for reconnection', 'আবার সংযোগের অপেক্ষায়'],
}
function Modal({ close, children, label }: { close: () => void; children: ReactNode; label?: string }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    // Mobile keyboards can shrink and pan only the visual viewport.
    const viewport = window.visualViewport
    if (!viewport) return
    function fit() {
      if (!viewport || viewport.scale !== 1) return
      dialog.style.setProperty('--visible-height', viewport.height + 'px')
      dialog.style.setProperty('--visible-top', viewport.offsetTop + 'px')
      dialog.classList.toggle('shallow', viewport.height < 440)
    }
    fit()
    viewport.addEventListener('resize', fit)
    viewport.addEventListener('scroll', fit)
    return () => {
      viewport.removeEventListener('resize', fit)
      viewport.removeEventListener('scroll', fit)
    }
  }, [])
  return (
    <dialog
      ref={ref}
      aria-label={label}
      onCancel={close}
      onClick={(e) => {
        if (e.target === ref.current) close()
      }}
    >
      <section>
        <button
          className="close icon"
          aria-label={label ? (document.documentElement.lang === 'bn' ? 'বন্ধ করুন' : 'Close') : '×'}
          title={document.documentElement.lang === 'bn' ? 'বন্ধ করুন' : 'Close'}
          onClick={close}
        >
          <X />
        </button>
        {children}
      </section>
    </dialog>
  )
}
const prefs = {
  bn: false,
  mute: false,
  top: false,
  reduce: matchMedia('(prefers-reduced-motion: reduce)').matches,
  auto: true,
  // Off means one tap moves a piece, as most mobile Ludo apps do.
  preview: false,
  vibrate: false,
  low: false,
  flat: !!(navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData,
}
type Pref = keyof typeof prefs
type BoardMode = 'angled' | 'top' | 'flat'
function App() {
  const [opt, setOpt] = useState<typeof prefs>(() => ({
    ...prefs,
    ...storedSettings(),
    ...(!embedded && location.pathname === '/bn' ? { bn: true } : {}),
  }))
  const l = (en: string, bn: string) => (opt.bn ? bn : en)
  useEffect(() => {
    muteAudio(opt.mute)
  }, [opt.mute])
  const saveOptions = (next: typeof prefs) => {
    setOpt(next)
    remember('settings', JSON.stringify(next))
  }
  const toggle = (key: Exclude<Pref, 'flat' | 'top'>) => {
    const next = { ...opt, [key]: !opt[key] }
    if (key === 'preview') select(undefined)
    if (key === 'vibrate') {
      if (next.vibrate) pulse([12, 60, 14])
      else stopPulse()
    }
    if (
      key === 'bn' &&
      !embedded &&
      !current.current &&
      (location.pathname === '/' || location.pathname === '/bn')
    ) {
      history.replaceState(history.state, '', next.bn ? '/bn' : '/')
    }
    saveOptions(next)
  }
  const [skin, skinSet] = useState(() => {
    const n = Number(readSetting('skin'))
    return skins[n] ? n : 0
  })
  const draft = useRef<{ value: string; action?: ReturnType<typeof crypto.randomUUID> }>({ value: '' })
  const unseen = useRef(new Set<number>())
  const [unread, mark] = useState(0),
    [fx, playFx] = useState<{ at: number; i: number; emoji: number }[]>([]),
    [peeks, setPeeks] = useState<{ at: number; i: number; text: string; id: number }[]>([]),
    [cooling, setCooling] = useState(false)
  function clearUnread() {
    unseen.current.clear()
    mark(0)
  }
  const pref = useRef(opt),
    opened = useRef('')
  const [side, setSide] = useState<number>()
  const [avatar, setAvatar] = useState(() => {
    const saved = Number(readSetting('avatar') ?? -1)
    return Number.isInteger(saved) && saved >= 0 && saved < 8 ? saved : Math.floor(Math.random() * 8)
  })
  const [nick, setNick] = useState<string>(guest),
    [code, setCode] = useState(initial),
    [joinError, setJoinError] = useState(''),
    [modal, setModal] = useState(''),
    [joining, setJoining] = useState(!!initial)
  pref.current = opt
  opened.current = modal
  const [resume, setResume] = useState<ResumeMatch[]>([]),
    [cookieIssue, setCookieIssue] = useState(false),
    [info, setInfo] = useState<{ mode: string; size: number; started: boolean }>()
  const [showOffline, setShowOffline] = useState(!navigator.onLine)
  const [policy, setPolicy] = useState<Policy>({ accepting: true, notice: '' })
  const [saved, setSaved] = useState(loadLocal)
  const [offlineReady, cacheReady] = useState(false)
  const [cached3D, setCached3D] = useState(false)
  useEffect(() => {
    if (embedded || !import.meta.env.PROD || !('serviceWorker' in navigator)) return
    let live = true
    const worker = navigator.serviceWorker
    const url = opt.flat ? '/sw.js?lite=1' : '/sw.js'
    // An installed shell can already control an offline tab even if an
    // update check cannot reach the server.
    void worker.register(url).catch(() => {})
    void worker.ready
      .then((registration) => {
        if (!live) return
        cacheReady(true)
        setCached3D(!!registration.active && !registration.active.scriptURL.includes('lite=1'))
      })
      .catch(() => {})
    return () => {
      live = false
    }
  }, [opt.flat])
  const [r, setRoom] = useState<View | undefined>(() =>
      !embedded && location.hash === '#play' && !initial ? saved : undefined,
    ),
    [online, setOnline] = useState(false),
    [busy, setBusy] = useState(false)
  // A spectator's viewpoint must never change their seat, turn or legal moves.
  const [angle, setAngle] = useState<{ game: string; seat: number }>()
  const [viewers, showViewers] = useState(0)
  const watching = !!r?.spectating
  const [heat, setHeat] = useState(0)
  useEffect(() => {
    if (!embedded) return
    const thermal = (e: Event) => {
      const level = (e as CustomEvent<number>).detail
      if ([0, 1, 2, 3].includes(level)) setHeat(level)
    }
    addEventListener('orbit-thermal', thermal)
    return () => removeEventListener('orbit-thermal', thermal)
  }, [])
  const [activityStatus, setActivityStatus] = useState(embedded ? 'loading' : '')
  const activityPaused = useRef(false)
  const activityJoin = useRef<(code?: string, newTable?: boolean) => void>(() => {})
  useEffect(() => {
    if (embedded) activity?.publish(online ? r : undefined)
  }, [online, r])
  useEffect(() => {
    if (online) {
      setShowOffline(false)
      return
    }
    const timeoutId = setTimeout(() => setShowOffline(true), 1200)
    return () => clearTimeout(timeoutId)
  }, [online])
  const [notice, setNotice] = useState(''),
    [manual, setManual] = useState(''),
    [tray, setTray] = useState(false)
  const [swap, setSwap] = useState<number>(),
    [sel, select] = useState<number>(),
    [tick, setTick] = useState(Date.now()),
    [awake, setAwake] = useState(0)
  const current = useRef<View | undefined>(r),
    offset = useRef(0),
    serverOffset = useRef(0),
    lock = useRef(false),
    timeout = useRef(0),
    bubbles = useRef(new Map<number, number>()),
    peekTimers = useRef(new Map<number, number>()),
    sentReactions = useRef<number[]>([])
  function resetReactions() {
    for (const timer of [...bubbles.current.values(), ...peekTimers.current.values()]) clearTimeout(timer)
    bubbles.current.clear()
    peekTimers.current.clear()
    playFx([])
    setPeeks([])
  }
  // A chat message also shows for a moment at the sender's corner of the board, as a speech bubble.
  function peek(i: number, text: string, id: number) {
    const g = current.current?.game
    if (!g || g.phase === 'finished' || !g.order.includes(i)) return
    clearTimeout(peekTimers.current.get(i))
    const at = Date.now()
    setPeeks((old) => [...old.filter((b) => b.i !== i), { i, at, text, id }])
    peekTimers.current.set(
      i,
      window.setTimeout(() => {
        peekTimers.current.delete(i)
        setPeeks((old) => old.filter((b) => b.i !== i))
      }, 3600),
    )
  }
  // The server takes 3 reactions in 4 seconds. Pausing the tray here avoids an error toast.
  function sendReaction(emoji: number) {
    const now = Date.now()
    const recent = sentReactions.current.filter((t) => now - t < 4000)
    if (recent.length >= 3) return
    if (pref.current.vibrate) pulse([9], true)
    recent.push(now)
    sentReactions.current = recent
    setTray(false)
    if (recent.length >= 3) {
      setCooling(true)
      window.setTimeout(() => setCooling(false), 4000 - (now - recent[0]) + 50)
    }
    void act('react', { emoji })
  }
  function react(i: number, emoji: number, delay = 0) {
    const id = current.current?.game?.id
    if (!id || document.hidden) return
    clearTimeout(bubbles.current.get(i))
    bubbles.current.set(
      i,
      window.setTimeout(() => {
        if (current.current?.game?.id !== id || document.hidden || opened.current) {
          playFx((old) => old.filter((b) => b.i !== i))
          return
        }
        const at = Date.now()
        playFx((old) => [...old.filter((b) => b.i !== i), { i, emoji, at }])
        if (!pref.current.mute) voice(emoji, i)
        bubbles.current.set(
          i,
          window.setTimeout(() => {
            bubbles.current.delete(i)
            playFx((old) => old.filter((b) => b.i !== i))
          }, 1480),
        )
      }, delay),
    )
  }
  useEffect(() => {
    if (!tray) return
    const dismiss = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setTray(false)
    }
    window.addEventListener('keydown', dismiss)
    return () => window.removeEventListener('keydown', dismiss)
  }, [tray])
  const cn = normalize(code),
    valid = cn.length === 6 && [...cn].every((c) => alphabet.includes(c))
  // A rejected direct viewing link must still be read-only when the host
  // reopens the room and the visitor retries from the join form.
  const watchOnly =
    joining && (watchInvite(code) || (!!initial && cn === initial && watchInvite(location.search)))
  const local = r?.code === localCode
  const full = useFullscreen(!!r?.game)
  const g = r?.game,
    me = r?.me ?? 3,
    host = r?.players[me]?.host,
    team = r?.mode === 'teams',
    last = g?.last
  const [playback] = useState(
    () =>
      new Playback(presentRoom, (draw) => {
        const id = requestAnimationFrame(draw)
        return () => cancelAnimationFrame(id)
      }),
  )
  useEffect(() => () => playback.reset(), [playback])
  useEffect(() => {
    if (!new URLSearchParams(location.search).has('diagnostics')) return
    const spans: number[] = []
    let frame = 0,
      last = 0
    function sample(now: number) {
      const g = current.current?.game
      if (!document.hidden && g && g.ready > Date.now() + offset.current) {
        if (last) {
          spans.push(now - last)
          if (spans.length > 2048) spans.shift()
        }
        last = now
      } else last = 0
      frame = requestAnimationFrame(sample)
    }
    frame = requestAnimationFrame(sample)
    const host = window as Window & { orbitDiagnostics?: () => unknown }
    host.orbitDiagnostics = () => ({
      ...playback.stats.summary(),
      activeFrames: spans.length,
      frameP95: spans.toSorted((a, b) => a - b)[Math.ceil(0.95 * spans.length) - 1] ?? 0,
    })
    return () => {
      cancelAnimationFrame(frame)
      delete host.orbitDiagnostics
    }
  }, [playback])
  const now = tick + offset.current,
    ready = !!g && now >= g.ready,
    done = g?.phase === 'finished' && ready
  const [reviewId, setReviewId] = useState('')
  const reviewing = done && reviewId === g?.id
  const resultsButton = useRef<HTMLButtonElement>(null)
  // On a shared device: who holds it, and whether a computer seat is about to act.
  const people = local && r ? humans(r) : [],
    solo = people.length === 1,
    botTurn = local && !!g && g.phase !== 'finished' && r?.players[g.turn]?.bot !== undefined,
    you = local ? (solo ? people[0] : -1) : me,
    seat = local ? (solo ? people[0] : botTurn ? -1 : me) : me,
    mine = g?.turn === me && !botTurn
  const choices = g && mine && !r?.paused ? legal(g) : [],
    chosen = sel !== undefined && choices.includes(sel)
  const optionsByPosition = moveOptions(g, choices, sel)
  const forced = optionsByPosition.size === 1
  const name = (i: number) => r?.players[i]?.name || '',
    color = (i: number) => l(colors[i], ['লাল', 'হলুদ', 'সবুজ', 'নীল'][i])
  const mode = (t: boolean) => (t ? l('Teams · 2v2', 'দল · ২ বনাম ২') : l('Classic', 'ক্লাসিক'))
  const toast = (msg: string, duration = 3200) => {
    setNotice(msg)
    clearTimeout(timeout.current)
    timeout.current = window.setTimeout(() => setNotice(''), duration)
  }
  const [lost3D, setLost3D] = useState(false)
  const fallback = useCallback(() => setLost3D(true), [])
  const offlineLite = !navigator.onLine && !cached3D && (opt.flat || lost3D)
  const canRender3D = !offlineLite && (!(g || modal === 'options') || available())
  const flat = opt.flat || lost3D || !canRender3D
  const boardMode: BoardMode = flat ? 'flat' : opt.top ? 'top' : 'angled'
  const views: Record<BoardMode, string> = {
    angled: l('Angled 3D', 'তির্যক ৩ডি'),
    top: l('Top view', 'ওপর থেকে'),
    flat: l('2D board', '২ডি বোর্ড'),
  }
  const nextView = boardMode === 'angled' ? 'top' : boardMode === 'top' ? 'flat' : 'angled'
  function chooseView(mode: BoardMode) {
    if (!canRender3D && mode !== 'flat') return
    setLost3D(false)
    saveOptions({ ...opt, top: mode === 'top', flat: mode === 'flat' })
    if (!modal) toast(views[mode], 1350)
  }
  // Keep one return point even when the player opened an invitation link.
  const address = (v: View) => '/r/' + v.code + (v.spectating ? '?watch=1' : '')
  function roomAddress(path: string) {
    if (embedded) return
    if (history.state?.orbitRoom) {
      if (location.pathname + location.search + location.hash !== path)
        history.replaceState({ orbitRoom: true }, '', path)
      return
    }
    history.replaceState(null, '', '/')
    history.pushState({ orbitRoom: true }, '', path)
  }
  useEffect(() => {
    if (!r || embedded) return
    const path = local ? '/#play' : address(r)
    roomAddress(path)
    const back = () => {
      if (!current.current || history.state?.orbitRoom) return
      history.pushState({ orbitRoom: true }, '', path)
      if (opened.current || manual) {
        setModal('')
        setManual('')
      } else if (tray) setTray(false)
      else if (reviewing) setReviewId('')
      else if (done && local) home()
      else setModal(local ? 'pause' : 'leave')
    }
    window.addEventListener('popstate', back)
    return () => window.removeEventListener('popstate', back)
  }, [r?.code, tray, manual, done, reviewing])
  function useLocalGame(state: View, persist = true) {
    if (state.game?.id !== current.current?.game?.id) resetReactions()
    if (persist) {
      try {
        localStorage.setItem(localKey, JSON.stringify(state))
      } catch {
        toast(l('Storage unavailable. Keep this tab open.', 'সেভ করা যায়নি। এই ট্যাব খোলা রাখুন।'))
      }
    }
    setSaved(state)
    current.current = state
    playback.reset()
    serverOffset.current = offset.current = 0
    setRoom(state)
    setTick(Date.now())
    setTray(false)
    setModal('')
    select(undefined)
    roomAddress('/#play')
  }
  function home() {
    const lastRoom = current.current
    if (embedded) activity?.rememberSeat()
    playback.reset()
    stopPulse()
    silence()
    clearUnread()
    draft.current = { value: '' }
    resetReactions()
    current.current = undefined
    setRoom(undefined)
    setModal('')
    setJoining(false)
    setNotice('')
    setManual('')
    setCode('')
    setSwap(undefined)
    setInfo(undefined)
    setTray(false)
    if (embedded) {
      activityPaused.current = true
      if (
        lastRoom?.game &&
        lastRoom.game.phase !== 'finished' &&
        !lastRoom.activityRoom &&
        !lastRoom.spectating
      )
        setCode(lastRoom.code)
      setActivityStatus('away')
      return
    }
    const returnToHome = history.state?.orbitRoom
    history.replaceState(null, '', '/')
    if (returnToHome) history.back()
    window.dispatchEvent(new Event('orbit-home'))
  }
  function receive({ state, time }: Reply, sync = false) {
    if (!state || (current.current?.code === state.code && current.current.v > state.v)) return
    if (sync) showViewers(state.viewers ?? 0)
    playback.receive(state, time, sync, document.hidden)
  }
  function presentRoom(state: View, motionClock: number, serverClock: number) {
    const old = current.current
    if (old?.code === state.code && old.v > state.v) return
    if (['shareResult', 'league'].includes(opened.current) && state.game?.id !== old?.game?.id) setModal('')
    if (state.game && !old?.game && ['profile', 'roomCode', 'roomRules', 'resume'].includes(opened.current))
      setModal('')
    if (old && old.code !== state.code) {
      clearUnread()
      draft.current = { value: '' }
      setSwap(undefined)
      setTray(false)
      setNotice('')
      setCode('')
      setModal('')
      resetReactions()
    }
    if (!state.spectating && state.game && old?.game?.id === state.game.id && old.me !== state.me) {
      toast(
        pref.current.bn
          ? 'আপনার নতুন রং ' + ['লাল', 'হলুদ', 'সবুজ', 'নীল'][state.me]
          : 'You are now ' + colors[state.me],
      )
    }
    if (old?.game?.id !== state.game?.id || old?.me !== state.me) {
      resetReactions()
      select(undefined)
    }
    offset.current = motionClock
    serverOffset.current = serverClock
    current.current = state
    if (embedded) {
      if (old?.code !== state.code || old?.spectating !== state.spectating)
        activity?.rememberSeat(state.activitySeat, !!state.spectating)
      setActivityStatus('')
    }
    setRoom(state)
    setTick(Date.now())
    if (old?.game?.last?.at !== state.game?.last?.at || old?.game?.id !== state.game?.id) select(undefined)
    if (old?.code !== state.code) showViewers(state.viewers ?? 0)
    roomAddress(address(state))
  }
  async function act(cmd: Request['cmd'], args: Partial<Request> = {}) {
    if (cmd === 'react' && r && !local) {
      if (!socket.connected) return toast('server')
      const res = await send({ cmd, code: r.code, ...args })
      if (res.error && current.current?.code === r.code) toast(res.error)
      return
    }
    if (lock.current || (playback.pending && (cmd === 'roll' || cmd === 'move'))) return
    if (local && r) {
      if (current.current !== r) return
      if (cmd === 'leave') {
        home()
        return
      }
      if (cmd === 'react' && args.emoji !== undefined) {
        react(solo ? people[0] : people.includes(displayed) ? displayed : people[0], args.emoji)
      }
      if (cmd === 'roll' || cmd === 'move' || cmd === 'rematch') {
        const disk = loadLocal()
        if (disk && (disk.game?.id !== g?.id || disk.v > r.v)) {
          useLocalGame(disk, false)
          toast('stale')
          return
        }
        try {
          useLocalGame(localStep(r, cmd, args.token, args.auto))
        } catch {
          toast('turn')
        }
      }
      return
    }
    lock.current = true
    setBusy(true)
    const res = await send({ cmd, code: r?.code, v: r?.v, id: g?.id, ...args })
    lock.current = false
    setBusy(false)
    if (current.current?.code !== r?.code) return
    if (cmd === 'spectate') {
      if (res.error) {
        if (embedded && r) setJoinError(res.error)
        else if (embedded) setActivityStatus(res.error)
        else toast(res.error)
      } else if (res.state) {
        activityPaused.current = false
        setModal('')
        setJoining(false)
        setJoinError('')
        setNotice('')
        receive(res, true)
      }
      return
    }
    if (cmd === 'unwatch') {
      if (res.error) socket.disconnect()
      home()
      return
    }
    if (cmd === 'activity' && args.resumeId) {
      setModal('')
      if (res.error) {
        if (res.error === 'expired' || res.error === 'seat')
          setResume((list) => list.filter((m) => m.resumeId !== args.resumeId))
        if (!r) setActivityStatus(res.error)
        else toast(res.error)
        return
      }
      activityPaused.current = false
      setCode('')
      setJoinError('')
    }
    if (cmd === 'activity' && res.error) {
      setJoinError(res.error)
      return
    }
    if (res.state) receive(res, cmd === 'sync' || cmd === 'activity')
    if (res.error) {
      if (cmd === 'sync' && (res.error === 'expired' || res.error === 'seat')) {
        setModal('')
        setResume((list) => list.filter((m) => m.code !== args.code))
        window.dispatchEvent(new Event('orbit-home'))
      }
      toast(res.error)
      return
    }
    if (cmd === 'leave') home()
    if (['create', 'join', 'sync', 'profile'].includes(cmd)) {
      setJoining(false)
      setModal('')
      const profile = res.state?.players[res.state.me]
      if (profile) {
        setNick(profile.name)
        setAvatar(profile.avatar)
        remember('nick', profile.name)
        remember('avatar', profile.avatar)
      }
    }
    if (cmd === 'swap') setSwap(undefined)
  }
  useEffect(() => {
    type Entry = { code?: string; createId?: ReturnType<typeof crypto.randomUUID> }
    let booting = false,
      blocked = false,
      renewing = false,
      pending = '',
      openWatch = watchingURL,
      retry = 0,
      retrySync = 0,
      renewActivity = false,
      renewed = false,
      nextRoom: Entry | undefined,
      joiningActivity = false
    async function enterActivity(entry: Entry) {
      if (joiningActivity || !socket.connected) return
      const { code, createId } = entry
      const connection = socket.id
      nextRoom = entry
      joiningActivity = true
      activityPaused.current = false
      if (!current.current) setActivityStatus('loading')
      const response = await send(
        createId
          ? { cmd: 'activity', newTable: true }
          : { cmd: 'activity', code, activitySeat: code ? undefined : activity?.seat() },
        createId,
      )
      // A reconnect retries the same creation receipt. Ignore a late reply
      // from the previous socket instead of overwriting the recovered table.
      if (!socket.connected || socket.id !== connection) return
      nextRoom = undefined
      joiningActivity = false
      if (activityPaused.current) return
      if (response.state && !response.error) {
        receive(response, true)
        setManual('')
        setCode('')
      } else {
        if (current.current) home()
        activityPaused.current = true
        setActivityStatus(response.error || 'server')
      }
      setOnline(true)
    }
    activityJoin.current = (code, newTable) => {
      if (joiningActivity || lock.current) return
      const entry = { code, createId: newTable ? crypto.randomUUID() : undefined }
      if (newTable) activity?.rememberSeat()
      renewed = false
      blocked = false
      if (!socket.connected) {
        nextRoom = entry
        activityPaused.current = false
        setActivityStatus('loading')
        void init()
      } else void enterActivity(entry)
    }
    function recover() {
      if (current.current?.code === localCode) return
      if (renewing) {
        blocked = true
        setCookieIssue(true)
        setResume([])
        if (current.current) home()
        return
      }
      renewing = true
      void init()
    }
    async function init() {
      if (embedded && !navigator.onLine && !current.current) setActivityStatus('server')
      if (blocked || booting || !navigator.onLine || current.current?.code === localCode) return
      if (socket.connected && current.current) return
      booting = true
      clearTimeout(retry)
      const bootstrap = !socket.connected
      try {
        if (embedded) {
          if (!bootstrap) return
          activity ??= new (await import('./discord.ts')).Activity()
          const ticket = await activity.access(renewActivity)
          renewActivity = false
          socket.auth = { ticket, context: context() }
          socket.connect()
          return
        }
        socket.auth = { landing, context: context() }
        const matches = await fetchMatches(bootstrap)
        setResume(matches)
        if (
          !current.current &&
          location.pathname.startsWith('/r/') &&
          matches.some((m) => m.code === initial)
        ) {
          pending = initial
        }
        if (!socket.connected) socket.connect()
        else if (pending && !current.current) void sync()
      } catch (error) {
        if (embedded) {
          blocked = true
          const reason = error instanceof Error ? error.message : ''
          // After a server restart Discord Web can reject a second AUTHORIZE
          // on an already authenticated SDK. Refresh this iframe once. A fresh
          // frame has neither an active seat nor a renewal in progress, so an
          // initial refusal still waits for an explicit retry.
          if (
            renewActivity &&
            current.current &&
            !activityPaused.current &&
            (current.current.activityRoom || activity?.seat()) &&
            (reason === 'discordConsent' || reason === 'discordTimeout')
          ) {
            setActivityStatus('loading')
            window.location.reload()
            return
          }
          setActivityStatus(Object.hasOwn(errors, reason) ? reason : 'discordAccess')
          return
        }
        if (error instanceof Error && error.message === 'session') {
          socket.disconnect()
          setResume([])
          retry = window.setTimeout(recover, 0)
        } else retry = window.setTimeout(init, 8000)
      } finally {
        booting = false
      }
    }
    const sync = async (connected = false) => {
      if (!socket.connected) return
      clearTimeout(retrySync)
      const c = current.current?.code
      if (
        current.current?.spectating ||
        (!c && embedded && activity?.watching() && !activityPaused.current)
      ) {
        const res = await send({ cmd: 'spectate', code: c, activitySeat: c ? undefined : activity?.seat() })
        if (!socket.connected || current.current?.code !== c) return
        if (res.state) receive(res, true)
        else if (res.error === 'server' || res.error === 'slow') {
          setOnline(false)
          retrySync = window.setTimeout(sync, 5000)
          return
        } else {
          activity?.rememberSeat()
          if (current.current) home()
          if (embedded) setActivityStatus(res.error || 'expired')
          else toast(res.error || 'expired')
        }
        setOnline(true)
        return
      }
      if (embedded && (connected || !c)) {
        if (!activityPaused.current) await enterActivity(nextRoom ?? { code: c })
        else setOnline(true)
        return
      }
      if (!c && !pending && openWatch && watchInvite(location.search)) {
        openWatch = false
        await act('spectate', { code: initial })
      } else if (!c && pending && location.pathname.startsWith('/r/')) {
        const code = pending
        pending = ''
        await act('sync', { code })
      } else if (c && c !== localCode) {
        const res = await send({ cmd: 'sync', code: c })
        if (!socket.connected) return
        if (current.current?.code === c) {
          if (res.state) receive(res, true)
          else if (res.error === 'seat' || res.error === 'expired') {
            home()
            toast(res.error)
          } else {
            setOnline(false)
            retrySync = window.setTimeout(sync, 5000)
            return
          }
        }
      }
      setOnline(socket.connected)
    }
    socket
      .on('latencyProbe', (ack: () => void) => {
        if (typeof ack === 'function') ack()
      })
      .on('policy', setPolicy)
      .on('connect', () => {
        renewing = false
        setCookieIssue(false)
        renewed = false
        void sync(true)
      })
      .on('discord-expired', () => {
        if (embedded) renewActivity = true
      })
      .on('connect_error', (e) => {
        if (embedded && e.message === 'discord') {
          if (renewed) {
            blocked = true
            setActivityStatus('discordAccess')
            return
          }
          renewed = true
          renewActivity = true
          void init()
          return
        }
        if (embedded && !current.current && !activityPaused.current) setActivityStatus('server')
        if (e.message === 'session') recover()
      })
      .on('disconnect', (reason) => {
        joiningActivity = false
        playback.reset()
        setOnline(false)
        if (reason === 'io server disconnect') {
          if (embedded) {
            if (renewActivity && !activityPaused.current) void init()
            else if (!activityPaused.current) {
              blocked = true
              renewActivity = true
              if (current.current) home()
              setActivityStatus('discordAccess')
            }
          } else recover()
        }
      })
      .on('state', (res) => {
        if (current.current?.code === res.state.code) receive(res)
      })
      .on('audience', ({ code, count }) => {
        if (current.current?.code === code) showViewers(count)
      })
      .on('gone', (c) => {
        if (c === current.current?.code) {
          const watching = current.current?.spectating
          home()
          if (watching) {
            if (embedded) setActivityStatus('viewEnded')
            else toast(pref.current.bn ? 'দেখা শেষ হয়েছে' : 'Viewing ended')
          }
        }
      })
      .on('message', (e: { code: string; message: Message }) => {
        if (e.code !== current.current?.code || e.message.mine || opened.current === 'chat') return
        unseen.current.add(e.message.id)
        mark(unseen.current.size)
        if (document.hidden) return
        if (!pref.current.mute) cue('chat')
        if (pref.current.vibrate) pulse([10], true)
        if (e.message.seat !== undefined && !opened.current)
          peek(e.message.seat, e.message.body, e.message.id)
      })
      .on('clearChat', (code) => {
        if (code === current.current?.code) {
          clearUnread()
          setPeeks([])
        }
      })
      .on('removeChat', ({ code, id }) => {
        if (code !== current.current?.code) return
        if (unseen.current.delete(id)) mark(unseen.current.size)
        setPeeks((all) => all.filter((p) => p.id !== id))
      })
      .on('reaction', ({ code, i, emoji, at }) => {
        if (current.current?.code !== code || document.hidden) return
        react(i, emoji, Math.min(200, Math.max(0, at - Date.now() - serverOffset.current)))
      })
    const restore = () => {
      const next = loadLocal()
      setSaved(next)
      if (
        current.current?.code === localCode &&
        next &&
        (next.game?.id !== current.current.game?.id || next.v > current.current.v)
      )
        useLocalGame(next, false)
    }
    window.addEventListener('storage', (e) => {
      if (e.key === localKey) restore()
    })
    const wake = () => {
      if (document.hidden) playback.reset()
      else {
        if (!embedded) restore()
        setTick(Date.now())
        setAwake(Date.now())
        unlock()
        if (!current.current || !socket.connected) void init()
        else void sync()
      }
    }
    document.addEventListener('visibilitychange', wake)
    window.addEventListener('pageshow', wake)
    window.addEventListener('pointerdown', unlock)
    window.addEventListener('touchend', unlock)
    window.addEventListener('keydown', unlock)
    window.addEventListener('orbit-retry', () => {
      blocked = false
      renewing = false
      setCookieIssue(false)
      void init()
    })
    window.addEventListener('online', init)
    if (embedded)
      window.addEventListener('orbit-activity-join', () => {
        if (!current.current) activityJoin.current()
      })
    window.addEventListener('orbit-home', init)
    void init()
  }, [])
  useEffect(() => {
    if (!embedded) return
    setResume([])
    if (!online || g || watching || activityStatus === 'loading') return
    let live = true
    const refresh = async () => {
      if (!socket.connected || document.hidden) return
      const id = socket.id
      try {
        const list: ResumeMatch[] = await socket.timeout(4500).emitWithAck('activityMatches')
        if (live && socket.id === id && Array.isArray(list)) setResume(list)
      } catch {
        // Native return, new game and manual room codes work independently.
      }
    }
    void refresh()
    const timer = setInterval(refresh, 30000)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      live = false
      clearInterval(timer)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [online, !!g, watching, r?.code, activityStatus])
  useEffect(() => {
    if (r || embedded) return
    const expires = Math.min(...resume.map((m) => m.expires || Infinity))
    if (Number.isFinite(expires)) {
      const id = setTimeout(
        () => {
          setResume((matches) => matches.filter((m) => !m.expires || m.expires > Date.now()))
          window.dispatchEvent(new Event('orbit-home'))
        },
        Math.max(1, expires - Date.now() + 50),
      )
      return () => clearTimeout(id)
    }
  }, [resume, r])
  useEffect(() => {
    document.documentElement.lang = opt.bn ? 'bn' : 'en'
  }, [opt.bn])
  useEffect(() => {
    setInfo(undefined)
    if (!joining || !valid || r) return
    const controller = new AbortController()
    fetch('/api/room/' + cn, { signal: controller.signal })
      .then(async (res) => {
        if (res.ok) setInfo(await res.json())
        else toast(res.status === 429 ? 'slow' : 'expired')
      })
      .catch(() => {})
    return () => controller.abort()
  }, [cn, joining, valid, !!r])
  useEffect(() => {
    if (!g || done) return
    const delay = g.ready - offset.current - Date.now()
    const finish = window.setTimeout(() => setTick(Date.now()), Math.max(0, delay + 10))
    const reveal = window.setTimeout(
      () => setTick(Date.now()),
      Math.max(0, (g.last?.at || 0) + tumbleMs - offset.current - Date.now()),
    )
    const id = local
      ? undefined
      : window.setInterval(() => {
          if (!document.hidden) setTick(Date.now())
        }, 500)
    return () => {
      clearInterval(id)
      clearTimeout(finish)
      clearTimeout(reveal)
    }
  }, [g, local, done])
  useEffect(() => {
    if (!g || !last || document.hidden) return
    const elapsed = Math.max(0, Date.now() + offset.current - last.at)
    const win = g.phase === 'finished'
    // A late packet joins the sound where the board animation is. Notes that already passed are skipped,
    // and an old snapshot after a reconnect plays nothing.
    if (!opt.mute) sound(last, win, elapsed)
    if (!opt.vibrate || !navigator.vibrate) return
    // Feel your own actions and hits on your own pieces. Ignore routine opponent moves.
    const own = local ? r?.players[last.by]?.bot === undefined : last.by === me
    if (!own && !last.victims?.some(([seat]) => seat === you)) return
    const [at, pattern] = buzz(last, win)
    if (elapsed > at + 60) return
    const id = window.setTimeout(
      () => {
        if (pref.current.vibrate && !document.hidden && Date.now() + offset.current - last.at <= at + 100)
          pulse(pattern)
      },
      Math.max(0, at - elapsed),
    )
    return () => clearTimeout(id)
  }, [last?.at, g?.id])
  useEffect(() => {
    if (
      !g ||
      !ready ||
      (!local && !online) ||
      !!modal ||
      busy ||
      !opt.auto ||
      !choices.length ||
      document.hidden ||
      sel !== undefined
    )
      return
    if (forced) {
      const id = setTimeout(() => {
        if (!document.hidden) void act('move', { token: choices[0], auto: true })
      }, forcedMoveMs)
      return () => clearTimeout(id)
    }
  }, [g?.ready, ready, online, busy, opt.auto, sel, r?.v, modal, awake])
  // Computer seats in a game on this device. They pause with the game and while the tab is hidden.
  useEffect(() => {
    if (!botTurn || !g || !r || modal || document.hidden) return
    const level = r.players[g.turn]!.bot!
    const think = g.phase === 'roll' ? 710 : 510 + Math.random() * 210
    const id = window.setTimeout(
      () => {
        if (document.hidden) return
        if (g.phase === 'roll') void act('roll')
        else void act('move', { token: choose(g, level) })
      },
      Math.max(0, g.ready - Date.now()) + think,
    )
    return () => clearTimeout(id)
  }, [botTurn, g, modal, awake])
  // A ping when control comes back to this screen. Not for pass-and-play, where the banner names the next person.
  useEffect(() => {
    if (!g || g.phase !== 'roll' || !mine || (local && !solo)) return
    const id = window.setTimeout(
      () => {
        if (document.hidden) return
        if (!pref.current.mute) cue('turn')
        if (pref.current.vibrate) pulse([19, 58, 19])
      },
      Math.max(0, g.ready - offset.current - Date.now()),
    )
    return () => clearTimeout(id)
  }, [g?.id, g?.turn, mine])
  // Show the turn in the tab title while this page is in the background.
  useEffect(() => {
    if (!g || g.phase === 'finished' || !mine || local) return
    const flag = () => {
      document.title = document.hidden ? '🎲 ' + l('Your turn', 'আপনার পালা') + ' · ' + baseTitle : baseTitle
    }
    flag()
    document.addEventListener('visibilitychange', flag)
    return () => {
      document.removeEventListener('visibilitychange', flag)
      document.title = baseTitle
    }
  }, [mine, local, g?.phase, opt.bn])
  const codeCopied = l('Room code copied', 'রুম কোড কপি হয়েছে')
  const linkCopied = l('Link copied', 'লিংক কপি হয়েছে')
  function noteInvite() {
    if (r && !g && !watching && socket.connected) socket.emit('invitation', r.code)
  }
  const copy = async (text: string) => {
    if (r && (text === r.code || text === invite)) noteInvite()
    if (await writeClipboard(text)) toast(text === r?.code ? codeCopied : linkCopied)
    else {
      setNotice('')
      setManual(text)
    }
  }
  const invite = (activity?.website || location.origin) + '/r/' + r?.code
  const viewerLink = invite + '?watch=1'
  const external = embedded ? async (url: string) => !!(await activity?.open(url)) : undefined
  const share = async () => {
    noteInvite()
    const url = watching ? viewerLink : invite
    if (!(await shareLink(url))) setModal(watching ? 'audience' : 'links')
  }
  function icon(label: string, child: ReactNode, click: () => void) {
    return (
      <button type="button" className="icon" title={label} aria-label={label} onClick={click}>
        {child}
      </button>
    )
  }
  const lang = (
    <button className="language" aria-label={l('বাংলা', 'EN')} onClick={() => toggle('bn')}>
      <Globe2 />
      {l('বাংলা', 'EN')}
    </button>
  )
  const leagueTitle = l('Leaderboard', 'লিডারবোর্ড')
  const leagueButton = (
    <button
      type="button"
      className={'leagueLink' + (r ? ' icon' : '')}
      title={leagueTitle}
      aria-label={leagueTitle}
      onClick={() => setModal('league')}
    >
      <Trophy />
      <span>{leagueTitle}</span>
    </button>
  )
  const settings = icon(l('Settings', 'সেটিংস'), <Settings />, () => setModal('options'))
  const mute = icon(
    opt.mute ? l('Unmute', 'শব্দ চালু') : l('Mute', 'শব্দ বন্ধ'),
    opt.mute ? <VolumeX /> : <Volume2 />,
    () => toggle('mute'),
  )
  const chat = !watching && (
    <div className={'chatBtn ' + (unread ? 'unread' : '')}>
      {icon(l('Room chat', 'রুমের চ্যাট'), <MessageCircle />, () => {
        clearUnread()
        setModal('chat')
      })}
      {unread > 0 && (
        <span
          className="unreadCount"
          role="status"
          aria-label={unread + l(' unread messages', 'টি নতুন বার্তা')}
        >
          {unread > 99 ? '99+' : unread}
        </span>
      )}
    </div>
  )
  const leave = (
    <button
      type="button"
      aria-label={l('Home', 'হোম')}
      title={l('Back to home', 'হোমে ফিরুন')}
      className="icon goHome"
      onClick={() => {
        setTray(false)
        if ((local || watching) && done) {
          if (watching) void act('unwatch')
          else home()
        } else setModal(local ? 'pause' : 'leave')
      }}
    >
      <House size={21} />
      <span>{l('Home', 'হোম')}</span>
    </button>
  )
  const skill = (k: number) => [l('Easy', 'সহজ'), l('Normal', 'মাঝারি'), l('Hard', 'কঠিন')][k]
  const ruleText = (u: Rules) =>
    [
      ...(u.sprint ? [l('Sprint · 2 pieces', 'দ্রুত ম্যাচ · ২ গুটি')] : []),
      ...(u.quick ? [l('A 6 in your first 3 rolls', 'প্রথম ৩ দানে অন্তত একবার ৬')] : []),
      l('Enter on ', 'গুটি বের হবে ') + (u.one ? l('1 or 6', '১ বা ৬ পেলে') : l('6', '৬ পেলে')),
      l('Exact finish', 'ঠিক দানে ঘরে ঢুকুন'),
      l('Safe stars', 'তারায় নিরাপদ'),
      u.pairs
        ? l('Land on pairs · Use two to capture a pair', 'জোড়ার ঘরে ওঠা যায়। জোড়া কাটতে দুই গুটি লাগে')
        : l('Capture entire enemy stacks', 'একসঙ্গে থাকা সব প্রতিপক্ষের গুটি কাটা যাবে'),
      ...(u.blockade
        ? [
            l(
              'Cannot pass a rival pair outside safe stars',
              'তারার বাইরে প্রতিপক্ষের একই রঙের জোড়া টপকানো যাবে না',
            ),
          ]
        : []),
      l('Extra roll for 6', '৬ পেলে আবার চাল') +
        (u.capture ? l(', capture', ', কাটলে') : '') +
        (u.finish ? l(', finish', ', ঘরে নিলে') : ''),
      u.penalty ? l('Third six forfeited', 'তৃতীয় ৬ বাতিল') : l('Unlimited sixes', '৬ পেলে সীমা নেই'),
      ...(team
        ? []
        : [
            u.ranked
              ? l('Play for all places', 'সবার স্থান ঠিক হওয়া পর্যন্ত খেলা')
              : l('First to finish wins immediately', 'প্রথম জনের জয়ে খেলা শেষ'),
          ]),
      local ? l('No timer', 'সময় সীমা নেই') : u.seconds + l('s per decision', ' সেকেন্ড প্রতি সিদ্ধান্তে'),
    ].join(' • ')
  const how = l('How to play', 'খেলার নিয়ম')
  const nickname = (
    <div className="nickname">
      <button
        type="button"
        className="pickAvatar"
        aria-label={l('Choose avatar', 'অ্যাভাটার বাছুন')}
        onClick={() => setModal('avatar')}
      >
        <Avatar i={avatar} />
        <Plus size={15} />
      </button>
      <label htmlFor="nick">
        <small>{l('Nickname', 'ডাকনাম')}</small>
        <input
          id="nick"
          aria-label={l('Nickname', 'ডাকনাম')}
          value={nick}
          maxLength={24}
          onFocus={(e) => e.target.select()}
          onChange={(e) => {
            setNick(e.target.value)
            // Saved as typed, so the next game on this device starts with it.
            if (e.target.value.trim()) remember('nick', e.target.value.trim())
          }}
        />
      </label>
      <Pencil onClick={() => document.getElementById('nick')?.focus()} size={18} />
    </div>
  )
  type Switch = [Exclude<Pref, 'flat' | 'top'>, string]
  const options: Switch[] = [
    ['preview', l('Preview before moving', 'চালের আগে পথ দেখুন')],
    ['auto', l('Auto-move a single choice', 'একটিই চাল থাকলে স্বয়ংক্রিয় চাল')],
    ['reduce', l('Reduce motion', 'অ্যানিমেশন কমান')],
    // Browsers without the Vibration API (Safari on iPhone) would show a switch that does nothing.
    ...(('vibrate' in navigator ? [['vibrate', l('Haptics', 'কম্পন')]] : []) as Switch[]),
    ['low', l('Low graphics', 'কম গ্রাফিক্স')],
  ]
  const advanced: [keyof Rules, string][] = [
    ['sprint', l('Sprint · 2 pieces per player', 'দ্রুত ম্যাচ · জনপ্রতি ২ গুটি')],
    ['pairs', l('Match stack size to capture', 'কাটতে অন্তত সমান গুটি লাগবে')],
    ['blockade', l('Block passing over rival pairs', 'প্রতিপক্ষের জোড়া টপকানো বন্ধ')],
    ['ranked', l('Play for all places', 'সবার স্থান নির্ধারণ করুন')],
    ['quick', l('A 6 within the first 3 rolls', 'প্রথম ৩ দানে অন্তত একবার ৬')],
    ['one', l('Enter on 1 or 6', '১ বা ৬ পেলে বের হবে')],
    ['capture', l('Bonus for capture', 'কাটলে বোনাস')],
    ['finish', l('Bonus for finishing', 'ঘরে নিলে বোনাস')],
    ['penalty', l('Cancel third six', 'তৃতীয় ৬ বাতিল')],
  ]
  const countOnline = r?.players.filter((p) => p?.online).length || 0,
    need = (team ? 4 : 2) - countOnline,
    wait = r?.players.some((p) => p && !p.online)
  // The server already knows the next player. Keep the current actor lit until
  // the die or piece settles, without changing the authoritative turn or timer.
  const rolling = !!last && last.kind !== 'move' && !ready && now - last.at < tumbleMs
  const animating = rolling || (last?.kind === 'move' && !ready)
  const fixed = local && !solo
  const displayed = (animating || (fixed && !ready)) && last ? last.by : (g?.turn ?? me)
  const perspective = watching && angle && angle.game === g?.id ? angle.seat : undefined
  const corner = (i: number) => boardCorner(i, perspective ?? seat, fixed)
  // Map the clockwise seat indices to the two rows of the board as seen by this player.
  const positions = g?.order.length === 2 ? [3, 1, 0, 2] : [0, 1, 3, 2]
  const boardOrder =
    g?.order.slice().sort((a, b) => positions.indexOf(corner(a)) - positions.indexOf(corner(b))) ?? []
  const resultOrder =
    done && g && g.winner !== null
      ? g.ranks.length === g.order.length
        ? g.ranks
        : // Ranked players keep their places. The rest follow the winning side, then by progress.
          [...g.order].sort(
            (a, b) =>
              Number(g.ranks.includes(b)) - Number(g.ranks.includes(a)) ||
              g.ranks.indexOf(a) - g.ranks.indexOf(b) ||
              Number(ally(g, b, g.winner!)) - Number(ally(g, a, g.winner!)) ||
              progress(g, b) - progress(g, a),
          )
      : []
  const winnerTitle = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    if (!done) return
    setTray(false)
    if (!reviewing) {
      winnerTitle.current?.focus({ preventScroll: true })
      return
    }
    resultsButton.current?.focus({ preventScroll: true })
    const back = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !opened.current) setReviewId('')
    }
    window.addEventListener('keydown', back)
    return () => window.removeEventListener('keydown', back)
  }, [done, reviewing])
  const leaderboard = (result = false, edge?: 'north' | 'south') =>
    r &&
    g && (
      <div
        className={
          result
            ? 'ranking'
            : edge
              ? 'scores tableRow ' + edge
              : 'scores' + (g.order.length > 2 ? ' byCorner' : '')
        }
      >
        {(result ? resultOrder : boardOrder).map((i) => {
          if (edge && corner(i) < 2 !== (edge === 'north')) return null
          const player = r.players[i]!
          const active = i === displayed && !result && g.phase !== 'finished'
          const place = shownPlace(g, i, !!animating)
          const medal = placeLabel(place, l)
          const status = result
            ? g.captures[i] + l(g.captures[i] === 1 ? ' capture' : ' captures', 'টি কেটেছেন')
            : place
              ? l('Finished', 'শেষ')
              : player.bot !== undefined
                ? l('CPU · ', 'সিপিইউ · ') + skill(player.bot)
                : !player.online
                  ? active && !r.paused
                    ? l('Bot playing', 'বট খেলছে')
                    : l('Offline', 'অফলাইন')
                  : ''
          const teamName = team ? (i % 2 ? 'B' : 'A') : ''
          return (
            <div
              className={
                'score c' +
                i +
                (active ? ' active' : '') +
                ((result || reviewing) && g.winner !== null && ally(g, i, g.winner) ? ' victor' : '')
              }
              key={i}
              data-corner={corner(i)}
              aria-current={active ? 'true' : undefined}
              data-place={place || undefined}
              title={[name(i), color(i), teamName, medal, status].filter(Boolean).join(' · ')}
            >
              {watching && !result && (
                <button
                  type="button"
                  className="watchAngle"
                  aria-pressed={perspective === i}
                  aria-label={l('View from ', 'যাঁর দিক থেকে দেখবেন · ') + name(i) + ' · ' + color(i)}
                  onClick={() => setAngle(perspective === i ? undefined : { game: g.id, seat: i })}
                >
                  {perspective === i && <Eye size={14} aria-hidden="true" />}
                </button>
              )}
              <span className="portrait">
                <Avatar i={player.avatar} photo={player.photo} />
                {status && !result && !place && (
                  <span className="seatStatus" role="img" aria-label={status}>
                    {player.bot !== undefined || (active && !r.paused) ? <Bot /> : <WifiOff />}
                  </span>
                )}
              </span>
              <div className="identity">
                <div className="seatName">
                  {result && place > 0 && (
                    <span className={'finishPlace p' + place} aria-label={l('Place ', 'স্থান ') + medal}>
                      {place === 1 && <Crown size={14} aria-hidden="true" />}
                      {medal}
                    </span>
                  )}
                  <b dir="auto">{name(i)}</b>
                  {i === you && <em>{l('You', 'আপনি')}</em>}
                </div>
                <small className={!status || place ? (team ? 'scoreTeam' : 'scoreColor') : undefined}>
                  {marks[i]} {(!fixed || result) && <span className="seatColor">{color(i)}</span>}
                  {team && ' · ' + teamName}
                  {fixed && !result && (
                    <span className="tableCount">
                      {' '}
                      · {count(g, i)}/{goal(g.rules)}
                    </span>
                  )}
                  {status && (result || !place) && (
                    <span className={result ? '' : 'statusDetail'}>{' · ' + status}</span>
                  )}
                </small>
              </div>
              <strong className="homeTotal">
                {count(g, i)}/{goal(g.rules)}
                <span className="homeDots" aria-hidden="true">
                  {seats.slice(0, goal(g.rules)).map((n) => (
                    <i key={n} className={n < count(g, i) ? 'filled' : ''} />
                  ))}
                </span>
              </strong>
            </div>
          )
        })}
      </div>
    )
  // Waiting one frame for the next action locks input. It must not make the
  // previous action look unfinished and flash the old player's turn again.
  const disabled = busy || (!local && (!online || playback.pending || !!r?.clockPaused))
  const canPick = !disabled && ready && choices.length > 0
  const confirm = () => {
    if (canPick && chosen) void act('move', { token: sel })
  }
  // One tap moves the piece unless the player asked to preview moves first.
  const tap = (t: number) => {
    if (!canPick) return
    if (fixed && opt.preview && sel === t && chosen) confirm()
    else if (opt.preview) select(t)
    else void act('move', { token: t })
  }
  // The memoized board keeps its first callback, so it calls through to the latest one.
  const tapLatest = useRef(tap)
  tapLatest.current = tap
  const seconds = g
    ? Math.max(
        0,
        Math.min(
          r?.paused ? 60 : g.rules.seconds,
          Math.ceil(((r?.paused || g.deadline) - (tick + serverOffset.current)) / 1000),
        ),
      )
    : 0
  // A clock tick for each of the last five seconds of this player's online decision.
  useEffect(() => {
    if (!g || local || !mine || !ready || r?.paused || seconds < 1 || seconds > 5 || opt.mute) return
    cue('tick')
  }, [seconds])
  const hint =
    last?.kind === 'third'
      ? l('Third six lost', 'তৃতীয় ৬ বাতিল')
      : last?.kind === 'blocked'
        ? l('No legal move', 'চাল নেই')
        : last?.kind === 'move'
          ? last.victims?.length
            ? l('Captured ×', 'কেটেছেন ×') +
              last.victims.length +
              (last.bonus ? l(' · Bonus roll', ' · বোনাস চাল') : '')
            : last.to === 56
              ? l('Home!', 'ঘরে পৌঁছেছে!')
              : last.bonus
                ? l('Bonus roll', 'বোনাস চাল')
                : l('Moved #', 'চাল দিয়েছেন #') + (last.token! + 1)
          : last?.kind === 'roll' && last.die === 6 && ready
            ? g?.sixes === 2 && g.rules.penalty
              ? l('One more six loses the turn', 'আরেকটি ছক্কায় পালা বাতিল')
              : l('Six!', 'ছক্কা!')
            : ''
  const title =
    g &&
    (fixed && !ready && !animating && last && displayed !== g.turn
      ? name(displayed) + ' · ' + hint
      : animating
        ? name(displayed) + (rolling ? l(' · Rolling…', ' · পাশা ঘুরছে…') : l(' · Moving…', ' · চাল চলছে…'))
        : r?.clockPaused
          ? l('Match paused', 'খেলায় বিরতি')
          : r?.paused
            ? name(g.turn) + l(' · Reconnecting', ' · ফিরছেন')
            : !local && !r?.players[g.turn]?.online
              ? l('Bot · ', 'বট · ') + name(g.turn)
              : mine && (!local || solo)
                ? l('Your turn', 'আপনার পালা')
                : name(g.turn) + l('’s turn', ' এর পালা'))
  const canRoll = !disabled && ready && mine && g?.phase === 'roll' && !r?.paused
  const vote = r?.players[me]?.vote
  // Players still at the table after a match. Those who left or did not come back are not waited for.
  const present = seats.filter((i) => r?.players[i] && !r.players[i]!.left && r.players[i]!.online)
  const dieButton = (
    <button
      data-corner={fixed ? corner(displayed) : undefined}
      className={
        'rollPad' +
        (fixed ? ' seatDie c' + displayed : '') +
        (canRoll ? ' rollNow' : '') +
        (chosen && ready ? ' narrow' : '')
      }
      aria-label={
        l('Roll dice', 'পাশা ঘোরান') + (fixed ? ' · ' + color(displayed) + ' · ' + name(displayed) : '')
      }
      disabled={!canRoll}
      onClick={() => act('roll')}
    >
      {canRoll && !fixed && <ChevronsRight />}
      <span className="die" role="img" aria-live="polite" aria-label={l('Die ', 'পাশা ') + (last?.die || 6)}>
        <Suspense fallback={last?.die || 6}>
          <Dice
            skin={skin}
            face={last?.die || 6}
            at={last && last.kind !== 'move' ? last.at : 0}
            offset={offset.current}
            reduce={opt.reduce}
            flat={flat}
          />
        </Suspense>
        {last && !rolling && (!fixed || (last.by === displayed && !canRoll)) && (
          <span className="face">{last.die}</span>
        )}
      </span>
      {canRoll && !fixed && <ChevronsLeft />}
    </button>
  )
  const moveHint = g && (
    <div className="hint" role="status">
      {animating
        ? ''
        : last?.kind === 'move' && last.to === 56 && g.ranks.includes(last.color)
          ? ''
          : mine && moving(g) !== me
            ? l('Moving your partner’s pieces', 'সঙ্গীর গুটি চালছেন') + ' · ' + color(moving(g))
            : chosen
              ? l('Piece #', 'গুটি #') + (sel! + 1) + ' · ' + l('Move ', 'চাল ') + g.die
              : mine && ready && choices.length && !(last?.die === 6 && g.sixes === 2 && g.rules.penalty)
                ? ''
                : last && hint
                  ? name(last.by) +
                    ' · ' +
                    last.die +
                    ' · ' +
                    hint +
                    (last.auto ? l(' · Auto', ' · স্বয়ংক্রিয়') : '')
                  : g.previous
                    ? name(g.previous.by) + ' · ' + l('moved #', 'চাল #') + (g.previous.token! + 1)
                    : fixed
                      ? l('Tap the die beside your name', 'নিজের নামের পাশের পাশা চাপুন')
                      : watching
                        ? perspective === undefined
                          ? l('Tap a player to rotate the board', 'বোর্ড ঘোরাতে খেলোয়াড়ের নাম চাপুন')
                          : l('Viewing from ', 'দেখছেন · ') + name(perspective) + ' · ' + color(perspective)
                        : ''}
    </div>
  )
  const policies = (
    <nav className="policies" aria-label={l('Game information', 'গেমের তথ্য')}>
      {(embedded ? ['privacy', 'terms'] : ['discord', 'privacy', 'terms']).map((page) => {
        const href = (embedded ? website : '') + '/' + page + (opt.bn ? '?lang=bn' : '')
        return (
          <a
            key={page}
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            onClick={async (event) => {
              if (!embedded) return
              event.preventDefault()
              if (!(await activity?.open(href))) setManual(href)
            }}
          >
            {page === 'discord'
              ? 'Discord'
              : page === 'privacy'
                ? l('Privacy', 'গোপনীয়তা')
                : l('Terms', 'শর্ত')}
          </a>
        )
      })}
    </nav>
  )
  const seatTools = r && !g && (
    <div className="seatTools" aria-live="polite">
      {host ? (
        <>
          <ArrowRightLeft size={16} />
          {swap === undefined
            ? l('Tap seats to swap', 'আসন বদলাতে চাপুন')
            : l('Choose a second seat', 'দ্বিতীয় আসন বাছুন')}
          {team && (
            <button disabled={countOnline < 4} onClick={() => act('shuffle')}>
              <Shuffle />
              {l('Shuffle teams', 'দল বদলান')}
            </button>
          )}
        </>
      ) : (
        l('Host controls seats, rules and start', 'হোস্ট আসন ও নিয়ম ঠিক করে খেলা শুরু করবেন')
      )}
    </div>
  )
  const lobbyRules = r && !g && (
    <LobbyRules
      {...{ r, team, host: !!host, advanced, l }}
      reset={() => act('rules', { rules: { ...defaults, ...policy.rules } })}
      summary={ruleText(r.rules)}
      update={(rules) => act('rules', { rules })}
    />
  )
  const spectate = (target?: string) => void act('spectate', { code: target, fromCode: r?.code })
  const watchLabel = l('Watch match', 'খেলা দেখুন')
  const audienceLabel = l('Spectators', 'দর্শক')
  const joinLabel = l('Join by code', 'কোড দিয়ে যোগ দিন')
  const roomForm = embedded && (
    <form
      className="roomCode"
      onSubmit={(event) => {
        event.preventDefault()
        if (!valid || !online || busy || cn === r?.code) return
        if (watchInvite(code)) return spectate(cn)
        if (!r) activityJoin.current(cn)
        else if (!r.game) void act('activity', { code: cn, fromCode: r.code })
      }}
    >
      <label htmlFor="externalRoom">
        {r ? l('Room code or invite link', 'রুম কোড বা আমন্ত্রণ লিংক') : joinLabel}
      </label>
      <div>
        <input
          id="externalRoom"
          autoComplete="off"
          spellCheck={false}
          value={code}
          maxLength={512}
          disabled={busy}
          onChange={(e) => {
            setCode(e.target.value)
            setJoinError('')
          }}
          placeholder={l('Code or link', 'কোড বা লিংক')}
          autoCapitalize="characters"
          enterKeyHint="go"
        />
        <button disabled={!valid || !online || busy || cn === r?.code}>
          {busy ? '…' : watchInvite(code) ? l('Watch', 'দেখুন') : l('Join', 'যোগ দিন')}
        </button>
      </div>
      {/* Reserve the action row in the lobby. The Join button must stay put while typing. */}
      {(r || valid) && !watchInvite(code) && (
        <button
          className="watchChoice"
          type="button"
          disabled={!online || busy || !valid || cn === r?.code}
          onClick={() => spectate(cn)}
        >
          <Eye size={17} />
          {watchLabel}
        </button>
      )}
      {!r && code && !valid && (
        <small role="status">
          {l('Enter a six-character code or invite link.', '৬ অক্ষরের রুম কোড বা লিংক দিন।')}
        </small>
      )}
      {r && (
        <small role="status">
          {joinError
            ? l(...(errors[joinError] || errors.server))
            : cn === r.code
              ? l('You’re already in this room.', 'আপনি এই রুমেই আছেন।')
              : code && !valid
                ? l(...errors.invalid)
                : l(
                    'You keep your seat until you join another room.',
                    'অন্য রুমে যোগ দেওয়া পর্যন্ত আপনার আসন থাকবে।',
                  )}
        </small>
      )}
    </form>
  )
  const diceStyles =
    modal === 'diceStyle' || modal === 'options' ? (
      <>
        <small className="skinHeading">
          <Dices size={18} />
          {l('Dice', 'পাশা')} · {skins[skin][opt.bn ? 1 : 0]}
        </small>
        <div className={modal === 'diceStyle' ? 'skins dicePalette' : 'skins'}>
          {skins.map(([en, bn, fill, pip], k) => (
            <button
              title={l(en, bn)}
              aria-label={l(en, bn)}
              aria-pressed={skin === k}
              key={en}
              onClick={() => {
                skinSet(k)
                remember('skin', k)
              }}
            >
              <span aria-hidden="true" style={{ backgroundColor: fill, color: pip }}>
                {pips[5].map((n) => (
                  <i key={n} style={{ gridArea: Math.floor(n / 3) + 1 + ' / ' + ((n % 3) + 1) }} />
                ))}
              </span>
              {modal === 'diceStyle' && <b>{l(en, bn)}</b>}
            </button>
          ))}
        </div>
      </>
    ) : null
  const resumeSeat = (m: ResumeMatch) => {
    if (!embedded) return void act('sync', { code: m.code })
    if (!m.resumeId || g || watching || !online) return
    void act('activity', { code: m.code, fromCode: r?.code, resumeId: m.resumeId })
  }
  const resumeList = (
    <div className="matchList">
      <h2>{l('Resume Match', 'আবার খেলুন')}</h2>
      {!resume.length && <p>{l('No available seats', 'ফিরে যাওয়ার মতো রুম নেই')}</p>}
      {resume.map((m) => (
        <button className={'c' + m.seat} key={m.code} disabled={disabled} onClick={() => resumeSeat(m)}>
          <span>
            <b>
              {marks[m.seat]} {m.code}
            </b>
            <br />
            {color(m.seat)} · {m.mode === 'teams' ? '2v2' : l('Classic', 'ক্লাসিক')}
          </span>
          <small>{m.names.join(' · ')}</small>
          <strong>
            {m.phase === 'lobby'
              ? l('Lobby', 'লবি')
              : m.phase === 'playing'
                ? l('In play', 'চলছে')
                : l('Results', 'ফলাফল')}
          </strong>
        </button>
      ))}
    </div>
  )
  const resumeActivity = embedded && online && !watching && !g && resume.length > 0 && (
    <button
      className="resumeActivity"
      disabled={busy}
      onClick={() => (resume.length === 1 ? resumeSeat(resume[0]) : setModal('resume'))}
    >
      <RefreshCw size={16} aria-hidden />
      {l('Resume match', 'ফিরে খেলুন')}
      {resume.length === 1 ? (
        <span className={'c' + resume[0].seat} aria-label={color(resume[0].seat)}>
          {marks[resume[0].seat]}
        </span>
      ) : (
        <span>{resume.length}</span>
      )}
    </button>
  )
  if (embedded && (!r || activityStatus)) {
    const loading = activityStatus === 'loading'
    const away = activityStatus === 'away'
    const choose = !loading && !r && (online || away)
    return (
      <>
        <Sky />
        <main className="app activityLaunch">
          <section className={'panel' + (choose ? ' activityChoices' : '')}>
            <div className="activityIdentity">
              <img src="/orbit.svg" width="60" height="60" alt="" />
              <div>
                <h1>
                  Orbit <em>Ludo</em>
                </h1>
                <strong>Discord Activity</strong>
              </div>
            </div>
            <p role="status">
              {loading
                ? l('Connecting to your table…', 'রুমে সংযোগ হচ্ছে…')
                : away
                  ? l('You left the table.', 'আপনি রুম ছেড়েছেন।')
                  : l(...(errors[activityStatus] || errors.server))}
            </p>
            {!loading && (
              <div className="activityMenu">
                {resumeActivity}
                {choose && (
                  <button
                    className="gold newTable"
                    disabled={busy || !policy.accepting}
                    onClick={() => activityJoin.current(undefined, true)}
                  >
                    <Plus size={21} aria-hidden="true" />
                    {policy.accepting
                      ? l('Play new game', 'নতুন খেলা শুরু করুন')
                      : l('New rooms paused', 'নতুন রুম খোলা বন্ধ')}
                  </button>
                )}
                {online && !valid && ['full', 'started'].includes(activityStatus) && (
                  <button
                    className="glass watchChoice"
                    disabled={busy}
                    onClick={() => spectate(valid ? cn : undefined)}
                  >
                    <Eye />
                    {watchLabel}
                  </button>
                )}
                <button
                  className={choose ? 'glass returnActivity' : 'gold'}
                  disabled={busy}
                  onClick={() => {
                    setCode('')
                    activityJoin.current()
                  }}
                >
                  <RefreshCw size={18} />
                  {away ? l('Return to Activity', 'Activity-তে ফিরুন') : l('Try again', 'আবার চেষ্টা করুন')}
                </button>
              </div>
            )}
            {!loading && online && !r && roomForm}
            <div className="activityFoot">
              {online && leagueButton}
              {lang}
              {policies}
            </div>
            {manual && (
              <input
                aria-label={l('Copy link', 'লিংক কপি')}
                value={manual}
                readOnly
                onFocus={(e) => e.currentTarget.select()}
              />
            )}
          </section>
        </main>
        {modal === 'resume' && <Modal close={() => setModal('')}>{resumeList}</Modal>}
        {modal === 'league' && (
          <Modal label={leagueTitle} close={() => setModal('')}>
            <Leaderboard l={l} />
          </Modal>
        )}
      </>
    )
  }
  return (
    <>
      <Sky />
      <div
        inert={!!done && !reviewing}
        className={
          (full.focus ? 'focusMode ' : '') +
          (opt.reduce ? 'reduce ' : '') +
          (embedded ? 'app activity ' : 'app ') +
          (g ? (fixed ? 'playing tabletop' : 'playing') : r ? 'waiting' : 'landing')
        }
      >
        <header>
          {r ? (
            <>
              {leave}
              {local ? (
                <b className="brand">
                  Orbit <em>Ludo</em>
                </b>
              ) : (
                <button
                  className={'icon audienceButton' + (watching ? ' observing' : '')}
                  aria-label={audienceLabel + ' · ' + viewers}
                  title={audienceLabel}
                  onClick={() => setModal('audience')}
                >
                  {r.locked || r.noSpectators ? <EyeOff /> : <Eye />}
                  <span>{watching ? l('Watching', 'দেখছেন') : audienceLabel}</span>
                  {(viewers > 0 || watching) && <b>{viewers}</b>}
                </button>
              )}
            </>
          ) : (
            <button className="guide" onClick={() => setModal('help')}>
              <BookOpen />
              {how}
            </button>
          )}
          <div className="tools">
            {!g && leagueButton}
            {g &&
              icon(
                full.active
                  ? l('Exit fullscreen', 'পূর্ণ পর্দা ছাড়ুন')
                  : document.fullscreenEnabled
                    ? l('Fullscreen', 'পূর্ণ পর্দা')
                    : l('Focus view', 'বোর্ড বড় করুন'),
                full.active ? <Minimize /> : <Maximize />,
                full.toggle,
              )}
            {g && canRender3D && (
              <button
                type="button"
                className="icon"
                title={l('Change view', 'দৃশ্য বদলান') + ' · ' + views[nextView]}
                aria-label={l('Change view', 'দৃশ্য বদলান')}
                data-view={boardMode}
                onClick={() => chooseView(nextView)}
              >
                <Layers />
              </button>
            )}
            {r && !g && chat}
            {lang}
            {mute}
            {settings}
          </div>
        </header>
        {!r ? (
          <main className="home">
            <div className="front">
              {!joining ? (
                <>
                  <div className="title">
                    <h1>
                      Orbit <em>Ludo</em>
                    </h1>
                    <svg viewBox="0 0 180 98">
                      <path
                        d="M102 4C227 -10 89 78 9 76Q-18 73 28 43"
                        fill="none"
                        stroke="#ffda88"
                        strokeWidth="2.2"
                      />
                      <path
                        d="M146 6Q147 18 159 19Q147 21 146 33Q144 21 132 19Q144 17 146 6"
                        fill="#fff5bf"
                      />
                    </svg>
                  </div>
                  <p className="tag">
                    {l('Free Ludo · No signup · No ads', 'ফ্রি লুডু · নিবন্ধন ও বিজ্ঞাপন ছাড়াই')}
                  </p>
                </>
              ) : (
                <>
                  <button className="back" onClick={home}>
                    <ArrowLeft />
                    {l('Back', 'ফিরুন')}
                  </button>
                  <h2>{watchOnly ? watchLabel : l('Join Room', 'রুমে যোগ দিন')}</h2>
                </>
              )}
              <form
                onSubmit={(e) => {
                  e.preventDefault()
                  if (disabled) return
                  if (joining && !valid) return toast('invalid')
                  if (watchOnly) return spectate(cn)
                  if (!nick.trim()) return toast('name')
                  void act(joining ? 'join' : 'create', {
                    name: nick.trim(),
                    avatar,
                    a: joining ? side : undefined,
                    code: joining ? cn : undefined,
                  })
                }}
              >
                {joining && (
                  <>
                    <input
                      className="code"
                      placeholder={l('Room code or invite link', 'রুম কোড বা লিংক')}
                      aria-label={l('Room code', 'রুম কোড')}
                      value={code}
                      onChange={(e) => setCode(e.target.value)}
                      autoComplete="off"
                      autoCapitalize="characters"
                      spellCheck={false}
                      enterKeyHint="go"
                      autoFocus={!initial}
                    />
                    {info && (
                      <p>
                        {mode(info.mode === 'teams')} · {info.size}/4{' '}
                        {info.started ? l('· Started', '· শুরু হয়েছে') : ''}
                      </p>
                    )}
                  </>
                )}
                {joining && !watchOnly && info?.mode === 'teams' && (
                  <div className="tabs">
                    {[0, 1].map((a) => (
                      <button
                        type="button"
                        key={a}
                        aria-pressed={side === a}
                        className={side === a ? 'on' : ''}
                        onClick={() => setSide(side === a ? undefined : a)}
                      >
                        {l('Team', 'দল')} {a ? 'B' : 'A'}
                      </button>
                    ))}
                  </div>
                )}
                {!watchOnly && nickname}
                {cookieIssue ? (
                  <small className="availability" role="alert">
                    {l(
                      'Allow cookies to play online and remember your seat.',
                      'অনলাইনে খেলতে ও আসন মনে রাখতে কুকি চালু করুন।',
                    )}{' '}
                    <button type="button" onClick={() => window.dispatchEvent(new Event('orbit-retry'))}>
                      {l('Retry', 'আবার চেষ্টা করুন')}
                    </button>
                  </small>
                ) : (
                  (policy.notice || !policy.accepting || showOffline) && (
                    <small className="availability">
                      {showOffline
                        ? joining
                          ? l('Reconnect to join this room.', 'যোগ দিতে ইন্টারনেট চালু করুন।')
                          : l('Offline? Choose Pass & play below.', 'ইন্টারনেট নেই? এক ফোনে খেলুন।')
                        : policy.notice || l('New rooms are paused', 'নতুন রুম খোলা বন্ধ')}
                    </small>
                  )
                )}
                {!joining && resume.length > 0 && (
                  <button
                    type="button"
                    className="resume"
                    disabled={disabled}
                    onClick={() =>
                      resume.length === 1 ? void act('sync', { code: resume[0].code }) : setModal('resume')
                    }
                  >
                    <RefreshCw />
                    {l('Resume Match', 'আবার খেলুন')} · {resume.length === 1 ? resume[0].code : resume.length}
                  </button>
                )}
                <button className="gold" disabled={disabled || (!joining && !policy.accepting)}>
                  {watchOnly ? <Eye /> : joining ? <LogIn /> : <Plus />}
                  {watchOnly
                    ? watchLabel
                    : joining
                      ? l('Join Room', 'রুমে যোগ দিন')
                      : l('Create Room', 'রুম তৈরি করুন')}
                </button>
                {joining && !watchOnly && (
                  <button
                    type="button"
                    className="glass watchChoice"
                    disabled={disabled || !valid}
                    onClick={() => spectate(cn)}
                  >
                    <Eye />
                    {watchLabel}
                  </button>
                )}
                {!joining && (
                  <button type="button" className="glass" onClick={() => setJoining(true)}>
                    <LogIn />
                    {l('Join Room', 'রুমে যোগ দিন')}
                  </button>
                )}
                {!joining && (
                  <div className="passLinks">
                    {saved && (
                      <button type="button" onClick={() => useLocalGame(saved, false)}>
                        <RefreshCw size={17} />
                        {l('Resume local', 'আগের খেলা')}
                      </button>
                    )}
                    <button type="button" className="cpuLink" onClick={() => setModal('cpu')}>
                      <Bot size={18} />
                      {l('vs Computer', 'কম্পিউটার')}
                    </button>
                    <button type="button" onClick={() => setModal('local')}>
                      <Smartphone size={18} />
                      {l('Pass & play', 'এক ফোনে খেলুন')}
                    </button>
                  </div>
                )}
              </form>
            </div>
            <Showcase paused={!!modal || joining} bn={opt.bn} low={opt.low} flat={flat} reduce={opt.reduce} />
          </main>
        ) : !g ? (
          <main className="lobby panel">
            <div className="lobbySeats">
              <h2>
                {resumeActivity || l('Room lobby', 'খেলার রুম')}{' '}
                <span className="lobbyCount" role="status" aria-live="polite" aria-atomic="true">
                  <UsersRound size={15} aria-hidden="true" />
                  <span aria-hidden="true">{countOnline}/4</span>
                  <span className="lobbyCountText">
                    {l(countOnline + ' of 4 players connected', '৪ জনের মধ্যে ' + countOnline + ' জন অনলাইনে')}
                  </span>
                </span>
              </h2>
              {watching ? (
                <div className="observerLine">
                  <Eye size={18} />
                  {l('Watching · Waiting for the host', 'দর্শক · হোস্টের অপেক্ষায়')}
                </div>
              ) : embedded ? (
                <div className="activityActions">
                  <button
                    className="discordInvite"
                    disabled={!!r.locked || r.players.every(Boolean) || !online}
                    onClick={async () => {
                      noteInvite()
                      if (!r.activityRoom) setModal('links')
                      else if (!(await activity?.invite()) && current.current?.code === r.code)
                        setManual(invite)
                    }}
                  >
                    <UsersRound size={18} />
                    {r.locked
                      ? l('Lobby locked', 'রুম লক করা')
                      : r.players.every(Boolean)
                        ? l('Room full', 'রুম পূর্ণ')
                        : r.activityRoom
                          ? l('Invite Friends', 'বন্ধুদের ডাকুন')
                          : l('Share room', 'রুম শেয়ার করুন')}
                  </button>
                  <button
                    className="joinByCode"
                    disabled={!online || busy}
                    onClick={() => {
                      setCode('')
                      setJoinError('')
                      setModal('roomCode')
                    }}
                  >
                    <LogIn size={18} />
                    {joinLabel}
                  </button>
                </div>
              ) : (
                <button
                  className="editProfile"
                  onClick={() => {
                    setNick(name(me))
                    setAvatar(r.players[me]!.avatar)
                    setModal('profile')
                  }}
                >
                  <Pencil size={14} />
                  {l('Edit name & avatar', 'নাম ও অ্যাভাটার বদলান')}
                </button>
              )}
              {r.locked && <small>{l('Lobby locked', 'লবি লক করা আছে')}</small>}
              <div className="invite">
                <button
                  title={l('Copy code', 'কোড কপি')}
                  aria-label={r.code + ' · ' + l('Copy code', 'কোড কপি')}
                  onClick={() => copy(r.code)}
                >
                  {r.code}
                  {notice === codeCopied ? <Check className="copyDone" /> : <Copy />}
                </button>
                <button
                  aria-label={l('Copy link', 'লিংক কপি')}
                  onClick={() => copy(watching ? viewerLink : invite)}
                >
                  {notice === linkCopied ? <Check className="copyDone" /> : <Link2 />}
                  {notice === linkCopied ? l('Copied!', 'কপি হয়েছে') : l('Copy link', 'লিংক কপি')}
                </button>
                {icon(l('Share', 'শেয়ার'), <Share2 />, share)}
              </div>
              <div className="tabs">
                {[false, true].map((t) => (
                  <button
                    key={+t}
                    disabled={!host || busy}
                    aria-pressed={team === t}
                    className={team === t ? 'on' : ''}
                    onClick={() => act('mode', { mode: t ? 'teams' : 'classic' })}
                  >
                    {t ? <UsersRound /> : <Dices />}
                    {mode(t)}
                  </button>
                ))}
              </div>
              <div className="seats">
                {[0, 2, 1, 3].map((i) => {
                  const p = r.players[i]
                  return (
                    <button
                      key={i}
                      aria-pressed={swap === i}
                      title={(p?.name || l('Open seat', 'ফাঁকা আসন')) + ' · ' + color(i)}
                      data-mine={(i === me && !!p && !watching) || undefined}
                      className={'seat c' + i + (swap === i ? ' swapping' : '') + (!p ? ' emptySeat' : '')}
                      disabled={!host || busy}
                      onClick={() =>
                        swap === undefined || (swap !== i && !p && !r.players[swap])
                          ? setSwap(i)
                          : swap === i
                            ? setSwap(undefined)
                            : act('swap', { a: swap, b: i })
                      }
                    >
                      {p ? <Avatar i={p.avatar} photo={p.photo} /> : <Plus />}
                      <span>
                        <b>
                          {p?.host && <Crown size={15} aria-label={l('Host', 'হোস্ট')} />}
                          {p ? p.name : l('Open seat', 'ফাঁকা আসন')}
                        </b>
                        <small>
                          {marks[i]} {color(i)} {team ? ' · ' + (i % 2 ? 'B' : 'A') : ''}{' '}
                          {p &&
                            (p.online
                              ? i === me
                                ? l('· You', '· আপনি')
                                : l('· Online', '· অনলাইন')
                              : l('· Reconnecting', '· ফিরছেন'))}
                        </small>
                      </span>
                    </button>
                  )
                })}
              </div>
              {seatTools}
            </div>
            <div className="lobbyRules">{lobbyRules}</div>
            {embedded && (
              <button
                className="compactRules"
                aria-label={l('Rules', 'নিয়ম')}
                onClick={() => setModal('roomRules')}
              >
                <BookOpen size={16} />
                {l('Rules', 'নিয়ম')}
              </button>
            )}
            <button
              className="gold"
              disabled={!host || need > 0 || wait || disabled}
              onClick={() => act('start')}
            >
              {watching
                ? l('Watching lobby', 'লবি দেখছেন')
                : need > 0
                  ? l('Waiting for ' + need + ' more', 'আরও ' + need + ' জনের অপেক্ষায়')
                  : wait
                    ? l('Waiting for reconnection', 'সংযোগের অপেক্ষায়')
                    : host
                      ? l('Start game · ' + countOnline + ' players', 'খেলা শুরু · ' + countOnline + ' জন')
                      : l('Waiting for host', 'হোস্টের অপেক্ষায়')}
            </button>
          </main>
        ) : (
          <main className="match">
            <div className="boardDock">
              <Board
                homeNames={r.players.map((p) => p?.name)}
                settling={!!animating}
                overlay={
                  (fx.length || peeks.length) && !modal && !done ? (
                    <div className="reactionLayer" aria-live="polite">
                      {peeks.map(({ i, at, text }) => (
                        <div
                          key={'m' + i + '-' + at}
                          data-corner={corner(i)}
                          className={'chatPeek c' + i + (opt.reduce ? ' still' : '')}
                        >
                          <b>{name(i)}</b>
                          <span dir="auto">{text}</span>
                        </div>
                      ))}
                      {fx.map(({ i, at, emoji }) => (
                        <div
                          key={i + '-' + at}
                          data-corner={corner(i)}
                          data-reaction={emoji}
                          className={'emojiFx c' + i + (opt.reduce ? ' still' : '')}
                        >
                          <span>{reactions[emoji]}</span>
                          <b>{name(i)}</b>
                          {!opt.reduce &&
                            ['✦', '✧', '✦'].map((star, k) => (
                              <i key={k} aria-hidden="true">
                                {star}
                              </i>
                            ))}
                        </div>
                      ))}
                    </div>
                  ) : null
                }
                ready={ready}
                game={g}
                offset={offset.current}
                me={seat}
                perspective={perspective}
                fixed={fixed}
                active={displayed}
                select={ready ? sel : undefined}
                pick={canPick ? (t) => tapLatest.current(t) : undefined}
                confirm={confirm}
                {...opt}
                flat={flat}
                onFallback={fallback}
                low={opt.low}
                heat={heat}
              />
            </div>
            <div className="rail">
              {fixed ? (
                <>
                  {leaderboard(false, 'north')}
                  {leaderboard(false, 'south')}
                  {!done && dieButton}
                </>
              ) : (
                leaderboard()
              )}
              {team && (
                <div className="teamLine">
                  {[0, 1].map((i) => (
                    <span key={i}>
                      <b className={'c' + i}>{marks[i]}</b>
                      <b className={'c' + (i + 2)}>{marks[i + 2]}</b>
                      {l('Team', 'দল')} {i ? 'B' : 'A'}{' '}
                      <strong>
                        {count(g, i) + count(g, i + 2)}/{goal(g.rules) * 2}
                      </strong>
                    </span>
                  ))}
                </div>
              )}
              {done ? (
                <div className={'turn finalTurn c' + g.winner}>
                  <Trophy size={19} /> <span>{l('Final board', 'শেষ বোর্ড')}</span>
                </div>
              ) : (
                <div
                  className={'turn c' + displayed + (mine && !animating ? ' mine' : '')}
                  aria-live="polite"
                  aria-atomic={fixed || undefined}
                >
                  {!local && (
                    <i
                      style={{
                        width: (seconds / (r.clockPaused ? 60 : r.paused ? 5 : g.rules.seconds)) * 100 + '%',
                      }}
                    />
                  )}
                  <b className="turnColor">
                    {marks[displayed]} {color(displayed)}
                  </b>
                  <span>{title}</span>
                  {local ? (
                    <Smartphone size={18} />
                  ) : (
                    <strong className={seconds <= 5 ? 'urgent' : ''}>{seconds}s</strong>
                  )}
                </div>
              )}
              {!fixed && !done && moveHint}
              {done ? (
                <div className="actions reviewActions">
                  <button className="gold resultsButton" ref={resultsButton} onClick={() => setReviewId('')}>
                    <Trophy size={18} /> {l('Results', 'ফলাফল')}
                  </button>
                </div>
              ) : (
                <div className="actions">
                  {g && r && (
                    <Fx
                      game={g}
                      name={name}
                      you={you}
                      bn={opt.bn}
                      reduce={opt.reduce}
                      offset={offset.current}
                    />
                  )}

                  <div className="choices">
                    {ready &&
                      !(forced && opt.auto && !chosen) &&
                      [...optionsByPosition].map(([position, t]) => {
                        const label =
                          position < 0
                            ? l('Bring out', 'গুটি বের করুন')
                            : forced
                              ? l('Move', 'চাল দিন') + ' ' + g.die
                              : ''
                        const compact = optionsByPosition.size > 2
                        return (
                          <button
                            key={position}
                            disabled={disabled}
                            aria-label={
                              color(moving(g)) +
                              l(' piece ', ' গুটি ') +
                              (t + 1) +
                              (label ? ' · ' + label : '')
                            }
                            aria-pressed={opt.preview ? sel === t : undefined}
                            className={
                              'c' +
                              moving(g) +
                              (sel === t ? ' selected' : '') +
                              (!compact && label ? ' descriptive' : '')
                            }
                            onClick={() => tap(t)}
                          >
                            <span>{position < 0 ? <Plus size={18} /> : marks[moving(g)]}</span>
                            {label && !compact ? label : t + 1}
                          </button>
                        )
                      })}
                  </div>
                  <div className={'controls c' + displayed}>
                    {watching
                      ? icon(l('Share spectator link', 'দর্শক লিংক পাঠান'), <Share2 />, () =>
                          setModal('audience'),
                        )
                      : local
                        ? icon(l('Dice style', 'পাশার রং'), <Dices />, () => setModal('diceStyle'))
                        : chat}
                    {!fixed && dieButton}
                    {fixed && !(chosen && ready) && moveHint}
                    {chosen && ready && (
                      <button
                        className="gold"
                        aria-label={l('Move', 'চাল দিন')}
                        disabled={disabled}
                        onClick={confirm}
                      >
                        <Check />
                        <span>{l('Move', 'চাল দিন')}</span>
                      </button>
                    )}
                    {watching ? (
                      icon(l('Stop watching', 'দেখা শেষ করুন'), <EyeOff />, () => setModal('leave'))
                    ) : (
                      <button
                        type="button"
                        className="icon reactToggle"
                        aria-label={l('React', 'প্রতিক্রিয়া')}
                        aria-expanded={tray}
                        onClick={() => setTray(!tray)}
                      >
                        <SmilePlus />
                      </button>
                    )}
                  </div>
                  {tray && (
                    <>
                      <div className="trayBackdrop" onClick={() => setTray(false)} />
                      <div className="reactions" role="group" aria-label={l('Reactions', 'প্রতিক্রিয়া')}>
                        {reactions.map((emoji, i) => (
                          <button key={i} disabled={cooling} onClick={() => sendReaction(i)}>
                            {emoji}
                          </button>
                        ))}
                      </div>
                    </>
                  )}
                </div>
              )}
            </div>
          </main>
        )}
        {!r && !joining && (
          <footer>
            <a href="https://github.com/BakulBd/ludo" target="_blank" rel="noopener noreferrer">
              <CodeXml size={16} />
              {l('Source code', 'সোর্স কোড')}
            </a>
            {policies}
          </footer>
        )}
      </div>
      {done && !reviewing && g && r && (
        <div className="scrim">
          <section className="panel result" role="dialog" aria-labelledby="winner" aria-modal="true">
            <div className="cup" aria-hidden="true">
              <Sparkles />
              <Trophy size={53} />
              <Sparkles />
            </div>
            <h2 id="winner" tabIndex={-1} ref={winnerTitle}>
              {team
                ? l('Team ', 'দল ') + (g.winner! % 2 ? 'B' : 'A') + l(' wins!', ' জিতেছে!')
                : you >= 0 && ally(g, you, g.winner!)
                  ? l('You win!', 'আপনি জিতেছেন!')
                  : name(g.winner!) + l(' wins!', ' জিতেছেন!')}
            </h2>
            <p>
              {mode(team)}
              {g.rules.sprint && l(' · Sprint', ' · দ্রুত ম্যাচ')} · {Math.floor((g.ended - g.started) / 60000)}m{' '}
              {Math.floor((g.ended - g.started) / 1000) % 60}s
            </p>
            {leaderboard(true)}
            {watching ? (
              <div className="observerLine">
                <Eye size={18} />
                {l('Watching · Waiting for a rematch', 'দর্শক · পরের খেলার অপেক্ষায়')}
              </div>
            ) : (
              <button className="gold" disabled={disabled} onClick={() => act('rematch', { open: !vote })}>
                <RefreshCw />
                {local
                  ? l('Rematch', 'আবার খেলুন')
                  : vote
                    ? l('Cancel vote', 'ভোট বাতিল')
                    : (team ? present.length < 4 : present.length < 2)
                      ? l('Back to lobby', 'লবিতে ফিরুন')
                      : l('Rematch', 'আবার খেলুন') +
                        ' · ' +
                        present.filter((i) => r.players[i]!.vote).length +
                        '/' +
                        present.length}
              </button>
            )}
            <div className="resultActions">
              {!local && chat}
              {!local && leagueButton}
              {!watching && (
                <button
                  className="shareResult"
                  aria-label={l('Share anonymous result', 'নাম ছাড়া ফল শেয়ার করুন')}
                  onClick={() => setModal('shareResult')}
                >
                  <Share2 size={18} />
                </button>
              )}
              <button className="back viewBoard" onClick={() => setReviewId(g.id)}>
                <Grid3X3 size={17} />
                {l('View board', 'বোর্ড দেখুন')}
              </button>
              <button className="back" onClick={() => (local ? home() : setModal('leave'))}>
                {local ? l('Home', 'প্রথম পাতা') : l('Leave room', 'রুম ছাড়ুন')}
              </button>
            </div>
          </section>
        </div>
      )}
      {(modal || manual) && (
        <Modal
          label={modal === 'league' ? leagueTitle : undefined}
          close={() => {
            setModal('')
            setManual('')
          }}
        >
          {modal === 'league' ? (
            <Leaderboard l={l} initial={g?.phase === 'finished' ? divisionFor(g) : 'all'} />
          ) : modal === 'shareResult' && g?.phase === 'finished' ? (
            <ResultShare key={g.id} game={g} l={l} embedded={embedded} />
          ) : manual ? (
            <>
              <h3>{l('Copy manually', 'কপি করুন')}</h3>
              <InviteLink
                key={manual}
                value={manual}
                l={l}
                external={external}
                code={!manual.startsWith('https://') && !manual.startsWith('http://')}
                manual
              />
            </>
          ) : (modal === 'links' || modal === 'audience') && r ? (
            <div className="inviteSheet">
              <h2>{modal === 'links' ? l('Share room', 'রুম শেয়ার করুন') : audienceLabel}</h2>
              {modal === 'links' && embedded && !r.activityRoom && (
                <p>
                  {l(
                    'In Discord, friends can select Join by code and paste this code or link.',
                    'Discord-এ বন্ধুরা “কোড দিয়ে যোগ দিন” বেছে নিয়ে এই কোড বা লিংক দিতে পারবেন।',
                  )}
                </p>
              )}
              {modal === 'audience' && (
                <>
                  <div className="observerLine">
                    <Eye size={18} />
                    {viewers} / 32 {l('watching', 'জন দেখছেন')}
                  </div>
                  <p>
                    {l(
                      'Friends with the code can watch the board and reactions. Spectators cannot see room chat.',
                      'কোড পেলে বন্ধুরা বোর্ড ও ইমোজি দেখতে পারবেন। রুমের চ্যাট দর্শকেরা দেখবেন না।',
                    )}
                  </p>
                  {watching && g && (
                    <p className="angleHelp">
                      {l(
                        'Tap a player card to bring their pieces to your side. Tap it again to reset the board.',
                        'যাঁর দিক থেকে দেখতে চান তাঁর নাম চাপুন। আগের অবস্থায় ফিরতে আবার চাপুন।',
                      )}
                    </p>
                  )}
                  {host && !r.locked && !r.viewingLocked && (
                    <label className="observerToggle">
                      <input
                        type="checkbox"
                        checked={!r.noSpectators}
                        disabled={disabled}
                        onChange={(e) => act('audience', { open: e.target.checked })}
                      />
                      {l('Allow spectators', 'দর্শক প্রবেশ চালু')}
                    </label>
                  )}
                </>
              )}
              {modal === 'audience' && (r.noSpectators || r.locked) ? (
                <small>{l(...errors.private)}</small>
              ) : (
                <>
                  <button
                    className="back codeChip"
                    onClick={() => copy(r.code)}
                    title={l('Copy code', 'কোড কপি')}
                  >
                    {r.code}
                    <Copy size={17} />
                  </button>
                  <InviteLink
                    l={l}
                    value={modal === 'audience' || watching ? viewerLink : invite}
                    external={external}
                  />
                </>
              )}
            </div>
          ) : modal === 'roomRules' ? (
            <div className="roomRules">
              {lobbyRules}
              {seatTools}
              <button className="back" onClick={() => setModal('')}>
                {l('Back to lobby', 'লবিতে ফিরুন')}
              </button>
            </div>
          ) : modal === 'roomCode' ? (
            <>
              <h2>{joinLabel}</h2>
              {roomForm}
            </>
          ) : modal === 'resume' ? (
            resumeList
          ) : modal === 'profile' && r && !g ? (
            <>
              <h2>{l('Your seat', 'আপনার আসন')}</h2>
              <input
                className="code"
                aria-label={l('Nickname', 'ডাকনাম')}
                maxLength={24}
                value={nick}
                onChange={(e) => setNick(e.target.value)}
              />
              <div className="avatars profileAvatars">
                {Array.from({ length: 8 }, (_, i) => (
                  <button
                    key={i}
                    aria-label={l('Avatar ', 'অ্যাভাটার ') + (i + 1)}
                    aria-pressed={avatar === i}
                    className={i === avatar ? 'chosen' : ''}
                    onClick={() => setAvatar(i)}
                  >
                    <Avatar i={i} />
                  </button>
                ))}
              </div>
              <button
                className="gold"
                disabled={disabled || !nick.trim()}
                onClick={() => {
                  remember('avatar', avatar)
                  void act('profile', { name: nick.trim(), avatar })
                }}
              >
                {l('Save', 'সেভ করুন')}
              </button>
            </>
          ) : modal === 'local' || modal === 'cpu' ? (
            <LocalSetup
              key={modal}
              cpu={modal === 'cpu'}
              bn={opt.bn}
              first={{ name: nick.trim() || guest, avatar }}
              saved={saved}
              rename={(name, face) => {
                setNick(name)
                setAvatar(face)
                remember('nick', name)
                remember('avatar', face)
              }}
              begin={useLocalGame}
              advanced={advanced}
              offlineReady={offlineReady}
            />
          ) : modal === 'pause' && local ? (
            <>
              <h2>{l('Paused', 'বিরতি')}</h2>
              <p>{title}</p>
              <button className="gold" onClick={() => setModal('')}>
                {l('Resume game', 'খেলায় ফিরুন')}
              </button>
              <button className="back" onClick={home}>
                <House />
                {l('Save & go home', 'সেভ করে হোমে ফিরুন')}
              </button>
            </>
          ) : modal === 'chat' && r ? (
            <Chat
              key={r.code}
              draft={draft.current}
              online={online}
              muted={!!r.players[me]?.muted}
              code={r.code}
              bn={opt.bn}
              turn={
                !done &&
                title && (
                  <button
                    className={'chatTurn c' + displayed}
                    onClick={() => setModal('')}
                    aria-live="off"
                    title={l('Back to board', 'বোর্ডে ফিরুন')}
                    aria-describedby="return-tip"
                  >
                    <span>
                      {marks[displayed]} {title}
                    </span>
                    <strong>{seconds}s</strong>
                    <ArrowLeft size={17} />
                    <span id="return-tip" hidden>
                      {l('Back to board', 'বোর্ডে ফিরুন')}
                    </span>
                  </button>
                )
              }
            />
          ) : modal === 'avatar' ? (
            <>
              <h2>{l('Choose avatar', 'অ্যাভাটার বাছুন')}</h2>
              <div className="avatars">
                {Array.from({ length: 8 }, (_, i) => (
                  <button
                    aria-pressed={avatar === i}
                    className={avatar === i ? 'chosen' : ''}
                    key={i}
                    onClick={() => {
                      setAvatar(i)
                      remember('avatar', i)
                      setModal('')
                    }}
                    aria-label={l('Avatar ', 'অ্যাভাটার ') + (i + 1)}
                  >
                    <Avatar i={i} />
                  </button>
                ))}
              </div>
            </>
          ) : modal === 'leave' ? (
            <>
              <h2>
                {watching ? l('Stop watching?', 'দেখা শেষ করবেন?') : l('Back to home?', 'হোমে ফিরবেন?')}
              </h2>
              <p>
                {watching
                  ? l('The players will continue their match.', 'খেলোয়াড়দের খেলা চলবে।')
                  : g && !done
                    ? embedded
                      ? l(
                          'A bot will play until you rejoin this room.',
                          'রুমে ফিরে আসা পর্যন্ত বট আপনার চাল দেবে।',
                        )
                      : l(
                          'A bot will play until you resume in this browser.',
                          'এই ব্রাউজারে ফিরে না আসা পর্যন্ত বট আপনার চাল দেবে।',
                        )
                    : l('You will give up your seat.', 'আপনার আসন ছেড়ে দেবেন।')}
              </p>
              <button
                className="gold"
                disabled={online && busy}
                onClick={() => {
                  if (!online) {
                    socket.disconnect()
                    home()
                  } else void act(watching ? 'unwatch' : 'leave')
                }}
              >
                <House />
                {l('Go home', 'হোমে ফিরুন')}
              </button>
              <button className="back" onClick={() => setModal('')}>
                {l('Stay here', 'এখানেই থাকুন')}
              </button>
            </>
          ) : modal === 'diceStyle' ? (
            <>
              <h2>{l('Dice style', 'পাশার রং')}</h2>
              {diceStyles}
              <button className="back" onClick={() => setModal('')}>
                <Check size={18} />
                {l('Back to game', 'খেলায় ফিরুন')}
              </button>
            </>
          ) : modal === 'help' ? (
            <>
              <h2>{how}</h2>
              <div className="guideSections">
                {!embedded && (
                  <a href={opt.bn ? '/guide?lang=bn' : '/guide'} target="_blank" rel="noopener">
                    {l('Read the rules and examples', 'উদাহরণসহ নিয়ম পড়ুন')}
                  </a>
                )}
                <h3>
                  <Dices /> {l('Roll and move', 'পাশা ও চাল')}
                </h3>
                <p>
                  {l(
                    'Invite 1–3 friends. By default, if your first two rolls miss six, your third is a six. Tap the die to roll. Get a six to bring a piece out. Move clockwise and get all four home with exact rolls.',
                    '১–৩ জন বন্ধুকে ডাকুন। পাশায় চাপ দিয়ে চাল দিন। শুরুতে প্রথম দুই দানে ৬ না এলে তৃতীয় দানে ৬ দেওয়া হয়। ৬ পেলে গুটি বের করুন। ঘড়ির কাঁটার দিকে এগিয়ে ঠিক দানে চারটি গুটি ঘরে নিন।',
                  )}
                </p>
                <p>
                  {l(
                    'Tap a glowing piece to move it. Turn on Preview before moving in Settings to see the path first.',
                    'উজ্জ্বল গুটিতে চাপ দিলেই চাল হবে। আগে পথ দেখতে সেটিংসে "চালের আগে পথ দেখুন" চালু করুন।',
                  )}
                </p>
                <h3>
                  <Star /> {l('Safe squares and captures', 'নিরাপদ ঘর ও কাটাকাটি')}
                </h3>
                <p>
                  {l(
                    'Stars are safe. Capture a lone rival by landing on it. You can land on a pair. A second friendly piece arriving there captures both. A stack of three needs three attackers. Partners count together. A six, capture or finish earns one bonus. The third six is lost. After first place, the others play for rank.',
                    'তারায় নিরাপদ। প্রতিপক্ষের একা গুটির ঘরে নামলে সেটি কাটা যাবে। জোড়ার ঘরে ওঠা যায়। একই ঘরে আপনার পক্ষের দ্বিতীয় গুটি এলে জোড়া কাটা যায়। তিনটি কাটতে তিনটি লাগে। দলের গুটি একসঙ্গে গুনুন। ৬ পেলে, কাটলে বা ঘরে নিলে একটি বোনাস। তৃতীয় ৬ বাতিল। একজন জিতলে বাকিরা পরের স্থানের জন্য খেলবেন।',
                  )}
                </p>
                <h3>
                  <UsersRound /> {l('Teams', 'দলীয় খেলা')}
                </h3>
                <p>
                  {l(
                    'Opposite colors are partners and cannot capture one another. Finish your pieces, then help your partner. Bring home eight pieces as a team, or four in Sprint.',
                    'মুখোমুখি দুই রং এক দল। সঙ্গীর গুটি কাটা যায় না। নিজের সব গুটি ঘরে নিলে সঙ্গীর গুটি চালান। দল মিলে আটটি গুটি ঘরে নিলে জয়। দ্রুত ম্যাচে চারটি লাগবে।',
                  )}
                </p>
                <h3>
                  <Smartphone /> {l('Pass & play', 'এক ফোনে খেলুন')}
                </h3>
                <p>
                  {l(
                    'Sharing a phone? Tap the die beside your name. The board stays still. Tap a glowing piece and, if Preview is on, tap the marked destination to confirm.',
                    'এক ফোনে খেললে নিজের নামের পাশের পাশায় চাপুন। বোর্ড স্থির থাকবে। উজ্জ্বল গুটিতে চাপুন। পথ দেখানো চালু থাকলে গন্তব্যে চাপ দিয়ে চাল শেষ করুন।',
                  )}
                </p>
                <p>
                  {l(
                    'Use Home to save and leave. Choose Resume local on this device to continue.',
                    'হোম চাপলে খেলা সেভ করে বের হতে পারবেন। এই ফোনে ‘আগের খেলা’ চাপলে সেখান থেকে শুরু হবে।',
                  )}
                </p>
                <h3>
                  <Bot /> {l('vs Computer', 'কম্পিউটার')}
                </h3>
                <p>
                  {l(
                    'Play vs Computer works offline. Choose Easy, Normal or Hard, and switch any seat between a person and the computer.',
                    'কম্পিউটারের সঙ্গে খেলতে ইন্টারনেট লাগে না। সহজ, মাঝারি বা কঠিন বাছুন, আর যেকোনো আসনে মানুষ বা কম্পিউটার রাখুন।',
                  )}
                </p>
              </div>
              <button className="back" onClick={() => setModal('')}>
                <Check size={18} />
                {l('Got it', 'বুঝেছি')}
              </button>
            </>
          ) : (
            <>
              <h2>{l('Settings', 'সেটিংস')}</h2>
              {!(local && g) && diceStyles}
              <h3 className="preferenceTitle">
                <Gamepad2 size={20} />
                {l('Play and display', 'খেলা ও ডিসপ্লে')}
              </h3>
              <div className="preferences">
                <div className="boardModes" role="group" aria-label={l('Board view', 'বোর্ডের দৃশ্য')}>
                  {(['angled', 'top', 'flat'] as const).map((mode) => (
                    <button
                      type="button"
                      key={mode}
                      disabled={!canRender3D && mode !== 'flat'}
                      aria-pressed={boardMode === mode}
                      onClick={() => chooseView(mode)}
                    >
                      {mode === 'angled' ? <Layers /> : mode === 'top' ? <Grid3X3 /> : <Smartphone />}
                      {views[mode]}
                    </button>
                  ))}
                </div>
                {(!canRender3D || lost3D) && (
                  <small role="status">
                    {offlineLite
                      ? l('Connect to load 3D.', '৩ডি চালু করতে ইন্টারনেটে যুক্ত হোন।')
                      : lost3D
                        ? l(
                            '3D stopped. Choose a 3D view to try again.',
                            '৩ডি বন্ধ হয়েছে। আবার চেষ্টা করতে ৩ডি বেছে নিন।',
                          )
                        : l('This browser supports the 2D board only.', 'এই ব্রাউজারে শুধু ২ডি বোর্ড চলবে।')}
                  </small>
                )}
                {heat >= 2 && boardMode !== 'flat' && (
                  <small role="status">
                    {l(
                      'Cooling mode is on. Sharpness returns automatically when the device cools.',
                      'ফোন গরম হওয়ায় গ্রাফিক্স সাময়িক কমেছে। ঠান্ডা হলে নিজে থেকেই আগের মানে ফিরবে।',
                    )}
                  </small>
                )}
                {options.map(([key, label]) => (
                  <label key={key}>
                    {label}
                    <input type="checkbox" checked={opt[key]} onChange={() => toggle(key)} />
                  </label>
                ))}
              </div>
              {r && <p>{ruleText(r.rules)}</p>}
              {policies}
              <button className="back" onClick={() => setModal('help')}>
                <BookOpen />
                {how}
              </button>
            </>
          )}
          {notice && <p role="alert">{errors[notice] ? l(...errors[notice]) : notice}</p>}
        </Modal>
      )}
      {(notice || (!cookieIssue && !online && !local && (r || joining))) && !modal && (
        <div className="toast" role="alert">
          {notice ? (errors[notice] ? l(...errors[notice]) : notice) : l('Connecting…', 'সংযোগ হচ্ছে…')}
        </div>
      )}
    </>
  )
}
const Admin = ReactLazy(() => import('./admin.tsx'))
createRoot(document.getElementById('root')!).render(
  !embedded && location.pathname === '/admin' ? (
    <Suspense>
      <Admin />
    </Suspense>
  ) : (
    <App />
  ),
)
