import { Leaderboard } from './standings.tsx'
import { shownPlace } from './home-labels.tsx'
import { Medal } from './medal.tsx'
import { AudienceList, inLine, LineNote, listNames, NextSeat } from './audience.tsx'
import { NameSwitch, type Face } from './nameplate.tsx'
import { HowTo } from './how-to.tsx'
import { askToNotify, callBack, canNotify, clearCall, keepAwake } from './attention.ts'
import { Champions, Countdown, OtherPlaces } from './results.tsx'
import { divisionFor, placeLabel } from '../../shared/standings.ts'
import { ResultShare } from './result-share.tsx'
import { Computers, LobbyRules } from './lobby-rules.tsx'
import { InviteLink, writeClipboard, shareLink } from './invite.tsx'
import { webLanding } from './source.ts'
import { Playback } from './playback.ts'
import { activityOrigin, website } from '../../shared/discord.ts'
import type { Activity } from './discord.ts'
import {
  lazy as ReactLazy,
  useCallback,
  useEffect,
  useState,
  useRef,
  Suspense,
  type CSSProperties,
  type ReactNode,
} from 'react'
import { createRoot } from 'react-dom/client'
import {
  BatteryCharging,
  BookOpen,
  Gem,
  Eye,
  EyeOff,
  ShieldCheck,
  Sparkles,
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
  Download,
  Ellipsis,
  ShieldAlert,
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
  Play,
  SlidersHorizontal,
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
  moving,
  ally,
  type Rules,
} from '../../shared/game.ts'
import {
  normalize,
  alphabet,
  reactions,
  staffName,
  type Cheer,
  type Fans,
  type Watcher,
  type ResumeMatch,
  type Request,
  type Reply,
  type View,
  type Policy,
  type Message,
} from '../../shared/protocol.ts'
import { banText, PlayerMenu, storedMutes, storeMutes } from './player-menu.tsx'
import './safety.css'
import { install, useInstall, watchInstall } from './install.ts'
import { Announcement, Upkeep, usePolicy, useUpkeepWarnings } from './upkeep.tsx'
import { CrashScreen, resumeAfterCrash, watchErrors } from './crash.tsx'
import type { BanNotice } from '../../shared/safety.ts'
import { tumbleMs, forcedMoveMs } from '../../shared/timing.ts'
import { pulse, stopPulse } from './haptics.ts'
import { buzz } from './soundtrack.ts'
import { connect, socket, send, fetchMatches } from './net.ts'
import { silence, sound, cue, voice, unlock, muteAudio, onBeat } from './sound.ts'
import { Emoji, warmEmojis } from './reactions.tsx'
import { Victory } from './victory.tsx'
import { graphicsModes, rates, type Graphics } from './quality.ts'
import {
  lost3D as lost3DView,
  offeredRates,
  recentFrames,
  setStill,
  skipTime,
  step,
  useQuality,
  testing,
} from './frames.ts'
import { choose, levels } from '../../shared/ai.ts'
import { Fx } from './fx.tsx'
import { Board, Dice, available, boardCorner, moveOptions } from './board.tsx'
import { useFullscreen } from './fullscreen.ts'
import { useLayout } from './layout.ts'
import { LocalSetup } from './local-setup.tsx'
import { loadLocal, localKey, localCode, localStep, humans, saveDice } from './local.ts'
import { Avatar } from './avatar.tsx'
import { Chat } from './chat.tsx'
import { skins, pips } from './skins.ts'
import { Showcase } from './cover.tsx'
import { Sky } from './sky.tsx'
import '@fontsource-variable/nunito'
import '@fontsource-variable/baloo-2'
import './style.css'
import './mobile.css'
import './finish.css'
import './spectators.css'
import './match.css'
import './windows.css'
import './home.css'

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
    const saved = JSON.parse(readSetting('settings') || '{}')
    // Low graphics became Battery saver.
    if (!graphicsModes.includes(saved.graphics)) saved.graphics = saved.low ? 'saver' : 'auto'
    if (!rates.includes(saved.fps)) saved.fps = 60
    return saved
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
    lang: 'en',
    device: matchMedia('(pointer:coarse)').matches ? 'mobile' : 'desktop',
    qa: navigator.webdriver,
  }
}
const baseTitle = document.title
const embedded = location.origin === activityOrigin
const landing = embedded || /^\/admin(\/|$)/.test(location.pathname) ? undefined : webLanding()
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
const errors: Record<string, string> = {
  discordTimeout: 'Discord is taking a while. Reopen this Activity or retry.',
  discordConsent: 'Discord authorization was cancelled or unavailable. Try again with basic access.',
  discordAccess: 'Could not verify this Discord session. Reopen the Activity.',
  discordSetup: 'Discord access is not configured on this server.',
  muted: 'Chat and reactions are muted for this seat',
  viewEnded: 'Viewing has ended',
  observer: 'Spectators can only watch',
  quiet: 'Spectator reactions are off in this room',
  removed: 'You were removed from this room',
  closed: 'This room was closed',
  freed: 'The others went on without you. You can join them again or watch.',
  crowd: 'Lots of reactions right now. Try again in a moment.',
  audienceFull: 'The spectator area is full',
  private: 'Spectators are disabled in this room',
  playing: 'You have a seat here. Resume the match instead.',
  locked: 'The lobby is locked',
  maintenance: 'New rooms are temporarily paused',
  teamFull: 'This team is full. Choose the other team.',
  expired: 'Room not found or expired',
  seat: 'Your seat is unavailable',
  invalid: 'Enter a valid six-character code',
  host: 'Only the host can do that',
  full: 'Room is full',
  started: 'Match already started',
  slow: 'Too many attempts. Try again shortly.',
  stale: 'Table updated. Try again.',
  server: 'Connection interrupted. Try again.',
  turn: 'Wait for your turn',
  illegal: 'Choose a highlighted piece',
  players: 'More players needed',
  name: 'Enter a nickname',
  offline: 'Waiting for reconnection',
  banned: 'You can’t play online right now',
}
function Modal({ close, children, label }: { close: () => void; children: ReactNode; label?: string }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = ref.current!
    const opener = document.activeElement
    dialog.showModal()
    // Somebody on a keyboard continues from the button that opened this window. A text
    // field would open the keyboard of a phone again.
    const back = () => {
      if (
        opener instanceof HTMLButtonElement &&
        opener.isConnected &&
        document.activeElement === document.body
      )
        opener.focus({ preventScroll: true })
    }
    // Mobile keyboards can shrink and pan only the visual viewport.
    const viewport = window.visualViewport
    if (!viewport) return back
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
      back()
    }
  }, [])
  return (
    <dialog
      ref={ref}
      aria-label={label}
      onCancel={(e) => {
        // The page decides what comes next. It may be another dialog.
        e.preventDefault()
        close()
      }}
      onClose={close}
      onClick={(e) => {
        if (e.target === ref.current) close()
      }}
      // The title keeps its place, and gets a background once text runs below it.
      onScroll={(e) => {
        if (e.target === ref.current) ref.current.classList.toggle('scrolled', ref.current.scrollTop > 4)
      }}
    >
      <section>
        <button className="close icon" aria-label="Close" title="Close" onClick={close}>
          <X />
        </button>
        {children}
      </section>
    </dialog>
  )
}
const prefs = {
  mute: false,
  top: false,
  reduce: matchMedia('(prefers-reduced-motion: reduce)').matches,
  auto: true,
  // Off means one tap moves a piece, as most mobile Ludo apps do.
  preview: false,
  vibrate: false,
  alert: false,
  showFps: false,
  flat: false,
  graphics: 'auto' as Graphics,
  fps: 60,
}
type Pref = Exclude<keyof typeof prefs, 'graphics' | 'fps'>
type BoardMode = 'angled' | 'top' | 'flat'
// Written straight to the page, so measuring does not re-render the match.
function FrameRate() {
  const label = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    const timer = setInterval(() => {
      const spans = recentFrames()
      if (!label.current) return
      const fps = spans.length > 4 ? Math.round((1000 * spans.length) / spans.reduce((a, b) => a + b)) : 0
      // A still board draws nothing. That is a rest, not a slow frame rate.
      label.current.textContent = (fps ? fps + ' fps' : 'idle') + (step() ? ' · −' + step() : '')
    }, 500)
    return () => clearInterval(timer)
  }, [])
  return <span ref={label} className="frameRate" aria-hidden="true" />
}
function App() {
  const [opt, setOpt] = useState<typeof prefs>(() => ({
    ...prefs,
    ...storedSettings(),
  }))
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
    if (key === 'alert' && next.alert && canNotify(embedded))
      void askToNotify().then((ok) => {
        if (!ok) toast('This browser blocks notifications. You will still hear a sound.', 6000)
      })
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
  const [{ policy: sentPolicy, skew }, setPolicy] = useState<{ policy: Policy; skew: number }>({
    policy: { accepting: true, notice: '' },
    skew: 0,
  })
  const installable = useInstall()
  const policy = usePolicy(sentPolicy, skew)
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
  // It is kept for this match in this tab, so a reload shows the same side. The room
  // code itself is never stored: inside Discord it must not outlive the screen.
  const [angle, saveAngle] = useState<{ match: string; seat: number } | undefined>(() => {
    try {
      return JSON.parse(sessionStorage.watchAngle ?? 'null') ?? undefined
    } catch {
      return undefined
    }
  })
  const setAngle = (next?: { match: string; seat: number }) => {
    saveAngle(next)
    try {
      if (next) sessionStorage.watchAngle = JSON.stringify(next)
      else sessionStorage.removeItem('watchAngle')
    } catch {
      // Private windows may refuse storage.
    }
  }
  const [watchers, setWatchers] = useState<Watcher[]>([])
  const [fans, setFans] = useState<Fans>()
  const [watchId, setWatchId] = useState<string>()
  const [removing, askRemove] = useState<Watcher>()
  const viewers = watchers.length
  const place = watchers.find((p) => p.id === watchId)?.next
  const inQueue = useRef(false)
  // The name a spectator is shown with, for connections that outlive a render.
  const self = useRef<Face>(undefined)
  const watching = !!r?.spectating
  const { plan, best } = useQuality(opt.graphics, opt.fps)
  const [barred, bar] = useState<BanNotice>()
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
    // The first connection takes a moment on a slow phone. Only a device without a network is told at once.
    const timeoutId = setTimeout(() => setShowOffline(true), navigator.onLine ? 7000 : 1200)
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
    bubbles = useRef(new Map<number, () => void>()),
    // Which ear hears a seat. Kept in a ref for events that outlive a render.
    ear = useRef<(i: number) => number>(() => 0),
    // The last reaction of each seat while a dialog covered the board.
    covered = useRef(new Map<number, { emoji: number; at: number }>()),
    peekTimers = useRef(new Map<number, number>()),
    sentReactions = useRef<number[]>([])
  // Reactions from spectators and staff. They rise from the edge of the board, never from a player's home.
  const [cheers, setCheers] = useState<
    { id: number; from: Cheer['from']; emoji: number; name?: string; x: number }[]
  >([])
  const cheerTimers = useRef(new Set<() => void>())
  const lastCheer = useRef({ id: 0, heard: 0 })
  // People this player does not want to hear from in this room.
  const [mutes, setMutes] = useState(storedMutes)
  const silenced = useRef(new Set<string>())
  silenced.current = new Set(mutes)
  const [person, setPerson] = useState<{ who: string; chat: boolean }>()
  function openPerson(who: string) {
    setPerson({ who, chat: opened.current === 'chat' })
    setModal('player')
  }
  function toggleMute(who: string) {
    const next = mutes.includes(who) ? mutes.filter((id) => id !== who) : [...mutes, who].slice(-60)
    setMutes(next)
    storeMutes(next)
    const seat = current.current?.players.findIndex((p) => p?.who === who) ?? -1
    if (seat < 0) return
    bubbles.current.get(seat)?.()
    playFx((old) => old.filter((b) => b.i !== seat))
    setPeeks((old) => old.filter((b) => b.i !== seat))
  }
  function resetReactions() {
    for (const timer of peekTimers.current.values()) clearTimeout(timer)
    for (const cancel of [...bubbles.current.values(), ...cheerTimers.current]) cancel()
    covered.current.clear()
    cheerTimers.current.clear()
    setCheers([])
    bubbles.current.clear()
    peekTimers.current.clear()
    playFx([])
    setPeeks([])
  }
  function cheer(from: Cheer['from'], emoji: number, name: string | undefined, delay: number) {
    const game = current.current?.game?.id
    if (!game || document.hidden) return
    const later = (run: () => void, ms: number, play?: () => void) => {
      const cancel = onBeat(ms, play, () => {
        cheerTimers.current.delete(cancel)
        run()
      })
      cheerTimers.current.add(cancel)
    }
    const seen = () => current.current?.game?.id === game && !document.hidden && !opened.current
    // A busy audience is heard now and then instead of for every single emoji.
    const heard = !pref.current.mute && (from === 'staff' || Date.now() - lastCheer.current.heard > 1500)
    if (heard) lastCheer.current.heard = Date.now()
    later(
      () => {
        if (!seen()) return
        const id = ++lastCheer.current.id
        // Neighbouring cheers use different lanes, so they stay readable.
        setCheers((old) => [...old.slice(-5), { id, from, emoji, name, x: 26 + ((id * 17) % 49) }])
        later(() => setCheers((old) => old.filter((c) => c.id !== id)), from === 'staff' ? 2600 : 2000)
      },
      delay,
      heard ? () => seen() && voice(emoji, -1) : undefined,
    )
  }
  // A chat message also shows for a moment at the sender's corner of the board, as a speech bubble.
  // Seat -1 is a message from staff: it shows in the middle and stays longer.
  function peek(i: number, text: string, id: number) {
    const g = current.current?.game
    if (!g || g.phase === 'finished' || (i >= 0 && !g.order.includes(i))) return
    clearTimeout(peekTimers.current.get(i))
    const at = Date.now()
    setPeeks((old) => [...old.filter((b) => b.i !== i), { i, at, text, id }])
    peekTimers.current.set(
      i,
      window.setTimeout(
        () => {
          peekTimers.current.delete(i)
          setPeeks((old) => old.filter((b) => b.i !== i))
        },
        i < 0 ? 7000 : 3600,
      ),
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
    bubbles.current.get(i)?.()
    const seen = () => current.current?.game?.id === id && !document.hidden && !opened.current
    const cancel = onBeat(
      delay,
      pref.current.mute ? undefined : () => seen() && voice(emoji, i, ear.current(i)),
      () => {
        if (!seen()) {
          bubbles.current.delete(i)
          playFx((old) => old.filter((b) => b.i !== i))
          // Keep it for when the dialog closes.
          if (opened.current && current.current?.game?.id === id)
            covered.current.set(i, { emoji, at: Date.now() })
          return
        }
        const at = Date.now()
        playFx((old) => [...old.filter((b) => b.i !== i), { i, emoji, at }])
        const timer = window.setTimeout(() => {
          bubbles.current.delete(i)
          playFx((old) => old.filter((b) => b.i !== i))
        }, 1480)
        bubbles.current.set(i, () => clearTimeout(timer))
      },
    )
    bubbles.current.set(i, cancel)
  }
  // Show what friends sent while a dialog was open, one after another.
  useEffect(() => {
    if (modal) return
    let wait = 200
    for (const [i, { emoji, at }] of covered.current)
      if (Date.now() - at < 15000) {
        react(i, emoji, wait)
        wait += 350
      }
    covered.current.clear()
  }, [modal])
  const playingId = r?.game?.id
  useEffect(() => {
    if (playingId) warmEmojis()
  }, [playingId])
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
  // Every seat is taken or the match runs. Watching is the way in, and the next match has a line.
  const taken = joining && !!info && (info.started || info.size > 3) && !resume.some((m) => m.code === cn)
  const viewing = watchOnly || taken
  const local = r?.code === localCode
  const full = useFullscreen(!!r?.game)
  const layout = useLayout()
  const g = r?.game,
    me = r?.me ?? 3,
    host = r?.players[me]?.host,
    team = r?.mode === 'teams',
    last = g?.last
  const graphicsNames: Record<Graphics, string> = {
    auto: 'Auto',
    ultra: 'Ultra',
    saver: 'Battery saver',
  }
  const [playback] = useState(
    () =>
      new Playback(presentRoom, (draw) => {
        const id = requestAnimationFrame(draw)
        return () => cancelAnimationFrame(id)
      }),
  )
  useEffect(() => () => playback.reset(), [playback])
  useEffect(() => {
    if (!testing) return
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
    const host = window as Window & { orbitDiagnostics?: () => unknown; orbitSkip?: typeof skipTime }
    host.orbitSkip = skipTime
    host.orbitDiagnostics = () => ({
      ...playback.stats.summary(),
      activeFrames: spans.length,
      frameP95: spans.toSorted((a, b) => a - b)[Math.ceil(0.95 * spans.length) - 1] ?? 0,
    })
    return () => {
      cancelAnimationFrame(frame)
      delete host.orbitDiagnostics
      delete host.orbitSkip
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
    color = (i: number) => colors[i]
  const mode = (t: boolean) => (t ? 'Teams · 2v2' : 'Classic')
  const toast = (msg: string, duration = 3200) => {
    setNotice(msg)
    clearTimeout(timeout.current)
    timeout.current = window.setTimeout(() => setNotice(''), duration)
  }
  useUpkeepWarnings(policy.maintenance, skew, !!r?.game && !local, (text) => toast(text, 7000))
  const [lost3D, setLost3D] = useState(false)
  const retries = useRef({ game: '', count: 0 })
  const fallback = useCallback(() => {
    lost3DView()
    setLost3D(true)
  }, [])
  const offlineLite = !navigator.onLine && !cached3D && (opt.flat || lost3D)
  const canRender3D = !offlineLite && (!(g || modal === 'options') || available())
  const flat = opt.flat || lost3D || !canRender3D
  const boardMode: BoardMode = flat ? 'flat' : opt.top ? 'top' : 'angled'
  const views: Record<BoardMode, string> = {
    angled: 'Angled 3D',
    top: 'Top view',
    flat: '2D board',
  }
  const nextView = boardMode === 'angled' ? 'top' : boardMode === 'top' ? 'flat' : 'angled'
  function chooseView(mode: BoardMode) {
    if (!canRender3D && mode !== 'flat') return
    setLost3D(false)
    retries.current.count = 0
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
        toast('Storage unavailable. Keep this tab open.')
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
    if (sync || state.audience) {
      setWatchers(state.audience ?? [])
      setFans(state.fans)
    }
    if (sync) setWatchId(state.watchId)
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
    if (old?.code === state.code && old.spectating && !state.spectating) {
      inQueue.current = false
      setModal('')
      toast('You have a seat. You are ' + colors[state.me] + '.')
    } else if (!state.spectating && state.game && old?.game?.id === state.game.id && old.me !== state.me) {
      toast('You are now ' + colors[state.me])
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
    if (old?.code !== state.code) {
      setWatchers(state.audience ?? [])
      setFans(state.fans)
    }
    roomAddress(address(state))
  }
  const [tapped, setTapped] = useState(0)
  // Lay the die down again when the answer takes too long. The request goes on.
  useEffect(() => {
    if (!tapped) return
    const timer = window.setTimeout(() => setTapped(0), 2500)
    return () => clearTimeout(timer)
  }, [tapped])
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
    // The die answers the tap at once and flows into the throw when the server has rolled.
    if (cmd === 'roll') setTapped(Date.now())
    const res = await send({ cmd, code: r?.code, v: r?.v, id: g?.id, ...args })
    lock.current = false
    setBusy(false)
    setTapped(0)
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
    if (cmd === 'queue') {
      if (res.error) toast(res.error)
      else {
        inQueue.current = args.open !== false
        if (res.state) receive(res, true)
      }
      return
    }
    if (cmd === 'unwatch') {
      inQueue.current = false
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
    // Stops trying to connect. Playing on this device still works.
    function barredFrom(notice: BanNotice) {
      blocked = true
      clearTimeout(retry)
      bar(notice)
      setResume([])
      if (current.current?.code !== localCode && current.current) home()
      if (embedded) {
        activityPaused.current = true
        joiningActivity = false
        setActivityStatus('banned')
      }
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
          connect()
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
        if (!socket.connected) connect()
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
        const res = await send({
          cmd: 'spectate',
          code: c,
          activitySeat: c ? undefined : activity?.seat(),
          ...self.current,
        })
        if (!socket.connected || current.current?.code !== c) return
        if (res.error === 'playing') {
          // The seat came while this tab was offline.
          const seated = await send({ cmd: 'sync', code: c })
          if (current.current?.code === c && seated.state) receive(seated, true)
        } else if (res.state) {
          receive(res, true)
          // The place in line ended with the old connection. Ask again.
          if (inQueue.current) void send({ cmd: 'queue', code: res.state.code, open: true })
        } else if (res.error === 'server' || res.error === 'slow') {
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
        await act('spectate', { code: initial, ...self.current })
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
      .on('policy', (policy: Policy, now?: number) => setPolicy({ policy, skew: now ? now - Date.now() : 0 }))
      .on('dice', saveDice)
      .on('banned', barredFrom)
      .on('connect', () => {
        bar(undefined)
        renewing = false
        setCookieIssue(false)
        renewed = false
        void sync(true)
      })
      .on('discord-expired', () => {
        if (embedded) renewActivity = true
      })
      .on('connect_error', (e: Error & { data?: unknown }) => {
        if (e.message === 'banned') return barredFrom(e.data as BanNotice)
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
        setTapped(0)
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
      .on('audience', ({ code, people, fans }: { code: string; people: Watcher[]; fans?: Fans }) => {
        if (current.current?.code !== code) return
        setWatchers(people)
        setFans(fans)
      })
      .on('fans', ({ code, fans }: { code: string; fans: Fans }) => {
        if (current.current?.code === code) setFans(fans)
      })
      .on('gone', (c, reason?: string) => {
        if (c === current.current?.code) {
          const watching = current.current?.spectating
          home()
          if (watching) {
            inQueue.current = false
            const why = reason === 'removed' ? 'removed' : 'viewEnded'
            if (embedded) setActivityStatus(why)
            else toast(why)
          } else if (reason) {
            // Leaving by yourself needs no words. Everything else does.
            if (embedded) setActivityStatus(reason)
            else toast(reason, 7000)
          }
        }
      })
      .on('message', (e: { code: string; message: Message }) => {
        if (e.code !== current.current?.code || e.message.mine || opened.current === 'chat') return
        if (e.message.who && silenced.current.has(e.message.who)) return
        unseen.current.add(e.message.id)
        mark(unseen.current.size)
        if (document.hidden) return
        if (!pref.current.mute) cue('chat')
        if (pref.current.vibrate) pulse([10], true)
        if (e.message.staff) {
          const g = current.current?.game
          if (g && g.phase !== 'finished' && !opened.current) peek(-1, e.message.body, e.message.id)
          else toast(staffName + ': ' + e.message.body, 7000)
        } else if (e.message.seat !== undefined && !opened.current)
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
        if (silenced.current.has(current.current?.players[i]?.who ?? '')) return
        react(i, emoji, Math.min(200, Math.max(0, at - Date.now() - serverOffset.current)))
      })
      .on('cheer', ({ code, from, emoji, name, at }: Cheer & { code: string }) => {
        if (current.current?.code !== code || document.hidden) return
        cheer(from, emoji, name, Math.min(200, Math.max(0, at - Date.now() - serverOffset.current)))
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
    if (resumeAfterCrash()) {
      const local = loadLocal()
      if (local?.game) useLocalGame(local, false)
    }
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
    setInfo(undefined)
    if (!joining || !valid || r) return
    const controller = new AbortController()
    let timer: number | undefined
    const look = (again = false) =>
      fetch('/api/room/' + cn, { signal: controller.signal })
        .then(async (res) => {
          if (res.ok) {
            const room = (await res.json()) as NonNullable<typeof info>
            setInfo(room)
            // A seat can open while somebody waits on this page.
            if (room.started || room.size > 3) timer = window.setTimeout(look, 10000, true)
          } else if (!again) toast(res.status === 429 ? 'slow' : 'expired')
          else if (res.status === 429) timer = window.setTimeout(look, 30000, true)
          else {
            setInfo(undefined)
            toast('expired')
          }
        })
        .catch(() => {
          if (again && !controller.signal.aborted) timer = window.setTimeout(look, 10000, true)
        })
    void look()
    return () => {
      controller.abort()
      clearTimeout(timer)
    }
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
    // Winners and shared phones hear the fanfare, the other players a kind tune.
    const ending =
      g.phase !== 'finished'
        ? undefined
        : you >= 0 && r?.players[you] && !watching && g.winner !== null && !ally(g, you, g.winner)
          ? 'lost'
          : 'won'
    // A late packet joins the sound where the board animation is. Notes that already passed are skipped,
    // and an old snapshot after a reconnect plays nothing.
    if (!opt.mute) sound(last, ending, elapsed, ear.current(last.by))
    if (!opt.vibrate || !navigator.vibrate) return
    // Feel your own actions and hits on your own pieces. Ignore routine opponent moves.
    const own = local ? r?.players[last.by]?.bot === undefined : last.by === me
    if (!own && !last.victims?.some(([seat]) => seat === you)) return
    const [at, pattern] = buzz(last, ending)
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
    return onBeat(
      g.ready - offset.current - Date.now(),
      pref.current.mute ? undefined : () => cue('turn'),
      () => {
        if (pref.current.vibrate && !document.hidden) pulse([19, 58, 19])
        if (pref.current.alert && document.hidden && !local)
          void callBack(embedded, pref.current.mute, g.rules.seconds)
      },
    )
  }, [g?.id, g?.turn, mine])
  // The call is out of date as soon as the player looks or the turn has passed.
  useEffect(() => {
    if (!mine || local) return
    const seen = () => {
      if (!document.hidden) void clearCall()
    }
    document.addEventListener('visibilitychange', seen)
    return () => {
      document.removeEventListener('visibilitychange', seen)
      if (pref.current.alert) void clearCall()
    }
  }, [mine, local])
  // Nobody should have to tap a dark screen to see their turn.
  const inPlay = !!g && g.phase !== 'finished'
  useEffect(() => (inPlay ? keepAwake() : undefined), [inPlay])
  // Show the turn in the tab title while this page is in the background.
  useEffect(() => {
    if (!g || g.phase === 'finished' || !mine || local) return
    const flag = () => {
      document.title = document.hidden ? '🎲 ' + 'Your turn' + ' · ' + baseTitle : baseTitle
    }
    flag()
    document.addEventListener('visibilitychange', flag)
    return () => {
      document.removeEventListener('visibilitychange', flag)
      document.title = baseTitle
    }
  }, [mine, local, g?.phase])
  const codeCopied = 'Room code copied'
  const linkCopied = 'Link copied'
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
  const face = { name: nick.trim() || guest, avatar }
  self.current = face
  const leagueTitle = 'Leaderboard'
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
  const settings = icon('Settings', <Settings />, () => setModal('options'))
  const mute = icon(opt.mute ? 'Unmute' : 'Mute', opt.mute ? <VolumeX /> : <Volume2 />, () => toggle('mute'))
  const chat = !watching && (
    <div className={'chatBtn ' + (unread ? 'unread' : '')}>
      {icon('Room chat', <MessageCircle />, () => {
        clearUnread()
        setModal('chat')
      })}
      {unread > 0 && (
        <span className="unreadCount" role="status" aria-label={unread + ' unread messages'}>
          {unread > 99 ? '99+' : unread}
        </span>
      )}
    </div>
  )
  const leave = (
    <button
      type="button"
      aria-label={watching ? 'Home · Stop watching' : 'Home'}
      title={watching ? 'Stop watching' : 'Back to home'}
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
      <span>Home</span>
    </button>
  )
  const ruleText = (u: Rules) =>
    [
      ...(u.sprint ? ['Sprint · 2 pieces'] : []),
      ...(u.quick ? ['A 6 in your first 3 rolls'] : []),
      'Enter on ' + (u.one ? '1 or 6' : '6'),
      'Exact finish',
      'Safe stars',
      u.pairs ? 'Land on pairs · Use two to capture a pair' : 'Capture entire enemy stacks',
      ...(u.blockade ? ['Cannot pass a rival pair outside safe stars'] : []),
      'Extra roll for 6' + (u.capture ? ', capture' : '') + (u.finish ? ', finish' : ''),
      u.penalty ? 'Third six forfeited' : 'Unlimited sixes',
      ...(team ? [] : [u.ranked ? 'Play for all places' : 'First to finish wins immediately']),
      local ? 'No timer' : u.seconds + 's per decision',
    ].join(' • ')
  const how = 'How to play'
  const nickname = (
    <div className="nickname">
      <button
        type="button"
        className="pickAvatar"
        aria-label="Choose avatar"
        onClick={() => setModal('avatar')}
      >
        <Avatar i={avatar} />
        <Plus size={15} />
      </button>
      <label htmlFor="nick">
        <small>Nickname</small>
        <input
          id="nick"
          aria-label="Nickname"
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
  const choice = (key: Exclude<Pref, 'flat' | 'top'>, label: string) => (
    <label>
      {label}
      <input type="checkbox" checked={opt[key]} onChange={() => toggle(key)} />
    </label>
  )
  const advanced: [keyof Rules, string][] = [
    ['sprint', 'Sprint · 2 pieces per player'],
    ['pairs', 'Match stack size to capture'],
    ['blockade', 'Block passing over rival pairs'],
    ['ranked', 'Play for all places'],
    ['quick', 'A 6 within the first 3 rolls'],
    ['one', 'Enter on 1 or 6'],
    ['capture', 'Bonus for capture'],
    ['finish', 'Bonus for finishing'],
    ['penalty', 'Cancel third six'],
  ]
  const countOnline = r?.players.filter((p) => p?.online).length || 0,
    need = (team ? 4 : 2) - countOnline,
    wait = r?.players.some((p) => p && !p.online),
    // Nobody else sits here, so one tap can fill the table and start.
    alone = r?.players.filter((p) => p && p.bot === undefined).length === 1,
    // A computer gives its seat to a friend.
    roomFull = !!r?.players.every((p) => p && p.bot === undefined)
  // The server already knows the next player. Keep the current actor lit until
  // the die or piece settles, without changing the authoritative turn or timer.
  const rolling = !!last && last.kind !== 'move' && !ready && now - last.at < tumbleMs
  const animating = rolling || (last?.kind === 'move' && !ready)
  useEffect(() => setStill(!animating), [animating])
  // The phone can close the 3D view when it is hot or the game is in the
  // background. Return to it between moves, with a limit for each match.
  useEffect(() => {
    const id = g?.id ?? ''
    if (retries.current.game !== id) retries.current = { game: id, count: 0 }
    const wait = [3000, 20000, 60000][retries.current.count]
    if (!lost3D || opt.flat || animating || plan.why === 'critical' || !wait) return
    let timer = 0
    const start = () => {
      clearTimeout(timer)
      if (!document.hidden)
        timer = window.setTimeout(() => {
          retries.current.count++
          setLost3D(false)
        }, wait)
    }
    start()
    document.addEventListener('visibilitychange', start)
    return () => {
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', start)
    }
  }, [lost3D, opt.flat, animating, plan.why, g?.id])
  // Tell the player once per match why the picture changed.
  const [heatNote, setHeatNote] = useState<'' | 'hot' | 'slow' | 'critical'>('')
  const noted = useRef('')
  useEffect(() => {
    const why = plan.why === 'lost' ? '' : plan.why
    if (!g || !why || flat) return setHeatNote('')
    const key = g.id + (why === 'critical' ? '!' : '')
    if (noted.current === key || noted.current === g.id + '!') return setHeatNote('')
    noted.current = key
    setHeatNote(why)
    const timer = window.setTimeout(() => setHeatNote(''), 9000)
    return () => clearTimeout(timer)
  }, [plan.why, g?.id, flat])
  const fixed = local && !solo
  const displayed = (animating || (fixed && !ready)) && last ? last.by : (g?.turn ?? me)
  const perspective =
    watching && angle && angle.match === g?.id && g?.order.includes(angle.seat) ? angle.seat : undefined
  // The server forgets a spectator's side with the connection, so it is told again after a new one.
  const supported = useRef<number>(undefined)
  useEffect(() => {
    if (!watching || !online || !g) {
      supported.current = undefined
      return
    }
    if (supported.current === perspective) return
    const timer = window.setTimeout(() => {
      supported.current = perspective
      void send({ cmd: 'support', code: r!.code, id: g.id, a: perspective })
    }, 250)
    return () => clearTimeout(timer)
  }, [watching, online, g?.id, perspective])
  const supporters = (i: number) =>
    Math.max((fans && fans.match === g?.id && fans.seats[i]) || 0, perspective === i ? 1 : 0)
  const corner = (i: number) => boardCorner(i, perspective ?? seat, fixed)
  ear.current = (i) => ([1, 2].includes(corner(i)) ? 0.42 : -0.42)
  // Map the clockwise seat indices to the two rows of the board as seen by this player.
  const positions = g?.order.length === 2 ? [3, 1, 0, 2] : [0, 1, 3, 2]
  const boardOrder =
    g?.order.slice().sort((a, b) => positions.indexOf(corner(a)) - positions.indexOf(corner(b))) ?? []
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
  const seconds = g
    ? Math.max(
        0,
        Math.min(
          r?.paused ? 60 : g.rules.seconds,
          Math.ceil(((r?.paused || g.deadline) - (tick + serverOffset.current)) / 1000),
        ),
      )
    : 0
  // The die sits beside whoever plays now, in every mode. On your own turn it moves to the thumb.
  const away = fixed || displayed !== you
  const total = r?.clockPaused ? 60 : r?.paused ? 5 : (g?.rules.seconds ?? 30)
  const shownPerson = r?.players.findIndex((p) => p && p.who === person?.who) ?? -1
  const playerCards = r && g && (
    <div className="scores">
      {boardOrder.map((i) => {
        const player = r.players[i]!
        const active = i === displayed && g.phase !== 'finished'
        const place = shownPlace(g, i, !!animating)
        const status = place
          ? 'Finished'
          : player.bot !== undefined
            ? 'Computer · ' + levels[player.bot]
            : !player.online
              ? active && !r.paused
                ? 'Bot playing'
                : 'Offline'
              : ''
        const teamName = team ? (i % 2 ? 'B' : 'A') : ''
        return (
          <div
            className={
              'score c' +
              i +
              (active ? ' active' : '') +
              (active && away ? ' hasDie' : '') +
              (reviewing && g.winner !== null && ally(g, i, g.winner) ? ' victor' : '')
            }
            key={i}
            data-corner={corner(i)}
            aria-current={active ? 'true' : undefined}
            data-place={place || undefined}
            title={[name(i), color(i), teamName && 'Team ' + teamName, !team && placeLabel(place), status]
              .filter(Boolean)
              .join(' · ')}
          >
            {!watching && !local && player.who && i !== me && (
              <button
                type="button"
                className="cardMenu"
                aria-label={'Options for ' + name(i)}
                onClick={() => openPerson(player.who!)}
              />
            )}
            {watching && (
              <button
                type="button"
                className="watchAngle"
                aria-pressed={perspective === i}
                aria-label={'View from ' + name(i) + ' · ' + color(i)}
                onClick={() => setAngle(perspective === i ? undefined : { match: g.id, seat: i })}
              />
            )}
            <span
              className={'portrait' + (active && !local ? ' timed' : '')}
              style={active && !local ? ({ '--left': seconds / total } as CSSProperties) : undefined}
            >
              <Avatar i={player.avatar} photo={player.photo} />
              {status && !place && (
                <span className="seatStatus" role="img" aria-label={status}>
                  {player.bot !== undefined || (active && !r.paused) ? <Bot /> : <WifiOff />}
                </span>
              )}
              <Medal place={place} team={team} />
            </span>
            <div className="identity">
              <div className="seatName">
                <b dir="auto">{name(i)}</b>
                {i === you && <em>You</em>}
                {player.who && mutes.includes(player.who) && (
                  <VolumeX className="mutedMark" role="img" aria-label="Muted for you" />
                )}
              </div>
              <small>
                <span className="srOnly">{marks[i] + ' ' + color(i)} · </span>
                {team && (
                  <span className="teamTag">
                    <span className="teamWord">Team </span>
                    {teamName}
                  </span>
                )}
                <span className="tally">
                  <span className="tallyWord">Home </span>
                  {count(g, i)}/{goal(g.rules)}
                </span>
                {supporters(i) > 0 && (
                  <span
                    className={'fans' + (perspective === i ? ' own' : '')}
                    role="img"
                    aria-label={
                      supporters(i) + (supporters(i) === 1 ? ' spectator' : ' spectators') + ' on this side'
                    }
                  >
                    <Eye />
                    {supporters(i)}
                  </span>
                )}
                {status && !place && <span className="statusDetail">{status}</span>}
              </small>
            </div>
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
  // A clock tick for each of the last five seconds of this player's online decision.
  useEffect(() => {
    if (!g || local || !mine || !ready || r?.paused || seconds < 1 || seconds > 5 || opt.mute) return
    cue('tick')
  }, [seconds])
  const hint =
    last?.kind === 'third'
      ? 'Third six lost'
      : last?.kind === 'blocked'
        ? 'No legal move'
        : last?.kind === 'move'
          ? last.victims?.length
            ? 'Captured ×' + last.victims.length + (last.bonus ? ' · Bonus roll' : '')
            : last.to === 56
              ? 'Home!'
              : last.bonus
                ? 'Bonus roll'
                : 'Moved #' + (last.token! + 1)
          : last?.kind === 'roll' && last.die === 6 && ready
            ? g?.sixes === 2 && g.rules.penalty
              ? 'One more six loses the turn'
              : 'Six!'
            : ''
  const title =
    g &&
    (fixed && !ready && !animating && last && displayed !== g.turn
      ? name(displayed) + ' · ' + hint
      : animating
        ? name(displayed) + (rolling ? ' · Rolling…' : ' · Moving…')
        : r?.clockPaused
          ? 'Match paused'
          : r?.paused
            ? name(g.turn) + ' · Reconnecting'
            : !local && !r?.players[g.turn]?.online
              ? 'Bot · ' + name(g.turn)
              : mine && (!local || solo)
                ? 'Your turn'
                : name(g.turn) + '’s turn')
  const canRoll = !disabled && ready && mine && g?.phase === 'roll' && !r?.paused
  const vote = r?.players[me]?.vote
  // Players still at the table after a match. Those who left or did not come back are not waited for.
  const present = seats.filter((i) => r?.players[i] && !r.players[i]!.left && r.players[i]!.online)
  const voters = present.filter((i) => r!.players[i]!.bot === undefined)
  const nextPlayers = Math.min(4, present.length + inLine(watchers).length)
  // Says what to do next, in words, right beside whose turn it is.
  const prompt =
    !g || !mine || animating || !ready || r?.paused || (!local && !online)
      ? ''
      : g.phase === 'roll'
        ? 'Tap the die'
        : chosen
          ? 'Confirm'
          : moving(g) !== me
            ? 'Tap a ' + color(moving(g)) + ' piece'
            : forced && opt.auto
              ? ''
              : 'Tap a piece'
  const dieButton = (
    <button
      data-corner={away ? corner(displayed) : undefined}
      className={
        'rollPad c' +
        displayed +
        (away ? ' seatDie' : ' ownDie') +
        (canRoll ? ' rollNow' : '') +
        (chosen && ready ? ' narrow' : '')
      }
      aria-label={'Roll dice' + (fixed ? ' · ' + color(displayed) + ' · ' + name(displayed) : '')}
      disabled={!canRoll}
      onClick={() => act('roll')}
    >
      {canRoll && !away && <ChevronsRight />}
      <span
        className="die"
        role="img"
        aria-live="polite"
        aria-label={rolling && !opt.reduce ? 'Rolling' : 'Die ' + (last?.die || 6)}
      >
        <Suspense fallback={last?.die || 6}>
          <Dice
            skin={skin}
            face={last?.die || 6}
            at={last && last.kind !== 'move' ? last.at : 0}
            offset={offset.current}
            shake={tapped}
            reduce={opt.reduce}
            flat={flat}
            scale={plan.saver ? 0.72 : plan.scale}
          />
        </Suspense>
        {last && !rolling && (last.by === displayed || !away) && !canRoll && (
          <span className="face">{last.die}</span>
        )}
      </span>
      {canRoll && !away && <ChevronsLeft />}
    </button>
  )
  // A spectator reads the last roll and move in one line. It stays until the next one lands.
  const lastTold = useRef<{ by: number; what: string }>(undefined)
  if (watching && !animating)
    lastTold.current = last && {
      by: last.by,
      what:
        (last.kind === 'move' ? 'moved ' : 'rolled ') +
        last.die +
        (hint && !hint.startsWith('Moved') && hint !== 'Six!' ? ' · ' + hint : ''),
    }
  // The line above already has the name of the player whose turn it is.
  const told = lastTold.current && (
    <>
      <bdi className={'who' + (lastTold.current.by === displayed ? ' srOnly' : '')} data-name>
        {name(lastTold.current.by)}
      </bdi>{' '}
      <span className="what">{lastTold.current.what}</span>
    </>
  )
  const moveHint = g && (
    <div className={'hint' + (watching ? ' follow' : '')} role="status">
      {watching
        ? told ||
          (perspective === undefined ? 'Tap a player to see their side' : 'Waiting for the first roll')
        : animating
          ? ''
          : last?.kind === 'move' && last.to === 56 && g.ranks.includes(last.color)
            ? ''
            : chosen
              ? 'Piece #' + (sel! + 1) + ' · ' + 'Move ' + g.die
              : mine && ready && choices.length && !(last?.die === 6 && g.sixes === 2 && g.rules.penalty)
                ? ''
                : last && hint
                  ? name(last.by) + ' · ' + last.die + ' · ' + hint + (last.auto ? ' · Auto' : '')
                  : g.previous
                    ? name(g.previous.by) + ' · ' + 'moved #' + (g.previous.token! + 1)
                    : ''}
    </div>
  )
  const policies = (
    <nav className="policies" aria-label="Game information">
      {(embedded ? ['privacy', 'terms'] : ['discord', 'privacy', 'terms']).map((page) => {
        const href = (embedded ? website : '') + '/' + page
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
            {page === 'discord' ? 'Discord' : page === 'privacy' ? 'Privacy' : 'Terms'}
          </a>
        )
      })}
    </nav>
  )
  const seatFree = !!r && !g && r.players.some((p) => !p)
  const nextSeat = (small = false) => (
    <NextSeat
      small={small}
      place={place}
      free={seatFree}
      disabled={disabled}
      ask={(open) => void act('queue', { open })}
    />
  )
  const computers = host && r && !g && (
    <Computers r={r} busy={busy} act={(args) => void act('computer', args)} />
  )
  const seatTools = r && !g && (
    <div className="seatTools" aria-live="polite">
      {host ? (
        <>
          <ArrowRightLeft size={16} />
          {swap === undefined ? 'Tap seats to swap' : 'Choose a second seat'}
          {team && (
            <button disabled={countOnline < 4} onClick={() => act('shuffle')}>
              <Shuffle />
              Shuffle teams
            </button>
          )}
        </>
      ) : (
        'Host controls seats, rules and start'
      )}
    </div>
  )
  const lobbyRules = r && !g && (
    <LobbyRules
      {...{ r, team, host: !!host, advanced, busy }}
      // Alone, the main button starts a match with a full table.
      players={alone && need > 0 ? 4 : countOnline}
      reset={() => act('rules', { rules: { ...defaults, ...policy.rules } })}
      summary={ruleText(r.rules)}
      update={(rules) => act('rules', { rules })}
    />
  )
  const spectate = (target?: string) => void act('spectate', { code: target, fromCode: r?.code, ...face })
  const watchLabel = 'Watch match'
  const audienceLabel = 'Spectators'
  const joinLabel = r ? 'Join another room' : 'Join by code'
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
      <label htmlFor="externalRoom">{r ? 'Room code or invite link' : joinLabel}</label>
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
          placeholder="Code or link"
          autoCapitalize="characters"
          enterKeyHint="go"
        />
        <button disabled={!valid || !online || busy || cn === r?.code}>
          {busy ? '…' : watchInvite(code) ? 'Watch' : 'Join'}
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
      {!r && code && !valid && <small role="status">Enter a six-character code or invite link.</small>}
      {r && (
        <small role="status">
          {joinError
            ? errors[joinError] || errors.server
            : cn === r.code
              ? 'You’re already in this room.'
              : code && !valid
                ? errors.invalid
                : 'You keep your seat until you join another room.'}
        </small>
      )}
    </form>
  )
  const diceStyles =
    modal === 'diceStyle' || modal === 'options' ? (
      <>
        <small className="skinHeading">
          <Dices size={18} />
          Dice · {skins[skin][0]}
        </small>
        <div className={modal === 'diceStyle' ? 'skins dicePalette' : 'skins'}>
          {skins.map(([label, fill, pip], k) => (
            <button
              title={label}
              aria-label={label}
              aria-pressed={skin === k}
              key={label}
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
              {modal === 'diceStyle' && <b>{label}</b>}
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
      <h2>Resume Match</h2>
      {!resume.length && <p>No available seats</p>}
      {resume.map((m) => (
        <button className={'c' + m.seat} key={m.code} disabled={disabled} onClick={() => resumeSeat(m)}>
          <span>
            <b>
              {marks[m.seat]} {m.code}
            </b>
            <br />
            {color(m.seat)} · {m.mode === 'teams' ? '2v2' : 'Classic'}
          </span>
          <small>{m.names.join(' · ')}</small>
          <strong>{m.phase === 'lobby' ? 'Lobby' : m.phase === 'playing' ? 'In play' : 'Results'}</strong>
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
      Resume match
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
                ? 'Connecting to your table…'
                : away
                  ? 'You left the table.'
                  : activityStatus === 'banned' && barred
                    ? banText(barred)
                    : errors[activityStatus] || errors.server}
            </p>
            {!loading && (
              <div className="activityMenu">
                {resumeActivity}
                {choose && (
                  <button
                    className="gold newTable"
                    disabled={busy || !policy.open}
                    onClick={() => activityJoin.current(undefined, true)}
                  >
                    <Plus size={21} aria-hidden="true" />
                    {policy.open ? 'Play new game' : 'New rooms paused'}
                  </button>
                )}
                {online && !valid && ['full', 'started', 'freed'].includes(activityStatus) && (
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
                  {away ? 'Return to Activity' : 'Try again'}
                </button>
              </div>
            )}
            {!loading && online && !r && roomForm}
            <div className="activityFoot">
              {online && leagueButton}
              {policies}
            </div>
            {manual && (
              <input
                aria-label="Copy link"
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
            <Leaderboard face={face} />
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
        data-layout={g ? layout : undefined}
        data-seats={g ? g.order.length : undefined}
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
                  aria-label={(watching ? 'Watching ' : audienceLabel + ' ') + viewers}
                  title={audienceLabel}
                  onClick={() => setModal('audience')}
                >
                  {r.locked || r.noSpectators ? <EyeOff /> : <Eye />}
                  <span>{watching ? 'Watching' : audienceLabel}</span>{' '}
                  {(viewers > 0 || watching) && <b>{viewers}</b>}
                </button>
              )}
            </>
          ) : (
            <button className="guide" aria-label={how} onClick={() => setModal('help')}>
              <BookOpen />
              {how}
            </button>
          )}
          <div className="tools">
            {!g && leagueButton}
            {g &&
              icon(
                full.active ? 'Exit fullscreen' : document.fullscreenEnabled ? 'Fullscreen' : 'Focus view',
                full.active ? <Minimize /> : <Maximize />,
                full.toggle,
              )}
            {g && canRender3D && (
              <button
                type="button"
                className="icon"
                title={'Change view' + ' · ' + views[nextView]}
                aria-label="Change view"
                data-view={boardMode}
                onClick={() => chooseView(nextView)}
              >
                <Layers />
              </button>
            )}
            {r && !g && chat}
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
                  <p className="tag">Free Ludo · No signup · No ads</p>
                </>
              ) : (
                <>
                  <button className="back" onClick={home}>
                    <ArrowLeft />
                    Back
                  </button>
                  <h2>{viewing ? watchLabel : 'Join Room'}</h2>
                </>
              )}
              <form
                onSubmit={(e) => {
                  e.preventDefault()
                  if (disabled) return
                  if (joining && !valid) return toast('invalid')
                  if (viewing) return spectate(cn)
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
                      placeholder="Room code or invite link"
                      aria-label="Room code"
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
                        {mode(info.mode === 'teams')} · {info.size}/4 {info.started ? '· Started' : ''}
                        {taken && !watchOnly && (
                          <small className="takenNote">
                            {info.started ? 'The match is on. ' : 'Every seat is taken. '}
                            Watch now and line up for the next one.
                          </small>
                        )}
                      </p>
                    )}
                  </>
                )}
                {joining && !viewing && info?.mode === 'teams' && (
                  <div className="tabs">
                    {[0, 1].map((a) => (
                      <button
                        type="button"
                        key={a}
                        aria-pressed={side === a}
                        className={side === a ? 'on' : ''}
                        onClick={() => setSide(side === a ? undefined : a)}
                      >
                        Team {a ? 'B' : 'A'}
                      </button>
                    ))}
                  </div>
                )}
                {!watchOnly && nickname}
                {barred ? (
                  <div className="banNotice" role="alert">
                    <ShieldAlert aria-hidden="true" />
                    <div>
                      {banText(barred)} You can still play on this device.
                      {barred.until > 0 && (
                        <>
                          {' '}
                          <button
                            type="button"
                            onClick={() => window.dispatchEvent(new Event('orbit-retry'))}
                          >
                            Check again
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                ) : cookieIssue ? (
                  <small className="availability" role="alert">
                    Allow cookies to play online and remember your seat.{' '}
                    <button type="button" onClick={() => window.dispatchEvent(new Event('orbit-retry'))}>
                      Retry
                    </button>
                  </small>
                ) : (
                  (policy.notice || policy.maintenance || !policy.open || showOffline) && (
                    <div className="availability">
                      {showOffline ? (
                        joining ? (
                          'Reconnect to join this room.'
                        ) : (
                          (navigator.onLine ? 'The server is not answering.' : 'You are offline.') +
                          ' Play vs Computer or Pass & play.'
                        )
                      ) : (
                        <>
                          {policy.maintenance && (
                            <Upkeep key={policy.maintenance.at} {...policy.maintenance} skew={skew} />
                          )}
                          {policy.notice
                            ? policy.notice
                            : !policy.maintenance && !policy.open && 'New rooms are paused'}
                        </>
                      )}
                    </div>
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
                    Resume Match · {resume.length === 1 ? resume[0].code : resume.length}
                  </button>
                )}
                {!barred && (
                  <button className="gold" disabled={disabled || (!joining && !policy.open)}>
                    {viewing ? <Eye /> : joining ? <LogIn /> : <Plus />}
                    {viewing ? watchLabel : joining ? 'Join Room' : 'Create Room'}
                  </button>
                )}
                {joining && !viewing && !barred && (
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
                {!joining && !barred && (
                  <button type="button" className="glass" onClick={() => setJoining(true)}>
                    <LogIn />
                    Join Room
                  </button>
                )}
                {!joining && (
                  <div className="passLinks">
                    {saved && (
                      <button type="button" onClick={() => useLocalGame(saved, false)}>
                        <RefreshCw size={17} />
                        Resume local
                      </button>
                    )}
                    <button type="button" className="cpuLink" onClick={() => setModal('cpu')}>
                      <Bot size={18} />
                      vs Computer
                    </button>
                    <button type="button" onClick={() => setModal('local')}>
                      <Smartphone size={18} />
                      {'Pass & play'}
                    </button>
                  </div>
                )}
              </form>
            </div>
            <Showcase paused={!!modal || joining} low={plan.saver} flat={flat} reduce={opt.reduce} />
          </main>
        ) : !g ? (
          <main className="lobby panel">
            <div className="lobbySeats">
              <h2>
                {resumeActivity || 'Room lobby'}{' '}
                <span className="lobbyCount" role="status" aria-live="polite" aria-atomic="true">
                  <UsersRound size={15} aria-hidden="true" />
                  <span aria-hidden="true">{countOnline}/4</span>
                  <span className="lobbyCountText">{countOnline + ' of 4 players connected'}</span>
                </span>
              </h2>
              {policy.maintenance && (
                <Upkeep key={policy.maintenance.at} {...policy.maintenance} skew={skew} playing />
              )}
              {policy.notice && <Announcement text={policy.notice} />}
              {watching ? (
                <div className="observerLine">
                  <Eye size={18} />
                  {place ? 'You join as soon as a seat is free' : 'Watching · Waiting for the host'}
                </div>
              ) : embedded ? (
                <div className="activityActions">
                  <button
                    className="discordInvite"
                    disabled={!!r.locked || roomFull || !online}
                    onClick={async () => {
                      noteInvite()
                      if (!r.activityRoom) setModal('links')
                      else if (!(await activity?.invite()) && current.current?.code === r.code)
                        setManual(invite)
                    }}
                  >
                    <UsersRound size={18} />
                    {r.locked
                      ? 'Lobby locked'
                      : roomFull
                        ? 'Room full'
                        : r.activityRoom
                          ? 'Invite Friends'
                          : 'Share room'}
                  </button>
                  <button
                    className="joinByCode"
                    title={joinLabel}
                    disabled={!online || busy}
                    onClick={() => {
                      setCode('')
                      setJoinError('')
                      setModal('roomCode')
                    }}
                  >
                    <LogIn size={16} />
                    <span>{joinLabel}</span>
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
                  {'Edit name & avatar'}
                </button>
              )}
              {r.locked && <small>Lobby locked</small>}
              <div className="invite">
                <button
                  title="Copy code"
                  aria-label={r.code + ' · ' + 'Copy code'}
                  onClick={() => copy(r.code)}
                >
                  {r.code}
                  {notice === codeCopied ? <Check className="copyDone" /> : <Copy />}
                </button>
                {/* In Discord the large button invites, and Share has the link for everybody else. */}
                {embedded ? (
                  (watching || r.activityRoom) && (
                    <button onClick={share}>
                      <Share2 />
                      Share
                    </button>
                  )
                ) : (
                  <>
                    <button aria-label="Copy link" onClick={() => copy(watching ? viewerLink : invite)}>
                      {notice === linkCopied ? <Check className="copyDone" /> : <Link2 />}
                      {notice === linkCopied ? 'Copied!' : 'Copy link'}
                    </button>
                    {icon('Share', <Share2 />, share)}
                  </>
                )}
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
                      title={(p?.name || 'Open seat') + ' · ' + color(i)}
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
                          {p?.host && <Crown size={15} aria-label="Host" />}
                          {p ? p.name : 'Open seat'}
                        </b>
                        <small>
                          {marks[i]} {p?.bot === undefined ? color(i) : 'Computer'}
                          {team ? ' · ' + (i % 2 ? 'B' : 'A') : ''}{' '}
                          {p &&
                            p.bot === undefined &&
                            (!p.online ? '· Reconnecting' : i === me && !watching ? '· You' : '')}
                        </small>
                      </span>
                    </button>
                  )
                })}
              </div>
              {computers}
              {seatTools}
            </div>
            <div className="lobbyRules">{lobbyRules}</div>
            <div className="foot">
              {embedded && (
                <button className="compactRules" aria-label="Options" onClick={() => setModal('roomRules')}>
                  <SlidersHorizontal size={16} />
                  Options
                </button>
              )}
              {watching ? (
                nextSeat()
              ) : (
                <button
                  className="gold"
                  disabled={!host || wait || disabled}
                  onClick={() => {
                    const level = r.players.find((p) => p?.bot !== undefined)?.bot ?? 1
                    void (need <= 0
                      ? act('start')
                      : alone
                        ? act('start', { level })
                        : act('computer', { open: true, level }))
                  }}
                >
                  {host && !wait && (need > 0 ? <Bot /> : <Play />)}
                  {!host
                    ? 'Waiting for the host'
                    : wait
                      ? 'Waiting for reconnection'
                      : need > 0
                        ? alone
                          ? 'Play with computers'
                          : 'Fill with computers'
                        : 'Start game · ' + countOnline + ' players'}
                </button>
              )}
            </div>
          </main>
        ) : (
          <main className="match">
            <div className="boardDock">
              <Board
                homeNames={r.players.map((p) => p?.name)}
                settling={!!animating}
                overlay={
                  (fx.length || peeks.length || cheers.length) && !modal && !done ? (
                    <div className="reactionLayer" aria-live="polite">
                      {peeks.map(({ i, at, text }) => (
                        <div
                          key={'m' + i + '-' + at}
                          data-corner={i < 0 ? undefined : corner(i)}
                          className={
                            (i < 0 ? 'chatPeek staffPeek' : 'chatPeek c' + i) + (opt.reduce ? ' still' : '')
                          }
                        >
                          {i < 0 ? (
                            <b>
                              <ShieldCheck size={14} aria-hidden="true" /> {staffName}
                            </b>
                          ) : (
                            <b>{name(i)}</b>
                          )}
                          <span dir="auto">{text}</span>
                        </div>
                      ))}
                      {cheers.map(({ id, from, emoji, name, x }) => (
                        <div
                          key={'c' + id}
                          className={'cheer ' + from + (opt.reduce ? ' still' : '')}
                          style={from === 'staff' ? undefined : { left: x + '%' }}
                        >
                          <span>
                            <Emoji i={emoji} />
                          </span>
                          <b>
                            {from === 'staff' ? (
                              <ShieldCheck aria-hidden="true" />
                            ) : (
                              <Eye aria-hidden="true" />
                            )}
                            <bdi>{from === 'staff' ? staffName : (name ?? 'Spectator')}</bdi>
                          </b>
                        </div>
                      ))}
                      {fx.map(({ i, at, emoji }) => (
                        <div
                          key={i + '-' + at}
                          data-corner={corner(i)}
                          data-reaction={emoji}
                          className={'emojiFx c' + i + (opt.reduce ? ' still' : '')}
                        >
                          <span>
                            <Emoji i={emoji} />
                          </span>
                          <span className="srOnly">{name(i)}</span>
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
                low={plan.saver}
                effects={plan.effects}
                scale={plan.scale}
              />
            </div>
            <div className="rail">
              {playerCards}
              {!done && dieButton}
              {done ? (
                <div className="actions reviewActions">
                  <div className={'turn finalTurn c' + g.winner}>
                    <Trophy size={19} /> <span>Final board</span>
                  </div>
                  <button className="gold resultsButton" ref={resultsButton} onClick={() => setReviewId('')}>
                    <Trophy size={18} /> Results
                  </button>
                </div>
              ) : (
                <div className={'actions' + (away ? '' : ' own')}>
                  <div
                    className={'turn c' + displayed + (mine && !animating ? ' mine' : '')}
                    aria-live="polite"
                    aria-atomic={fixed || undefined}
                  >
                    {!local && <i style={{ width: (seconds / total) * 100 + '%' }} />}
                    <b className="turnColor">
                      {marks[displayed]} <span className="srOnly">{color(displayed)}</span>
                    </b>
                    <span data-name>{title}</span>
                    {prompt && <em>{prompt}</em>}
                    {/* Small windows have no line of their own for the last roll and move. */}
                    {watching && (
                      <em className="told" data-name aria-hidden="true">
                        {told}
                      </em>
                    )}
                    {!local && <strong className={seconds <= 5 ? 'urgent' : ''}>{seconds}s</strong>}
                  </div>
                  <Fx game={g} name={name} you={you} reduce={opt.reduce} offset={offset.current} />
                  <div className="choices">
                    {ready &&
                      !(forced && opt.auto && !chosen) &&
                      [...optionsByPosition].map(([position, t]) => {
                        const label = position < 0 ? 'Bring out' : forced ? 'Move' + ' ' + g.die : ''
                        const compact = optionsByPosition.size > 2
                        return (
                          <button
                            key={position}
                            disabled={disabled}
                            aria-label={color(moving(g)) + ' piece ' + (t + 1) + (label ? ' · ' + label : '')}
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
                            {!label || compact ? (
                              t + 1
                            ) : position < 0 ? (
                              <span className="word">Bring out</span>
                            ) : (
                              <>
                                <span className="word">Move</span>
                                {g.die}
                              </>
                            )}
                          </button>
                        )
                      })}
                  </div>
                  <div className={'controls c' + displayed}>
                    <div className={'sideTool' + (watching ? ' joinTool' : '')}>
                      {watching
                        ? nextSeat(true)
                        : local
                          ? icon('Dice style', <Dices />, () => setModal('diceStyle'))
                          : chat}
                    </div>
                    {moveHint}
                    {chosen && ready && (
                      <button className="gold" aria-label="Move" disabled={disabled} onClick={confirm}>
                        <Check />
                        <span>Move</span>
                      </button>
                    )}
                    <button
                      type="button"
                      className="icon reactToggle"
                      aria-label="React"
                      aria-expanded={tray}
                      onClick={() => (watching && r.quietAudience ? toast('quiet') : setTray(!tray))}
                    >
                      <SmilePlus />
                    </button>
                  </div>
                  {tray && (
                    <>
                      <div className="trayBackdrop" onClick={() => setTray(false)} />
                      <div className="reactions" role="group" aria-label="Reactions">
                        {reactions.map((emoji, i) => (
                          <button
                            key={i}
                            aria-label={'Send ' + emoji}
                            disabled={cooling}
                            onClick={() => sendReaction(i)}
                          >
                            <Emoji i={i} />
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
              Source code
            </a>
            {policies}
          </footer>
        )}
      </div>
      {done && !reviewing && g && r && (
        <div className="scrim">
          {!opt.reduce && !matchMedia('(prefers-reduced-motion: reduce)').matches && (
            <Victory
              key={g.id}
              colors={(team ? [g.winner! % 2, (g.winner! % 2) + 2] : [g.winner!]).map((i) => foil[i])}
            />
          )}
          <section className="panel result" role="dialog" aria-labelledby="winner" aria-modal="true">
            <Champions game={g} players={r.players} name={name} you={you} />
            <h2 id="winner" tabIndex={-1} ref={winnerTitle}>
              {team
                ? 'Team ' + (g.winner! % 2 ? 'B' : 'A') + ' wins!'
                : you >= 0 && ally(g, you, g.winner!)
                  ? 'You win!'
                  : name(g.winner!) + ' wins!'}
            </h2>
            <p>
              {mode(team)}
              {g.rules.sprint && ' · Sprint'} · {Math.floor(Math.max(0, g.ended - g.started) / 60000)}m{' '}
              {Math.floor(Math.max(0, g.ended - g.started) / 1000) % 60}s
            </p>
            <OtherPlaces game={g} players={r.players} name={name} you={you} />
            {!watching && <LineNote people={watchers} free={4 - voters.length} />}
            {r.voteBy && !watching && (
              <p className="voteBy" role="status">
                {vote
                  ? 'Going on without ' +
                    (listNames(voters.filter((i) => !r.players[i]!.vote).map(name)) || 'whoever is offline') +
                    ' in '
                  : 'The others are ready. Tap Rematch to keep your seat: '}
                <Countdown to={r.voteBy - offset.current} />
              </p>
            )}
            {watching ? (
              <>
                {nextSeat()}
                <div className="observerLine">
                  <Eye size={18} />
                  {place ? 'You join as soon as a seat is free' : 'Watching · The players can start again'}
                </div>
              </>
            ) : (
              <button className="gold" disabled={disabled} onClick={() => act('rematch', { open: !vote })}>
                <RefreshCw />
                {local
                  ? 'Rematch'
                  : vote
                    ? 'Cancel vote'
                    : nextPlayers < (team ? 4 : 2)
                      ? 'Back to lobby'
                      : 'Rematch' +
                        ' · ' +
                        voters.filter((i) => r.players[i]!.vote).length +
                        '/' +
                        voters.length}
              </button>
            )}
            <div className="resultActions">
              {!local && chat}
              {!local && leagueButton}
              {!watching && (
                <button
                  className="shareResult"
                  aria-label="Share anonymous result"
                  onClick={() => setModal('shareResult')}
                >
                  <Share2 size={18} />
                </button>
              )}
              <button className="back viewBoard" onClick={() => setReviewId(g.id)}>
                <Grid3X3 size={17} />
                View board
              </button>
              <button className="back" onClick={() => (local ? home() : setModal('leave'))}>
                {local ? 'Home' : 'Leave room'}
              </button>
            </div>
          </section>
        </div>
      )}
      {(modal || manual) && (
        <Modal
          key={modal === 'player' ? 'player' : 'other'}
          label={modal === 'league' ? leagueTitle : undefined}
          close={() => {
            setModal(modal === 'player' && person?.chat ? 'chat' : '')
            askRemove(undefined)
            setManual('')
          }}
        >
          {modal === 'league' ? (
            <Leaderboard face={face} initial={g?.phase === 'finished' ? divisionFor(g) : 'all'} />
          ) : modal === 'shareResult' && g?.phase === 'finished' ? (
            <ResultShare key={g.id} game={g} embedded={embedded} />
          ) : manual ? (
            <>
              <h3>Copy manually</h3>
              <InviteLink
                key={manual}
                value={manual}
                external={external}
                code={!manual.startsWith('https://') && !manual.startsWith('http://')}
                manual
              />
            </>
          ) : (modal === 'links' || modal === 'audience') && r ? (
            <div className="inviteSheet">
              <h2>{modal === 'links' ? 'Share room' : audienceLabel}</h2>
              {modal === 'links' && embedded && !r.activityRoom && (
                <p>In Discord, friends can choose Join another room and paste this code or link.</p>
              )}
              {modal === 'audience' && (
                <>
                  <div className="observerLine">
                    <Eye size={18} />
                    {viewers} / 32 watching
                  </div>
                  {removing ? (
                    <div className="removeAsk" role="alertdialog" aria-label="Remove spectator">
                      <p>
                        Remove <b dir="auto">{removing.name}</b>? They cannot come back to this room.
                      </p>
                      <div>
                        <button type="button" className="back" onClick={() => askRemove(undefined)}>
                          Keep
                        </button>
                        <button
                          type="button"
                          className="back danger"
                          disabled={disabled}
                          onClick={() => {
                            void act('dismiss', { watcher: removing.id })
                            askRemove(undefined)
                          }}
                        >
                          Remove
                        </button>
                      </div>
                    </div>
                  ) : (
                    <AudienceList people={watchers} self={watchId} remove={host ? askRemove : undefined} />
                  )}
                  {watching && nextSeat()}
                  {watching && r.players.some((p) => p?.who) && (
                    <>
                      <h3>Players</h3>
                      <ul className="audienceList" aria-label="Players">
                        {seats.map((i) => {
                          const p = r.players[i]
                          return (
                            p?.who && (
                              <li key={i}>
                                <Avatar i={p.avatar} photo={p.photo} />
                                <span>
                                  <b dir="auto">{p.name}</b>
                                  <small>{color(i)}</small>
                                </span>
                                <button
                                  type="button"
                                  className="icon rowMenu"
                                  aria-label={'Options for ' + p.name}
                                  onClick={() => openPerson(p.who!)}
                                >
                                  <Ellipsis aria-hidden="true" />
                                </button>
                              </li>
                            )
                          )
                        })}
                      </ul>
                    </>
                  )}
                  <p>Friends with the code can watch and send emojis. Spectators cannot see room chat.</p>
                  {watching && g && (
                    <p className="angleHelp">
                      Tap a player card to bring their pieces to your side. Tap it again to reset the board.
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
                      Allow spectators
                    </label>
                  )}
                  {host && !r.locked && !r.noSpectators && !r.quietLocked && (
                    <label className="observerToggle">
                      <input
                        type="checkbox"
                        checked={!r.quietAudience}
                        disabled={disabled}
                        onChange={(e) => act('audience', { quiet: !e.target.checked })}
                      />
                      Allow spectator emojis
                    </label>
                  )}
                </>
              )}
              {modal === 'audience' && (r.noSpectators || r.locked) ? (
                <small>{errors.private}</small>
              ) : (
                <>
                  <button className="back codeChip" onClick={() => copy(r.code)} title="Copy code">
                    {r.code}
                    <Copy size={17} />
                  </button>
                  <InviteLink
                    value={modal === 'audience' || watching ? viewerLink : invite}
                    external={external}
                  />
                </>
              )}
            </div>
          ) : modal === 'roomRules' ? (
            <div className="roomRules">
              <h2>Options</h2>
              {lobbyRules}
              {computers}
              {seatTools}
              <button className="back" onClick={() => setModal('')}>
                Back to lobby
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
              <h2>Your seat</h2>
              <input
                className="code"
                aria-label="Nickname"
                maxLength={24}
                value={nick}
                onChange={(e) => setNick(e.target.value)}
              />
              <div className="avatars profileAvatars">
                {Array.from({ length: 8 }, (_, i) => (
                  <button
                    key={i}
                    aria-label={'Avatar ' + (i + 1)}
                    aria-pressed={avatar === i}
                    className={i === avatar ? 'chosen' : ''}
                    onClick={() => setAvatar(i)}
                  >
                    <Avatar i={i} />
                  </button>
                ))}
              </div>
              <div className="foot">
                <button
                  className="gold"
                  disabled={disabled || !nick.trim()}
                  onClick={() => {
                    remember('avatar', avatar)
                    void act('profile', { name: nick.trim(), avatar })
                  }}
                >
                  Save
                </button>
              </div>
            </>
          ) : modal === 'local' || modal === 'cpu' ? (
            <LocalSetup
              key={modal}
              cpu={modal === 'cpu'}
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
              <h2>Paused</h2>
              <p>{title}</p>
              <button className="gold" onClick={() => setModal('')}>
                Resume game
              </button>
              <button className="back" onClick={home}>
                <House />
                {'Save & go home'}
              </button>
            </>
          ) : modal === 'chat' && r ? (
            <Chat
              key={r.code}
              draft={draft.current}
              phrases={
                !g
                  ? ['Hello!', 'Ready?', 'One moment', 'Let’s start']
                  : done
                    ? ['Good game!', 'Well played!', 'One more?', 'Thanks, bye']
                    : ['Good luck!', 'Nice move!', 'So close!', 'Your turn', 'Be right back']
              }
              online={online}
              muted={!!r.players[me]?.muted}
              code={r.code}
              mutes={mutes}
              seated={r.players.flatMap((p) => (p?.who ? [{ who: p.who, name: p.name }] : []))}
              openPerson={openPerson}
              unmute={toggleMute}
              turn={
                !done &&
                title && (
                  <button
                    className={'chatTurn c' + displayed}
                    onClick={() => setModal('')}
                    aria-live="off"
                    title="Back to board"
                    aria-describedby="return-tip"
                  >
                    <span>
                      {marks[displayed]} {title}
                    </span>
                    <strong>{seconds}s</strong>
                    <ArrowLeft size={17} />
                    <span id="return-tip" hidden>
                      Back to board
                    </span>
                  </button>
                )
              }
            />
          ) : modal === 'player' && r && person ? (
            shownPerson >= 0 ? (
              <PlayerMenu
                key={person.who}
                code={r.code}
                player={r.players[shownPerson]!}
                place={color(shownPerson) + ' · ' + (r.players[shownPerson]!.online ? 'Online' : 'Offline')}
                muted={mutes.includes(person.who)}
                online={online}
                mute={() => toggleMute(person.who)}
                back={person.chat ? () => setModal('chat') : undefined}
              />
            ) : (
              <p role="status">This player left the room.</p>
            )
          ) : modal === 'avatar' ? (
            <>
              <h2>Choose avatar</h2>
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
                    aria-label={'Avatar ' + (i + 1)}
                  >
                    <Avatar i={i} />
                  </button>
                ))}
              </div>
            </>
          ) : modal === 'leave' ? (
            <>
              <h2>{watching ? 'Stop watching?' : 'Back to home?'}</h2>
              <p>
                {watching
                  ? 'The players will continue their match.'
                  : g && !done
                    ? embedded
                      ? 'A bot will play until you rejoin this room.'
                      : 'A bot will play until you resume in this browser.'
                    : 'You will give up your seat.'}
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
                Go home
              </button>
              <button className="back" onClick={() => setModal('')}>
                Stay here
              </button>
            </>
          ) : modal === 'diceStyle' ? (
            <>
              <h2>Dice style</h2>
              {diceStyles}
              <button className="back" onClick={() => setModal('')}>
                <Check size={18} />
                Back to game
              </button>
            </>
          ) : modal === 'help' ? (
            <>
              <h2>{how}</h2>
              <HowTo rules={r?.rules ?? g?.rules} guide={!embedded} />
              <button className="back" onClick={() => setModal('')}>
                <Check size={18} />
                Got it
              </button>
            </>
          ) : (
            <>
              <h2>Settings</h2>
              <div className="preferences">
                <div>
                  <h3>
                    <Volume2 aria-hidden="true" />
                    Sound and alerts
                  </h3>
                  <label>
                    Sound
                    <input type="checkbox" checked={!opt.mute} onChange={() => toggle('mute')} />
                  </label>
                  {/* Browsers without the Vibration API (Safari on iPhone) would show a switch that does nothing. */}
                  {'vibrate' in navigator && choice('vibrate', 'Vibration')}
                  {choice('alert', 'Alert me on my turn')}
                </div>
                <div>
                  <h3>
                    <Gamepad2 aria-hidden="true" />
                    Game
                  </h3>
                  {!(local && g) && diceStyles}
                  {choice('preview', 'Preview before moving')}
                  {choice('auto', 'Auto-move a single choice')}
                  {online && <NameSwitch face={face} />}
                </div>
                <div>
                  <h3>
                    <Layers aria-hidden="true" />
                    Display
                  </h3>
                  <div className="boardModes" role="group" aria-label="Board view">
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
                        ? 'Connect to load 3D.'
                        : lost3D
                          ? '3D stopped and will return by itself. Choose a 3D view to try now.'
                          : 'This browser supports the 2D board only.'}
                    </small>
                  )}
                  {boardMode !== 'flat' && (
                    <>
                      <h4 id="graphicsTitle">Graphics</h4>
                      <div className="boardModes" role="group" aria-labelledby="graphicsTitle">
                        {graphicsModes.map((mode) => (
                          <button
                            type="button"
                            key={mode}
                            aria-pressed={opt.graphics === mode}
                            onClick={() => saveOptions({ ...opt, graphics: mode })}
                          >
                            {mode === 'auto' ? (
                              <Sparkles />
                            ) : mode === 'ultra' ? (
                              <Gem />
                            ) : (
                              <BatteryCharging />
                            )}
                            {graphicsNames[mode]}
                          </button>
                        ))}
                      </div>
                      <small role="status">
                        {plan.why
                          ? 'Quality is reduced for now and returns by itself.'
                          : opt.graphics === 'auto'
                            ? 'Best quality. Eases off only if the device gets hot or slow.'
                            : opt.graphics === 'ultra'
                              ? 'Full quality even when warm. May use more battery and heat.'
                              : 'Simple graphics at 30 fps for longer play.'}
                      </small>
                      {best > 60 && opt.graphics !== 'saver' && (
                        <>
                          <h4 id="smoothTitle">Smoothness</h4>
                          <div className="boardModes" role="group" aria-labelledby="smoothTitle">
                            {offeredRates(best).map((fps) => (
                              <button
                                type="button"
                                key={fps}
                                aria-pressed={Math.min(opt.fps, best) === fps}
                                onClick={() => saveOptions({ ...opt, fps })}
                              >
                                {fps} fps
                              </button>
                            ))}
                          </div>
                        </>
                      )}
                    </>
                  )}
                  {choice('reduce', 'Reduce motion')}
                  {choice('showFps', 'Show FPS')}
                </div>
              </div>
              {r && (
                <div className="matchRules">
                  <h4>Rules of this game</h4>
                  <ul className="summary">
                    {ruleText(r.rules)
                      .split(' • ')
                      .map((line) => (
                        <li key={line}>{line}</li>
                      ))}
                  </ul>
                </div>
              )}
              {installable === 'ready' && (
                <button className="back installApp" onClick={() => void install()}>
                  <Download aria-hidden="true" />
                  Install the app
                </button>
              )}
              {installable === 'share' && (
                <p className="installHint">
                  <Download size={18} aria-hidden="true" />
                  To install the app, open the browser’s Share menu and choose Add to Home Screen.
                </p>
              )}
              {policies}
              <button className="back" onClick={() => setModal('help')}>
                <BookOpen />
                {how}
              </button>
            </>
          )}
          {notice && <p role="alert">{errors[notice] ? errors[notice] : notice}</p>}
        </Modal>
      )}
      {opt.showFps && !flat && g && <FrameRate />}
      {testing && !embedded && (
        <Suspense>
          <Diagnostics />
        </Suspense>
      )}
      {heatNote && !notice && !modal && (
        <div className="toast heatNote" role="status">
          <span>
            {heatNote === 'critical'
              ? 'Phone is very hot. Full quality returns as it cools.'
              : heatNote === 'hot'
                ? 'Phone is hot, saving power'
                : 'Easing graphics to keep play smooth'}
          </span>
          {heatNote !== 'critical' && opt.graphics === 'auto' && (
            <button
              type="button"
              onClick={() => {
                setHeatNote('')
                saveOptions({ ...opt, graphics: 'ultra' })
              }}
            >
              Keep Ultra
            </button>
          )}
        </div>
      )}
      {(notice || (!cookieIssue && !online && !local && (r || joining))) && !modal && (
        <div className="toast" role="alert">
          {notice ? (errors[notice] ? errors[notice] : notice) : 'Connecting…'}
        </div>
      )}
    </>
  )
}
const Admin = ReactLazy(() => import('./admin.tsx'))
// The colors of the four seats as shining foil.
const foil = ['#ff5168', '#ffd04a', '#2fdc9f', '#5a9bff']
const Diagnostics = ReactLazy(() => import('./diagnostics.tsx'))
watchErrors()
watchInstall(embedded)
createRoot(document.getElementById('root')!).render(
  <CrashScreen embedded={embedded}>
    {!embedded && /^\/admin(\/|$)/.test(location.pathname) ? (
      <Suspense>
        <Admin />
      </Suspense>
    ) : (
      <App />
    )}
  </CrashScreen>,
)
