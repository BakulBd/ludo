import type { View } from '../../shared/protocol.ts'

type Frame = { state: View; clock: number }
type Present = (state: View, motionOffset: number, serverOffset: number) => void
type Schedule = (draw: () => void) => () => void

// A stalled WebSocket can deliver a roll and the next move in one task.
// Keep their visual beats distinct without changing any server timestamps.
export class Playback {
  private visible?: View
  private offset = 0
  private waiting: Frame[] = []
  private timer?: ReturnType<typeof setTimeout>
  private schedule?: Schedule
  private cancelFrame?: () => void
  private present: Present
  constructor(present: Present, schedule?: Schedule) {
    this.present = present
    this.schedule = schedule
  }
  reset() {
    clearTimeout(this.timer)
    this.timer = undefined
    this.cancelFrame?.()
    this.cancelFrame = undefined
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
    if (time >= g.ready || this.waiting.length >= (this.cancelFrame ? 3 : 2)) {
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
    if (this.timer !== undefined || this.cancelFrame || !this.pending) return
    const now = Date.now()
    const remaining = (this.visible?.game?.ready ?? 0) - this.offset - now
    if (remaining > 0) {
      this.timer = setTimeout(() => {
        this.timer = undefined
        this.drain()
      }, remaining)
      return
    }
    // A busy phone may process several socket events before it can paint.
    // Start the visual clock at the first drawable frame. The turn deadline
    // continues to use the original server clock, including this wait.
    const draw = () => {
      this.cancelFrame = undefined
      const frame = this.waiting.shift()!
      this.show(frame, frame.state.game!.last!.at - Date.now())
      this.drain()
    }
    if (this.schedule) this.cancelFrame = this.schedule(draw)
    else draw()
  }
}
