import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import * as T from 'three'
import { point } from '../../shared/game.ts'
import { layout, type BoardProps } from './board.tsx'
import { table, pawn, shade, die, light, dispose } from './models.ts'
type Props = BoardProps & { lost: () => void }
const pi = Math.PI
const clamp = (n: number) => Math.max(0, Math.min(1, n))
function World(props: Props) {
  const { game: g, select, pick, confirm, top, hero, reduce, offset = 0 } = props
  const low = !!props.low
  const { camera, scene, gl, size, invalidate } = useThree()
  const { pieces, path, rot } = useMemo(() => layout(props), [g, select, props.me])
  const base = useMemo(() => table(low), [low])
  const cube = useMemo(() => (hero ? die() : null), [hero])
  const models = useMemo(() => [0, 1, 2, 3].map((c) => pawn(c, low)), [low])
  const copies = useMemo(() => Array.from({ length: 16 }, (_, i) => models[i >> 2].clone()), [models])
  const shadows = useRef<(T.Mesh | null)[]>([]),
    burst = useRef<T.Group>(null)
  const shadow = useMemo(() => shade(), [])
  useEffect(() => {
    const lost = (e: Event) => {
      e.preventDefault()
      props.lost()
    }
    gl.domElement.addEventListener('webglcontextlost', lost)
    const clear = light(scene, gl, low)
    invalidate()
    return () => {
      gl.domElement.removeEventListener('webglcontextlost', lost)
      clear?.()
    }
  }, [low])
  useEffect(
    () => () => {
      dispose(base)
      models.forEach(dispose)
    },
    [base, models],
  )
  useEffect(
    () => () => {
      if (cube) dispose(cube)
      shadow.map?.dispose()
      shadow.dispose()
    },
    [cube],
  )
  const angle = hero ? -0.225 : (-rot * pi) / 2
  useLayoutEffect(() => {
    const tilt = hero ? 0.59 : top ? 0 : 0.26
    camera.position.set(0, -35 * Math.sin(tilt), 35 * Math.cos(tilt))
    camera.rotation.set(tilt, 0, 0)
    camera.zoom = Math.min(size.width, size.height) / (hero ? 20.3 : 16.4)
    camera.updateProjectionMatrix()
    invalidate()
  }, [size, hero, top])
  const last = g?.last
  useFrame(() => {
    const anim = !reduce && last?.kind === 'move' && !document.hidden
    const time = anim ? Math.max(0, Date.now() + offset - last.at) : Infinity
    const duration = last?.from === -1 ? 320 : 110 * (last?.die || 1)
    if (time < duration + 400) invalidate()
    pieces.forEach(({ x, y, c, t, size }, j) => {
      const m = copies[c * 4 + t],
        s = shadows.current[j]
      let jump = 0
      if (anim && time < duration + 360) {
        if (last.color === c && last.token === t && time < duration) {
          const steps = last.to! - last.from!,
            u = (time / duration) * steps,
            step = Math.floor(u),
            v = u - step
          const a = point(c, last.from! + step, t),
            b = point(c, last.from! + step + 1, t)
          x = a[0] + (b[0] - a[0]) * v
          y = a[1] + (b[1] - a[1]) * v
          jump = Math.sin(v * pi) * (last.from === -1 ? 1.65 : 0.58)
        } else if (last.victims?.some(([d, i]) => d === c && t === i)) {
          const u = clamp((time - duration) / 360),
            p = point(last.color, last.to!)
          x = p[0] + (x - p[0]) * u
          y = p[1] + (y - p[1]) * u
          jump = Math.sin(u * pi) * 2
        }
      }
      const scale = size * (hero ? 1.16 : 1)
      m.position.set(x - 7, 7 - y, 0.27 + jump)
      m.scale.setScalar(scale)
      m.rotation.z = -angle
      if (s) {
        s.position.set(x - 7 + 0.115 * scale, 7 - y - 0.135 * scale, 0.261)
        s.scale.setScalar((1.42 + jump * 0.36) * scale)
      }
    })
    if (burst.current) {
      const u = clamp((time - duration) / 390)
      burst.current.visible = u > 0 && u < 1
      burst.current.children.forEach((m, i) => {
        const a = (i * pi) / 6,
          r = 2.1 * u
        m.position.set(Math.cos(a) * r, Math.sin(a) * r, 0.85 + Math.sin(u * pi))
        m.scale.setScalar(1 - u)
      })
    }
  })
  return (
    <>
      <group rotation-z={angle}>
        <primitive object={base} />
        {pieces.map(({ c, t, enabled, x, y, size }, i) => (
          <group key={c * 4 + t}>
            <mesh
              ref={(n) => {
                shadows.current[i] = n
              }}
              material={shadow}
            >
              <planeGeometry />
            </mesh>
            <primitive
              object={copies[c * 4 + t]}
              onClick={
                enabled
                  ? (e: { stopPropagation: () => void }) => {
                      e.stopPropagation()
                      pick?.(t)
                    }
                  : undefined
              }
            />
            {enabled && (
              <group
                position={[x - 7, 7 - y, 0.293]}
                onClick={(e) => {
                  e.stopPropagation()
                  pick?.(t)
                }}
              >
                <mesh>
                  <torusGeometry args={[size * 0.48, select === t ? 0.096 : 0.064, 8, 40]} />
                  <meshBasicMaterial color={select === t ? '#ffaf17' : '#ffff9d'} />
                </mesh>
                <mesh>
                  <cylinderGeometry args={[0.53, 0.53, 1, 12]} rotation-x={pi / 2} />
                  <meshBasicMaterial transparent opacity={0} depthWrite={false} />
                </mesh>
              </group>
            )}
          </group>
        ))}
        {path.map(([x, y], i) => (
          <group
            position={[x - 7, 7 - y, 0.72]}
            key={i}
            onClick={
              i === path.length - 1
                ? (e) => {
                    e.stopPropagation()
                    confirm?.()
                  }
                : undefined
            }
          >
            <mesh>
              <circleGeometry args={[i === path.length - 1 ? 0.48 : 0.165, 32]} />
              <meshBasicMaterial color="#ffcd30" depthTest={false} transparent opacity={0.91} />
            </mesh>
            <mesh position-z={0.01}>
              <torusGeometry args={[i === path.length - 1 ? 0.44 : 0.15, 0.036, 8, 32]} />
              <meshBasicMaterial color="#5f3816" transparent depthTest={false} />
            </mesh>
          </group>
        ))}
        {last?.to === 56 && (
          <group ref={burst}>
            {Array.from({ length: 12 }, (_, i) => (
              <mesh key={i}>
                <octahedronGeometry args={[0.2]} />
                <meshBasicMaterial color="#ffdf60" />
              </mesh>
            ))}
          </group>
        )}
      </group>
      {cube && (
        <primitive object={cube} position={[7.5, -9.08, 1.98]} rotation={[-0.27, 0.45, 0.32]} scale={2.27} />
      )}
    </>
  )
}
export default function Scene(props: Props) {
  const low = props.low || navigator.hardwareConcurrency <= 4
  return (
    <Canvas
      orthographic
      frameloop="demand"
      dpr={[1, low ? 1.15 : 2]}
      gl={{ antialias: !low, alpha: true, powerPreference: 'low-power' }}
    >
      <World {...props} low={low} />
    </Canvas>
  )
}
