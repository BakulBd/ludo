import { Component, lazy, memo, Suspense, useState, type ReactNode } from 'react'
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
export type BoardProps = {
  game?: Game | null
  me?: number
  fixed?: boolean
  select?: number
  pick?: (i: number) => void
  confirm?: () => void
  top?: boolean
  low?: boolean
  flat?: boolean
  reduce?: boolean
  hero?: boolean
  offset?: number
  ready?: boolean
}
export function layout({ game: g, me = 3, select, fixed }: BoardProps) {
  const choices = g && g.turn === me ? legal(g) : []
  const path = g && select !== undefined && choices.includes(select) ? preview(g, select).path : []
  const pieces = (g?.pawns || demo).flatMap((vals, c) =>
    vals.flatMap((n, t) =>
      n === 56 || (g && !g.order.includes(c))
        ? []
        : [{ c, t, n, p: point(c, n, t), enabled: !!g && moving(g) === c && choices.includes(t) }],
    ),
  )
  return {
    pieces: pieces.map((a) => {
      const at = pieces.filter((b) => String(b.p) === String(a.p)),
        idx = at.indexOf(a),
        k = at.length
      const angle = (Math.PI * 2 * idx) / k,
        d = k > 1 ? Math.min(0.39, 0.2 + 0.035 * k) : 0
      return {
        ...a,
        x: a.p[0] + d * Math.cos(angle),
        y: a.p[1] + d * Math.sin(angle),
        size: k > 1 ? Math.max(0.27, 0.85 - Math.min(k, 8) * 0.07) : a.n < 0 ? 1.35 : 1,
      }
    }),
    path,
    rot: fixed ? 0 : 3 - me,
  }
}
function Flat(props: BoardProps) {
  const { pieces, path, rot } = layout(props)
  const pos = (p: Point) => {
    const [x, y] = rotate(p, rot)
    return 'translate(' + x + ' ' + y + ')'
  }
  return (
    <svg className="flat" viewBox="-1 -1 16 16">
      <rect
        x="-.9"
        y="-.9"
        rx=".7"
        width="15.8"
        height="15.8"
        fill="#171834"
        stroke="#ebb85a"
        strokeWidth=".12"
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
          />
          {seats.map((t) => (
            <circle
              key={t}
              transform={pos(yard(c, t))}
              r=".94"
              fill="#11143566"
              stroke="#fff7"
              strokeWidth=".08"
            />
          ))}
        </g>
      ))}
      {cells.map(({ p, c, star }, i) => (
        <g key={i} transform={pos(p)}>
          <rect x="-.47" y="-.47" width=".94" height=".94" rx=".1" fill={hues[c] || '#fff3da'} />
          {star && (
            <text fontSize=".84" y=".29" textAnchor="middle" fill="#715328">
              ★
            </text>
          )}
        </g>
      ))}
      <text x="7" y="7.85" textAnchor="middle" fill="#ffd668" fontSize="2.55">
        ★
      </text>
      {pieces.map(({ x, y, size, enabled, c, t }) => (
        <g
          key={c + '-' + t}
          onClick={() => enabled && props.pick?.(t)}
          transform={pos([x, y]) + ' scale(' + size + ')'}
          style={{ cursor: enabled ? 'pointer' : '' }}
        >
          <circle
            r=".43"
            fill={hues[c]}
            stroke={enabled ? '#ffef64' : '#fff'}
            strokeWidth={enabled ? 0.17 : 0.055}
          />
          <text textAnchor="middle" y=".15" fontSize=".44" fill="#182340">
            {marks[c]}
          </text>
        </g>
      ))}
      {path.map((p, i) => (
        <circle
          key={i}
          transform={pos(p)}
          r={i === path.length - 1 ? 0.48 : 0.15}
          stroke="#5f3b18"
          strokeWidth=".06"
          fill="#ffda49"
          onClick={i === path.length - 1 ? props.confirm : undefined}
        />
      ))}
    </svg>
  )
}
let support: boolean | undefined
export function available() {
  if (support === undefined) {
    const gl = document.createElement('canvas').getContext('webgl2')
    support = !!gl
    gl?.getExtension('WEBGL_lose_context')?.loseContext()
  }
  return support
}
const Scene = lazy(() => import('./scene.tsx'))
class Guard extends Component<{ children: ReactNode; backup: ReactNode }> {
  state = { bad: false }
  static getDerivedStateFromError() {
    return { bad: true }
  }
  render() {
    return this.state.bad ? this.props.backup : this.props.children
  }
}
export const Board = memo(
  function Board(props: BoardProps) {
    const [lost, set] = useState(false)
    const backup = <Flat {...props} />
    return (
      <div className={'board ' + (props.hero ? 'hero' : '')}>
        {lost || props.flat || !available() ? (
          backup
        ) : (
          <Guard backup={backup}>
            <Suspense fallback={backup}>
              <Scene {...props} lost={() => set(true)} />
            </Suspense>
          </Guard>
        )}
      </div>
    )
  },
  (a, b) =>
    a.game === b.game &&
    a.me === b.me &&
    a.fixed === b.fixed &&
    a.select === b.select &&
    a.ready === b.ready &&
    a.top === b.top &&
    a.flat === b.flat &&
    a.reduce === b.reduce &&
    a.low === b.low &&
    a.offset === b.offset &&
    a.hero === b.hero,
)
export const Dice = memo(lazy(() => import('./dice.tsx')))
