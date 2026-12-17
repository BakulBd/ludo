import type { Action } from '../../shared/game.ts'
import { score } from './soundtrack.ts'
import { io } from 'socket.io-client'
import type { Reply, Request, ResumeMatch } from '../../shared/protocol.ts'
export const socket = io({ autoConnect: false, transports: ['websocket'] })
export async function fetchMatches(bootstrap: boolean) {
  const res = await fetch(bootstrap ? '/api/session' : '/api/resume', {
    method: bootstrap ? 'POST' : 'GET',
    signal: AbortSignal.timeout?.(8000),
  })
  if (!res.ok) throw Error(res.status === 401 ? 'session' : 'slow')
  const { matches, time } = (await res.json()) as { matches: ResumeMatch[]; time: number }
  return matches.map((m) => ({ ...m, expires: m.expires ? Date.now() + m.expires - time : 0 }))
}
export async function send(q: Omit<Request, 'action'>, action = crypto.randomUUID()): Promise<Reply> {
  const packet = { ...q, action }
  for (let i = 0; i < 2; i++) {
    try {
      return await socket.timeout(4200).emitWithAck('command', packet)
    } catch {
      /* same receipt on retry */
    }
  }
  return { error: 'server', time: Date.now() }
}
let audio: AudioContext | undefined
let master: GainNode | undefined
let muted = false
let sequence = 0
const playing = new Set<AudioScheduledSourceNode>()
const clips = new Map<number, AudioBuffer>()
const voices = new Map<number, Set<AudioScheduledSourceNode>>()
function loadVoices(ctx: AudioContext) {
  const assets = [
    [0, new URL('./audio/laugh.mp3', import.meta.url)],
    [2, new URL('./audio/clap.mp3', import.meta.url)],
    [3, new URL('./audio/gasp.mp3', import.meta.url)],
    [5, new URL('./audio/yay.mp3', import.meta.url)],
  ] as const
  for (const [i, url] of assets) {
    void fetch(url)
      .then((r) => r.arrayBuffer())
      .then((data) => ctx.decodeAudioData(data))
      .then((buffer) => clips.set(i, buffer))
      .catch(() => {})
  }
}
export function silence() {
  sequence++
  for (const o of playing) o.stop()
  playing.clear()
  voices.clear()
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden) silence()
})
export function muteAudio(value: boolean) {
  muted = value
  if (value) silence()
  if (master && audio) master.gain.setTargetAtTime(value ? 0 : 1, audio.currentTime, 0.006)
}
export function unlock() {
  if (!window.AudioContext) return
  try {
    if (!audio || audio.state === 'closed') {
      audio = new AudioContext({ latencyHint: 'interactive' })
      master = audio.createGain()
      master.gain.value = muted ? 0 : 1
      const limiter = audio.createDynamicsCompressor()
      limiter.threshold.value = -9
      limiter.knee.value = 6
      limiter.ratio.value = 10
      limiter.attack.value = 0.002
      limiter.release.value = 0.12
      master.connect(limiter).connect(audio.destination)
      loadVoices(audio)
    }
    if (audio.state !== 'running') void audio.resume().catch(() => {})
  } catch {
    /* Sound is optional on devices without an audio output. */
  }
}
// Small synthesized cues. All voices share the unlocked audio clock.
function note(
  freq: number,
  time: number,
  len: number,
  end = freq,
  volume = 0.056,
  type: OscillatorType = 'sine',
  start = audio?.currentTime ?? 0,
  group?: Set<AudioScheduledSourceNode>,
) {
  if (!audio || !master || muted || document.hidden || audio.state !== 'running') return
  const ctx = audio,
    o = ctx.createOscillator(),
    gain = ctx.createGain(),
    at = Math.max(ctx.currentTime, start + time)
  o.type = type
  o.frequency.setValueAtTime(freq, at)
  o.frequency.exponentialRampToValueAtTime(end, at + len)
  gain.gain.setValueAtTime(0.0001, at)
  gain.gain.exponentialRampToValueAtTime(volume, at + (len < 0.12 ? 0.002 : 0.006))
  gain.gain.exponentialRampToValueAtTime(0.0001, at + len)
  o.connect(gain).connect(master)
  group?.add(o)
  playing.add(o)
  o.onended = () => {
    group?.delete(o)
    playing.delete(o)
    o.disconnect()
    gain.disconnect()
  }
  o.start(at)
  o.stop(at + len)
}
export function sound(action: Action, win: boolean, elapsed: number) {
  const id = ++sequence
  const ctx = audio
  if (!ctx || muted || document.hidden) return
  if (ctx.state === 'running') return schedule(ctx, action, win, elapsed)
  // An interrupted mobile audio session can take several frames to resume.
  // Join the moving piece at its current beat, never replay a previous turn.
  const started = performance.now()
  void ctx
    .resume()
    .then(() => {
      if (id === sequence && audio === ctx && !muted && !document.hidden)
        schedule(ctx, action, win, elapsed + performance.now() - started)
    })
    .catch(() => {})
}
function schedule(audio: AudioContext, action: Action, win: boolean, elapsed: number) {
  // Compensate for output buffering and stale snapshots. Don't bunch old
  // taps together when a packet reaches us after the first few hops.
  const lag = Math.min(0.08, (audio.outputLatency || 0) + (audio.baseLatency || 0))
  const zero = audio.currentTime - elapsed / 1000 - lag
  for (const [hz, at, duration, end, volume, type] of score(action, win)) {
    if (at + 48 >= elapsed) note(hz, at / 1000, duration / 1000, end, volume, type, zero)
  }
}
export function cue(kind: 'turn' | 'tick' | 'chat') {
  // A soft rising pair for a message that arrives while the chat is closed.
  if (kind === 'chat')
    [880, 1319].forEach((n, i) => {
      note(n, i * 0.075, 0.16, n, 0.032)
      note(n * 2, i * 0.075, 0.07, n * 2, 0.006)
    })
  else if (kind === 'turn')
    [659, 988].forEach((n, i) => {
      note(n, i * 0.12, 0.3, n, 0.07)
      note(n * 2, i * 0.12, 0.14, n * 2, 0.012)
    })
  else note(1500, 0, 0.035, 900, 0.05, 'square')
}
export function voice(i: number, seat: number) {
  if (!audio || !master || muted || document.hidden || audio.state !== 'running') return
  const clip = clips.get(i)
  for (const source of voices.get(seat) || []) source.stop()
  const group = new Set<AudioScheduledSourceNode>()
  voices.set(seat, group)
  const now = audio.currentTime
  const sing = (
    freq: number,
    time: number,
    len: number,
    end?: number,
    volume?: number,
    wave?: OscillatorType,
  ) => note(freq, time, len, end, volume, wave, now, group)
  if (clip) {
    const source = audio.createBufferSource()
    const gain = audio.createGain()
    gain.gain.value = i === 2 ? 0.245 : 0.31
    source.buffer = clip
    source.connect(gain).connect(master)
    group.add(source)
    playing.add(source)
    source.onended = () => {
      group.delete(source)
      playing.delete(source)
      source.disconnect()
      gain.disconnect()
    }
    source.start()
    return
  }
  if (i === 9) {
    for (const t of [0, 0.46]) {
      sing(169, t, 0.21, 65, 0.13)
      sing(198, t + 0.14, 0.18, 88, 0.095)
    }
    return
  }
  if (i === 1 || i === 7) {
    sing(100, 0, 0.56, 43, 0.125)
    sing(i === 1 ? 218 : 856, 0, 0.45, i === 1 ? 870 : 59, 0.07, 'triangle')
    for (let j = 0; j < 11; j++) sing(860 + ((j * 751) % 2400), 0.028 * j, 0.057, 220, 0.021, 'triangle')
    return
  }
  if (i === 11) {
    for (const [j, hz] of [392, 494, 587, 784].entries()) {
      sing(hz, j * 0.099, 0.56, hz, 0.074, 'triangle')
      sing(hz * 2, j * 0.099, 0.42, hz * 2, 0.024)
    }
    return
  }
  const phrases = [
    [426, 465, 436, 380],
    [200, 380, 590],
    [700, 620, 780, 760],
    [230, 690],
    [494, 294, 196],
    [523, 659, 784, 1046],
    [655, 874],
    [130, 760, 185],
    [470, 410, 360],
    [523, 659, 784],
    [890, 660, 920],
    [392, 494, 587, 784],
  ]
  phrases[i].forEach((n, j) => {
    const t = j * 0.126
    if (i === 0) {
      for (const k of [1, 2, 3]) sing(n * k, t, 0.15, n * k * 0.59, 0.085 / k, 'triangle')
    } else if (i === 2) {
      for (let k = 0; k < 8; k++) sing(n + k * 181, t, 0.052, 226, 0.016, 'triangle')
    } else sing(n, t, 0.32, [1, 3, 7].includes(i) ? n * 1.75 : i === 8 ? n * 0.66 : n)
  })
}
