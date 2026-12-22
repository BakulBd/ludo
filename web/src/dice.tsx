import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Pips, type DiceProps as Props } from './pips.tsx'
import { DieMotion, view } from './die-motion.ts'
import { restYaw } from './throws.ts'
import { available, Guard } from './board.tsx'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import * as T from 'three'
import { nextFrame } from './frames.ts'
import { die, dieShadow, light, dispose } from './models.ts'
import { studio } from './studio.ts'

const { away, room, above } = view
function Tumble({
  skin,
  face,
  at,
  offset,
  reduce,
  shake = 0,
  lost,
  show,
}: Props & { lost: () => void; show: () => void }) {
  const cube = useMemo(() => die(skin), [skin]),
    shadow = useMemo(() => dieShadow(), []),
    motion = useMemo(() => new DieMotion(), [])
  const { gl, camera, size, scene, invalidate } = useThree()
  useLayoutEffect(() => {
    if (!(camera instanceof T.PerspectiveCamera)) return
    // Seen from a little in front. The die at rest fills the same part of the tray as before.
    camera.position.set(0, -0.427 * away, 0.904 * away + 0.5)
    camera.lookAt(0, 0, 0.5)
    camera.fov = (2 * Math.atan((1.72 * room) / 2 / away) * 180) / Math.PI
    camera.aspect = size.width / size.height
    camera.setViewOffset(size.width, size.height, 0, (-above / room) * size.height, size.width, size.height)
    camera.updateProjectionMatrix()
    invalidate()
  }, [size])
  useEffect(() => {
    const lamps = studio(gl)
    const clear = light(scene, lamps)
    gl.domElement.addEventListener('webglcontextlost', lost)
    return () => {
      clear()
      lamps.dispose()
      gl.domElement.removeEventListener('webglcontextlost', lost)
    }
  }, [])
  useEffect(() => () => dispose(cube), [cube])
  useEffect(() => () => dispose(shadow.root), [shadow])
  useLayoutEffect(() => invalidate(), [at, face, reduce, skin, shake])
  useFrame(() => {
    const here = Date.now(),
      calm = reduce || document.hidden
    const { x, y, z, q, lift, moving } = motion.frame(
      { at: calm ? 0 : at, face, shake: calm ? 0 : shake },
      here + offset,
      here,
    )
    cube.position.set(x, y, z)
    cube.quaternion.fromArray(q)
    shadow.set(x, y, lift, restYaw)
    if (!gl.domElement.dataset.painted) {
      gl.domElement.dataset.painted = 'yes'
      requestAnimationFrame(show)
    }
    if (moving) nextFrame(invalidate)
  })
  return (
    <>
      <primitive object={shadow.root} />
      <primitive object={cube} />
    </>
  )
}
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
          frameloop="demand"
          resize={{ offsetSize: true, scroll: false }}
          gl={{ antialias: true, toneMapping: T.NeutralToneMapping }}
          dpr={Math.max(2, Math.min(3, devicePixelRatio)) * (props.scale ?? 1)}
        >
          <Tumble {...props} lost={() => set(true)} show={() => show(true)} />
        </Canvas>
      </Guard>
    </>
  )
}
