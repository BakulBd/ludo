import { boardTilt, boardSpan } from './layout.ts'
import { boardDensity } from './quality.ts'
import { nextFrame, testing } from './frames.ts'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import * as T from 'three'
import { yard, rotate } from '../../shared/game.ts'
import { tumble } from './tumble.ts'
import { flightMs, finishMs, tumbleMs } from '../../shared/timing.ts'
import { homeSlot, clamp, contact, movement, pose, flight, type Movement, type Piece } from './motion.ts'
import { layout, type BoardProps } from './board.tsx'
import { table, turnRim, flash, lamp, pawns, sparkle, die, light, dispose } from './models.ts'
import { software, studio, TableBake } from './studio.ts'
import { bench } from './bench.ts'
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
    const mesh = new T.InstancedMesh(
      sparkle(),
      new T.MeshBasicMaterial({ vertexColors: true, toneMapped: false }),
      13,
    )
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
  const glow = useRef<T.Mesh<T.PlaneGeometry, T.MeshBasicMaterial>>(null)
  const halo = useMemo(flash, [])
  useEffect(() => () => halo.dispose(), [halo])
  const anchor = useMemo(
    () => (m.to === 56 ? homeSlot(m.c, m.t, m.sprint) : yard(...m.victims[0], m.sprint)),
    [m],
  )
  useFrame(() => {
    const age = document.hidden ? Infinity : Date.now() + offset - at - m.hit
    const { mesh, add } = stars
    mesh.count = 0
    if (ring.current) ring.current.visible = false
    if (glow.current) {
      // Fast up, slow down, as a real spark lights a table.
      const u = clamp(age / (m.to === 56 ? 900 : 420))
      glow.current.visible = age >= 0 && u < 1
      glow.current.material.opacity = Math.min(1, u * 12) * (1 - u) ** 2
      glow.current.scale.setScalar((m.to === 56 ? 6 : 4.4) * (0.7 + 0.5 * Math.sqrt(u)))
    }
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
          <meshBasicMaterial toneMapped={false} color="#fff3a1" transparent depthWrite={false} />
        </mesh>
      )}
      <mesh ref={glow} position={m.to === 56 ? [0, 0, 0.6] : [m.x - 7, 7 - m.y, 0.3]} visible={false}>
        <planeGeometry />
        <meshBasicMaterial
          toneMapped={false}
          map={halo}
          color={m.to === 56 ? lamp[m.c] : '#ffd98a'}
          blending={T.AdditiveBlending}
          transparent
          depthWrite={false}
        />
      </mesh>
      <primitive object={stars.mesh} />
    </>
  )
}
function TurnRim({ seat }: { seat: number }) {
  const map = useMemo(() => turnRim(seat), [seat])
  useEffect(() => () => map.dispose(), [map])
  const [x, y] = rotate([2.5, 2.5], seat)
  return (
    <mesh name="rim" position={[x - 7, 7 - y, 0.25]}>
      <planeGeometry args={[8.35, 8.35]} />
      <meshBasicMaterial toneMapped={false} map={map} transparent depthWrite={false} />
    </mesh>
  )
}
// Only the pawns, shadows, rim and effects change during play. The table is a
// finished picture at exact drawing-buffer resolution. It improves over the first
// second, stops, and is redone only when the view changes.
function TableSurface({
  base,
  room,
  angle,
  occupied,
  passes,
  busy,
  actors,
  painted,
}: {
  base: T.Group
  room: T.WebGLRenderTarget
  angle: number
  occupied: boolean
  passes: number
  // True while a piece moves. The light then waits, unless the center must change.
  busy: () => boolean
  actors: React.RefObject<T.Group | null>
  painted: () => void
}) {
  const { gl, camera, invalidate } = useThree()
  const bake = useMemo(() => new TableBake(gl, room), [gl, room])
  useEffect(() => () => bake.dispose(), [bake])
  const turntable = useMemo(() => new T.Group(), [])
  const quad = useMemo(() => {
    const plane = new T.Mesh(
      new T.PlaneGeometry(2, 2),
      new T.ShaderMaterial({
        uniforms: { surface: bake.output, area: { value: new T.Vector2(1, 1) } },
        vertexShader: 'void main() { gl_Position = vec4(position.xy, 0., 1.); }',
        fragmentShader:
          // One pixel of the picture for each pixel of the canvas, or stretched until the next one is ready.
          'uniform sampler2D surface; uniform vec2 area; void main() { gl_FragColor = texture2D(surface, gl_FragCoord.xy / area); }',
        depthTest: false,
        depthWrite: false,
      }),
    )
    plane.name = 'table'
    plane.renderOrder = -1000
    plane.frustumCulled = false
    return plane
  }, [bake])
  useEffect(
    () => () => {
      quad.geometry.dispose()
      quad.material.dispose()
    },
    [quad],
  )
  const stale = useRef<'view' | 'center' | ''>('view')
  const seen = useRef({ base, occupied, angle, view: '' })
  const quality = useRef(passes)
  quality.current = passes
  const compiled = useRef<'no' | 'waiting' | 'yes'>('no')
  const began = useRef(0)
  const moved = useRef(0)
  useLayoutEffect(() => {
    turntable.clear()
    turntable.add(base)
    turntable.rotation.z = angle
    // Opening the finish bays keeps the old picture until the new one is good.
    const center = seen.current.base === base && seen.current.angle === angle
    if (stale.current !== 'view') stale.current = center ? 'center' : 'view'
    Object.assign(seen.current, { base, occupied, angle })
    delete gl.domElement.dataset.baked
    invalidate()
  }, [base, turntable, angle, occupied, gl, invalidate])
  useFrame(({ scene }) => {
    const { drawingBufferWidth: w, drawingBufferHeight: h } = gl.getContext()
    if (w < 2 || h < 2) return
    const view = [w, h, camera.zoom, camera.rotation.x].join()
    if (view !== seen.current.view) {
      seen.current.view = view
      stale.current = 'view'
      moved.current = performance.now()
      quad.material.uniforms.area.value.set(w, h)
    }
    // A resize changes the size and the density one after the other. Without a graphics
    // chip every picture takes seconds, so make only the last one.
    if (stale.current === 'view' && bake.plain && bake.output.value) {
      const still = performance.now() - moved.current
      if (still < 150) {
        setTimeout(() => invalidate(), 160 - still)
        actors.current!.visible = true
        gl.render(scene, camera)
        return
      }
    }
    if (stale.current) {
      delete gl.domElement.dataset.baked
      bake.begin(turntable, camera as T.OrthographicCamera, w, h, quality.current)
      if (compiled.current === 'no') {
        compiled.current = 'waiting'
        const go = () => {
          compiled.current = 'yes'
          invalidate()
        }
        void bake.compile(gl).then(go, go)
      }
      if (compiled.current === 'waiting') return
      const now = stale.current === 'view'
      stale.current = ''
      bake.urgent = !now
      began.current = performance.now()
      if (now) {
        bake.step(gl, 2)
        bake.show(gl)
      }
    } else if (!bake.finished && compiled.current === 'yes' && (!busy() || bake.urgent)) {
      bake.step(gl, 1)
      if (bake.finished || bake.done === 14 || bake.done === 5 || (!bake.urgent && bake.done % 9 === 0))
        bake.show(gl)
    }
    if (!bake.output.value) return
    actors.current!.visible = true
    gl.render(scene, camera)
    painted()
    if (bake.finished)
      gl.domElement.dataset.baked ??= `${bake.done} passes in ${Math.round(performance.now() - began.current)} ms`
    // Not part of the match animation, so it must not count as a slow frame.
    else if (bake.rest) setTimeout(() => invalidate(), bake.rest)
    else requestAnimationFrame(() => invalidate())
  }, 1)
  return <primitive object={quad} />
}
function World(props: Props & { resolution: (dpr: number) => void; painted: () => void }) {
  const { game: g, select, pick, confirm, top, hero, reduce, offset = 0 } = props
  const low = !!props.low
  const { camera, scene, gl, size, invalidate } = useThree()
  const room = useMemo(() => studio(gl), [gl])
  useEffect(() => () => room.dispose(), [room])
  // Supersample fine edges on small displays. Keep full CSS resolution
  // on a large monitor without multiplying a 4K board by its display scale.
  useLayoutEffect(() => {
    const edge = Math.max(1, size.width, size.height)
    // A small docked Activity can afford sharper text and bevels without
    // the fill cost of supersampling a full-size desktop board.
    let query: MediaQueryList
    function resize() {
      // The staff pages are enlarged on big monitors. The frame's own size leaves that out.
      const zoom = gl.domElement.currentCSSZoom || 1
      const density = zoom * boardDensity(edge * zoom, window.devicePixelRatio, low, props.scale)
      props.resolution(software(gl) ? Math.min(density, Math.max(0.7, 1000 / edge)) : density)
      invalidate()
      query = matchMedia('(resolution: ' + window.devicePixelRatio + 'dppx)')
      query.addEventListener('change', resize, { once: true })
    }
    resize()
    return () => query.removeEventListener('change', resize)
  }, [size.width, size.height, low, props.scale, props.resolution, invalidate])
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
    const clear = light(scene, room)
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
  // Only the opt-in test page (?diagnostics) can start a measurement.
  useEffect(() => {
    if (hero || !testing) return
    const host = window as Window & { orbitBench?: () => ReturnType<typeof bench> }
    host.orbitBench = () =>
      bench(gl, scene, camera, {
        table: [scene.getObjectByName('table')],
        pieces: tokens.solid,
        shadows: [tokens.cast.layer, tokens.contact.layer],
        light: [scene.getObjectByName('rim')],
      })
    return () => void delete host.orbitBench
  }, [gl, scene, camera, tokens, hero])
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
      if (last && u < 1) nextFrame(invalidate)
    }
    const pulse =
      !reduce && selectedAt.current && select !== undefined
        ? clamp((performance.now() - selectedAt.current) / 290)
        : 1
    if ((motion && time < motion.end) || pulse < 1) nextFrame(invalidate)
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
        room={room}
        angle={angle}
        occupied={occupied}
        passes={low || props.effects === false ? 14 : 48}
        busy={() => !!motion && !!last && Date.now() + offset - last.at < motion.end}
        actors={actors}
        painted={() => {
          if (gl.domElement.dataset.painted) return
          gl.domElement.dataset.painted = 'yes'
          requestAnimationFrame(props.painted)
        }}
      />
      <group ref={actors}>
        <group rotation-z={angle}>
          {!hero && g && g.phase !== 'finished' && <TurnRim seat={props.active ?? g.turn} />}
          {!reduce && motion && !props.ready && (
            <mesh ref={glint} renderOrder={1}>
              <ringGeometry args={[0.86, 1, 40]} />
              <meshBasicMaterial toneMapped={false} color="#fff2b5" transparent depthWrite={false} />
            </mesh>
          )}
          {!reduce && last && motion && (motion.victims.length || motion.to === 56) && !props.ready ? (
            <Sparks
              motion={motion}
              at={last.at}
              offset={offset}
              low={low || props.effects === false}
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
                    <meshBasicMaterial toneMapped={false} color={select === t ? '#ffaf17' : '#fff185'} />
                  </mesh>
                  <mesh>
                    <cylinderGeometry args={[0.53, 0.53, 1, 12]} rotation-x={pi / 2} />
                    <meshBasicMaterial toneMapped={false} transparent opacity={0} depthWrite={false} />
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
                  toneMapped={false}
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
                  toneMapped={false}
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
        // The frame's own size. A measure of the leaning board would stay after it lies flat again.
        resize={{ offsetSize: true, scroll: false }}
        dpr={dpr}
        gl={{ antialias: true, alpha: true, powerPreference: 'default', toneMapping: T.NeutralToneMapping }}
      >
        <World
          {...props}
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
