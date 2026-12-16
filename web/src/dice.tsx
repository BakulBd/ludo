import { tumbleMs } from '../../shared/timing.ts'
import { useEffect, useLayoutEffect, useMemo, useRef, useState, useId } from 'react'
import { skins } from './skins.ts'
import { available } from './board.tsx'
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
    camera.position.set(0, -3, 9)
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
    const u = reduce || document.hidden ? 1 : THREEClamp((Date.now() + offset - at) / tumbleMs)
    const v = 1 - (1 - u) ** 1.52
    cube.quaternion
      .slerpQuaternions(start.current, target, v)
      .multiply(spin.setFromEuler(euler.set(v * 2 * Math.PI, v * 2 * Math.PI, 0)))
    cube.position.y = Math.abs(Math.sin(u * 2 * Math.PI)) * 0.15 * (1 - u)
    cube.scale.setScalar(1 - 0.16 * Math.sin(u * Math.PI))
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
  const spin = 1 - (1 - phase) ** 1.6
  const side = phase < 0.86 ? [1, 5, 3, 2, 4, 6, 2, 3][Math.floor(spin * 8)] : face

  const marks = [[4], [0, 8], [0, 4, 8], [0, 2, 6, 8], [0, 2, 4, 6, 8], [0, 2, 3, 5, 6, 8]][side - 1]
  return (
    <svg
      viewBox="0 0 60 60"
      style={{
        width: '68%',
        height: '68%',
        transform:
          'rotate(' + (8 + 360 * spin) + 'deg) scale(' + (1 - 0.15 * Math.sin(phase * Math.PI)) + ')',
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
          fill={skins[skin][3]}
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
      <Canvas orthographic frameloop="demand" gl={{ antialias: true }} dpr={2}>
        <Tumble {...props} lost={() => set(true)} show={() => show(true)} />
      </Canvas>
    </>
  )
}
