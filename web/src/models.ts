import * as T from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { seats, marks, rotate, yard } from '../../shared/game.ts'
import { skins, pips } from './skins.ts'
import { faceUp, radius, restYaw, sides } from './throws.ts'
import { cells } from './board.tsx'

const pi = Math.PI
// A colored body under a clear glaze. The gloss sits on top, so colors stay deep.
export function material(color: string, roughness = 0.5, glaze = 0, polish = 0.12) {
  return new T.MeshPhysicalMaterial({
    color,
    roughness,
    clearcoat: glaze,
    clearcoatRoughness: polish,
    specularIntensity: glaze ? 0.35 : 0.6,
  })
}
export function metal(color: string, roughness = 0.3) {
  return new T.MeshPhysicalMaterial({ color, roughness, metalness: 1, envMapIntensity: 1.9 })
}
export function mesh(
  parent: T.Object3D,
  geom: T.BufferGeometry,
  mat: T.Material | T.Material[],
  x = 0,
  y = 0,
  z = 0,
) {
  const m = new T.Mesh(geom, mat)
  m.position.set(x, y, z)
  parent.add(m)
  return m
}
// Lamps for everything that moves. The table has its own light in studio.ts.
export function light(scene: T.Scene, room: T.WebGLRenderTarget) {
  const lamps: T.Light[] = [new T.HemisphereLight(0xfff6ec, 0x4c4a86, 0.95)]
  for (const [x, y, z, p, col] of [
    [-5, 5, 9, 2.5, 0xfff1de],
    [6, -2, 4, 0.5, 0xc3d5ff],
    [1, 6, 1.5, 0.9, 0xffefdf],
  ]) {
    const l = new T.DirectionalLight(col, p)
    l.position.set(x, y, z)
    lamps.push(l)
  }
  scene.add(...lamps)
  scene.environment = room.texture
  return () => {
    scene.remove(...lamps)
    scene.environment = null
  }
}
export function dispose(group: T.Object3D) {
  const seen = new Set<T.Material>()
  group.traverse((obj) => {
    if (obj instanceof T.Mesh) {
      obj.geometry.dispose()
      if (obj instanceof T.InstancedMesh) obj.dispose()
      for (const mat of Array.isArray(obj.material) ? obj.material : [obj.material]) {
        if (seen.has(mat)) continue
        seen.add(mat)
        for (const key of ['map', 'bumpMap', 'roughnessMap']) mat[key]?.dispose()
        mat.dispose()
      }
    }
  })
}
function texture(draw: (c: CanvasRenderingContext2D) => void, size = 128) {
  const el = document.createElement('canvas')
  el.width = el.height = size
  const c = el.getContext('2d')!
  c.scale(size / 128, size / 128)
  draw(c)
  const t = new T.CanvasTexture(el)
  t.colorSpace = T.SRGBColorSpace
  t.anisotropy = 4
  return t
}
// The contact layer hugs the foot. The broad penumbra follows the light
// and separates from the pawn in the air, without a per-frame shadow pass.
export function shade(contact: boolean) {
  const map = texture((g) => {
    const spot = (x: number, y: number, r: number, strength: number) => {
      const grad = g.createRadialGradient(x, y, 0, x, y, r)
      grad.addColorStop(0, 'rgba(8,4,30,' + strength + ')')
      grad.addColorStop(contact ? 0.59 : 0.36, 'rgba(10,5,27,' + strength * 0.88 + ')')
      grad.addColorStop(0.82, 'rgba(14,6,31,' + strength * 0.24 + ')')
      grad.addColorStop(1, 'rgba(14,6,31,0)')
      g.fillStyle = grad
      g.fillRect(0, 0, 128, 128)
    }
    if (contact) spot(64, 64, 64, 0.95)
    else {
      spot(53, 54, 54, 0.53)
      spot(80, 77, 41, 0.48)
    }
  }, 256)
  return new T.MeshBasicMaterial({ map, transparent: true, depthWrite: false, toneMapped: false })
}
function slab(w: number, h: number, d: number, r: number, b = 0.04, holes: number[][] = []) {
  const s = new T.Shape(),
    x = w / 2 - b,
    y = h / 2 - b
  s.moveTo(-x + r, -y)
  s.lineTo(x - r, -y)
  s.quadraticCurveTo(x, -y, x, -y + r)
  s.lineTo(x, y - r)
  s.quadraticCurveTo(x, y, x - r, y)
  s.lineTo(-x + r, y)
  s.quadraticCurveTo(-x, y, -x, y - r)
  s.lineTo(-x, -y + r)
  s.quadraticCurveTo(-x, -y, -x + r, -y)
  for (const [u, v, radius] of holes) s.holes.push(new T.Path().absarc(u, v, radius + b, 0, 2 * pi, true))
  return new T.ExtrudeGeometry(s, {
    depth: d - 2 * b,
    bevelSegments: 4,
    bevelThickness: b,
    bevelSize: b,
    curveSegments: holes.length ? 28 : 8,
  }).translate(0, 0, b - d / 2)
}
export function star(r: number, h: number) {
  const shape = new T.Shape()
  for (let i = 0; i < 10; i++) {
    const angle = pi / 2 + (i * pi) / 5,
      radius = i % 2 ? r * 0.5 : r
    if (!i) shape.moveTo(0, r)
    else shape.lineTo(Math.cos(angle) * radius, Math.sin(angle) * radius)
  }
  shape.closePath()
  return new T.ExtrudeGeometry(shape, {
    depth: h,
    bevelThickness: r * 0.05,
    bevelSize: r * 0.05,
    bevelSegments: 2,
  })
}
// A single translucent plane follows the active yard at any board angle. The
// yard's own color spills over the tiles around it, like light from a lamp.
export function turnRim(c: number) {
  return texture((g) => {
    const path = (grow: number) => {
      g.roundRect(20 - grow, 20 - grow, 88 + 2 * grow, 88 + 2 * grow, 6 + grow)
    }
    // Clip to the outside, so the light never veils the yard itself.
    g.save()
    g.beginPath()
    g.rect(0, 0, 128, 128)
    path(-1)
    g.clip('evenodd')
    g.shadowColor = lamp[c]
    for (const [blur, alpha] of [
      [100, 0.55],
      [42, 0.6],
    ]) {
      g.globalAlpha = alpha
      g.shadowBlur = blur
      g.fillStyle = lamp[c]
      g.beginPath()
      path(0)
      g.fill()
    }
    g.restore()
    g.beginPath()
    path(0)
    g.lineWidth = 2.6
    g.strokeStyle = '#784106'
    g.stroke()
    g.lineWidth = 1.9
    g.shadowColor = '#ffe18b'
    g.shadowBlur = 60
    g.strokeStyle = '#fff5c6'
    g.stroke()
    g.shadowBlur = 0
    g.lineWidth = 0.75
    g.strokeStyle = '#ffcf62'
    g.stroke()
  }, 768)
}
// A soft round light for the moment of a capture or a finish.
export function flash() {
  return texture((g) => {
    const light = g.createRadialGradient(64, 64, 0, 64, 64, 64)
    light.addColorStop(0, '#fff')
    light.addColorStop(0.22, 'rgba(255,255,255,.62)')
    light.addColorStop(0.55, 'rgba(255,255,255,.17)')
    light.addColorStop(1, 'rgba(255,255,255,0)')
    g.fillStyle = light
    g.fillRect(0, 0, 128, 128)
  })
}
export function numberCap(t: number) {
  return new T.MeshBasicMaterial({
    map: texture((g) => {
      const gold = g.createLinearGradient(0, 0, 84, 124)
      gold.addColorStop(0, '#fff')
      gold.addColorStop(0.55, '#fff5cd')
      gold.addColorStop(1, '#ffc24e')
      g.beginPath()
      g.arc(64, 64, 59, 0, 2 * pi)
      g.fillStyle = gold
      g.fill()
      g.strokeStyle = '#58380e'
      g.lineWidth = 5
      g.stroke()
      g.font = '900 102px sans-serif'
      g.textAlign = 'center'
      g.fillStyle = '#1a1228'
      g.fillText(String(t + 1), 64, 101)
    }),
    transparent: true,
    depthWrite: false,
    toneMapped: false,
  })
}
function label(c: number) {
  return new T.MeshBasicMaterial({
    map: texture((g) => {
      g.font = 'bold 104px sans-serif'
      g.textBaseline = 'middle'
      g.textAlign = 'center'
      g.fillStyle = c === 1 ? '#734411' : '#fffbea'
      g.fillText(marks[c], 64, 68)
    }),
    transparent: true,
    depthWrite: false,
    toneMapped: false,
  })
}
// Fine lines from a polishing wheel. They break up the shine without being drawn.
function brushed() {
  const t = texture((g) => {
    g.fillStyle = '#c8c8c8'
    g.fillRect(0, 0, 128, 128)
    for (let i = 0; i < 420; i++) {
      const v = 120 + ((i * 7919) % 135)
      g.fillStyle = `rgb(${v} ${v} ${v} / .34)`
      g.fillRect(((i * 53) % 160) - 30, (i * 31.7) % 128, 30 + ((i * 17) % 90), 0.35)
    }
  }, 512)
  t.colorSpace = T.NoColorSpace
  t.wrapS = t.wrapT = T.RepeatWrapping
  t.repeat.set(0.31, 0.62)
  return t
}
// Ten cut faces share a raised point. Flat normals keep the two halves
// of each ray distinct under the key light, even in top view.
function cutStar(r: number) {
  const geo = new T.BufferGeometry()
  const vertices: number[] = []
  const edge = (i: number) => {
    const a = pi / 2 + (i * pi) / 5,
      d = r * (i % 2 ? 0.49 : 1)
    return [Math.cos(a) * d, Math.sin(a) * d, 0]
  }
  for (let i = 0; i < 10; i++) vertices.push(0, 0, r * 0.36, ...edge(i), ...edge(i + 1))
  geo.setAttribute('position', new T.Float32BufferAttribute(vertices, 3))
  geo.computeVertexNormals()
  return geo
}
// A star has ten facets. Baked highlights make even the small trail legible
// over ivory tiles, without compiling a lighting shader during a capture.
export function sparkle() {
  const shape = cutStar(0.216)
  const color = new T.BufferAttribute(new Float32Array(shape.attributes.position.count * 3), 3)
  for (let i = 0; i < color.count; i++) {
    const tip = i % 3 === 0
    const v = tip ? 1.45 : Math.floor(i / 3) % 2 ? 0.51 : 1.03
    color.setXYZ(i, v, v, tip ? 1.4 : v * 0.86)
  }
  shape.setAttribute('color', color)
  return shape
}
const gold = () => metal('#ffc35c', 0.3)
const saturated = ['#f61f40', '#ffc31c', '#00b37d', '#196bfa']
export const lamp = ['#ff4a62', '#ffc93a', '#23e0a0', '#4d93ff']
// The wells and safe stars repeat fixed geometry, materials and transforms.
// Batch each set once. The colored track is already an InstancedMesh.
function batchTable(root: T.Group) {
  const sets = new Map<string, T.Mesh[]>()
  for (const obj of root.children) {
    if (!(obj instanceof T.Mesh) || obj instanceof T.InstancedMesh) continue
    const key = obj.geometry.id + '-' + obj.material.id
    const set = sets.get(key) || []
    set.push(obj)
    sets.set(key, set)
  }
  for (const items of sets.values()) {
    if (items.length < 3) continue
    const batch = new T.InstancedMesh(items[0].geometry, items[0].material, items.length)
    items.forEach((obj, i) => {
      obj.updateMatrix()
      batch.setMatrixAt(i, obj.matrix)
    })
    root.remove(...items)
    root.add(batch)
  }
}
export function table(low: boolean, sprint = false) {
  const root = new T.Group(),
    brass = metal('#ffc566', 0.38),
    navy = material('#0d0e2c', 0.5, 1, 0.16),
    cream = material('#fff7ea', 0.55, 0.7, 0.2)
  brass.roughnessMap = brushed()
  mesh(root, slab(15.97, 15.97, 0.7, 0.88, 0.14), navy, 0, 0, -0.51)
  mesh(root, slab(15.99, 15.99, 0.105, 0.85), brass, 0, 0, -0.63)
  mesh(root, slab(16, 16, 0.23, 0.88, 0.09), brass, 0, 0, -0.19)
  mesh(root, slab(15.81, 15.81, 0.21, 0.78, 0.07), navy, 0, 0, -0.115)
  mesh(root, slab(15.32, 15.32, 0.1, 0.47), brass, 0, 0, -0.036)
  mesh(root, slab(15.23, 15.23, 0.12, 0.44), navy, 0, 0, -0.025)
  const smooth = low ? 40 : 72
  const ring = new T.TorusGeometry(0.985, 0.052, 12, smooth)
  // A real shallow bowl. The bake finds its shadow, nothing is painted on.
  const bowl = new T.LatheGeometry(
    [
      [0, -0.17],
      [0.55, -0.162],
      [0.8, -0.13],
      [0.93, -0.06],
      [0.97, 0],
    ].map(([x, y]) => new T.Vector2(x, y)),
    smooth,
  ).rotateX(pi / 2)
  const pane = new T.PlaneGeometry(1, 1)
  const bays: T.MeshPhysicalMaterial[] = []
  const seam = new T.BoxGeometry(2.03, 0.035, 0.015)
  for (const c of seats) {
    const [u, v] = rotate([2.5, 2.5], c),
      x = u - 7,
      y = 7 - v
    const enamel = material(saturated[c], 0.6, 1, 0.2)
    const deep = material(saturated[c], 0.55, 1, 0.24)
    deep.color.multiplyScalar(0.42)
    deep.side = T.DoubleSide
    const wells = seats.slice(0, sprint ? 2 : 4).map((t) => {
      const [i, j] = yard(c, t, sprint)
      return [i - 7, 7 - j]
    })
    const holes = wells.map(([i, j]) => [i - x, j - y, 0.95])
    mesh(root, slab(5.91, 5.91, 0.18, 0.39, 0.04, holes), deep, x, y, 0.102)
    mesh(root, slab(5.64, 5.64, 0.17, 0.37, 0.05, holes), enamel, x, y, 0.137)
    const rim = material(saturated[c], 0.4, 1, 0.1)
    rim.color.lerp(new T.Color('#fff4cf'), 0.55)
    for (const [i, j] of wells) {
      mesh(root, bowl, deep, i, j, 0.226)
      mesh(root, ring, rim, i, j, 0.226)
    }
    mesh(root, pane, label(c), x, y, 0.24).scale.set(0.83, 0.83, 1)
    const bay = material(saturated[c], 0.6, 1, 0.2)
    bays.push(bay)
    const [u0, v0] = rotate([6.28, 6.28], c)
    mesh(root, seam, brass, u0 - 7, 7 - v0, 0.227).rotation.z = -pi * (0.25 + c / 2)
    const tri = new T.Shape()
    tri.moveTo(-1.45, -1.44)
    tri.lineTo(0, 0)
    tri.lineTo(-1.45, 1.44)
    tri.closePath()
    mesh(
      root,
      new T.ExtrudeGeometry(tri, { depth: 0.12, bevelThickness: 0.03, bevelSize: 0.025, bevelSegments: 2 }),
      bay,
      0,
      0,
      0.07,
    ).rotation.z = (-c * pi) / 2
  }
  const tile = new RoundedBoxGeometry(0.963, 0.963, 0.21, low ? 2 : 4, 0.085)
  const porcelain = material('#fff', 0.5, 0.75, 0.17)
  const group = new T.InstancedMesh(tile, porcelain, cells.length)
  const small = star(0.336, 0.035),
    patina = metal('#a05a24', 0.5),
    accent = metal('#ffbe3d', 0.36)
  // Partly enamel, so a facet that faces the dark room is still gold.
  accent.metalness = 0.55
  const relief = cutStar(0.319)
  const place = new T.Matrix4(),
    lean = new T.Euler(),
    tint = new T.Color()
  cells.forEach(({ p: [i, j], c, star: yes }, k) => {
    // Hand-set tiles: each one leans a little and has its own shade.
    const wobble = (n: number) => ((k * n) % 1) - 0.5
    place.makeRotationFromEuler(lean.set(0.016 * wobble(0.618), 0.016 * wobble(0.382), 0))
    group.setMatrixAt(k, place.setPosition(i - 7, 7 - j, 0.144))
    group.setColorAt(
      k,
      tint.set(c < 0 ? '#fff7ea' : saturated[c]).multiplyScalar(1 - 0.05 * (wobble(0.755) + 0.5)),
    )
    if (yes) {
      mesh(root, small, patina, i - 7, 7 - j, 0.257)
      mesh(root, relief, c < 0 ? accent : cream, i - 7, 7 - j, 0.302)
    }
  })
  root.add(group)
  const medal = new T.Group()
  root.add(medal)
  const disk = new T.CylinderGeometry(1.1, 1.1, 0.21, 64).rotateX(pi / 2)
  mesh(medal, disk, brass, 0, 0, 0.26)
  mesh(medal, disk, navy, 0, 0, 0.31).scale.setScalar(0.937)
  mesh(medal, new T.TorusGeometry(0.884, 0.021, 8, 64), brass, 0, 0, 0.43)
  mesh(medal, new T.TorusGeometry(0.94, 0.03, 8, 64), brass, 0, 0, 0.51).scale.y = 0.36
  medal.children.at(-1)!.rotation.z = 0.43
  mesh(medal, star(0.665, 0.07), brass, 0, 0, 0.465)
  mesh(medal, cutStar(0.66), accent, 0, 0, 0.543)
  batchTable(root)
  root.traverse((m) => {
    if (m instanceof T.Mesh && m.material instanceof T.MeshPhysicalMaterial)
      m.castShadow = m.receiveShadow = true
  })
  const colors = bays.map((b) => b.color.clone())
  return {
    root,
    setOccupied(occupied: boolean) {
      const k = occupied ? 0.31 : 1
      medal.scale.setScalar(k)
      medal.position.z = (1 - k) * 0.2
      bays.forEach((bay, i) => bay.color.copy(colors[i]).multiplyScalar(occupied ? 0.23 : 1))
    },
  }
}
// An enamel stamp hidden under the base. It appears only during a tumble.
export function stamp() {
  const map = texture((g) => {
    const bevel = g.createLinearGradient(8, 0, 113, 128)
    ;['#fff3b8', '#e79c26', '#ffe398', '#aa6024'].forEach((color, i) => bevel.addColorStop(i / 3, color))
    g.fillStyle = bevel
    g.fillRect(0, 0, 128, 128)
    g.beginPath()
    g.arc(64, 64, 54, 0, 2 * pi)
    g.fillStyle = '#251636'
    g.fill()
    g.lineWidth = 7
    g.lineCap = 'round'
    g.strokeStyle = '#fff1c2'
    for (const side of [-1, 1]) {
      g.beginPath()
      g.moveTo(64 + side * 33, 39)
      g.lineTo(64 + side * 17, 51)
      g.lineTo(64 + side * 33, 58)
      g.stroke()
      g.fillStyle = '#ff9979'
      g.beginPath()
      g.ellipse(64 + side * 32, 71, 9, 4, 0, 0, pi * 2)
      g.fill()
    }
    g.beginPath()
    g.ellipse(64, 79, 10, 13, 0, 0, pi * 2)
    g.stroke()
  }, 256)
  return new T.Mesh(new T.CircleGeometry(0.357, 40), new T.MeshBasicMaterial({ map, toneMapped: false }))
}
// All seats share the same lacquer and brass geometry. Colours, transforms
// and the opacity of each shadow are instance attributes, including in flight.
export function pawns(low: boolean) {
  const root = new T.Group()
  const batches: T.InstancedMesh[] = []
  function batch(geometry: T.BufferGeometry, material: T.Material, capacity = 16) {
    const layer = new T.InstancedMesh(geometry, material, capacity)
    layer.instanceMatrix.setUsage(T.DynamicDrawUsage)
    // The first frame may contain just two yards. Its inferred bounds would
    // become stale when a pawn crosses the board or rises during a capture.
    layer.boundingSphere = new T.Sphere(new T.Vector3(0, 0, 2), 15)
    layer.count = 0
    batches.push(layer)
    root.add(layer)
    return layer
  }
  const paint = new T.MeshPhysicalMaterial({
    vertexColors: true,
    roughness: 0.42,
    clearcoat: 1,
    clearcoatRoughness: 0.07,
    specularIntensity: 0.4,
  })
  const parts = [
    [0, 0],
    [0.32, 0],
    [0.38, 0.023],
    [0.406, 0.07],
    [0.407, 0.115],
    [0.39, 0.145],
    [0.38, 0.19],
    [0.36, 0.245],
    [0.31, 0.29],
    [0.255, 0.325],
    [0.19, 0.408],
    [0.15, 0.51],
    [0.15, 0.58],
    [0.178, 0.65],
    [0.23, 0.69],
    [0, 0.71],
  ]
  const foot = new T.LatheGeometry(
    parts.map(([x, y]) => new T.Vector2(x, y)),
    low ? 16 : 32,
  ).rotateX(pi / 2)
  // The ball and collar occlude the neck. Bake that gradient into the
  // lathe vertices to keep the recess dark without another render pass.
  const ao: number[] = []
  for (let i = 0; i < foot.attributes.position.count; i++) {
    const z = foot.attributes.position.getZ(i)
    const v = 0.96 - 0.68 * Math.exp(-(((z - 0.51) / 0.175) ** 2)) - 0.29 * Math.exp(-z * 10)
    ao.push(v, v, v)
  }
  foot.setAttribute('color', new T.Float32BufferAttribute(ao, 3))
  const head = new T.SphereGeometry(0.324, low ? 20 : 40, low ? 14 : 26).translate(0, 0, 0.946)
  const headAO = new T.BufferAttribute(new Float32Array(head.attributes.position.count * 3), 3)
  for (let i = 0; i < headAO.count; i++) {
    const height = head.attributes.position.getZ(i)
    const k = 1 - 0.32 * Math.exp(-Math.max(0, height - 0.622) * 10)
    headAO.setXYZ(i, k, k, k)
  }
  head.setAttribute('color', headAO)
  const bodies = batch(mergeGeometries([foot, head]), paint)
  const trim = batch(
    mergeGeometries([
      new T.TorusGeometry(0.384, 0.037, 8, low ? 20 : 40).translate(0, 0, 0.155),
      new T.TorusGeometry(0.196, 0.038, 8, low ? 16 : 24).translate(0, 0, 0.643),
    ]),
    gold(),
  )
  const palette = saturated.map((color) => new T.Color(color))
  const face = new T.PlaneGeometry(0.365, 0.365).rotateX(0.35)
  const marks = seats.map((c) => batch(face, label(c), 4))
  const numbers = seats.map((t) => batch(face, numberCap(t), 1))
  const badge = stamp()
  const stamps = batch(badge.geometry.rotateY(pi).translate(0, 0, -0.006), badge.material)
  const local = new T.Matrix4().makeTranslation(0, -0.113, 1.257)
  const work = new T.Matrix4(),
    scale = new T.Vector3()
  function shadow(contact: boolean) {
    const plane = new T.PlaneGeometry()
    const opacity = new T.InstancedBufferAttribute(new Float32Array(16 * 4).fill(1), 4).setUsage(
      T.DynamicDrawUsage,
    )
    plane.setAttribute('color', opacity)
    const mat = shade(contact)
    mat.vertexColors = true
    const layer = batch(plane, mat)
    return {
      layer,
      opacity,
      draw(x: number, y: number, width: number, alpha: number, rotation: number) {
        if (alpha <= 0.025) return
        work
          .makeRotationZ(rotation)
          .scale(scale.setScalar(width))
          .setPosition(x, y, contact ? 0.265 : 0.262)
        opacity.setW(layer.count, alpha)
        layer.setMatrixAt(layer.count++, work)
      },
    }
  }
  const cast = shadow(false),
    contact = shadow(true)
  // Only the body participates in picking. The wider touch targets are kept
  // separately so a nearby shadow or label cannot consume a tap.
  for (const layer of batches) if (layer !== bodies) layer.raycast = () => {}
  return {
    root,
    solid: [bodies, trim, ...marks, ...numbers],
    cast,
    contact,
    begin() {
      for (const layer of batches) layer.count = 0
    },
    draw(matrix: T.Matrix4, c: number, t: number, numbered: boolean, size: number, upsideDown: boolean) {
      const i = bodies.count++
      bodies.setMatrixAt(i, matrix)
      bodies.setColorAt(i, palette[c])
      trim.setMatrixAt(trim.count++, matrix)
      if (upsideDown) stamps.setMatrixAt(stamps.count++, matrix)
      const cap = numbered ? numbers[t] : marks[c]
      work.multiplyMatrices(matrix, local)
      if (numbered) work.scale(scale.setScalar(Math.min(1.86, 1.5 / size)))
      cap.setMatrixAt(cap.count++, work)
    },
    finish() {
      for (const layer of batches) {
        layer.visible = layer.count > 0
        if (layer.visible) layer.instanceMatrix.needsUpdate = true
      }
      if (bodies.instanceColor) bodies.instanceColor.needsUpdate = true
      cast.opacity.needsUpdate = contact.opacity.needsUpdate = true
    },
  }
}
// Carved dots. Every dot is a real hollow, so light and shadow move over it when the die turns.
const dot = 0.0875,
  bevel = 0.009,
  depth = 0.058,
  around = 30
function dieSides() {
  const flat = 0.5 - radius
  const shell: T.BufferGeometry[] = [],
    hollows: T.BufferGeometry[] = []
  // The rounded edges and corners. Its flat sides make room for sides with holes.
  const box = new RoundedBoxGeometry(1, 1, 1, 6, radius)
  const point = box.getAttribute('position'),
    normal = box.getAttribute('normal')
  const kept: number[] = []
  for (let i = 0; i < point.count; i += 3) {
    const plain = [0, 1, 2].every((k) =>
      [normal.getX(i + k), normal.getY(i + k), normal.getZ(i + k)].some((n) => Math.abs(n) > 0.9999),
    )
    const same = [1, 2].every(
      (k) =>
        Math.abs(
          normal.getX(i) * normal.getX(i + k) +
            normal.getY(i) * normal.getY(i + k) +
            normal.getZ(i) * normal.getZ(i + k),
        ) > 0.9999,
    )
    if (!plain || !same) kept.push(i, i + 1, i + 2)
  }
  const pick = (from: T.BufferAttribute | T.InterleavedBufferAttribute) =>
    new T.Float32BufferAttribute(
      kept.flatMap((i) => [from.getX(i), from.getY(i), from.getZ(i)]),
      3,
    )
  const rim = new T.BufferGeometry()
  rim.setAttribute('position', pick(point))
  rim.setAttribute('normal', pick(normal))
  box.dispose()
  shell.push(rim)
  // One dot: a narrow rounded lip, then the inside of a ball.
  const ball = (dot * dot + depth * depth) / (2 * depth)
  const rings: [radius: number, z: number, out: number, up: number][] = [
    [dot + bevel, 0, 0, 1],
    [dot, -bevel * 0.7, -0.55, 0.83],
  ]
  const reach = Math.asin(dot / ball)
  for (let i = 0; i <= 5; i++) {
    const a = reach * (1 - i / 5)
    rings.push([
      ball * Math.sin(a),
      ball - depth - bevel * 0.7 - ball * Math.cos(a),
      -Math.sin(a),
      Math.cos(a),
    ])
  }
  const hollow = (x: number, y: number) => {
    const points: number[] = [],
      normals: number[] = [],
      shades: number[] = [],
      faces: number[] = []
    rings.forEach(([r, z, out, up], k) => {
      for (let i = 0; i < around; i++) {
        const a = (i / around) * 2 * pi
        points.push(x + r * Math.cos(a), y + r * Math.sin(a), 0.5 + z)
        normals.push(out * Math.cos(a), out * Math.sin(a), up)
        // Less light reaches the bottom.
        const shade = k < 2 ? 1 : 0.9 - 0.42 * ((k - 2) / 5)
        shades.push(shade, shade, shade)
        if (!k) continue
        const next = (i + 1) % around,
          row = k * around
        faces.push(row - around + i, row - around + next, row + i, row - around + next, row + next, row + i)
      }
    })
    const g = new T.BufferGeometry()
    g.setAttribute('position', new T.Float32BufferAttribute(points, 3))
    g.setAttribute('normal', new T.Float32BufferAttribute(normals, 3))
    g.setAttribute('color', new T.Float32BufferAttribute(shades, 3))
    return g.setIndex(faces).toNonIndexed()
  }
  const place = new T.Matrix4()
  for (const face of sides) {
    const spots = pips[face].map((j) => [((j % 3) - 1) * 0.25, (1 - Math.floor(j / 3)) * 0.25])
    const shape = new T.Shape()
    shape.moveTo(-flat, -flat).lineTo(flat, -flat).lineTo(flat, flat).lineTo(-flat, flat).closePath()
    for (const [x, y] of spots) {
      const hole = new T.Path()
      hole.setFromPoints(
        Array.from({ length: around }, (_, i) => {
          const a = -(i / around) * 2 * pi
          return new T.Vector2(x + (dot + bevel) * Math.cos(a), y + (dot + bevel) * Math.sin(a))
        }),
      )
      shape.holes.push(hole)
    }
    // From the side with this number on top to where the side is on the die.
    const [x, y, z, w] = faceUp(face)
    place
      .makeRotationFromQuaternion(new T.Quaternion(x, y, z, w).invert())
      .multiply(new T.Matrix4().makeRotationZ(restYaw))
    const top = new T.ShapeGeometry(shape).translate(0, 0, 0.5).applyMatrix4(place).toNonIndexed()
    top.deleteAttribute('uv')
    shell.push(top)
    for (const [x, y] of spots) hollows.push(hollow(x, y).applyMatrix4(place))
  }
  const body = mergeGeometries(shell),
    ink = mergeGeometries(hollows)
  for (const g of [...shell, ...hollows]) g.dispose()
  return { body, ink }
}
export function die(skin = 0) {
  const [, base, pip] = skins[skin]
  const { body, ink } = dieSides()
  const root = new T.Group()
  const shell = material(base, 0.42, 0.55, 0.1)
  if (skin === 1) Object.assign(shell, { metalness: 0.55, roughness: 0.34 })
  mesh(root, body, shell)
  const paint = material(pip, 0.38, 0.4, 0.2)
  paint.vertexColors = true
  mesh(root, ink, paint)
  return root
}
/** What lies under the die: a dark line where it touches, and a soft shadow that spreads when it rises. */
export function dieShadow() {
  const soft = (inner: number, strength: number) =>
    new T.MeshBasicMaterial({
      map: texture((g) => {
        // Many thin rounded squares make one smooth edge.
        const steps = 32
        for (let i = 0; i < steps; i++) {
          const k = i / (steps - 1),
            half = 62 - (62 - inner) * k
          g.fillStyle = `rgba(6,2,24,${(strength / steps) * 2 * k})`
          g.beginPath()
          g.roundRect(64 - half, 64 - half, 2 * half, 2 * half, 14 + 26 * (1 - k))
          g.fill()
        }
      }, 192),
      transparent: true,
      depthWrite: false,
      toneMapped: false,
    })
  const root = new T.Group()
  const wide = mesh(root, new T.PlaneGeometry(1, 1), soft(30, 0.95), 0, 0, 0.002),
    tight = mesh(root, new T.PlaneGeometry(1, 1), soft(52, 1.5), 0, 0, 0.004)
  return {
    root,
    set(x: number, y: number, lift: number, turned: number) {
      // The main lamp stands at the upper left.
      tight.position.set(x, y, tight.position.z)
      tight.rotation.z = turned
      tight.scale.setScalar(1.09 + 0.3 * lift)
      ;(tight.material as T.MeshBasicMaterial).opacity = Math.exp(-7 * lift)
      wide.position.set(x + 0.09 + 0.42 * lift, y - 0.09 - 0.42 * lift, wide.position.z)
      wide.rotation.z = turned
      wide.scale.setScalar(1.42 + 0.75 * lift)
      ;(wide.material as T.MeshBasicMaterial).opacity = 0.8 / (1 + 1.5 * lift)
    },
  }
}
