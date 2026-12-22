import { useId, useLayoutEffect, useRef, useState } from 'react'
import { DieMotion, flatFace } from './die-motion.ts'
import { sides } from './throws.ts'
import { skins, pips } from './skins.ts'
export type DiceProps = {
  skin: number
  face: number
  at: number
  reduce: boolean
  flat: boolean
  offset: number
  // When this player tapped the die, while the answer is on its way.
  shake?: number
  // Render resolution, as a share of the full one.
  scale?: number
}
export function Pips({ skin, face, at, offset, reduce, shake = 0 }: DiceProps) {
  const id = useId()
  const svg = useRef<SVGSVGElement>(null)
  const [rollingFace, setRollingFace] = useState<number>()
  const motion = useRef<DieMotion>(null)
  useLayoutEffect(() => {
    motion.current ??= new DieMotion()
    let frame = 0
    let previous: number | undefined = 0
    // The same throw as the 3D die, seen from straight above.
    const animate = () => {
      const here = Date.now(),
        calm = reduce || document.hidden
      const { x, y, q, lift, moving } = motion.current!.frame(
        { at: calm ? 0 : at, face, shake: calm ? 0 : shake },
        here + offset,
        here,
      )
      const { side, turned } = flatFace(q)
      svg.current!.style.transform = `translate(${70 * x}%, ${-70 * y - 26 * lift}%) rotate(${-turned}rad) scale(${1 + 0.14 * lift})`
      // Only the transform changes on most frames. Draw the dots again when another side comes up.
      const top = moving && sides[side] !== face ? sides[side] : undefined
      if (top !== previous) setRollingFace(top)
      previous = top
      if (moving) frame = requestAnimationFrame(animate)
    }
    animate()
    return () => cancelAnimationFrame(frame)
  }, [at, offset, reduce, shake, face])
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
