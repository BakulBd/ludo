import { tumbleMs } from '../../shared/timing.ts'
import { useEffect, useLayoutEffect, useMemo, useRef, useState, useId } from 'react'
import { tumble } from './tumble.ts'
import { skins, pips } from './skins.ts'
import { available, Guard } from './board.tsx'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import * as T from 'three'
import { die, faceUp, light, dispose } from './models.ts'
type Props = { skin: number; face: number; at: number; reduce: boolean; flat: boolean; offset: number }
function Tumble({
  skin,
  face,
  at,
  offset,
  reduce,
  lost,
  show,
}: Props & { lost: () => void; show: () => void }) {
  const cube = useMemo(() => die(skin), [skin]),
    target = useMemo(() => faceUp(face), [face])
  const { gl, camera, size, scene, invalidate } = useThree()
  const start = useRef(cube.quaternion.clone())
  const spin = useMemo(() => new T.Quaternion(), [])
  const euler = useMemo(() => new T.Euler(), [])
  useLayoutEffect(() => {
    camera.position.set(0, -4.25, 9)
    camera.lookAt(0, 0, 0)
    camera.zoom = Math.min(size.width, size.height) / 1.72
    camera.updateProjectionMatrix()
    invalidate()
  }, [size])
  useEffect(() => {
    const clear = light(scene, gl, true)
    gl.domElement.addEventListener('webglcontextlost', lost)
    return () => {
      clear()
      gl.domElement.removeEventListener('webglcontextlost', lost)
    }
  }, [])
  useEffect(() => () => dispose(cube), [cube])
  useLayoutEffect(() => {
    start.current.copy(cube.quaternion)
    invalidate()
  }, [at, face, reduce, skin])
  useFrame(() => {
    const u = !at || reduce || document.hidden ? 1 : THREEClamp((Date.now() + offset - at) / tumbleMs)
    const { spin: v, lean, lift, scale } = tumble(u)
    // Mirrored throws use the same spin on every screen without influencing the result.
    const direction = at % 2 ? -1 : 1
    const turn = v * 2 * Math.PI
    cube.quaternion
      .slerpQuaternions(start.current, target, v)
      .multiply(
        spin.setFromEuler(
          euler.set(turn + lean, direction * turn, direction * (0.46 * Math.sin(turn) + 0.4 * lean)),
        ),
      )
    cube.position.set(-direction * 0.23 * lift, 0.12 * lift, 0.7 * lift)
    cube.scale.setScalar(scale)
    // A soft contact shadow recedes during the hop. Only the tiny die canvas repaints.
    gl.domElement.style.filter = `drop-shadow(1px ${3 + 10 * lift}px ${2 + 8 * lift}px rgb(6 2 28 / ${0.54 - 1.1 * lift}))`
    if (!gl.domElement.dataset.painted) {
      gl.domElement.dataset.painted = 'yes'
      requestAnimationFrame(show)
    }
    if (u < 1) invalidate()
  })
  return <primitive object={cube} />
}
const THREEClamp = (x: number) => Math.max(0, Math.min(1, x))
function Pips({ skin, face, at, offset, reduce }: Props) {
  const id = useId()
  const [phase, setPhase] = useState(1)
  useLayoutEffect(() => {
    if (reduce || !at) {
      setPhase(1)
      return
    }
    let frame = 0
    const animate = () => {
      const u = document.hidden ? 1 : THREEClamp((Date.now() + offset - at) / tumbleMs)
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
export default function Dice(props: Props) {
  const [lost, set] = useState(false),
    [shown, show] = useState(false)
  if (props.flat || lost || !available()) return <Pips {...props} />
  return (
    <>
      {!shown && <Pips {...props} />}
      <Guard backup={shown ? <Pips {...props} /> : null}>
        <Canvas
          flat
          orthographic
          frameloop="demand"
          gl={{ antialias: true }}
          dpr={Math.max(2, Math.min(3, devicePixelRatio))}
        >
          <Tumble {...props} lost={() => set(true)} show={() => show(true)} />
        </Canvas>
      </Guard>
    </>
  )
}
