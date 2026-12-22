import type { Action } from '../../shared/game.ts'
import { travelMs } from '../../shared/timing.ts'
import { score, type Ending, type Tone } from './soundtrack.ts'

// Every sound goes through one mixer: the board, the people around it, and
// short notices. Loud moments on the board lower the people for a moment.
type Mixer = {
  ctx: AudioContext
  master: GainNode
  board: GainNode
  people: GainNode
}
type Bus = 'board' | 'people'
type Source = AudioScheduledSourceNode
let mixer: Mixer | undefined
let muted = false
let sequence = 0
const playing = new Set<Source>()
const speaking = new Map<number, { nodes: Set<Source>; gain: GainNode }>()
const files = {
  laugh: new URL('./audio/laugh.mp3', import.meta.url),
  fire: new URL('./audio/fire.mp3', import.meta.url),
  clap: new URL('./audio/clap.mp3', import.meta.url),
  gasp: new URL('./audio/gasp.mp3', import.meta.url),
  crack: new URL('./audio/crack.mp3', import.meta.url),
  yay: new URL('./audio/yay.mp3', import.meta.url),
  snap: new URL('./audio/snap.mp3', import.meta.url),
  boom: new URL('./audio/boom.mp3', import.meta.url),
  sob: new URL('./audio/sob.mp3', import.meta.url),
  heart: new URL('./audio/heart.mp3', import.meta.url),
  raspberry: new URL('./audio/raspberry.mp3', import.meta.url),
  fanfare: new URL('./audio/fanfare.mp3', import.meta.url),
  tap: new URL('./audio/tap.mp3', import.meta.url),
  tap2: new URL('./audio/tap-2.mp3', import.meta.url),
  tap3: new URL('./audio/tap-3.mp3', import.meta.url),
  tap4: new URL('./audio/tap-4.mp3', import.meta.url),
  clink: new URL('./audio/clink.mp3', import.meta.url),
  clink2: new URL('./audio/clink-2.mp3', import.meta.url),
  clink3: new URL('./audio/clink-3.mp3', import.meta.url),
  die1: new URL('./audio/die-1.mp3', import.meta.url),
  die2: new URL('./audio/die-2.mp3', import.meta.url),
  die3: new URL('./audio/die-3.mp3', import.meta.url),
  die4: new URL('./audio/die-4.mp3', import.meta.url),
}
type Clip = keyof typeof files
// Several recordings of the same thing, with the volume that makes them equally loud.
const takes: Record<'tap' | 'clink' | 'die', [Clip, number][]> = {
  tap: [
    ['tap', 1],
    ['tap2', 1.35],
    ['tap3', 1.35],
    ['tap4', 1.15],
  ],
  clink: [
    ['clink', 1],
    ['clink2', 1.4],
    ['clink3', 1.2],
  ],
  die: [
    ['die1', 1.15],
    ['die2', 0.9],
    ['die3', 1.05],
    ['die4', 0.95],
  ],
}
const lastTake = { tap: 0, clink: 0, die: 0 }
// Any other recording than the last one, so no two knocks in a row are the same.
function take(kind: keyof typeof takes) {
  const list = takes[kind]
  lastTake[kind] = (lastTake[kind] + 1 + Math.floor(Math.random() * (list.length - 1))) % list.length
  const [clip, level] = list[lastTake[kind]]
  return { buffer: clips.get(clip) ?? clips.get(list[0][0]), level }
}
const clips = new Map<Clip, AudioBuffer>()
// One recording for each reaction, in the order of `reactions`. The volumes
// make them equally loud. Notes are a small musical answer on top.
const voices: {
  clip: Clip
  volume: number
  notes?: [hz: number, at: number, length: number, end?: number][]
}[] = [
  { clip: 'laugh', volume: 0.31 },
  { clip: 'fire', volume: 0.4 },
  { clip: 'clap', volume: 0.26 },
  { clip: 'gasp', volume: 0.3 },
  {
    clip: 'crack',
    volume: 0.24,
    notes: [
      [494, 0.16, 0.3, 466],
      [349, 0.42, 0.5, 311],
    ],
  },
  { clip: 'yay', volume: 0.4 },
  {
    clip: 'snap',
    volume: 0.5,
    notes: [
      [196, 0.02, 0.24],
      [294, 0.3, 0.3],
    ],
  },
  { clip: 'boom', volume: 0.24 },
  { clip: 'sob', volume: 0.28 },
  // A phone speaker cannot play a heartbeat this low, so add its overtone.
  {
    clip: 'heart',
    volume: 0.24,
    notes: [
      [175, 0, 0.13, 92],
      [147, 0.17, 0.12, 80],
      [175, 0.68, 0.13, 92],
      [147, 0.85, 0.12, 80],
    ],
  },
  { clip: 'raspberry', volume: 0.22 },
  { clip: 'fanfare', volume: 0.34 },
]

function load(ctx: AudioContext) {
  for (const [name, url] of Object.entries(files) as [Clip, URL][]) {
    void fetch(url)
      .then((r) => r.arrayBuffer())
      .then((data) => ctx.decodeAudioData(data))
      .then((buffer) => clips.set(name, buffer))
      .catch(() => {})
  }
}
// A quarter second of soft decaying noise: the echo of a small furnished room.
function echo(ctx: AudioContext) {
  const length = Math.round(ctx.sampleRate * 0.26)
  const buffer = ctx.createBuffer(2, length, ctx.sampleRate)
  for (const side of [0, 1]) {
    const data = buffer.getChannelData(side)
    let smooth = 0
    for (let i = 0; i < length; i++) {
      smooth += 0.35 * (Math.random() * 2 - 1 - smooth)
      data[i] = smooth * (1 - i / length) ** 3
    }
  }
  const node = ctx.createConvolver()
  node.buffer = buffer
  return node
}
function build(): Mixer {
  const ctx = new AudioContext({ latencyHint: 'interactive' })
  const master = ctx.createGain()
  master.gain.value = muted ? 0 : 1
  const limiter = ctx.createDynamicsCompressor()
  limiter.threshold.value = -9
  limiter.knee.value = 6
  limiter.ratio.value = 12
  limiter.attack.value = 0.002
  limiter.release.value = 0.12
  master.connect(limiter).connect(ctx.destination)
  const board = ctx.createGain(),
    people = ctx.createGain(),
    send = ctx.createGain(),
    room = echo(ctx)
  board.connect(master)
  people.connect(master)
  send.gain.value = 0.2
  board.connect(send)
  people.connect(send)
  send.connect(room).connect(master)
  load(ctx)
  return { ctx, master, board, people }
}
export function unlock() {
  if (!window.AudioContext) return
  try {
    if (!mixer || mixer.ctx.state === 'closed') mixer = build()
    if (mixer.ctx.state !== 'running') void mixer.ctx.resume().catch(() => {})
  } catch {
    /* Sound is optional on devices without an audio output. */
  }
}
const live = () => (mixer && !muted && !document.hidden && mixer.ctx.state === 'running' ? mixer : undefined)

export function silence() {
  sequence++
  for (const node of playing) node.stop()
  playing.clear()
  speaking.clear()
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden) silence()
})
export function muteAudio(value: boolean) {
  muted = value
  if (value) silence()
  if (mixer) mixer.master.gain.setTargetAtTime(value ? 0 : 1, mixer.ctx.currentTime, 0.006)
}

// Milliseconds between starting a sound and hearing it. Wireless headphones
// can need a quarter of a second.
export function audioLag() {
  const m = live()
  if (!m) return 0
  return Math.min(300, 1000 * ((m.ctx.outputLatency || 0) + (m.ctx.baseLatency || 0)))
}
// One beat for ear, eye and hand. The sound starts early by the delay of the
// speaker. If there is no time left for that, picture and vibration wait a little.
export function onBeat(delay: number, play: (() => void) | undefined, show: () => void) {
  const wait = Math.max(0, delay)
  const lag = play ? audioLag() : 0
  const lead = Math.min(lag, wait)
  const sound = play && window.setTimeout(play, wait - lead)
  const picture = window.setTimeout(show, wait + Math.min(lag - lead, 120))
  return () => {
    clearTimeout(sound)
    clearTimeout(picture)
  }
}

// Where a sound comes from: -1 is the left edge of the board and 1 the right one.
function place(m: Mixer, bus: Bus, pan: number, node: AudioNode) {
  if (!pan || !m.ctx.createStereoPanner) return node.connect(m[bus])
  const side = m.ctx.createStereoPanner()
  side.pan.value = pan
  node.connect(side).connect(m[bus])
}
function track(source: Source, gain: AudioNode, group?: Set<Source>) {
  playing.add(source)
  group?.add(source)
  source.onended = () => {
    playing.delete(source)
    group?.delete(source)
    source.disconnect()
    gain.disconnect()
  }
}
function note(
  m: Mixer,
  [hz, at, length, end, volume, wave]: Tone,
  zero: number,
  out: AudioNode,
  group?: Set<Source>,
) {
  const { ctx } = m
  const start = Math.max(ctx.currentTime, zero + at / 1000)
  const gain = ctx.createGain()
  gain.connect(out)
  if (wave === 'tap' || wave === 'clink' || wave === 'die') {
    const { buffer, level } = take(wave)
    if (buffer) {
      const source = ctx.createBufferSource()
      source.buffer = buffer
      // For a recording the first two numbers are its pitch, 1000 is as recorded.
      source.playbackRate.value = hz / 1000
      gain.gain.value = volume * level
      source.connect(gain)
      track(source, gain, group)
      source.start(start)
      return
    }
    // Not decoded yet: a short click is close enough for the first tap.
    ;[hz, end, volume, wave] =
      wave === 'die' ? [260, 90, volume * 0.4, 'sine'] : [1.9 * hz, 0.8 * hz, volume * 0.3, 'triangle']
    length = Math.min(length, 60)
  }
  const len = length / 1000
  const o = ctx.createOscillator()
  o.type = wave
  o.frequency.setValueAtTime(hz, start)
  o.frequency.exponentialRampToValueAtTime(end, start + len)
  gain.gain.setValueAtTime(0.0001, start)
  gain.gain.exponentialRampToValueAtTime(volume, start + (len < 0.12 ? 0.002 : 0.006))
  gain.gain.exponentialRampToValueAtTime(0.0001, start + len)
  o.connect(gain)
  track(o, gain, group)
  o.start(start)
  o.stop(start + len)
}

export function sound(action: Action, ending: Ending, elapsed: number, pan = 0) {
  const id = ++sequence
  const m = mixer
  if (!m || muted || document.hidden) return
  if (m.ctx.state === 'running') return schedule(m, action, ending, elapsed, pan)
  // An interrupted mobile audio session can take several frames to resume.
  // Join the moving piece at its current beat, never replay a previous turn.
  const started = performance.now()
  void m.ctx
    .resume()
    .then(() => {
      if (id === sequence && live() === m)
        schedule(m, action, ending, elapsed + performance.now() - started, pan)
    })
    .catch(() => {})
}
function schedule(m: Mixer, action: Action, ending: Ending, elapsed: number, pan: number) {
  // Compensate for output buffering and stale snapshots. Don't bunch old
  // taps together when a packet reaches us after the first few hops.
  const zero = m.ctx.currentTime - (elapsed + audioLag()) / 1000
  const out = m.ctx.createGain()
  place(m, 'board', pan, out)
  for (const tone of score(action, ending)) if (tone[1] + 48 >= elapsed) note(m, tone, zero, out)
  if (action.kind === 'move' && (action.victims?.length || action.to === 56 || ending)) {
    const hit = Math.max(
      m.ctx.currentTime,
      zero + travelMs(action.from!, action.to!, !!action.victims?.length) / 1000,
    )
    m.people.gain.setTargetAtTime(0.4, Math.max(m.ctx.currentTime, hit - 0.06), 0.03)
    m.people.gain.setTargetAtTime(1, hit + (ending ? 1.6 : 0.7), 0.2)
  }
}
const tone = (
  hz: number,
  at: number,
  length: number,
  end = hz,
  volume = 0.056,
  wave: OscillatorType = 'sine',
): Tone => [hz, at * 1000, length * 1000, end, volume, wave]

export function cue(kind: 'turn' | 'tick' | 'chat', away = false) {
  // Only a call to somebody in another window may sound while this page is hidden.
  const m = away ? (mixer && !muted && mixer.ctx.state === 'running' ? mixer : undefined) : live()
  if (!m) return
  const play = (...args: Parameters<typeof tone>) => note(m, tone(...args), m.ctx.currentTime, m.master)
  if (away) {
    ;[659, 988, 659, 988].forEach((n, i) => {
      const at = i * 0.14 + (i > 1 ? 0.3 : 0)
      play(n, at, 0.34, n, 0.12)
      play(n * 2, at, 0.16, n * 2, 0.02)
    })
    return
  }
  // A soft rising pair for a message that arrives while the chat is closed.
  if (kind === 'chat')
    [880, 1319].forEach((n, i) => {
      play(n, i * 0.075, 0.16, n, 0.032)
      play(n * 2, i * 0.075, 0.07, n * 2, 0.006)
    })
  else if (kind === 'turn')
    [659, 988].forEach((n, i) => {
      play(n, i * 0.12, 0.3, n, 0.07)
      play(n * 2, i * 0.12, 0.14, n * 2, 0.012)
    })
  else play(1500, 0, 0.035, 900, 0.05, 'square')
}
// A reaction from a seat, or from the audience at -1. A new one replaces the
// last one of the same seat. Several seats at once share the volume.
export function voice(i: number, seat: number, pan = 0) {
  const m = live()
  const part = voices[i]
  if (!m || !part) return
  const now = m.ctx.currentTime
  const old = speaking.get(seat)
  if (old) {
    old.gain.gain.setTargetAtTime(0, now, 0.012)
    for (const node of old.nodes) node.stop(now + 0.06)
    speaking.delete(seat)
  }
  const busy = [...speaking.values()].filter((v) => v.nodes.size).length
  const gain = m.ctx.createGain()
  gain.gain.value = 1 / Math.sqrt(1 + busy)
  place(m, 'people', pan, gain)
  const nodes = new Set<Source>()
  speaking.set(seat, { nodes, gain })
  const clip = clips.get(part.clip)
  if (clip) {
    const source = m.ctx.createBufferSource()
    const level = m.ctx.createGain()
    level.gain.value = part.volume
    source.buffer = clip
    source.connect(level).connect(gain)
    track(source, level, nodes)
    source.start(now)
  }
  const notes = part.notes ?? (clip ? [] : [[523, 0, 0.2, 784] as const, [784, 0.13, 0.3] as const])
  for (const [hz, at, length, end] of notes)
    note(m, tone(hz, at, length, end, 0.075, 'triangle'), now, gain, nodes)
}
