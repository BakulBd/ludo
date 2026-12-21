import { boardTilt, boardSpan } from './home-labels.tsx'
import { boardDensity } from './quality.ts'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import * as T from 'three'
import { yard, rotate } from '../../shared/game.ts'
import { tumble } from './tumble.ts'
import { flightMs, finishMs, tumbleMs } from '../../shared/timing.ts'
import { homeSlot, clamp, contact, movement, pose, flight, type Movement, type Piece } from './motion.ts'
import { layout, type BoardProps } from './board.tsx'
import { table, turnRim, pawns, sparkle, die, light, dispose } from './models.ts'
type Props = BoardProps & { lost: () => void }
const pi = Math.PI
// One pool for the contact flash, the airborne trail, the orbit above a
// returned pawn and the fan above a finish. At most eight plus five stars.
function Sparks({
  motion: m,
  at,
  offset,
  low,
  prior,
}: {
  motion: Movement
  at: number
  offset: number
  low: boolean
  prior?: Piece['prior']
}) {
  const ring = useRef<T.Mesh<T.TorusGeometry, T.MeshBasicMaterial>>(null)
  const stars = useMemo(() => {
    const mesh = new T.InstancedMesh(sparkle(), new T.MeshBasicMaterial({ vertexColors: true }), 13)
    mesh.frustumCulled = false
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
    const matrix = new T.Matrix4(),
      scale = new T.Vector3()
    const tones = [new T.Color('#ffbf27'), new T.Color('#fff9cc')]
    function add(x: number, y: number, z: number, angle: number, r: number, light: number) {
      matrix.makeRotationZ(angle).scale(scale.setScalar(r)).setPosition(x, y, z)
      mesh.setMatrixAt(mesh.count, matrix)
      mesh.setColorAt(mesh.count++, tones[light % 2])
    }
    return { mesh, add }
  }, [])
  useEffect(() => () => dispose(stars.mesh), [stars])
  const anchor = useMemo(
    () => (m.to === 56 ? homeSlot(m.c, m.t, m.sprint) : yard(...m.victims[0], m.sprint)),
    [m],
  )
  useFrame(() => {
    const age = document.hidden ? Infinity : Date.now() + offset - at - m.hit
    const { mesh, add } = stars
    mesh.count = 0
    if (ring.current) ring.current.visible = false
    if (age >= 0 && age < m.end - m.hit) {
      const x = anchor[0] - 7,
        y = 7 - anchor[1]
      if (m.to === 56) {
        const u = clamp(age / finishMs)
        const count = low ? 6 : 12
        for (let i = 0; i < count; i++) {
          const a = (i * 2 * pi) / count + 0.32 * u,
            r = 0.25 + 1.32 * Math.sqrt(u)
          add(
            x + Math.cos(a) * r,
            y + Math.sin(a) * r,
            0.85 + Math.sin(u * pi),
            a + u * pi,
            0.82 * (1 - u),
            i,
          )
        }
      } else {
        if (age < 265 && ring.current) {
          const u = age / 265
          ring.current.visible = true
          ring.current.scale.setScalar(0.35 + 1.14 * Math.sqrt(u))
          ring.current.material.opacity = 0.9 * (1 - u)
          for (let i = 0; i < 8; i++) {
            const a = (i * pi) / 4 + 0.35,
              r = 0.48 + 1.15 * Math.sqrt(u)
            add(
              m.x - 7 + Math.cos(a) * r,
              7 - m.y + Math.sin(a) * r,
              1.78,
              a + u * pi,
              Math.sin((0.2 + 0.8 * u) * pi) * (i % 2 ? 1.18 : 0.65),
              i,
            )
          }
        }
        for (let i = 0; i < (low ? 2 : 5); i++) {
          const t = age - 31 * (i + 1)
          if (t < 0 || t >= flightMs) continue
          const p = flight(m, 0, t, prior)
          add(p.x - 7, 7 - p.y, 1 + p.z, age * 0.01 + i, (1 - i * 0.16) * Math.sin((pi * t) / flightMs), i)
        }
        if (age >= flightMs) {
          const u = (age - flightMs) / (m.end - m.hit - flightMs)
          for (let i = 0; i < 3; i++) {
            const a = pi * 1.22 * u + (i * 2 * pi) / 3
            add(
              x + 0.8 * Math.cos(a),
              y + 0.51 * Math.sin(a),
              2.17 + 0.1 * Math.sin(2 * a),
              -a,
              1.13 * Math.sin(pi * u) ** 0.55,
              i,
            )
          }
        }
      }
    }
    mesh.visible = mesh.count > 0
    if (mesh.visible) {
      mesh.instanceMatrix.needsUpdate = true
      mesh.instanceColor!.needsUpdate = true
    }
  })
  return (
    <>
      {m.victims.length > 0 && (
        <mesh ref={ring} position={[m.x - 7, 7 - m.y, 1.7]}>
          <torusGeometry args={[1, 0.04, 6, 42]} />
          <meshBasicMaterial color="#fff3a1" transparent depthWrite={false} />
        </mesh>
      )}
      <primitive object={stars.mesh} />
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
      props.resolution(boardDensity(edge, window.devicePixelRatio, low, props.heat))
      invalidate()
      query = matchMedia('(resolution: ' + window.devicePixelRatio + 'dppx)')
      query.addEventListener('change', resize, { once: true })
    }
    resize()
    return () => query.removeEventListener('change', resize)
  }, [size.width, size.height, low, props.heat, props.resolution, invalidate])
  const { pieces, path, rot, occupied, targetSize } = useMemo(
    () => layout(props),
    [g, select, props.me, props.perspective, props.fixed, props.ready, !!pick],
  )
  const sprint = !!g?.rules.sprint
  const base = useMemo(() => table(low, sprint), [low, sprint])
  useLayoutEffect(() => {
    base.setOccupied(occupied)
    invalidate()
  }, [base, occupied, invalidate])
  const cube = useMemo(() => (hero ? die() : null), [hero])
  const tokens = useMemo(() => pawns(low), [low])
  const transform = useMemo(() => new T.Object3D(), [])
  useEffect(() => () => dispose(tokens.root), [tokens])
  // Opponents have no pick rings to mount or remove. Their moves often
  // change only instance transforms, so explicitly request the first frame.
  useLayoutEffect(() => invalidate(), [pieces, tokens, reduce, offset, invalidate])
  const glint = useRef<T.Mesh<T.RingGeometry, T.MeshBasicMaterial>>(null)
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
    const tilt = hero ? 0.59 : top ? 0 : boardTilt
    camera.position.set(0, -35 * Math.sin(tilt), 35 * Math.cos(tilt))
    camera.rotation.set(tilt, 0, 0)
    camera.zoom = Math.min(size.width, size.height) / (hero ? 20.3 : boardSpan)
    camera.updateProjectionMatrix()
    invalidate()
  }, [size, hero, top])
  const last = g?.last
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
    const pulse =
      !reduce && selectedAt.current && select !== undefined
        ? clamp((performance.now() - selectedAt.current) / 290)
        : 1
    if ((motion && time < motion.end) || pulse < 1) invalidate()
    tokens.begin()
    for (const piece of pieces) {
      const { x, y, z: hop, size, tilt, axis: roll, squash } = pose(piece, motion, time, reduce)
      const lift = piece.enabled && select === piece.t && pulse < 1 ? Math.sin(pi * pulse) : 0
      const z = hop + 0.26 * lift
      const m = transform
      const scale = size * (hero ? 1.16 : 1 + lift * 0.085),
        width = scale * (1 + 0.53 * squash)
      // Rotate about the centre of mass in flight, around the foot at kickoff.
      const pivot = motion && piece.c !== motion.c ? 0.58 * scale : 0
      axis.set(Math.cos(roll), Math.sin(roll), 0)
      m.position.set(
        x - 7 - pivot * Math.sin(roll) * Math.sin(tilt),
        7 - y + pivot * Math.cos(roll) * Math.sin(tilt),
        0.27 + z + pivot * (1 - Math.cos(tilt)),
      )
      m.quaternion.setFromAxisAngle(axis, tilt).multiply(upright)
      m.scale.set(width, width, scale * (1 - squash))
      m.updateMatrix()
      tokens.draw(m.matrix, piece.c, piece.t, piece.numbered, piece.size, Math.cos(tilt) < 0.28)
      tokens.contact.draw(x - 7, 7 - y, width * 1.24, 0.97 * Math.exp(-5.2 * z), 0)
      const displacement = scale * (piece.n < 0 ? 0.2 : 0.31) + z * 0.4
      tokens.cast.draw(
        x - 7 + sx * displacement,
        7 - y + sy * displacement,
        (piece.n < 0 ? 1.35 : 1.62) * scale + 0.49 * z,
        0.93 / (1 + 0.72 * z),
        -angle,
      )
    }
    tokens.finish()
    if (glint.current && motion) {
      const shine = contact(motion, time)
      glint.current.visible = !!shine
      if (shine) {
        glint.current.position.set(shine.x - 7, 7 - shine.y, 0.272)
        glint.current.scale.setScalar(shine.radius)
        glint.current.material.opacity = shine.opacity
      }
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
          {!reduce && last && motion && (motion.victims.length || motion.to === 56) && !props.ready ? (
            <Sparks
              motion={motion}
              at={last.at}
              offset={offset}
              low={low}
              prior={
                pieces.find((p) => p.c === motion.victims[0]?.[0] && p.t === motion.victims[0]?.[1])?.prior
              }
            />
          ) : null}
          <primitive
            object={tokens.root}
            onClick={
              pieces.some((piece) => piece.enabled)
                ? (e: { instanceId?: number; stopPropagation: () => void }) => {
                    const piece = e.instanceId === undefined ? undefined : pieces[e.instanceId]
                    if (!piece?.enabled) return
                    e.stopPropagation()
                    pick?.(piece.t)
                  }
                : undefined
            }
          />
          {pieces.map(
            ({ c, t, enabled, x, y, size }) =>
              enabled && (
                <group
                  key={c * 4 + t}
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
              ),
          )}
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
        </group>
        {cube && <primitive object={cube} scale={2.27} />}
      </group>
    </>
  )
}
export default function Scene({ placeholder, ...props }: Props & { placeholder: React.ReactNode }) {
  // Embedded clients may report very few CPU cores on a capable GPU.
  // Keep the antialiasing context stable when thermal throttling ends.
  const low = props.low || props.heat === 3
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
        gl={{ antialias: true, alpha: true, powerPreference: 'default' }}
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
