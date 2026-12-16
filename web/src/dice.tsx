import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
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
  useLayoutEffect(() => {
    camera.position.set(0, -3, 9)
    camera.lookAt(0, 0, 0)
    camera.zoom = size.width / 1.65
    camera.updateProjectionMatrix()
    invalidate()
  }, [size])
  useEffect(() => {
    light(scene, gl, true)
    gl.domElement.addEventListener('webglcontextlost', lost)
    return () => {
      gl.domElement.removeEventListener('webglcontextlost', lost)
    }
  }, [])
  useEffect(() => () => dispose(cube), [cube])
  useLayoutEffect(() => {
    start.current.copy(cube.quaternion)
    invalidate()
  }, [at, face, reduce, skin])
  useFrame(() => {
    const u = reduce || document.hidden ? 1 : THREEClamp((Date.now() + offset - at) / 705)
    const v = 1 - (1 - u) ** 1.55
    cube.quaternion
      .slerpQuaternions(start.current, target, v)
      .multiply(new T.Quaternion().setFromEuler(new T.Euler(v * 2 * Math.PI, v * 4 * Math.PI, 0)))
    cube.position.y = Math.abs(Math.sin(u * 2 * Math.PI)) * 0.22 * (1 - u) - 0.04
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
function Pips({ skin, face }: Props) {
  const marks = [[4], [0, 8], [0, 4, 8], [0, 2, 6, 8], [0, 2, 4, 6, 8], [0, 2, 3, 5, 6, 8]][face - 1]
  return (
    <svg viewBox="0 0 60 60" style={{ width: '75%', transform: 'rotate(8deg)' }}>
      <rect width="60" height="60" rx="10" fill={skins[skin][2]} />
      {marks.map((j) => (
        <circle key={j} cx={14 + 16 * (j % 3)} cy={14 + 16 * Math.floor(j / 3)} r="5" fill={skins[skin][3]} />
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
      <Canvas orthographic frameloop="demand" gl={{ antialias: true }} dpr={[1, 2]}>
        <Tumble {...props} lost={() => set(true)} show={() => show(true)} />
      </Canvas>
    </>
  )
}
