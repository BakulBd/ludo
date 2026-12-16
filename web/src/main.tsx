import { lazy as ReactLazy, useEffect, useState, useRef, Suspense, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import {
  BookOpen,
  Smartphone,
  Maximize,
  Minimize,
  Pause,
  MessageCircle,
  ChevronsLeft,
  ChevronsRight,
  Volume2,
  VolumeX,
  Settings,
  Plus,
  LogIn,
  LogOut,
  X,
  Copy,
  Share2,
  Crown,
  Shuffle,
  Check,
  ChevronDown,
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
} from 'lucide-react'
import { colors, marks, legal, preview, count, moving, ally, type Rules } from '../../shared/game.ts'
import {
  normalize,
  alphabet,
  reactions,
  type Request,
  type Reply,
  type View,
  type Policy,
} from '../../shared/protocol.ts'
import { socket, send, sound, voice, unlock, muteAudio, connect } from './net.ts'
import { Board, Dice } from './board.tsx'
import { useFullscreen } from './fullscreen.ts'
import { LocalSetup } from './local-setup.tsx'
import { loadLocal, localKey, localCode, localStep } from './local.ts'
import { Avatar } from './avatar.tsx'
import { Chat } from './chat.tsx'
import { skins } from './skins.ts'
import { Sky } from './sky.tsx'
import '@fontsource-variable/nunito'
import '@fontsource-variable/baloo-2'
import '@fontsource-variable/noto-sans-bengali'
import './style.css'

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
const random = (a: string[]) => a[Math.floor(Math.random() * a.length)]
const guest =
  readSetting('nick') ||
  random(['Sunny', 'Cosmic', 'Misty', 'Swift', 'Lucky', 'Starry']) +
    ' ' +
    random(['Fox', 'Panda', 'Tiger', 'Cat', 'Bear'])
const initial = location.pathname.startsWith('/r/')
  ? normalize(location.pathname.slice(3).replace(/%20/gi, ' '))
  : ''
const errors: Record<string, [string, string]> = {
  muted: ['Chat and reactions are muted for this seat', 'এই আসনের চ্যাট ও ইমোজি বন্ধ আছে'],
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
  left: ['Someone left. Create a new room.', 'একজন চলে গেছেন। নতুন রুম খুলুন।'],
}
function Modal({ close, children }: { close: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    ref.current?.showModal()
  }, [])
  return (
    <dialog
      ref={ref}
      onCancel={close}
      onClick={(e) => {
        if (e.target === ref.current) close()
      }}
    >
      <section>
        <button className="close icon" aria-label="×" onClick={close}>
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
  vibrate: false,
  low: false,
  flat: false,
}
type Pref = keyof typeof prefs
function App() {
  const [opt, setOpt] = useState<typeof prefs>({ ...prefs, ...storedSettings() })
  const l = (en: string, bn: string) => (opt.bn ? bn : en)
  useEffect(() => {
    muteAudio(opt.mute)
  }, [opt.mute])
  const toggle = (key: Pref) => {
    const next = { ...opt, [key]: !opt[key] }
    setOpt(next)
    remember('settings', JSON.stringify(next))
  }
  const [skin, skinSet] = useState(skins[Number(readSetting('skin'))] ? Number(readSetting('skin')) : 0)
  const [unread, mark] = useState(false),
    [fx, playFx] = useState<{ at: number; i: number; emoji: number }>()
  const pref = useRef(opt),
    opened = useRef('')
  const [side, setSide] = useState<number>()
  const [avatar, setAvatar] = useState(Number(readSetting('avatar') ?? Math.floor(Math.random() * 8)))
  const [nick, setNick] = useState<string>(guest),
    [code, setCode] = useState(initial),
    [modal, setModal] = useState(''),
    [joining, setJoining] = useState(!!initial)
  pref.current = opt
  opened.current = modal
  const [resume, setResume] = useState(''),
    [info, setInfo] = useState<{ mode: string; size: number; started: boolean }>()
  const [showOffline, setShowOffline] = useState(!navigator.onLine)
  const [policy, setPolicy] = useState<Policy>({ accepting: true, notice: '' })
  const [saved, setSaved] = useState(loadLocal)
  const [offlineReady, cacheReady] = useState(false)
  const [r, setRoom] = useState<View | undefined>(() =>
      location.hash === '#play' && !initial ? saved : undefined,
    ),
    [online, setOnline] = useState(false),
    [busy, setBusy] = useState(false)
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
    [tick, setTick] = useState(Date.now())
  const current = useRef<View | undefined>(r),
    offset = useRef(0),
    lock = useRef(false),
    timeout = useRef(0),
    bubble = useRef(0)
  const cn = normalize(code),
    valid = cn.length === 6 && [...cn].every((c) => alphabet.includes(c))
  const local = r?.code === localCode
  const full = useFullscreen(!!r?.game)
  const g = r?.game,
    me = r?.me ?? 3,
    host = r?.players[me]?.host,
    team = r?.mode === 'teams',
    last = g?.last
  const now = tick + offset.current,
    ready = !!g && now >= g.ready,
    done = g?.phase === 'finished' && (ready || opt.reduce),
    mine = g?.turn === me
  const choices = g && mine ? legal(g) : [],
    chosen = g && sel !== undefined && choices.includes(sel) ? preview(g, sel) : null
  const name = (i: number) => r?.players[i]?.name || '',
    color = (i: number) => l(colors[i], ['লাল', 'হলুদ', 'সবুজ', 'নীল'][i])
  const mode = (t: boolean) => (t ? l('Teams · 2v2', 'দল · ২ বনাম ২') : l('Classic', 'ক্লাসিক'))
  const toast = (msg: string) => {
    setNotice(msg)
    clearTimeout(timeout.current)
    timeout.current = window.setTimeout(() => setNotice(''), 3200)
  }
  function useLocalGame(state: View, persist = true) {
    if (persist) {
      try {
        localStorage.setItem(localKey, JSON.stringify(state))
      } catch {
        toast(l('Storage unavailable. Keep this tab open.', 'সেভ করা যায়নি। এই ট্যাব খোলা রাখুন।'))
      }
    }
    setSaved(state)
    current.current = state
    offset.current = 0
    setRoom(state)
    setTick(Date.now())
    setTray(false)
    setModal('')
    select(undefined)
    history.replaceState(null, '', '/#play')
  }
  function home() {
    const currentMode = current.current?.code
    mark(false)
    playFx(undefined)
    current.current = undefined
    setRoom(undefined)
    setModal('')
    setJoining(false)
    setCode('')
    if (currentMode !== localCode) setResume('')
    setSwap(undefined)
    setInfo(undefined)
    setTray(false)
    history.replaceState(null, '', '/')
    window.dispatchEvent(new Event('orbit-home'))
  }
  function receive({ state, time }: Reply) {
    if (!state) return
    const old = current.current
    if (old?.code === state.code && old.v > state.v) return
    if (state.game && !old?.game && opened.current === 'profile') setModal('')
    offset.current = time - Date.now()
    current.current = state
    setRoom(state)
    setTick(Date.now())
    if (old?.game?.last?.at !== state.game?.last?.at || old?.game?.id !== state.game?.id) select(undefined)
    if (location.pathname !== '/r/' + state.code) history.replaceState(null, '', '/r/' + state.code)
  }
  async function act(cmd: Request['cmd'], args: Partial<Request> = {}) {
    if (lock.current) return
    if (local && r) {
      if (current.current !== r) return
      if (cmd === 'leave') {
        home()
        return
      }
      if (cmd === 'react' && args.emoji !== undefined) {
        playFx({ at: Date.now(), i: me, emoji: args.emoji })
        if (!opt.mute) voice(args.emoji)
        clearTimeout(bubble.current)
        bubble.current = window.setTimeout(() => playFx(undefined), 1750)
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
    if (res.state) receive(res)
    if (res.error) {
      toast(res.error)
      return
    }
    if (cmd === 'leave') {
      home()
      if (r && g && !done) setResume(r.code)
    }
    if (['create', 'join', 'sync', 'profile'].includes(cmd)) {
      setJoining(false)
      setModal('')
      remember('nick', nick.trim())
    }
    if (cmd === 'swap') setSwap(undefined)
  }
  useEffect(() => {
    const sync = async () => {
      if (!socket.connected) return
      const c = current.current?.code
      if (c && c !== localCode) {
        const res = await send({ cmd: 'sync', code: c })
        if (current.current?.code === c) {
          if (res.state) receive(res)
          else if (res.error === 'seat' || res.error === 'expired') {
            home()
            toast(res.error)
          }
        }
      }
      setOnline(true)
    }
    socket
      .on('policy', setPolicy)
      .on('connect', sync)
      .on('connect_error', (e) => {
        if (e.message === 'session' && current.current?.code !== localCode) location.reload()
      })
      .on('disconnect', (reason) => {
        setOnline(false)
        if (reason === 'io server disconnect' && current.current?.code !== localCode) location.reload()
      })
      .on('state', (res) => {
        if (current.current?.code === res.state.code) receive(res)
      })
      .on('gone', (c) => {
        if (c === current.current?.code) home()
      })
      .on('message', (e) => {
        if (e.code === current.current?.code && opened.current !== 'chat') mark(true)
      })
      .on('reaction', ({ code, i, emoji, at }) => {
        if (current.current?.code !== code || document.hidden) return
        clearTimeout(bubble.current)
        bubble.current = window.setTimeout(
          () => {
            if (current.current?.code !== code || document.hidden) return
            playFx({ at, i, emoji })
            if (!pref.current.mute) voice(emoji)
            bubble.current = window.setTimeout(() => playFx(undefined), 1750)
          },
          Math.max(0, at - Date.now() - offset.current),
        )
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
      if (!document.hidden) {
        restore()
        setTick(Date.now())
        unlock()
        void sync()
      }
    }
    document.addEventListener('visibilitychange', wake)
    window.addEventListener('pageshow', wake)
    window.addEventListener('pointerdown', unlock)
    window.addEventListener('touchend', unlock)
    window.addEventListener('keydown', unlock)
    if (import.meta.env.PROD && 'serviceWorker' in navigator) {
      void navigator.serviceWorker
        .register('/sw.js')
        .then(() => navigator.serviceWorker.ready)
        .then(() => cacheReady(true))
        .catch(() => {})
    }
    let booting = false
    const init = async () => {
      if (booting || socket.connected || !navigator.onLine || current.current?.code === localCode) return
      booting = true
      await connect()
        .then((codes) => {
          if (location.pathname.startsWith('/r/') && initial && codes.includes(initial))
            void act('sync', { code: initial })
          else setResume(codes.at(-1) || '')
        })
        .catch(() => {
          setTimeout(init, 8000)
        })
        .finally(() => {
          booting = false
        })
    }
    window.addEventListener('online', init)
    window.addEventListener('orbit-home', init)
    void init()
  }, [])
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
      Math.max(0, (g.last?.at || 0) + 720 - offset.current - Date.now()),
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
    if (!g || !last || document.hidden || Date.now() + offset.current - last.at > 450) return
    if (opt.vibrate) navigator.vibrate?.(last.victims?.length ? [25, 40, 40] : 14)
    if (!opt.mute)
      sound(
        g.phase === 'finished'
          ? 'win'
          : last.victims?.length
            ? 'capture'
            : last.to === 56
              ? 'finish'
              : last.kind,
        last.from === -1 ? 1 : last.die,
      )
  }, [last?.at])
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
    if (new Set(choices.map((t) => g.pawns[moving(g)][t])).size === 1) {
      const id = setTimeout(() => {
        if (!document.hidden) void act('move', { token: choices[0], auto: true })
      }, 740)
      return () => clearTimeout(id)
    }
  }, [g?.ready, ready, online, busy, opt.auto, sel, r?.v, modal])
  const copy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text)
      toast(l('Copied!', 'কপি হয়েছে'))
    } catch {
      setManual(text)
    }
  }
  const invite = location.origin + '/r/' + r?.code
  const share = async () => {
    if (navigator.share) {
      try {
        await navigator.share({ title: 'Orbit Ludo', url: invite })
        return
      } catch (e) {
        if ((e as Error).name === 'AbortError') return
      }
    }
    await copy(invite)
  }
  function icon(label: string, child: ReactNode, click: () => void) {
    return (
      <button type="button" className="icon" title={label} aria-label={label} onClick={click}>
        {child}
      </button>
    )
  }
  const lang = (
    <button className="language" onClick={() => toggle('bn')}>
      <Globe2 />
      {l('বাংলা', 'EN')}
    </button>
  )
  const settings = icon(l('Settings', 'সেটিংস'), <Settings />, () => setModal('options'))
  const mute = icon(
    opt.mute ? l('Unmute', 'শব্দ চালু') : l('Mute', 'শব্দ বন্ধ'),
    opt.mute ? <VolumeX /> : <Volume2 />,
    () => toggle('mute'),
  )
  const chat = (
    <div className={'chatBtn ' + (unread ? 'unread' : '')}>
      {icon(l('Room chat', 'রুমের চ্যাট'), <MessageCircle />, () => {
        mark(false)
        setModal('chat')
      })}
    </div>
  )
  const leave = local
    ? icon(l('Pause game', 'বিরতি'), <Pause />, () => setModal('pause'))
    : icon(l('Leave', 'বের হোন'), <LogOut />, () => setModal('leave'))
  const ruleText = (u: Rules) =>
    [
      u.quick
        ? l('A 6 within your first 3 rolls', 'প্রথম ৩ দানে অন্তত একবার ৬')
        : l('Random rolls only', 'প্রতি দানে সমান সম্ভাবনা'),
      l('Enter on ', 'গুটি বের হবে ') + (u.one ? l('1 or 6', '১ বা ৬ পেলে') : l('6', '৬ পেলে')),
      l('Exact finish', 'ঠিক দানে ঘরে ঢুকুন'),
      l('Safe stars', 'তারায় নিরাপদ'),
      u.pairs
        ? l('Enemy pairs cannot be captured or landed on', 'প্রতিপক্ষের জোড়া গুটি কাটা বা সেখানে নামা যাবে না')
        : l('Capture entire enemy stacks', 'একসঙ্গে থাকা সব প্রতিপক্ষের গুটি কাটা যাবে'),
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
          onChange={(e) => setNick(e.target.value)}
        />
      </label>
      <Pencil onClick={() => document.getElementById('nick')?.focus()} size={18} />
    </div>
  )
  const options: [Pref, string][] = [
    ['auto', l('Auto-move a single choice', 'একটিই চাল থাকলে স্বয়ংক্রিয় চাল')],
    ['top', l('Top view', 'ওপর থেকে দেখুন')],
    ['reduce', l('Reduce motion', 'অ্যানিমেশন কমান')],
    ['vibrate', l('Haptics', 'কম্পন')],
    ['low', l('Low graphics', 'কম গ্রাফিক্স')],
    ['flat', l('2D board', '২ডি বোর্ড')],
  ]
  const advanced: [keyof Rules, string][] = [
    ['pairs', l('Protect pairs and larger stacks', 'জোড়া বা বেশি গুটি সুরক্ষিত')],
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
  const leaderboard = (result = false) =>
    r &&
    g && (
      <div className={result ? 'ranking' : 'scores'}>
        {(result && g.ranks.length === g.order.length ? g.ranks : g.order).map((i) => (
          <div className={'score c' + i + (i === g.turn && !result ? ' active' : '')} key={i}>
            <Avatar i={r.players[i]?.avatar} />
            <div>
              <b>
                {g.ranks.includes(i) ? '#' + (g.ranks.indexOf(i) + 1) + ' ' : ''}
                {name(i)}
                {!local && i === me ? ' ' + l('(you)', '(আপনি)') : ''}
              </b>
              <small>
                {marks[i]}{' '}
                {!r.players[i]?.online && !result
                  ? i === g.turn && !r.paused
                    ? l('Bot playing', 'বট খেলছে')
                    : l('Offline', 'অফলাইন')
                  : team
                    ? l('Team ', 'দল ') + (i % 2 ? 'B' : 'A')
                    : color(i)}{' '}
                {result && ' · ' + g.captures[i] + l(' captures', 'টি কেটেছেন')}
              </small>
            </div>
            <strong>{count(g, i)}/4</strong>
          </div>
        ))}
      </div>
    )
  const disabled = busy || (!local && !online)
  const confirm = () => {
    if (ready && chosen) void act('move', { token: sel })
  }
  const seconds = g
    ? Math.max(
        0,
        Math.min(r?.paused ? 60 : g.rules.seconds, Math.ceil(((r?.paused || g.deadline) - now) / 1000)),
      )
    : 0
  const hint =
    last?.kind === 'third'
      ? l('Third six lost', 'তৃতীয় ৬ বাতিল')
      : last?.kind === 'blocked'
        ? l('No legal move', 'চাল নেই')
        : last?.kind === 'move'
          ? last.victims?.length
            ? l('Captured ×', 'কেটেছেন ×') + last.victims.length
            : last.to === 56
              ? l('Home!', 'ঘরে পৌঁছেছে!')
              : last.bonus
                ? l('Bonus roll', 'বোনাস চাল')
                : l('Moved #', 'চাল দিয়েছেন #') + (last.token! + 1)
          : ''
  const title =
    g &&
    (r?.paused
      ? name(g.turn) + l(' · Reconnecting', ' · ফিরছেন')
      : !ready && last?.kind !== 'move' && now - (last?.at ?? 0) < 720
        ? l('Rolling…', 'পাশা ঘুরছে…')
        : mine && !local
          ? l('Your turn', 'আপনার পালা')
          : name(g.turn) + l('’s turn', ' এর পালা'))
  const canRoll = !disabled && ready && mine && g?.phase === 'roll' && !r?.paused
  const vote = r?.players[me]?.vote
  return (
    <>
      <Sky />
      <div
        className={
          (full.focus ? 'focusMode ' : '') +
          (opt.reduce ? 'reduce ' : '') +
          'app ' +
          (g ? 'playing' : r ? 'waiting' : 'landing')
        }
      >
        <header>
          {r ? (
            <>
              {leave}
              <b className="brand">
                Orbit <em>Ludo</em>
              </b>
            </>
          ) : (
            <button className="guide" onClick={() => setModal('help')}>
              <BookOpen />
              {how}
            </button>
          )}
          <div className="tools">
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
            {g && icon(l('Change view', 'দৃশ্য বদলান'), <Layers />, () => toggle('top'))}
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
                  <p className="tag">{l('A private game with friends', 'বন্ধুদের সঙ্গে নিজের রুমে খেলুন')}</p>
                </>
              ) : (
                <>
                  <button className="back" onClick={home}>
                    <ArrowLeft />
                    {l('Back', 'ফিরুন')}
                  </button>
                  <h2>{l('Join Room', 'রুমে যোগ দিন')}</h2>
                </>
              )}
              <form
                onSubmit={(e) => {
                  e.preventDefault()
                  if (!nick.trim()) return toast('name')
                  if (joining && !valid) return toast('invalid')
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
                      aria-label="Room code"
                      value={code}
                      onChange={(e) => setCode(e.target.value)}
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
                {joining && info?.mode === 'teams' && (
                  <div className="tabs">
                    {[0, 1].map((a) => (
                      <button
                        type="button"
                        key={a}
                        className={side === a ? 'on' : ''}
                        onClick={() => setSide(side === a ? undefined : a)}
                      >
                        {l('Team', 'দল')} {a ? 'B' : 'A'}
                      </button>
                    ))}
                  </div>
                )}
                {nickname}
                {(policy.notice || !policy.accepting || showOffline) && (
                  <small className="availability">
                    {showOffline
                      ? joining
                        ? l('Reconnect to join this room.', 'যোগ দিতে ইন্টারনেট চালু করুন।')
                        : l('Offline? Choose Pass & play below.', 'ইন্টারনেট নেই? এক ফোনে খেলুন।')
                      : policy.notice || l('New rooms are paused', 'নতুন রুম খোলা বন্ধ')}
                  </small>
                )}
                {!joining && resume && (
                  <button
                    type="button"
                    className="resume"
                    disabled={disabled}
                    onClick={() => void act('sync', { code: resume })}
                  >
                    <RefreshCw />
                    {l('Resume Match', 'আবার খেলুন')} · {resume}
                  </button>
                )}
                <button className="gold" disabled={disabled || (!joining && !policy.accepting)}>
                  {joining ? <LogIn /> : <Plus />}
                  {joining ? l('Join Room', 'রুমে যোগ দিন') : l('Create Room', 'রুম তৈরি করুন')}
                </button>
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
                    <button type="button" onClick={() => setModal('local')}>
                      <Smartphone size={18} />
                      {l('Pass & play', 'এক ফোনে খেলুন')}
                    </button>
                  </div>
                )}
              </form>
            </div>
            <Board hero low={opt.low} flat={opt.flat} reduce={opt.reduce} />
          </main>
        ) : !g ? (
          <main className="lobby panel">
            <h2>{l('Room lobby', 'খেলার রুম')}</h2>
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
            {r.locked && <small>{l('Lobby locked by admin', 'অ্যাডমিন নতুন সদস্য নেওয়া বন্ধ করেছেন')}</small>}
            <div className="invite">
              <button title={l('Copy code', 'কোড কপি')} onClick={() => copy(r.code)}>
                {r.code}
                <Copy />
              </button>
              <button onClick={() => copy(invite)}>
                <Link2 />
                {l('Copy link', 'লিংক কপি')}
              </button>
              {icon(l('Share', 'শেয়ার'), <Share2 />, share)}
            </div>
            <div className="tabs">
              {[false, true].map((t) => (
                <button
                  key={+t}
                  disabled={!host || busy}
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
                    className={'seat c' + i + (swap === i ? ' swapping' : '')}
                    disabled={!host}
                    onClick={() =>
                      swap === undefined
                        ? setSwap(i)
                        : swap === i
                          ? setSwap(undefined)
                          : act('swap', { a: swap, b: i })
                    }
                  >
                    {p ? <Avatar i={r.players[i]?.avatar} /> : <Plus />}
                    <span>
                      <b>
                        {p?.host && <Crown size={15} />}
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
            <div className="seatTools">
              {host ? (
                <>
                  <ArrowRightLeft size={16} />
                  {swap === undefined
                    ? l('Tap seats to swap', 'আসন বদলাতে চাপুন')
                    : l('Choose another seat', 'অন্য আসন বাছুন')}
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
            <b>{l('How we play', 'যেভাবে খেলব')}</b>
            <p className="summary">
              {ruleText(r.rules)}
              {team && l(' · Finish four, then help your partner.', ' · চারটি ঘরে নিলে সঙ্গীর গুটি চালান।')}
            </p>
            {host && (
              <details>
                <summary>
                  {l('Advanced settings', 'অতিরিক্ত সেটিংস')} <ChevronDown />
                </summary>
                {advanced
                  .filter(([k]) => k !== 'ranked' || !team)
                  .map(([key, label]) => (
                    <label key={key}>
                      {label}
                      <input
                        type="checkbox"
                        checked={!!r.rules[key]}
                        onChange={() => act('rules', { rules: { ...r.rules, [key]: !r.rules[key] } })}
                      />
                    </label>
                  ))}
                <label>
                  {l('Turn timer', 'চালের সময়')}
                  <select
                    value={r.rules.seconds}
                    onChange={(e) => act('rules', { rules: { ...r.rules, seconds: +e.target.value } })}
                  >
                    {[15, 30, 60].map((n) => (
                      <option key={n}>{n}</option>
                    ))}
                  </select>
                </label>
              </details>
            )}
            <button
              className="gold"
              disabled={!host || need > 0 || wait || disabled}
              onClick={() => act('start')}
            >
              {need > 0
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
            <Board
              ready={ready}
              game={g}
              offset={offset.current}
              me={me}
              fixed={local}
              select={ready ? sel : undefined}
              pick={(t) => {
                if (ready) select(t)
              }}
              confirm={confirm}
              {...opt}
            />
            <div className="rail">
              {leaderboard()}
              {team && (
                <div className="teamLine">
                  {l('Team', 'দল')} A · {count(g, 0) + count(g, 2)}/8　{l('Team', 'দল')} B ·{' '}
                  {count(g, 1) + count(g, 3)}/8
                </div>
              )}
              <div className={'turn c' + g.turn + (mine ? ' mine' : '')} aria-live="polite">
                {!local && <i style={{ width: (seconds / (r.paused ? 5 : g.rules.seconds)) * 100 + '%' }} />}
                <span>
                  {marks[g.turn]} {title}
                </span>
                {local ? (
                  <Smartphone size={18} />
                ) : (
                  <strong className={seconds <= 5 ? 'urgent' : ''}>{seconds}s</strong>
                )}
              </div>
              <div className="hint" role="status">
                {g.ranks.includes(me)
                  ? '#' + (g.ranks.indexOf(me) + 1) + l(' · Finished', ' · শেষ')
                  : mine && moving(g) !== me
                    ? l('Moving your partner’s pieces', 'সঙ্গীর গুটি চালছেন')
                    : chosen
                      ? chosen.to === 56
                        ? l('Finish!', 'ঘরে যাবে!')
                        : chosen.victims.length
                          ? l('Capture ×', 'কাটবেন ×') + chosen.victims.length
                          : chosen.star
                            ? l('★ Safe landing', '★ নিরাপদ ঘর')
                            : l('Move ', 'এগোবে ') + g.die
                      : last && hint
                        ? name(last.by) +
                          ' · ' +
                          last.die +
                          ' · ' +
                          hint +
                          (last.auto ? l(' · Auto', ' · স্বয়ংক্রিয়') : '')
                        : g.previous
                          ? name(g.previous.by) + ' · ' + l('moved #', 'চাল #') + (g.previous.token! + 1)
                          : mode(team)}
              </div>
              <div className="actions">
                <div className="choices">
                  {ready &&
                    choices.map((t) => (
                      <button
                        key={t}
                        aria-label={color(moving(g)) + l(' piece ', ' গুটি ') + (t + 1)}
                        className={'c' + moving(g) + (sel === t ? ' selected' : '')}
                        onClick={() => select(t)}
                      >
                        {marks[moving(g)]} {t + 1}
                      </button>
                    ))}
                </div>
                <div className={'controls c' + g.turn}>
                  {local ? icon(l('Dice style', 'পাশার রং'), <Dices />, () => setModal('options')) : chat}
                  <button
                    className={
                      'rollPad' +
                      (canRoll ? ' rollNow' : '') +
                      (g.phase === 'move' && mine && ready ? ' narrow' : '')
                    }
                    aria-label={l('Roll dice', 'পাশা ঘোরান')}
                    disabled={!canRoll}
                    onClick={() => act('roll')}
                  >
                    {canRoll && <ChevronsRight />}
                    <span
                      className="die"
                      role="img"
                      aria-live="polite"
                      aria-label={l('Die ', 'পাশা ') + (last?.die || 6)}
                    >
                      <Suspense fallback={last?.die || 6}>
                        <Dice
                          skin={skin}
                          face={last?.die || 6}
                          at={last && last.kind !== 'move' ? last.at : 0}
                          offset={offset.current}
                          reduce={opt.reduce}
                          flat={opt.flat}
                        />
                      </Suspense>
                      {last && now - last.at > 700 && <span className="face">{last.die}</span>}
                    </span>
                    {canRoll && <ChevronsLeft />}
                  </button>
                  {g.phase === 'move' && mine && ready && (
                    <button className="gold" disabled={disabled || !chosen} onClick={confirm}>
                      {chosen ? (
                        <>
                          <Check />
                          {l('Move', 'চাল দিন')}
                        </>
                      ) : (
                        l('Pick a piece', 'গুটি বাছুন')
                      )}
                    </button>
                  )}
                  {icon(l('React', 'প্রতিক্রিয়া'), <SmilePlus />, () => setTray(!tray))}
                </div>
                {tray && (
                  <div className="reactions">
                    {reactions.map((emoji, i) => (
                      <button
                        key={i}
                        onClick={() => {
                          setTray(false)
                          void act('react', { emoji: i })
                        }}
                      >
                        {emoji}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </main>
        )}
      </div>
      {done && g && r && (
        <div className="scrim">
          <section className="panel result">
            <Trophy size={56} />
            <h2>
              {team
                ? l('Team ', 'দল ') + (g.winner! % 2 ? 'B' : 'A') + l(' wins!', ' জিতেছে!')
                : !local && ally(g, me, g.winner!)
                  ? l('You win!', 'আপনি জিতেছেন!')
                  : name(g.winner!) + l(' wins!', ' জিতেছেন!')}
            </h2>
            <p>
              {mode(team)} · {Math.floor((g.ended - g.started) / 60000)}m{' '}
              {Math.floor((g.ended - g.started) / 1000) % 60}s
            </p>
            {leaderboard(true)}
            <button
              className="gold"
              disabled={disabled || vote || r.players.some((p) => p?.left)}
              onClick={() => act('rematch')}
            >
              <RefreshCw />
              {local
                ? l('Rematch', 'আবার খেলুন')
                : r.players.some((p) => p?.left)
                  ? l('A player left', 'একজন চলে গেছেন')
                  : l('Rematch', 'আবার খেলুন') +
                    ' · ' +
                    r.players.filter((p) => p?.vote).length +
                    '/' +
                    g.order.length}
            </button>
            <button className="back" onClick={() => (local ? home() : setModal('leave'))}>
              {local ? l('Home', 'প্রথম পাতা') : l('Leave room', 'রুম ছাড়ুন')}
            </button>
          </section>
        </div>
      )}
      {(modal || manual) && (
        <Modal
          close={() => {
            setModal('')
            setManual('')
          }}
        >
          {manual ? (
            <>
              <h3>{l('Copy manually', 'কপি করুন')}</h3>
              <input readOnly onFocus={(e) => e.target.select()} value={manual} />
            </>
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
          ) : modal === 'local' ? (
            <LocalSetup
              bn={opt.bn}
              first={{ name: nick.trim() || guest, avatar }}
              saved={saved}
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
                {l('Save & exit', 'সেভ করে বের হোন')}
              </button>
            </>
          ) : modal === 'chat' && r ? (
            <Chat muted={!!r.players[me]?.muted} code={r.code} bn={opt.bn} turn={title || undefined} />
          ) : modal === 'avatar' ? (
            <>
              <h2>{l('Choose avatar', 'অ্যাভাটার বাছুন')}</h2>
              <div className="avatars">
                {Array.from({ length: 8 }, (_, i) => (
                  <button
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
              <h2>{l('Leave room?', 'রুম ছাড়বেন?')}</h2>
              <p>
                {g && !done
                  ? l(
                      'A bot will play until you resume in this browser.',
                      'এই ব্রাউজারে ফিরে না আসা পর্যন্ত বট আপনার চাল দেবে।',
                    )
                  : l('You will give up your seat.', 'আপনার আসন ছেড়ে দেবেন।')}
              </p>
              <button className="gold" onClick={() => act('leave')}>
                {l('Leave room', 'রুম ছাড়ুন')}
              </button>
            </>
          ) : modal === 'help' ? (
            <>
              <h2>{how}</h2>
              <p>
                {l(
                  'Pass & play lets everyone share one phone. Hand it to the player named above the board. Pause to save and return later.',
                  'এক ফোনে খেলতে বোর্ডের ওপরে যার নাম দেখাবে তাকে ফোন দিন। বিরতি দিয়ে খেলা সেভ করে পরে ফিরতে পারবেন।',
                )}
              </p>
              <p>
                {l(
                  'Invite 1–3 friends. By default, if your first two rolls miss six, your third is a six. Tap the die to roll. Get a six to bring a piece out. Move clockwise and get all four home with exact rolls.',
                  '১–৩ জন বন্ধুকে ডাকুন। পাশায় চাপ দিয়ে চাল দিন। শুরুতে প্রথম দুই দানে ৬ না এলে তৃতীয় দানে ৬ দেওয়া হয়। ৬ পেলে গুটি বের করুন। ঘড়ির কাঁটার দিকে এগিয়ে ঠিক দানে চারটি গুটি ঘরে নিন।',
                )}
              </p>
              <p>
                {l(
                  'Tap a glowing piece to preview its path, then tap the destination or Move. A single choice can move automatically.',
                  'উজ্জ্বল গুটিতে চাপ দিয়ে পথ দেখুন। তারপর গন্তব্যে বা চাল দিন বোতামে চাপুন। একটিই চাল থাকলে সেটি স্বয়ংক্রিয়ভাবে চলতে পারে।',
                )}
              </p>
              <p>
                {l(
                  'Stars are safe. Capture a lone rival by landing on it. You can pass a pair but cannot land there. A six, capture or finish earns one bonus. The third six is lost. After first place, the others play for rank.',
                  'তারায় নিরাপদ। প্রতিপক্ষের একা গুটির ঘরে নামলে সেটি কাটা যাবে। জোড়া গুটি পার হওয়া যায়, সেখানে নামা যায় না। ৬ পেলে, কাটলে বা ঘরে নিলে একটি বোনাস। তৃতীয় ৬ বাতিল। একজন জিতলে বাকিরা পরের স্থানের জন্য খেলবেন।',
                )}
              </p>
              <p>
                {l(
                  'In teams, opposite colors play together and cannot capture one another. Finish your four, then move your partner’s pieces. First to eight wins. Hosts can adjust rules before play.',
                  'দলীয় খেলায় মুখোমুখি দুই রং এক দল। সঙ্গীর গুটি কাটা যায় না। নিজের চারটি ঘরে নিলে সঙ্গীর গুটি চালান। আটটি আগে নিলেই জয়। শুরুর আগে হোস্ট নিয়ম বদলাতে পারেন।',
                )}
              </p>
            </>
          ) : (
            <>
              <h2>{l('Settings', 'সেটিংস')}</h2>
              <small>
                {l('Dice', 'পাশা')} · {skins[skin][opt.bn ? 1 : 0]}
              </small>
              <div className="skins">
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
                    <span style={{ background: fill, color: pip }}>⚄</span>
                  </button>
                ))}
              </div>
              {options.map(([key, label]) => (
                <label key={key}>
                  {label}
                  <input type="checkbox" checked={opt[key]} onChange={() => toggle(key)} />
                </label>
              ))}
              {r && <p>{ruleText(r.rules)}</p>}
              <button className="back" onClick={() => setModal('help')}>
                <BookOpen />
                {how}
              </button>
            </>
          )}
          {notice && <p role="alert">{errors[notice] ? l(...errors[notice]) : notice}</p>}
        </Modal>
      )}
      {fx && r && !modal && (
        <div className={'emojiFx' + (opt.reduce ? ' still' : '')} key={fx.at}>
          <b>{name(fx.i)}</b>
          <span>{reactions[fx.emoji]}</span>
          {!opt.reduce && [0, 1, 2, 3].map((i) => <i key={i}>{reactions[fx.emoji]}</i>)}
        </div>
      )}
      {(notice || (!online && !local && (r || joining))) && !modal && (
        <div className="toast" role="alert">
          {notice ? (errors[notice] ? l(...errors[notice]) : notice) : l('Connecting…', 'সংযোগ হচ্ছে…')}
        </div>
      )}
    </>
  )
}
const Admin = ReactLazy(() => import('./admin.tsx'))
createRoot(document.getElementById('root')!).render(
  location.pathname === '/admin' ? (
    <Suspense>
      <Admin />
    </Suspense>
  ) : (
    <App />
  ),
)
