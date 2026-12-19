import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import * as T from 'three'
import { yard, rotate } from '../../shared/game.ts'
import { tumble } from './tumble.ts'
import { flightMs, finishMs, tumbleMs } from '../../shared/timing.ts'
import { homeSlot, clamp, contact, movement, pose, flight, type Movement } from './motion.ts'
import { layout, type BoardProps } from './board.tsx'
import { table, turnRim, pawn, shade, star, stamp, die, light, dispose, numberCap } from './models.ts'
type Props = BoardProps & { lost: () => void }
const pi = Math.PI
// A short collision spark and three little stars circling the returned piece.
function Kick({
  motion: m,
  at,
  offset,
  low,
}: {
  motion: Movement
  at: number
  offset: number
  low: boolean
}) {
  const flash = useRef<T.Group>(null),
    comet = useRef<T.Group>(null),
    dizzy = useRef<T.Group>(null)
  const sparkle = useMemo(() => star(0.205, 0.032), [])
  useEffect(() => () => sparkle.dispose(), [sparkle])
  useFrame(() => {
    const age = Date.now() + offset - at - m.hit
    const hit = flash.current!,
      trail = comet.current!,
      orbit = dizzy.current!
    hit.visible = age >= 0 && age < 265
    if (hit.visible) {
      const u = age / 265
      hit.children.forEach((o, i) => {
        if (!i) {
          o.scale.setScalar(0.35 + 1.14 * Math.sqrt(u))
          ;(o as T.Mesh<T.TorusGeometry, T.MeshBasicMaterial>).material.opacity = 0.9 * (1 - u)
          return
        }
        const a = ((i - 1) * pi) / 4 + 0.35,
          r = 0.48 + 1.15 * Math.sqrt(u)
        o.position.set(Math.cos(a) * r, Math.sin(a) * r, 0.08)
        o.rotation.z = a + u * pi
        o.scale.setScalar(Math.sin((0.2 + 0.8 * u) * pi) * (i % 2 ? 1.18 : 0.65))
      })
    }
    trail.visible = age > 0 && age < flightMs + 155
    if (trail.visible)
      trail.children.forEach((o, i) => {
        const t = age - 31 * (i + 1)
        o.visible = t >= 0 && t < flightMs
        if (!o.visible) return
        const p = flight(m, 0, t)
        o.position.set(p.x - 7, 7 - p.y, 1 + p.z)
        o.scale.setScalar((1 - i * 0.16) * Math.sin((pi * t) / flightMs))
        o.rotation.z = age * 0.01 + i
      })
    orbit.visible = age >= flightMs && age < m.end - m.hit
    if (orbit.visible) {
      const u = (age - flightMs) / (m.end - m.hit - flightMs)
      orbit.children.forEach((o, i) => {
        const a = pi * 1.22 * u + (i * 2 * pi) / 3
        o.position.set(0.8 * Math.cos(a), 0.51 * Math.sin(a), 0.1 * Math.sin(2 * a))
        o.rotation.z = -a
        o.scale.setScalar(1.13 * Math.sin(pi * u) ** 0.55)
      })
    }
  })
  const [x, y] = yard(...m.victims[0], m.sprint)
  return (
    <>
      <group ref={flash} position={[m.x - 7, 7 - m.y, 1.7]}>
        <mesh>
          <torusGeometry args={[1, 0.04, 6, 42]} />
          <meshBasicMaterial color="#fff3a1" transparent depthWrite={false} />
        </mesh>
        {Array.from({ length: 8 }, (_, i) => (
          <mesh key={i} geometry={sparkle}>
            <meshBasicMaterial color={i % 2 ? '#fffce1' : '#ffb624'} />
          </mesh>
        ))}
      </group>
      <group ref={comet}>
        {Array.from({ length: low ? 2 : 5 }, (_, i) => (
          <mesh key={i} geometry={sparkle}>
            <meshBasicMaterial color={i % 2 ? '#fff2ba' : '#ffb323'} />
          </mesh>
        ))}
      </group>
      <group ref={dizzy} position={[x - 7, 7 - y, 2.17]}>
        {[0, 1, 2].map((i) => (
          <mesh key={i} geometry={sparkle}>
            <meshBasicMaterial color={i === 1 ? '#fffcee' : '#ffca26'} />
          </mesh>
        ))}
      </group>
    </>
  )
}
function TurnRim({ seat }: { seat: number }) {
  const map = useMemo(turnRim, [])
  useEffect(() => () => map.dispose(), [map])
  const [x, y] = rotate([2.5, 2.5], seat)
  return (
    <mesh position={[x - 7, 7 - y, 0.25]}>
      <planeGeometry args={[6.22, 6.22]} />
      <meshBasicMaterial map={map} transparent depthWrite={false} />
    </mesh>
  )
}
// Only the pawns, shadows, rim and effects change during play. Keep the lit
// table at exact drawing-buffer resolution on the GPU between camera changes.
// Copy already encoded pixels once, including the antialiased transparent edge.
function TableSurface({
  base,
  angle,
  occupied,
  top,
  hero,
  actors,
}: {
  base: T.Group
  angle: number
  occupied: boolean
  top?: boolean
  hero?: boolean
  actors: React.RefObject<T.Group | null>
}) {
  const { size, invalidate } = useThree()
  const cache = useRef<T.FramebufferTexture | null>(null)
  const quad = useMemo(() => {
    const plane = new T.Mesh(
      new T.PlaneGeometry(2, 2),
      new T.ShaderMaterial({
        uniforms: { surface: { value: null } },
        vertexShader: 'void main() { gl_Position = vec4(position.xy, 0., 1.); }',
        fragmentShader:
          'uniform sampler2D surface; void main() { gl_FragColor = texelFetch(surface, ivec2(gl_FragCoord.xy), 0); }',
        depthTest: false,
        depthWrite: false,
      }),
    )
    plane.renderOrder = -1000
    plane.frustumCulled = false
    return plane
  }, [])
  const dirty = useRef(true)
  useLayoutEffect(() => {
    dirty.current = true
    invalidate()
  }, [base, angle, occupied, top, size.width, size.height, hero, invalidate])
  useEffect(
    () => () => {
      cache.current?.dispose()
      quad.geometry.dispose()
      quad.material.dispose()
    },
    [quad],
  )
  useFrame(({ gl, scene, camera }) => {
    const { drawingBufferWidth: w, drawingBufferHeight: h } = gl.getContext()
    // Skip the extra texture for the still cover and very large displays.
    const enabled = !hero && w * h <= 4194304 && w > 0 && h > 0
    const old = cache.current
    if (old && (!enabled || old.image.width !== w || old.image.height !== h)) {
      old.dispose()
      cache.current = quad.material.uniforms.surface.value = null
    }
    if (enabled && (!cache.current || dirty.current)) {
      const texture = (cache.current ??= new T.FramebufferTexture(w, h))
      actors.current!.visible = quad.visible = false
      base.visible = true
      gl.render(scene, camera)
      gl.copyFramebufferToTexture(texture)
      quad.material.uniforms.surface.value = texture
      actors.current!.visible = true
      dirty.current = false
    }
    quad.visible = enabled
    base.visible = !enabled
    gl.render(scene, camera)
  }, 1)
  return (
    <>
      <group rotation-z={angle}>
        <primitive object={base} />
      </group>
      <primitive object={quad} />
    </>
  )
}
function World(props: Props & { resolution: (dpr: number) => void; painted: () => void }) {
  const { game: g, select, pick, confirm, top, hero, reduce, offset = 0 } = props
  const low = !!props.low
  const { camera, scene, gl, size, invalidate } = useThree()
  // Supersample fine edges on small displays. Keep full CSS resolution
  // on a large monitor without multiplying a 4K board by its display scale.
  useLayoutEffect(() => {
    const edge = Math.max(1, size.width, size.height)
    // A small docked Activity can afford sharper text and bevels without
    // the fill cost of supersampling a full-size desktop board.
    let query: MediaQueryList
    function resize() {
      const target = Math.max(low ? 1 : Math.max(1.45, Math.min(2, 560 / edge)), window.devicePixelRatio || 1)
      props.resolution(Math.max(1, Math.min(target, low ? 1.25 : 2.5, (low ? 1024 : 1792) / edge)))
      invalidate()
      query = matchMedia('(resolution: ' + window.devicePixelRatio + 'dppx)')
      query.addEventListener('change', resize, { once: true })
    }
    resize()
    return () => query.removeEventListener('change', resize)
  }, [size.width, size.height, low, props.resolution, invalidate])
  const { pieces, path, rot, occupied, targetSize } = useMemo(
    () => layout(props),
    [g, select, props.me, props.perspective, props.fixed, props.ready],
  )
  const sprint = !!g?.rules.sprint
  const base = useMemo(() => table(low, sprint), [low, sprint])
  useLayoutEffect(() => {
    base.setOccupied(occupied)
    invalidate()
  }, [base, occupied, invalidate])
  const cube = useMemo(() => (hero ? die() : null), [hero])
  const models = useMemo(() => [0, 1, 2, 3].map((c) => pawn(c, low)), [low])
  const copies = useMemo(() => Array.from({ length: 16 }, (_, i) => models[i >> 2].clone()), [models])
  // Swap the existing decal only while there is a decision. No extra draw calls.
  const numbers = useMemo(() => Array.from({ length: 4 }, (_, i) => numberCap(i)), [])
  useEffect(
    () => () =>
      numbers.forEach((mat) => {
        mat.map?.dispose()
        mat.dispose()
      }),
    [numbers],
  )
  const caps = useMemo(
    () =>
      copies.map((m) => {
        const mesh = m.getObjectByName('cap') as T.Mesh
        return { mesh, original: mesh.material }
      }),
    [copies],
  )
  useLayoutEffect(() => {
    for (const { c, t, numbered, size } of pieces) {
      const { mesh, original } = caps[c * 4 + t]
      mesh.material = numbered ? numbers[t] : original
      mesh.scale.setScalar(numbered ? Math.min(1.86, 1.5 / size) : 1)
    }
    // Opponents have no pick rings to mount or remove. Their moves often
    // change only the transforms written in useFrame, so demand rendering
    // needs an explicit first frame even when the scene graph is unchanged.
    invalidate()
  }, [pieces, caps, numbers, reduce, offset, invalidate])
  const badges = useMemo(() => {
    const source = stamp()
    return copies.map((pawn) => {
      const mark = source.clone()
      mark.position.z = -0.006
      mark.rotation.y = pi
      mark.visible = false
      pawn.add(mark)
      return mark
    })
  }, [copies])
  useEffect(() => () => dispose(badges[0]), [badges])
  const burst = useRef<T.Group>(null)
  const glint = useRef<T.Mesh<T.RingGeometry, T.MeshBasicMaterial>>(null)
  const shadows = useMemo(() => {
    const contact = shade(true),
      cast = shade(false)
    const pane = new T.PlaneGeometry()
    const layers = copies.map(() => ({
      foot: new T.Mesh(pane, contact.clone()),
      soft: new T.Mesh(pane, cast.clone()),
    }))
    return {
      layers,
      clear() {
        layers.forEach(({ foot, soft }) => {
          foot.material.dispose()
          soft.material.dispose()
        })
        pane.dispose()
        for (const mat of [contact, cast]) {
          mat.map?.dispose()
          mat.dispose()
        }
      },
    }
  }, [copies])
  useEffect(() => () => shadows.clear(), [shadows])
  useLayoutEffect(() => {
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
  useEffect(() => () => dispose(base.root), [base])
  useEffect(() => () => models.forEach(dispose), [models])
  useEffect(
    () => () => {
      if (cube) dispose(cube)
    },
    [cube],
  )
  // A single short lift confirms a preview tap. Stop redrawing once the
  // piece lands, including on shared phones with the top-down camera.
  const selectedAt = useRef(0)
  useLayoutEffect(() => {
    selectedAt.current = select === undefined ? 0 : performance.now()
    invalidate()
  }, [select, invalidate])
  const actors = useRef<T.Group>(null)
  const angle = hero ? -0.225 : (-rot * pi) / 2
  useLayoutEffect(() => {
    const tilt = hero ? 0.59 : top ? 0 : 0.26
    camera.position.set(0, -35 * Math.sin(tilt), 35 * Math.cos(tilt))
    camera.rotation.set(tilt, 0, 0)
    camera.zoom = Math.min(size.width, size.height) / (hero ? 20.3 : 16.2)
    camera.updateProjectionMatrix()
    invalidate()
  }, [size, hero, top])
  const last = g?.last
  const destination = last?.to === 56 ? homeSlot(last.color, last.token!, sprint) : undefined
  const motion = useMemo(() => movement(last, sprint), [last, sprint])
  const upright = useMemo(() => new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 0, 1), -angle), [angle])
  const axis = useMemo(() => new T.Vector3(), [])
  const sx = 0.78 * Math.cos(angle) - 0.625 * Math.sin(angle),
    sy = -0.78 * Math.sin(angle) - 0.625 * Math.cos(angle)
  useFrame(() => {
    if (!gl.domElement.dataset.painted && gl.domElement.width > 1 && gl.domElement.height > 1) {
      gl.domElement.dataset.painted = 'yes'
      requestAnimationFrame(props.painted)
    }
    const time = motion && last && !document.hidden ? Math.max(0, Date.now() + offset - last.at) : Infinity
    if (cube) {
      const u = !last
        ? 0
        : last.kind === 'roll' && !document.hidden
          ? clamp((Date.now() - last.at) / tumbleMs)
          : 1
      const { spin, lift, lean } = tumble(u)
      // The ivory die starts with one up and lands on the four (-Y face).
      cube.rotation.set(-0.27 + 1.5 * pi * spin, 0.45 + 2 * pi * spin + lean, 0.32 - 0.49 * spin)
      cube.position.set(7.5 - 1.9 * lift, -9.08, 1.98 + 6 * lift)
      if (last && u < 1) invalidate()
    }
    const duration = motion?.hit || 0
    const pulse =
      !reduce && selectedAt.current && select !== undefined
        ? clamp((performance.now() - selectedAt.current) / 290)
        : 1
    if ((motion && time < motion.end) || pulse < 1) invalidate()
    pieces.forEach((piece) => {
      const id = piece.c * 4 + piece.t
      const { x, y, z: hop, size, tilt, axis: roll, squash } = pose(piece, motion, time, reduce)
      const lift = piece.enabled && select === piece.t && pulse < 1 ? Math.sin(pi * pulse) : 0
      const z = hop + 0.26 * lift
      const m = copies[id],
        { foot, soft } = shadows.layers[id]
      const scale = size * (hero ? 1.16 : 1 + lift * 0.085),
        width = scale * (1 + 0.53 * squash)
      // Rotate about the centre of mass in flight, around the foot at kickoff.
      const pivot = motion && piece.c !== motion.c ? 0.58 * scale : 0
      axis.set(Math.cos(roll), Math.sin(roll), 0)
      badges[id].visible = Math.cos(tilt) < 0.28
      m.position.set(
        x - 7 - pivot * Math.sin(roll) * Math.sin(tilt),
        7 - y + pivot * Math.cos(roll) * Math.sin(tilt),
        0.27 + z + pivot * (1 - Math.cos(tilt)),
      )
      m.quaternion.setFromAxisAngle(axis, tilt).multiply(upright)
      m.scale.set(width, width, scale * (1 - squash))
      foot.position.set(x - 7, 7 - y, 0.265)
      foot.scale.setScalar(width * 1.24)
      foot.material.opacity = 0.97 * Math.exp(-5.2 * z)
      foot.visible = foot.material.opacity > 0.025
      const displacement = scale * (piece.n < 0 ? 0.2 : 0.31) + z * 0.4
      soft.position.set(x - 7 + sx * displacement, 7 - y + sy * displacement, 0.262)
      soft.rotation.z = -angle
      soft.scale.setScalar((piece.n < 0 ? 1.35 : 1.62) * scale + 0.49 * z)
      soft.material.opacity = 0.93 / (1 + 0.72 * z)
    })
    if (glint.current && motion) {
      const shine = contact(motion, time)
      glint.current.visible = !!shine
      if (shine) {
        glint.current.position.set(shine.x - 7, 7 - shine.y, 0.272)
        glint.current.scale.setScalar(shine.radius)
        glint.current.material.opacity = shine.opacity
      }
    }
    if (burst.current) {
      const u = clamp((time - duration) / finishMs)
      burst.current.visible = u > 0 && u < 1
      burst.current.children.forEach((m, i) => {
        const a = (i * pi) / 6,
          r = 0.25 + 1.32 * Math.sqrt(u)
        m.position.set(Math.cos(a) * r, Math.sin(a) * r, 0.85 + Math.sin(u * pi))
        m.scale.setScalar(0.75 * (1 - u))
      })
    }
  })
  return (
    <>
      <TableSurface
        base={base.root}
        angle={angle}
        occupied={occupied}
        top={top}
        hero={hero && (!last || props.ready)}
        actors={actors}
      />
      <group ref={actors}>
        <group rotation-z={angle}>
          {!hero && g && g.phase !== 'finished' && <TurnRim seat={props.active ?? g.turn} />}
          {!reduce && motion && !props.ready && (
            <mesh ref={glint} renderOrder={1}>
              <ringGeometry args={[0.86, 1, 40]} />
              <meshBasicMaterial color="#fff2b5" transparent depthWrite={false} />
            </mesh>
          )}
          {!reduce && last && motion?.victims.length && !props.ready ? (
            <Kick motion={motion} at={last.at} offset={offset} low={low} />
          ) : null}
          {pieces.map(({ c, t, enabled, x, y, size }) => (
            <group key={c * 4 + t}>
              <primitive object={shadows.layers[c * 4 + t].soft} />
              <primitive object={shadows.layers[c * 4 + t].foot} />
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
                    <meshBasicMaterial color={select === t ? '#ffaf17' : '#fff185'} />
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
                <meshBasicMaterial
                  color="#ffcd30"
                  depthTest={false}
                  depthWrite={false}
                  transparent
                  opacity={i === path.length - 1 ? 0 : 0.91}
                />
              </mesh>
              <mesh position-z={0.01}>
                <torusGeometry args={[i === path.length - 1 ? targetSize - 0.03 : 0.15, 0.036, 8, 32]} />
                <meshBasicMaterial
                  color={i === path.length - 1 ? '#ffbc19' : '#5f3816'}
                  transparent
                  depthTest={false}
                />
              </mesh>
            </group>
          ))}
          {destination && !props.ready && !reduce && (
            <group ref={burst} position={[destination[0] - 7, 7 - destination[1], 0]}>
              {Array.from({ length: 12 }, (_, i) => (
                <mesh key={i}>
                  <octahedronGeometry args={[0.2]} />
                  <meshBasicMaterial color="#ffdf60" />
                </mesh>
              ))}
            </group>
          )}
        </group>
        {cube && <primitive object={cube} scale={2.27} />}
      </group>
    </>
  )
}
export default function Scene({ placeholder, ...props }: Props & { placeholder: React.ReactNode }) {
  const low = props.low || navigator.hardwareConcurrency <= 4
  const [dpr, resolution] = useState(1)
  const [shown, show] = useState(false)
  // The JS chunk can resolve well before the GPU has compiled its shaders.
  // Keep a playable board mounted until a real frame is ready to replace it.
  return (
    <>
      {!shown && placeholder}
      <Canvas
        style={{ visibility: shown ? 'visible' : 'hidden' }}
        flat
        orthographic
        frameloop="demand"
        dpr={dpr}
        gl={{ antialias: !low, alpha: true, powerPreference: 'low-power' }}
      >
        <World
          {...props}
          low={low}
          resolution={resolution}
          painted={() => {
            show(true)
            props.onPaint?.()
          }}
        />
      </Canvas>
    </>
  )
}
