import type { View } from '../../shared/protocol.ts'

type Frame = { state: View; clock: number }
type Present = (state: View, motionOffset: number, serverOffset: number) => void

// A stalled WebSocket can deliver a roll and the next move in one task.
// Keep their visual beats distinct without changing any server timestamps.
export class Playback {
  private visible?: View
  private offset = 0
  private waiting: Frame[] = []
  private timer?: ReturnType<typeof setTimeout>
  private present: Present
  constructor(present: Present) {
    this.present = present
  }
  reset() {
    clearTimeout(this.timer)
    this.timer = undefined
    this.waiting = []
    this.visible = undefined
  }
  get pending() {
    return this.waiting.length > 0
  }
  receive(state: View, time: number, sync = false) {
    const now = Date.now()
    const next = { state, clock: time - now }
    const queued = this.waiting.at(-1)
    const latest = queued?.state ?? this.visible
    if (latest?.code === state.code && latest.v > state.v) return
    const g = state.game
    if (
      sync ||
      !g?.last ||
      latest?.game?.id !== g.id ||
      latest.me !== state.me ||
      g.controls?.awarded ||
      g.controls?.swaps !== latest.game.controls?.swaps
    ) {
      this.reset()
      this.show(next, next.clock)
      return
    }
    // Acknowledgements, presence changes and duplicate tabs can all repeat the same action.
    if (state.v === latest.v) return
    if (g.last.at === latest.game.last?.at) {
      if (queued) this.waiting[this.waiting.length - 1] = next
      else this.show(next, this.offset)
      return
    }
    // Prefer a fresh snapshot over replaying a backlog after a long interruption.
    if (time >= g.ready || this.waiting.length >= 2) {
      this.reset()
      this.show(next, next.clock)
      return
    }
    this.waiting.push(next)
    this.drain()
  }
  private show({ state, clock }: Frame, offset: number) {
    this.visible = state
    this.offset = offset
    this.present(state, offset, clock)
  }
  private drain() {
    if (this.timer !== undefined || !this.pending) return
    const now = Date.now()
    const remaining = (this.visible?.game?.ready ?? 0) - this.offset - now
    if (remaining > 0) {
      this.timer = setTimeout(() => {
        this.timer = undefined
        this.drain()
      }, remaining)
      return
    }
    const frame = this.waiting.shift()!
    const start = frame.state.game!.last!.at
    this.show(frame, start - now)
    this.drain()
  }
}
