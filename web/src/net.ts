import { io } from 'socket.io-client'
import type { Reply, Request } from '../../shared/protocol.ts'
export const socket = io({ autoConnect: false, transports: ['websocket'] })
export async function connect() {
  const res = await fetch('/api/session', { method: 'POST' })
  if (!res.ok) throw Error('slow')
  const { codes } = (await res.json()) as { codes: string[] }
  socket.connect()
  return codes
}
export async function send(q: Omit<Request, 'action'>): Promise<Reply> {
  const packet = { ...q, action: crypto.randomUUID() }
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
export function muteAudio(value: boolean) {
  muted = value
  if (master && audio) master.gain.setTargetAtTime(value ? 0 : 1, audio.currentTime, 0.006)
}
export function unlock() {
  if (!window.AudioContext) return
  try {
    if (!audio || audio.state === 'closed') {
      audio = new AudioContext()
      master = audio.createGain()
      master.gain.value = muted ? 0 : 1
      master.connect(audio.destination)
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
) {
  if (!audio || !master || muted || audio.state !== 'running') return
  const ctx = audio,
    o = ctx.createOscillator(),
    gain = ctx.createGain(),
    at = ctx.currentTime + time
  o.type = type
  o.frequency.setValueAtTime(freq, at)
  o.frequency.exponentialRampToValueAtTime(end, at + len)
  gain.gain.setValueAtTime(0.0001, at)
  gain.gain.exponentialRampToValueAtTime(volume, at + 0.006)
  gain.gain.exponentialRampToValueAtTime(0.0001, at + len)
  o.connect(gain).connect(master)
  o.start(at)
  o.stop(at + len)
}
export function sound(kind: string, steps = 1) {
  if (['blocked', 'third', 'roll'].includes(kind)) {
    ;[0, 0.073, 0.17, 0.257, 0.376, 0.478, 0.555, 0.631].forEach((t, i) => {
      note(830 + i * 80, t, 0.046, 220, 0.044, 'triangle')
      note(240 + i * 8, t, 0.084, 90, 0.086)
    })
    return
  }
  for (let i = 0; i < steps; i++) note(440 + i * 28, 0.094 + i * 0.11, 0.09, 158, 0.09, 'triangle')
  const notes =
    kind === 'capture'
      ? [740, 440, 240, 145]
      : kind === 'win'
        ? [523, 659, 784, 1047, 988, 1047, 1319, 1568]
        : kind === 'finish'
          ? [659, 784, 1047]
          : []
  notes.forEach((n, i) => {
    note(n, steps * 0.11 + i * 0.09, 0.48)
    note(n * 2, steps * 0.11 + i * 0.09, 0.24, n * 2, 0.016)
  })
}
export function voice(i: number) {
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
      for (const k of [1, 2, 3]) note(n * k, t, 0.15, n * k * 0.59, 0.085 / k, 'triangle')
    } else if (i === 2) {
      for (let k = 0; k < 8; k++) note(n + k * 181, t, 0.052, 226, 0.016, 'triangle')
    } else note(n, t, 0.32, [1, 3, 7].includes(i) ? n * 1.75 : i === 8 ? n * 0.66 : n)
  })
}
