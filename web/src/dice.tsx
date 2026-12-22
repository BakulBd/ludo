import { tumbleMs } from '../../shared/timing.ts'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { tumble } from './tumble.ts'
import { Pips, type DiceProps as Props } from './pips.tsx'
import { available, Guard } from './board.tsx'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import * as T from 'three'
import { nextFrame } from './frames.ts'
import { die, faceUp, light, dispose } from './models.ts'
import { studio } from './studio.ts'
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
    const room = studio(gl)
    const clear = light(scene, room)
    gl.domElement.addEventListener('webglcontextlost', lost)
    return () => {
      clear()
      room.dispose()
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
    if (u < 1) nextFrame(invalidate)
  })
  return <primitive object={cube} />
}
const THREEClamp = (x: number) => Math.max(0, Math.min(1, x))
export default function Dice(props: Props) {
  const [lost, set] = useState(false),
    [shown, show] = useState(false)
  // The system can close this small canvas on its own. Bring it back between rolls.
  const tries = useRef(0)
  useEffect(() => {
    if (!lost || tries.current > 2) return
    const timer = window.setTimeout(() => {
      tries.current++
      show(false)
      set(false)
    }, [3000, 20000, 60000][tries.current])
    return () => clearTimeout(timer)
  }, [lost, props.at])
  if (props.flat || lost || !available()) return <Pips {...props} />
  return (
    <>
      {!shown && <Pips {...props} />}
      <Guard backup={shown ? <Pips {...props} /> : null}>
        <Canvas
          flat
          orthographic
          frameloop="demand"
          gl={{ antialias: true, toneMapping: T.NeutralToneMapping }}
          dpr={Math.max(2, Math.min(3, devicePixelRatio)) * (props.scale ?? 1)}
        >
          <Tumble {...props} lost={() => set(true)} show={() => show(true)} />
        </Canvas>
      </Guard>
    </>
  )
}
