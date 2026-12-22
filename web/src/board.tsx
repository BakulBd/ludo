import { tellCrash } from './crash.tsx'
import { HomeLabels, type HomeLabelsProps } from './home-labels.tsx'
import { Pips, type DiceProps } from './pips.tsx'
import {
  Component,
  lazy,
  memo,
  Suspense,
  useState,
  useLayoutEffect,
  useRef,
  useId,
  type ReactNode,
} from 'react'
import { useDepth, useImpact } from './depth.ts'
import { contact, homeScale, homeSlot, movement, pose, spacing } from './motion.ts'
import { flightMs } from '../../shared/timing.ts'
import {
  ring,
  seats,
  rotate,
  point,
  safe,
  yard,
  marks,
  preview,
  legal,
  moving,
  type Point,
  type Game,
} from '../../shared/game.ts'
export const hues = ['#ff454e', '#ffbf19', '#12c28a', '#2880ff']
export const demo = seats.map(() => [-1, -1, -1, -1])
export const cells = [
  ...ring.map((p, i) => ({ p, c: i % 13 === 0 ? i / 13 : -1, star: safe.includes(i) })),
  ...seats.flatMap((c) => [51, 52, 53, 54, 55].map((n) => ({ p: point(c, n), c, star: false }))),
]
export type BoardProps = HomeLabelsProps & {
  overlay?: ReactNode
  game?: Game | null
  me?: number
  perspective?: number
  fixed?: boolean
  active?: number
  select?: number
  pick?: (i: number) => void
  confirm?: () => void
  top?: boolean
  low?: boolean
  // Set by the quality controller while a hot or slow device recovers.
  effects?: boolean
  scale?: number
  flat?: boolean
  reduce?: boolean
  hero?: boolean
  // Shown until the 3D board has drawn its first frame.
  cover?: ReactNode
  onPaint?: () => void
  onFallback?: () => void
  offset?: number
  ready?: boolean
}
export const boardRotation = (me = 3, fixed = false) => (fixed ? 0 : 3 - me)
export const boardCorner = (i: number, me: number, fixed: boolean) => (i + boardRotation(me, fixed)) % 4
// A stack offers one route. Both the board and the buttons use its representative token.
export function moveOptions(g: Game | undefined | null, choices: number[], select?: number) {
  const options = new Map<number, number>()
  if (g)
    for (const token of choices) {
      const position = g.pawns[moving(g)][token]
      if (!options.has(position) || token === select) options.set(position, token)
    }
  return options
}
export function layout({ game: g, me = 3, perspective, select, fixed, ready, pick }: BoardProps) {
  const sprint = !!g?.rules.sprint
  const choices = pick && g && g.turn === me && ready !== false ? legal(g) : []
  const options = moveOptions(g, choices, select)
  const move = g && select !== undefined && choices.includes(select) ? preview(g, select) : undefined
  const path = move?.path ?? []
  if (move?.to === 56) path[path.length - 1] = homeSlot(move.c, select!, sprint)
  const pieces = (g?.pawns || demo).flatMap((vals, c) =>
    vals.flatMap((n, t) => {
      if (g && !g.order.includes(c)) return []
      const enabled = !!g && moving(g) === c && choices.includes(t)
      return [
        {
          c,
          t,
          n,
          p: n === 56 ? homeSlot(c, t, sprint) : point(c, n, t, sprint),
          enabled,
          numbered: enabled && options.size > 1 && n >= 0 && options.get(n) === t,
        },
      ]
    }),
  )
  // Reconstruct the cell offsets just before a move from the same snapshot.
  // Everyone on a contested cell stays in place until the arrival or impact.
  const last = !ready && g?.last?.kind === 'move' ? g.last : undefined
  const wasCaptured = (a: (typeof pieces)[number]) => last?.victims?.some(([c, t]) => c === a.c && t === a.t)
  const before =
    last &&
    pieces.map((a) => {
      if (a.c === last.color && a.t === last.token) return point(a.c, last.from!, a.t, sprint)
      if (wasCaptured(a)) return point(last.color, last.to!)
      return a.p
    })
  const positions = pieces.map((a) => a.p)
  function place(points: Point[], i: number, position: number) {
    const [x, y] = points[i]
    if (position === 56) return { x, y, size: homeScale }
    let k = 0,
      idx = 0
    points.forEach(([u, v], j) => {
      if (u === x && v === y) {
        if (j === i) idx = k
        k++
      }
    })
    const { ox, oy, scale } = spacing(k, idx)
    return { x: x + ox, y: y + oy, size: position < 0 ? 1.35 : scale }
  }
  return {
    pieces: pieces.map((a, i) => ({
      ...a,
      ...place(positions, i, a.n),
      prior:
        before &&
        place(
          before,
          i,
          last?.color === a.c && last.token === a.t ? last.from! : wasCaptured(a) ? last.to! : a.n,
        ),
    })),
    occupied: move?.to === 56 || pieces.some((p) => p.n === 56),
    targetSize: move?.to === 56 ? 0.3 : 0.48,
    path,
    rot: boardRotation(perspective ?? me, fixed),
  }
}
function Flat(props: BoardProps) {
  const { pieces, path, rot, occupied, targetSize } = layout(props)
  const pos = (p: Point) => {
    const [x, y] = rotate(p, rot)
    return 'translate(' + x + ' ' + y + ')'
  }
  const nodes = useRef(new Map<number, SVGGElement>())
  const impact = useRef<SVGCircleElement>(null)
  const glint = useRef<SVGCircleElement>(null)
  const last = props.game?.last
  const id = useId()
  const fill = (key: string) => 'url(#' + id + key + ')'
  // Update just the animated SVG transforms. The rest of the board stays static.
  useLayoutEffect(() => {
    const m = movement(last, props.game?.rules.sprint)
    if (!m || !last) return
    const moving = pieces.filter(
      (p) =>
        (p.c === m.c && p.t === m.t) ||
        (p.prior && (p.x !== p.prior.x || p.y !== p.prior.y || p.size !== p.prior.size)),
    )
    let frame = 0
    const draw = () => {
      const time = document.hidden ? Infinity : Math.max(0, Date.now() + (props.offset || 0) - last.at)
      for (const p of time >= m.end ? pieces : moving) {
        const node = nodes.current.get(p.c * 4 + p.t)
        if (!node) continue
        const { x, y, z, size, tilt, squash } = pose(p, m, time, props.reduce)
        const [u, v] = rotate([x, y], rot)
        const shadow = node.firstElementChild!
        shadow.setAttribute(
          'transform',
          'translate(' +
            (u + 0.12 + z * 0.19) +
            ' ' +
            (v + 0.16 + z * 0.12) +
            ') scale(' +
            (size + z * 0.18) +
            ')',
        )
        shadow.setAttribute('opacity', String(0.55 / (1 + z)))
        const k = size * (1 + z * 0.055)
        node.lastElementChild!.setAttribute(
          'transform',
          'translate(' +
            u +
            ' ' +
            (v - z * 0.25) +
            ') rotate(' +
            (tilt * 180) / Math.PI +
            ') scale(' +
            k * (1 + 0.5 * squash) +
            ' ' +
            k * (1 - squash) +
            ')',
        )
      }
      if (glint.current) {
        const shine = contact(m, time)
        if (shine) {
          glint.current.setAttribute('transform', pos([shine.x, shine.y]))
          glint.current.setAttribute('r', String(shine.radius))
        }
        glint.current.setAttribute('opacity', String(shine?.opacity ?? 0))
      }
      if (impact.current) {
        const u = (time - m.hit) / flightMs
        impact.current.setAttribute('r', String(0.33 + Math.min(1, Math.max(0, u * 2)) * 1.15))
        impact.current.setAttribute('opacity', String(u >= 0 ? Math.max(0, 1 - u * 2) : 0))
      }
      if (time < m.end) frame = requestAnimationFrame(draw)
    }
    draw()
    return () => cancelAnimationFrame(frame)
  }, [props.game, props.reduce, props.offset, rot, props.ready])
  return (
    <svg className="flat" viewBox="-1 -1 16 16">
      <defs>
        <linearGradient id={id + 'metal'} x1="0" y1="0" x2="1" y2="1">
          {['#fff3ad', '#c57829', '#ffda70', '#fff3c3', '#ad6122', '#ffda8a'].map((color, i) => (
            <stop key={color} offset={i / 5} stopColor={color} />
          ))}
        </linearGradient>
        <linearGradient id={id + 'tile'} x1=".25" y1="0" x2=".45" y2="1">
          <stop stopColor="#fff" stopOpacity=".56" />
          <stop offset=".12" stopColor="#fff" stopOpacity=".13" />
          <stop offset=".67" stopColor="#fff" stopOpacity="0" />
          <stop offset=".9" stopColor="#170b32" stopOpacity=".09" />
          <stop offset="1" stopColor="#140a36" stopOpacity=".34" />
        </linearGradient>
        <radialGradient id={id + 'well'} cx=".55" cy=".6" r=".62">
          <stop stopColor="#080726" stopOpacity=".24" />
          <stop offset=".58" stopColor="#090429" stopOpacity=".39" />
          <stop offset=".88" stopColor="#090429" stopOpacity=".72" />
        </radialGradient>
        <radialGradient id={id + 'tray'} cx=".27" cy=".1" r=".95">
          <stop stopColor="white" stopOpacity=".11" />
          <stop offset=".54" stopColor="#261040" stopOpacity=".03" />
          <stop offset="1" stopColor="#0b0a32" stopOpacity=".34" />
        </radialGradient>
        <path
          id={id + 'star'}
          d="M0,-.36 .11,-.12 .35,-.11 .17,.07 .21,.29 0,.17 -.21,.29 -.17,.07 -.35,-.11 -.11,-.12Z"
          stroke="#784614"
          strokeWidth=".038"
          strokeLinejoin="round"
        />

        <radialGradient id={id + 'shade'}>
          <stop offset="45%" stopColor="#0a031a" />
          <stop offset="100%" stopColor="#0a031a" stopOpacity="0" />
        </radialGradient>
        <radialGradient id={id + 'shine'} cx=".5" cy=".5" fx=".33" fy=".2" r=".5">
          <stop stopColor="white" stopOpacity=".62" />
          <stop offset=".24" stopColor="white" stopOpacity=".14" />
          <stop offset=".53" stopColor="#1c0c3a" stopOpacity="0" />
          <stop offset=".93" stopColor="#130526" stopOpacity=".46" />
          <stop offset="1" stopColor="#9aaeff" stopOpacity=".15" />
        </radialGradient>
      </defs>
      <rect
        x="-.9"
        y="-.9"
        rx=".7"
        width="15.8"
        height="15.8"
        fill="#171834"
        stroke={fill('metal')}
        strokeWidth=".12"
      />
      <rect
        x="-.68"
        y="-.68"
        width="15.36"
        height="15.36"
        rx=".54"
        stroke={fill('metal')}
        strokeWidth=".044"
        fill="none"
      />
      {seats.map((c) => (
        <g key={c} fill={hues[c]}>
          <rect
            transform={pos(rotate([2.5, 2.5], c))}
            x="-2.92"
            y="-2.92"
            width="5.84"
            height="5.84"
            rx=".5"
            stroke={
              !props.hero && props.game?.phase !== 'finished' && (props.active ?? props.game?.turn) === c
                ? '#fff5bd'
                : 'none'
            }
            strokeWidth=".14"
          />
          <rect
            transform={pos(rotate([2.5, 2.5], c))}
            x="-2.78"
            y="-2.78"
            width="5.56"
            height="5.56"
            rx=".39"
            stroke="#ffffff48"
            strokeWidth=".035"
            fill={fill('tray')}
          />
          <text
            transform={pos(rotate([2.5, 2.5], c))}
            textAnchor="middle"
            y=".18"
            fontSize=".64"
            fill={c === 1 ? '#633004' : '#fff'}
          >
            {marks[c]}
          </text>
          {seats.slice(0, props.game?.rules.sprint ? 2 : 4).map((t) => (
            <circle
              key={t}
              transform={pos(yard(c, t, props.game?.rules.sprint))}
              r=".94"
              fill={fill('well')}
              stroke="#fff9"
              strokeWidth=".08"
            />
          ))}
        </g>
      ))}
      {cells.map(({ p, c, star }, i) => (
        <g key={i} transform={pos(p)}>
          <rect x="-.47" y="-.47" width=".94" height=".94" rx=".1" fill={hues[c] || '#fff3da'} />
          <rect x="-.47" y="-.47" width=".94" height=".94" rx=".1" fill={fill('tile')} />
          {star && <use href={'#' + id + 'star'} fill={c < 0 ? fill('metal') : '#fff5d7'} />}
        </g>
      ))}
      {seats.map((c) => (
        <g key={c} transform={'translate(7 7) rotate(' + (rot + c) * 90 + ')'}>
          <path d="M-1.47 -1.43L-.03 0 -1.47 1.43Z" fill={hues[c]} />
          <path d="M-1.47 -1.43L-.03 0 -1.47 1.43Z" fill={fill('tray')} />
          <path d="M-1.44 -1.44L0 0" stroke={fill('metal')} strokeWidth=".04" />
          <path d="M-1.47 -1.43L-.03 0 -1.47 1.43Z" fill="#0b092f" opacity={occupied ? 0.61 : 0.15} />
        </g>
      ))}
      <g transform={'translate(7 7) scale(' + (occupied ? 0.31 : 1) + ')'}>
        <circle r="1.07" fill="#1b1c45" stroke={fill('metal')} strokeWidth=".095" />
        <circle r=".9" stroke={fill('metal')} strokeWidth=".025" fill="none" />
        <ellipse
          rx=".94"
          ry=".34"
          transform="rotate(-24)"
          stroke={fill('metal')}
          strokeWidth=".048"
          fill="none"
        />
        <use href={'#' + id + 'star'} fill={fill('metal')} transform="scale(1.96)" />
      </g>
      {!props.reduce && !props.ready && last?.kind === 'move' && (
        <circle
          ref={glint}
          fill="none"
          stroke="#fff2b5"
          strokeWidth=".068"
          opacity="0"
          pointerEvents="none"
        />
      )}
      {pieces.map(({ x, y, size, enabled, c, t, numbered, n }) => (
        <g
          key={c + '-' + t}
          data-piece={c + '-' + t}
          data-home={n === 56 || undefined}
          className={enabled && props.select === t && !props.reduce ? 'previewLift' : undefined}
          onClick={() => enabled && props.pick?.(t)}
          ref={(node) => {
            const key = c * 4 + t
            if (node) nodes.current.set(key, node)
            else nodes.current.delete(key)
          }}
          style={{ cursor: enabled ? 'pointer' : '' }}
        >
          <circle
            pointerEvents="none"
            r=".64"
            fill={'url(#' + id + 'shade)'}
            transform={pos([x, y]) + ' translate(.12 .16) scale(' + size + ')'}
            opacity=".55"
          />
          <g transform={pos([x, y]) + ' scale(' + size + ')'}>
            <circle
              r=".43"
              fill={hues[c]}
              stroke={enabled ? (props.select === t ? '#ffaf17' : '#ffef64') : fill('metal')}
              strokeWidth={enabled ? 0.17 : n === 56 ? 0.078 : 0.055}
            />
            <circle r=".41" fill={fill('tray')} />
            <ellipse cy=".07" rx=".36" ry=".29" fill="#150933" opacity=".3" />
            <circle cy="-.068" r=".355" fill={hues[c]} stroke="#16092570" strokeWidth=".025" />
            <circle cy="-.068" r=".355" fill={fill('shine')} />
            <ellipse
              cx="-.15"
              cy="-.294"
              rx=".082"
              ry=".039"
              transform="rotate(-23 -.15 -.294)"
              fill="#fff9"
            />
            <ellipse cx=".119" cy="-.32" rx=".037" ry=".026" fill="#fff9" />
            {numbered ? (
              <>
                <circle cy="-.068" r=".26" fill="#fff6cd" stroke="#54310c" strokeWidth=".025" />
                <text textAnchor="middle" y=".08" fontWeight="900" fontSize=".42" fill="#20142c">
                  {t + 1}
                </text>
              </>
            ) : (
              <text textAnchor="middle" y=".058" fontSize=".39" fill={c === 1 ? '#633004' : '#fff'}>
                {marks[c]}
              </text>
            )}
          </g>
        </g>
      ))}
      {!props.reduce && !!last?.victims?.length && (
        <circle
          ref={impact}
          transform={pos(point(last.color, last.to!))}
          fill="none"
          stroke="#ffba22"
          opacity="0"
          strokeWidth=".09"
          pointerEvents="none"
        />
      )}
      {path.map((p, i) => (
        <circle
          key={i}
          transform={pos(p)}
          r={i === path.length - 1 ? targetSize : 0.15}
          stroke={i === path.length - 1 ? '#ffbc19' : '#5f3b18'}
          strokeWidth={i === path.length - 1 ? '.095' : '.06'}
          fill={i === path.length - 1 ? 'transparent' : '#ffda49'}
          onClick={i === path.length - 1 ? props.confirm : undefined}
        />
      ))}
    </svg>
  )
}
let support: boolean | undefined
export function available() {
  if (support === undefined) {
    try {
      const gl = document.createElement('canvas').getContext('webgl2')
      support = !!gl
      gl?.getExtension('WEBGL_lose_context')?.loseContext()
    } catch {
      support = false
    }
  }
  return support
}
const Scene = lazy(() => import('./scene.tsx'))
export class Guard extends Component<{ children: ReactNode; backup: ReactNode; onFallback?: () => void }> {
  state = { bad: false }
  static getDerivedStateFromError() {
    return { bad: true }
  }
  componentDidCatch(error: unknown) {
    tellCrash(error)
    this.props.onFallback?.()
  }
  render() {
    return this.state.bad ? this.props.backup : this.props.children
  }
}
export const Board = memo(
  function Board(props: BoardProps) {
    const [lost, set] = useState(false)
    const backup = <Flat {...props} />
    const flat = lost || !!props.flat || !available()
    const surface = useRef<HTMLDivElement>(null)
    const lively = !props.hero && !props.reduce && !props.low && props.effects !== false
    useDepth(surface, lively && !!props.game)
    useImpact(surface, props.game?.last, props.offset ?? 0, lively)
    return (
      <div ref={surface} className={'board ' + (props.hero ? 'hero' : '')}>
        {flat ? (
          backup
        ) : (
          <Guard backup={backup} onFallback={props.onFallback}>
            <Suspense fallback={props.cover ?? backup}>
              <Scene
                {...props}
                placeholder={props.cover ?? backup}
                lost={() => {
                  if (props.onFallback) props.onFallback()
                  else set(true)
                }}
              />
            </Suspense>
          </Guard>
        )}
        {!props.hero && props.game && props.game.phase !== 'finished' && props.active !== undefined && (
          <span
            aria-hidden="true"
            className={'turnMarker c' + props.active + (props.reduce ? ' still' : '')}
            data-corner={boardCorner(props.active, props.perspective ?? props.me ?? 3, !!props.fixed)}
          />
        )}
        {!props.hero && props.homeNames && props.game && (
          <HomeLabels
            game={props.game}
            homeNames={props.homeNames}
            active={props.active}
            settling={props.settling}
            rot={boardRotation(props.perspective ?? props.me, props.fixed)}
            flat={flat}
            top={!!props.top}
          />
        )}
        {props.overlay}
      </div>
    )
  },
  (a, b) =>
    a.overlay === b.overlay &&
    a.settling === b.settling &&
    (a.homeNames === b.homeNames || seats.every((c) => a.homeNames?.[c] === b.homeNames?.[c])) &&
    a.game === b.game &&
    a.me === b.me &&
    a.perspective === b.perspective &&
    a.fixed === b.fixed &&
    a.active === b.active &&
    a.select === b.select &&
    !!a.pick === !!b.pick &&
    a.ready === b.ready &&
    a.top === b.top &&
    a.flat === b.flat &&
    a.reduce === b.reduce &&
    a.low === b.low &&
    a.effects === b.effects &&
    a.scale === b.scale &&
    a.offset === b.offset &&
    a.hero === b.hero &&
    a.onPaint === b.onPaint &&
    a.onFallback === b.onFallback,
)
const SolidDie = lazy(() => import('./dice.tsx'))
export const Dice = memo(function Dice(props: DiceProps) {
  const backup = <Pips {...props} />
  if (props.flat || !available()) return backup
  return (
    <Guard backup={backup}>
      <Suspense fallback={backup}>
        <SolidDie {...props} />
      </Suspense>
    </Guard>
  )
})
