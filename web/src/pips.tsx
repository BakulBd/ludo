import { useId, useLayoutEffect, useState } from 'react'
import { tumbleMs } from '../../shared/timing.ts'
import { tumble } from './tumble.ts'
import { skins, pips } from './skins.ts'
const clamp = (x: number) => Math.max(0, Math.min(1, x))
export type DiceProps = {
  skin: number
  face: number
  at: number
  reduce: boolean
  flat: boolean
  offset: number
}
export function Pips({ skin, face, at, offset, reduce }: DiceProps) {
  const id = useId()
  const [phase, setPhase] = useState(1)
  useLayoutEffect(() => {
    if (reduce || !at) {
      setPhase(1)
      return
    }
    let frame = 0
    const animate = () => {
      const u = document.hidden ? 1 : clamp((Date.now() + offset - at) / tumbleMs)
      setPhase(u)
      if (u < 1) frame = requestAnimationFrame(animate)
    }
    animate()
    return () => cancelAnimationFrame(frame)
  }, [at, offset, reduce])
  const { spin, lift, lean, scale } = tumble(phase)
  const side = phase < 0.86 ? [1, 5, 3, 2, 4, 6, 2, 3][Math.floor(spin * 8)] : face

  const marks = pips[side]
  return (
    <svg
      viewBox="0 0 60 60"
      style={{
        width: '68%',
        height: '68%',
        transform: `translateY(${-35 * lift}%) rotate(${8 + (at % 2 ? -1 : 1) * (360 * spin + 28 * lean)}deg) scale(${scale})`,
      }}
    >
      <defs>
        <linearGradient id={id} x1=".25" x2=".65" y1="0" y2="1">
          <stop stopColor="white" stopOpacity=".63" />
          <stop offset=".08" stopColor="white" stopOpacity=".18" />
          <stop offset=".55" stopColor="white" stopOpacity="0" />
          <stop offset=".92" stopColor="#211631" stopOpacity=".16" />
          <stop offset="1" stopColor="#211631" stopOpacity=".39" />
        </linearGradient>
        <linearGradient id={id + 'pip'} x1="0" x2="0" y1="0" y2="1">
          <stop stopColor="#150d23" />
          <stop offset=".32" stopColor={skins[skin][3]} />
          <stop offset=".8" stopColor={skins[skin][3]} />
          <stop offset="1" stopColor="#927978" />
        </linearGradient>
      </defs>
      <rect width="60" height="60" rx="10" fill={skins[skin][2]} />
      <rect width="60" height="60" rx="10" fill={'url(#' + id + ')'} />
      {marks.map((j) => (
        <circle
          key={j}
          cx={14 + 16 * (j % 3)}
          cy={14 + 16 * Math.floor(j / 3)}
          r="5"
          stroke="#fff7"
          strokeWidth=".7"
          fill={'url(#' + id + 'pip)'}
        />
      ))}
    </svg>
  )
}
