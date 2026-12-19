import type { View } from '../../shared/protocol.ts'

type Frame = { state: View; clock: number; received: number }
export class MotionStats {
  animated = 0
  stale = 0
  overflow = 0
  hidden = 0
  synced = 0
  expired = 0
  private age: number[] = []
  private delayed: number[] = []
  sample(lag: number, wait: number) {
    this.animated++
    this.age.push(Math.max(0, lag))
    this.delayed.push(Math.max(0, wait))
    if (this.age.length > 256) {
      this.age.shift()
      this.delayed.shift()
    }
  }
  summary() {
    const p95 = (values: number[]) =>
      values.toSorted((a, b) => a - b)[Math.ceil(values.length * 0.95) - 1] ?? 0
    return {
      animated: this.animated,
      stale: this.stale,
      overflow: this.overflow,
      hidden: this.hidden,
      synced: this.synced,
      expired: this.expired,
      actionAgeP95: p95(this.age),
      queueP95: p95(this.delayed),
    }
  }
}
type Present = (state: View, motionOffset: number, serverOffset: number) => void
type Schedule = (draw: () => void) => () => void

// A stalled WebSocket can deliver a roll and the next move in one task.
// Keep their visual beats distinct without changing any server timestamps.
export class Playback {
  readonly stats = new MotionStats()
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
  receive(state: View, time: number, sync = false, hidden = false) {
    const now = Date.now()
    const next = { state, clock: time - now, received: now }
    const queued = this.waiting.at(-1)
    const latest = queued?.state ?? this.visible
    if (latest?.code === state.code && latest.v > state.v) return
    const g = state.game
    if (
      sync ||
      hidden ||
      !g?.last ||
      latest?.game?.id !== g.id ||
      latest.me !== state.me ||
      (g.phase === 'finished' && latest.game.last?.at === g.last.at)
    ) {
      if (hidden) this.stats.hidden++
      else if (sync) this.stats.synced++
      this.reset()
      this.show(next, next.clock)
      return
    }
    // Acknowledgements, presence changes and duplicate tabs can all repeat the same action.
    if (state.v === latest.v) return
    if (g.last.at === latest.game.last?.at) {
      if (queued) this.waiting[this.waiting.length - 1] = { ...next, received: queued.received }
      else this.show(next, this.offset)
      return
    }
    // Prefer a fresh snapshot over replaying a backlog after a long interruption.
    const overflow = this.waiting.length >= (this.cancelFrame ? 3 : 2)
    // One slightly late move can still be watched without losing the turn.
    const grace = g.last.kind === 'move' && !queued && g.deadline - time > 5000 ? 350 : 0
    if (time >= g.ready + grace || overflow) {
      if (overflow) this.stats.overflow++
      else this.stats.stale++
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
      const game = frame.state.game!,
        at = game.last!.at,
        wall = Date.now()
      // A delayed RAF (background tab or a stalled main thread) must never
      // restore input for an expired action. Jump to the newest snapshot.
      if (game.deadline && wall + frame.clock >= game.deadline - 1000) {
        this.stats.expired++
        const latest = this.waiting.at(-1) ?? frame
        this.reset()
        this.show(latest, latest.clock)
        return
      }
      this.stats.sample(frame.received + frame.clock - at, wall - frame.received)
      this.show(frame, at - wall)
      this.drain()
    }
    if (this.schedule) this.cancelFrame = this.schedule(draw)
    else draw()
  }
}
