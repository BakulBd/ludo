export const graphicsModes = ['auto', 'ultra', 'saver'] as const
export type Graphics = (typeof graphicsModes)[number]
export const rates = [60, 90, 120] as const

// The render target follows the board itself, not a fixed resolution left over
// from a docked Activity. Keep small pips and silhouettes clear on 1x displays.
export function boardDensity(edge: number, deviceScale: number, saver = false, scale = 1) {
  const width = Math.max(1, edge)
  const cap = saver ? 1152 : 2048
  const floor = saver ? 1.25 : Math.max(1.45, Math.min(2, 768 / width))
  const peak = saver ? 1.5 : 3
  const full = Math.max(1, Math.min(peak, cap / width, Math.max(floor, deviceScale || 1)))
  return Math.max(1, full * scale)
}

export type Plan = {
  fps: number
  effects: boolean
  // Multiplies the render resolution. Below 1 only as the last step.
  scale: number
  saver: boolean
  why: '' | 'hot' | 'critical' | 'slow' | 'lost'
}
export const minute = 60_000
const pause = 20_000
const easedScale = 0.72
// Steps, in the order the player is least likely to notice them:
// 0 full · 1 at most 60 fps · 2 30 fps · 3 no costly effects · 4 lower resolution.
// Heat raises the step at once. Cooling lowers it one at a time.
export class Governor {
  graphics: Graphics = 'auto'
  chosen = 60
  // The fastest rate this screen has shown, and the fastest one it could hold.
  best = 60
  limit = Infinity
  step = 0
  // A device without a heat problem that is simply too slow drops effects first.
  strain = 0
  level = 0
  private sensor = false
  private guessed = false
  private heard = 0
  private hotAt = 0
  private criticalAt = 0
  private calmAt?: number
  private easedAt = -Infinity
  private penalty = 1
  private lost = false
  private smooth = true
  private proven = false
  private slowRuns = 0
  private strainAt = 0
  private strainPause = 3 * minute
  private late: boolean[] = []
  private waiting?: number
  plan: Plan = { fps: 60, effects: true, scale: 1, saver: false, why: '' }

  // True while time alone can change the plan. Nothing needs a timer otherwise.
  get busy() {
    return this.level > 1 || this.step > 0 || this.strain > 0 || this.waiting !== undefined
  }
  configure(graphics: Graphics, chosen: number, now: number) {
    if (graphics !== this.graphics) {
      this.graphics = graphics
      this.penalty = 1
      this.strain = this.slowRuns = 0
      this.lost = false
      this.calmAt = undefined
      // "Keep Ultra" and leaving Battery saver take effect immediately.
      this.step = this.demand(now)
      this.waiting = undefined
      this.plan = this.wanted()
    }
    if (chosen !== this.chosen) {
      this.chosen = chosen
      this.late = []
    }
    this.update(now, true)
  }
  heat(level: number, now: number) {
    // Discord sends -1 when it cannot read the sensor. That never means cool.
    if (![0, 1, 2, 3].includes(level)) return
    this.sensor = true
    this.guessed = false
    this.setLevel(level, now)
  }
  private setLevel(level: number, now: number) {
    this.heard = now
    if (level > 1 && this.level < 2) this.hotAt = now
    if (level > 2 && this.level < 3) this.criticalAt = now
    this.level = level
  }
  // The operating system took the 3D view away. Start low and climb back.
  drop(now: number) {
    this.step = 4
    this.lost = true
    this.calmAt = now
  }
  // One drawn frame of a running animation, and the time since the previous one.
  frame(gap: number, now: number) {
    this.late.push(gap > (1.6 * 1000) / this.plan.fps)
    if (this.late.length < 45) return
    this.smooth = this.late.filter(Boolean).length <= 13
    this.late = []
    if (this.smooth) {
      this.proven = true
      this.slowRuns = 0
      return
    }
    if (++this.slowRuns < 3) return
    this.slowRuns = 0
    if (this.plan.fps > 60) this.limit = 60
    else if (this.graphics !== 'auto' || this.level > 1) return
    else if (this.proven && !this.sensor) {
      // It ran well and now cannot keep up. Without a sensor, treat it as heat.
      this.guessed = true
      this.setLevel(2, now)
    } else {
      this.strain = Math.min(2, this.strain + 1)
      if (this.strainAt) this.strainPause = Math.min(24 * minute, this.strainPause * 2)
      this.strainAt = now
    }
  }
  private demand(now: number) {
    if (this.graphics === 'saver') return 0
    if (this.level === 3) return now - this.criticalAt >= 30_000 ? 4 : 3
    if (this.graphics === 'ultra' || this.level < 2) return 0
    const hot = now - this.hotAt
    return hot >= 90_000 ? 3 : hot >= 30_000 ? 2 : 1
  }
  private wanted(): Plan {
    if (this.graphics === 'saver') return { fps: 30, effects: false, scale: 1, saver: true, why: '' }
    const top = Math.min(this.chosen, this.best, this.limit)
    const plan: Plan = {
      fps: this.step > 1 ? 30 : this.step ? Math.min(60, top) : top,
      effects: this.step < 3 && !this.strain,
      scale: this.step > 3 || this.strain > 1 ? easedScale : 1,
      saver: false,
      why: '',
    }
    if (plan.fps < top || !plan.effects || plan.scale < 1)
      plan.why =
        this.level === 3
          ? 'critical'
          : this.lost
            ? 'lost'
            : this.step && !this.guessed && this.sensor
              ? 'hot'
              : 'slow'
    return plan
  }
  // Call on every event and about once a second while busy. `still` means that
  // no die or piece is moving, so a new canvas size cannot interrupt a move.
  update(now: number, still: boolean) {
    // Discord only reports changes. After a long silence, try one level cooler.
    if (this.level > 1 && this.smooth && now - this.heard >= (this.guessed ? 25_000 : 5 * minute))
      this.setLevel(this.level - 1, now)
    const need = this.demand(now)
    if (need > this.step) {
      // It heated up again soon after easing back, so wait longer next time.
      if (now - this.easedAt < 2 * minute) this.penalty = Math.min(8, this.penalty * 2)
      this.step = need
      this.calmAt = undefined
    } else if (need < this.step) {
      this.calmAt ??= now
      const calm = now - this.calmAt
      const wait = pause * this.penalty
      // Uneven frames postpone a step, but can never hold quality down for good.
      if (calm >= wait && (this.smooth || calm >= 3 * wait)) {
        this.step--
        this.easedAt = this.calmAt = now
      }
    } else this.calmAt = undefined
    if (!this.step) {
      this.lost = false
      if (now - this.easedAt >= 10 * minute) this.penalty = 1
    }
    if (this.strain && this.smooth && now - this.strainAt >= this.strainPause) {
      this.strain--
      this.strainAt = now
    }
    const next = this.wanted()
    const { fps, effects, scale, saver, why } = this.plan
    if (next.effects !== effects || next.scale !== scale || next.saver !== saver) {
      this.waiting ??= now
      if (!still && now - this.waiting < 5000) {
        // A frame rate change is invisible. Do not hold it back.
        if (next.fps !== fps) this.plan = { ...this.plan, fps: next.fps }
        return this.plan
      }
    }
    this.waiting = undefined
    if (
      next.fps !== fps ||
      next.effects !== effects ||
      next.scale !== scale ||
      next.saver !== saver ||
      next.why !== why
    ) {
      if (next.fps !== fps) this.late = []
      this.plan = next
    }
    return this.plan
  }
}

// Decide which screen refreshes to draw. Deadlines advance by a whole frame, so
// 60 fps averages 60 on a 90 Hz screen and is perfectly even on 60 and 120 Hz.
export class Pacer {
  fps = 60
  period = 1000 / 60
  steady = false
  private last = -Infinity
  private drawn = -Infinity
  private deadline = -Infinity
  private gaps: number[] = []
  // Every callback, drawn or not. This measures the real rate of the screen.
  tick(now: number) {
    const gap = now - this.last
    if (gap <= 0) return
    this.last = now
    if (gap > 100) {
      this.deadline = -Infinity
      return
    }
    this.gaps.push(gap)
    if (this.gaps.length < 30) return
    const middle = this.gaps.sort((a, b) => a - b)[15]
    this.steady = Math.abs(middle - this.period) < 1
    this.period = middle
    this.gaps = []
  }
  // Returns the time since the previous frame of the same animation.
  draw(now: number) {
    if (now === this.drawn) return
    const gap = now - this.drawn
    this.drawn = now
    const budget = 1000 / this.fps
    this.deadline = (now - this.deadline < budget ? this.deadline : now) + budget
    return gap < 400 ? gap : undefined
  }
  // Should the refresh after this one be drawn?
  next(now: number) {
    return now + this.period >= this.deadline - this.period / 4
  }
  // The highest offered rate that the screen itself has proved.
  get rate() {
    return !this.steady || this.period > 12 ? 60 : this.period > 9.2 ? 90 : 120
  }
}
