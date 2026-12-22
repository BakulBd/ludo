import { useId, useLayoutEffect, useRef, useState } from 'react'
import { tumbleMs } from '../../shared/timing.ts'
import { tumble } from './tumble.ts'
import { skins, pips } from './skins.ts'
const clamp = (x: number) => Math.max(0, Math.min(1, x))
const faces = [1, 5, 3, 2, 4, 6, 2, 3]
export type DiceProps = {
  skin: number
  face: number
  at: number
  reduce: boolean
  flat: boolean
  offset: number
  // Render resolution, as a share of the full one.
  scale?: number
}
export function Pips({ skin, face, at, offset, reduce }: DiceProps) {
  const id = useId()
  const svg = useRef<SVGSVGElement>(null)
  const [rollingFace, setRollingFace] = useState<number>()
  useLayoutEffect(() => {
    let frame = 0
    let previous: number | undefined = 0
    const animate = () => {
      const phase = !at || reduce || document.hidden ? 1 : clamp((Date.now() + offset - at) / tumbleMs)
      const { spin, lift, lean, scale } = tumble(phase)
      // Only the transform changes on most frames. Reconcile the pip nodes
      // when a different face rolls into view, then show the real result.
      svg.current!.style.transform = `translateY(${-35 * lift}%) rotate(${8 + (at % 2 ? -1 : 1) * (360 * spin + 28 * lean)}deg) scale(${scale})`
      const side = phase < 0.86 ? faces[Math.floor(spin * 8)] : undefined
      if (side !== previous) setRollingFace(side)
      previous = side
      if (phase < 1) frame = requestAnimationFrame(animate)
    }
    animate()
    return () => cancelAnimationFrame(frame)
  }, [at, offset, reduce])
  const marks = pips[rollingFace ?? face]
  return (
    <svg ref={svg} viewBox="0 0 60 60" style={{ width: '68%', height: '68%' }}>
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
          <stop offset=".32" stopColor={skins[skin][2]} />
          <stop offset=".8" stopColor={skins[skin][2]} />
          <stop offset="1" stopColor="#927978" />
        </linearGradient>
      </defs>
      <rect width="60" height="60" rx="10" fill={skins[skin][1]} />
      <rect width="60" height="60" rx="10" fill={'url(#' + id + ')'} />
      <rect x="2" y="1.5" width="56" height="55" rx="9" fill="none" stroke="#fff6" strokeWidth="1.4" />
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
