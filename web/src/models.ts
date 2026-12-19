import * as T from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { seats, marks, rotate, yard } from '../../shared/game.ts'
import { skins, pips } from './skins.ts'
import { cells, hues } from './board.tsx'

const pi = Math.PI
export function material(color: string, roughness = 0.32, metalness = 0.04) {
  return new T.MeshPhysicalMaterial({
    color,
    roughness,
    metalness,
    specularIntensity: metalness > 0.4 ? 0.86 : 0.19,
  })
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
export function light(scene: T.Scene, gl: T.WebGLRenderer, low: boolean) {
  const hemi = new T.HemisphereLight(0xfff9ef, 0x979bdb, low ? 1.28 : 0.69)
  const lamps: T.Light[] = [hemi]
  scene.add(hemi)
  for (const [x, y, z, p, col] of [
    [-5, 4, 8, 2.32, 0xfff5e6],
    [4, -3, 5, 0.38, 0xc3d5ff],
    [2, 5, 2, 1.12, 0xffefdf],
  ]) {
    const l = new T.DirectionalLight(col, p)
    l.position.set(x, y, z)
    lamps.push(l)
    scene.add(l)
  }
  const clear = () => {
    scene.remove(...lamps)
  }
  if (low) return clear
  const env = new RoomEnvironment(),
    gen = new T.PMREMGenerator(gl)
  const tex = gen.fromScene(env, 0.038, 0.1, 100, { size: 128 })
  scene.environment = tex.texture
  scene.environmentIntensity = 0.29
  gen.dispose()
  env.dispose()
  return () => {
    clear()
    scene.environment = null
    tex.dispose()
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
        mat.map?.dispose()
        mat.bumpMap?.dispose()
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
function well() {
  return new T.MeshBasicMaterial({
    transparent: true,
    depthWrite: false,
    map: texture((g) => {
      g.save()
      g.beginPath()
      g.arc(64, 64, 64, 0, 2 * pi)
      g.clip()
      const ao = g.createRadialGradient(72, 77, 4, 64, 64, 67)
      ao.addColorStop(0, '#ffffff25')
      ao.addColorStop(0.49, '#ffffff09')
      ao.addColorStop(0.69, '#13042628')
      ao.addColorStop(0.91, '#0e011e81')
      ao.addColorStop(1, '#08011d9e')
      g.fillStyle = ao
      g.fillRect(0, 0, 128, 128)
      g.restore()
    }, 256),
  })
}
function slab(w: number, h: number, d: number, r: number, b = 0.04) {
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
  return new T.ExtrudeGeometry(s, {
    depth: d - 2 * b,
    bevelSegments: 3,
    bevelThickness: b,
    bevelSize: b,
    curveSegments: 6,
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
// A single translucent plane follows the active yard at any board angle.
export function turnRim() {
  return texture((g) => {
    g.beginPath()
    g.roundRect(5, 5, 118, 118, 8)
    g.lineWidth = 3.5
    g.strokeStyle = '#784106'
    g.stroke()
    g.lineWidth = 2.6
    g.shadowColor = '#ffe18b'
    g.shadowBlur = 14
    g.strokeStyle = '#fff5c6'
    g.stroke()
    g.shadowBlur = 0
    g.lineWidth = 1
    g.strokeStyle = '#ffcf62'
    g.stroke()
  }, 512)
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
  })
}
// Share one baked enamel finish across the four trays. ExtrudeGeometry
// gives its top faces world-space UVs, centred on the origin.
function enamel(low: boolean) {
  const t = texture(
    (g) => {
      const shade = g.createRadialGradient(35, 19, 0, 56, 44, 90)
      shade.addColorStop(0, '#fff')
      shade.addColorStop(0.65, '#e7e7f4')
      shade.addColorStop(1, '#9395b9')
      g.fillStyle = shade
      g.fillRect(0, 0, 128, 128)
      // Fine reflection along the inward bevel.
      const rim = g.createLinearGradient(18, 0, 107, 128)
      rim.addColorStop(0, '#ffffffb0')
      rim.addColorStop(0.45, '#ffffff34')
      rim.addColorStop(1, '#ffffff78')
      g.lineWidth = 0.78
      g.strokeStyle = rim
      g.beginPath()
      g.roundRect(2.8, 2.8, 122.4, 122.4, 7)
      g.stroke()
      g.fillStyle = '#ffffff13'
      g.beginPath()
      g.moveTo(0, 0)
      g.lineTo(94, 0)
      g.bezierCurveTo(82, 34, 42, 76, 0, 81)
      g.fill()
    },
    low ? 256 : 512,
  )
  t.wrapS = t.wrapT = T.MirroredRepeatWrapping
  t.repeat.set(1 / 5.64, 1 / 5.64)
  t.offset.set(0.5, 0.5)
  return t
}
// Finishing bays share one texture. The centre star and inset edge cast a
// soft shadow across the enamel even when real-time shadows are disabled.
function bayGlaze() {
  const map = texture((ctx) => {
    const light = ctx.createRadialGradient(128, 64, 8, 128, 64, 79)
    light.addColorStop(0, '#8987a5')
    light.addColorStop(0.55, '#ffffff')
    light.addColorStop(0.86, '#e4e3f0')
    light.addColorStop(1, '#b5b1cd')
    ctx.fillStyle = light
    ctx.fillRect(0, 0, 128, 128)
    ctx.beginPath()
    ctx.moveTo(68, 10)
    ctx.lineTo(121, 64)
    ctx.lineTo(68, 118)
    ctx.closePath()
    ctx.strokeStyle = '#ffffff8a'
    ctx.lineWidth = 1.1
    ctx.stroke()
  }, 256)
  map.repeat.set(1 / 3, 1 / 3)
  map.offset.set(1, 0.5)
  return map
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
const gold = () => material('#ffbf54', 0.24, 0.48)
const saturated = ['#f61f40', '#ffb217', '#00b37d', '#196bfa']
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
    brass = gold(),
    navy = material('#161736', 0.33, 0.25),
    cream = material('#fff3df', 0.39)
  const track = hues.map((h) => material(h, 0.42)),
    trays = saturated.map((h) => material(h, 0.36))
  mesh(root, slab(15.97, 15.97, 0.7, 0.88, 0.14), navy, 0, 0, -0.51)
  mesh(root, slab(15.99, 15.99, 0.105, 0.85), brass, 0, 0, -0.63)
  mesh(root, slab(16, 16, 0.23, 0.88, 0.09), brass, 0, 0, -0.19)
  mesh(root, slab(15.81, 15.81, 0.21, 0.78, 0.07), navy, 0, 0, -0.115)
  mesh(root, slab(15.32, 15.32, 0.1, 0.47), brass, 0, 0, -0.036)
  mesh(root, slab(15.23, 15.23, 0.12, 0.44), navy, 0, 0, -0.025)
  const fine = new T.TorusGeometry(0.98, 0.05, 10, low ? 32 : 64),
    cup = new T.CircleGeometry(0.98, 48)
  const border = slab(5.91, 5.91, 0.18, 0.39),
    inset = slab(5.64, 5.64, 0.17, 0.37)
  const insetAO = well(),
    finish = enamel(low)
  const pane = new T.PlaneGeometry(1, 1)
  const glaze = bayGlaze()
  const bays: T.MeshPhysicalMaterial[] = []
  const seam = new T.BoxGeometry(2.03, 0.035, 0.015)
  for (const c of seats) {
    const [u, v] = rotate([2.5, 2.5], c),
      x = u - 7,
      y = 7 - v
    const dark = trays[c].clone()
    dark.color.multiplyScalar(0.38)
    trays[c].map = finish
    mesh(root, border, dark, x, y, 0.102)
    mesh(root, inset, trays[c], x, y, 0.137)
    const rim = track[c].clone()
    rim.color.lerp(new T.Color('#fff4cf'), 0.42)
    rim.metalness = 0.22
    rim.roughness = 0.26
    for (const t of seats.slice(0, sprint ? 2 : 4)) {
      const [i, j] = yard(c, t, sprint)
      mesh(root, cup, dark, i - 7, 7 - j, 0.228)
      mesh(root, fine, rim, i - 7, 7 - j, 0.259)
      mesh(root, pane, insetAO, i - 7, 7 - j, 0.23).scale.set(1.96, 1.96, 1)
    }
    mesh(root, pane, label(c), x, y, 0.24).scale.set(0.83, 0.83, 1)
    const bay = trays[c].clone()
    bay.map = glaze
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
  const tile = new RoundedBoxGeometry(0.963, 0.963, 0.21, low ? 1 : 2, 0.099)
  const porcelain = material('#fff', 0.38)
  porcelain.map = texture((g) => {
    const glaze = g.createLinearGradient(30, 0, 98, 128)
    glaze.addColorStop(0, '#fff')
    glaze.addColorStop(0.68, '#f6f6ff')
    glaze.addColorStop(1, '#d5cfe0')
    g.fillStyle = glaze
    g.fillRect(0, 0, 128, 128)
  })
  const group = new T.InstancedMesh(tile, porcelain, cells.length)
  const small = star(0.336, 0.035),
    patina = material('#804816', 0.47, 0.18),
    accent = material('#ffaf15', 0.37, 0.15)
  const relief = cutStar(0.319)
  cells.forEach(({ p: [i, j], c, star: yes }, k) => {
    group.setMatrixAt(k, new T.Matrix4().makeTranslation(i - 7, 7 - j, 0.144))
    group.setColorAt(k, (track[c] || cream).color)
    if (yes) {
      mesh(root, small, patina, i - 7, 7 - j, 0.257)
      mesh(root, relief, c < 0 ? accent : cream, i - 7, 7 - j, 0.302)
    }
  })
  track.forEach((m) => m.dispose())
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
  mesh(medal, cutStar(0.66), material('#ffbd38', 0.29, 0.3), 0, 0, 0.543)
  const adjusted = new Set<T.Material>()
  root.traverse((m) => {
    if (m instanceof T.Mesh && m.material.isMeshStandardMaterial && !adjusted.has(m.material)) {
      adjusted.add(m.material)
      m.material.envMapIntensity = m.material.metalness > 0.4 ? 0.78 : 0.105
      m.material.color.multiplyScalar(m.material.metalness > 0.4 ? 1 : 0.79)
    }
  })
  batchTable(root)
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
  return new T.Mesh(new T.CircleGeometry(0.357, 40), new T.MeshBasicMaterial({ map }))
}
export function pawn(c: number, low: boolean) {
  const root = new T.Group()
  const paint = new T.MeshPhysicalMaterial({
    color: saturated[c],
    roughness: 0.23,
    metalness: 0.065,
    clearcoat: low ? 0 : 0.68,
    envMapIntensity: 0.52,
    clearcoatRoughness: 0.135,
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
  const stem = paint.clone()
  stem.vertexColors = true
  mesh(root, foot, stem)
  const band = gold()
  mesh(root, new T.TorusGeometry(0.384, 0.037, 8, 32), band, 0, 0, 0.155)
  mesh(root, new T.TorusGeometry(0.196, 0.038, 8, 32), band, 0, 0, 0.643)
  mesh(root, new T.SphereGeometry(0.324, low ? 20 : 40, low ? 14 : 26), paint, 0, 0, 0.946)
  const mark = mesh(root, new T.PlaneGeometry(0.365, 0.365), label(c), 0, -0.113, 1.257)
  mark.name = 'cap'
  mark.rotation.x = 0.35
  return root
}
export const faceOrder = [2, 5, 3, 4, 1, 6]
export function die(skin = 0) {
  const [, , base, pip] = skins[skin]
  const mats = faceOrder.map((face) => {
    const gold = skin === 1
    const mat = material('#ffffff', gold ? 0.31 : 0.26, gold ? 0.21 : 0.025)
    mat.clearcoat = 0.38
    mat.clearcoatRoughness = 0.2
    const marks = pips[face].map((j) => [32 + 32 * (j % 3), 32 + 32 * Math.floor(j / 3)])
    mat.map = texture((c) => {
      c.fillStyle = base
      c.fillRect(0, 0, 128, 128)
      const edge = c.createRadialGradient(32, 20, 0, 64, 64, 78)
      edge.addColorStop(0, gold ? '#fff4ab91' : '#ffffff38')
      edge.addColorStop(0.55, '#250f3604')
      edge.addColorStop(0.86, '#230a312e')
      edge.addColorStop(1, '#21073155')
      c.fillStyle = edge
      c.fillRect(0, 0, 128, 128)
      // A narrow reflection follows the rounded shoulder, clear of all nine pip positions.
      const bevel = c.createLinearGradient(10, 0, 102, 128)
      bevel.addColorStop(0, '#fffefa91')
      bevel.addColorStop(0.41, '#ffffff12')
      bevel.addColorStop(0.88, '#fff5d33d')
      bevel.addColorStop(1, '#fff5cf08')
      c.beginPath()
      c.roundRect(10, 10, 108, 108, 13)
      c.lineWidth = 1.8
      c.strokeStyle = bevel
      c.stroke()
      for (const [x, y] of marks) {
        c.beginPath()
        c.arc(x, y, 11.2, 0, 2 * pi)
        const g = c.createLinearGradient(x, y - 11, x, y + 11)
        g.addColorStop(0, '#140824')
        g.addColorStop(0.29, pip)
        g.addColorStop(0.78, pip)
        g.addColorStop(1, '#927978')
        c.fillStyle = g
        c.fill()
        c.lineWidth = 1.9
        const rim = c.createLinearGradient(x, y - 11, x, y + 11)
        rim.addColorStop(0, '#221332ac')
        rim.addColorStop(1, '#fff5cfd9')
        c.strokeStyle = rim
        c.stroke()
      }
    }, 256)
    // Pip depth is independent of ink. Light pips on a dark shell are recessed too.
    mat.bumpMap = texture((c) => {
      c.fillStyle = '#fff'
      c.fillRect(0, 0, 128, 128)
      for (const [x, y] of marks) {
        const hollow = c.createRadialGradient(x, y, 0, x, y, 12)
        hollow.addColorStop(0, '#000')
        hollow.addColorStop(0.65, '#333')
        hollow.addColorStop(1, '#fff')
        c.fillStyle = hollow
        c.fillRect(x - 12, y - 12, 24, 24)
      }
    })
    mat.bumpMap.colorSpace = T.NoColorSpace
    mat.bumpScale = 0.019
    return mat
  })
  return new T.Mesh(new RoundedBoxGeometry(1, 1, 1, 5, 0.135), mats)
}
export function faceUp(n: number) {
  const normal = new T.Vector3().fromArray(
    [
      [1, 0, 0],
      [-1, 0, 0],
      [0, 1, 0],
      [0, -1, 0],
      [0, 0, 1],
      [0, 0, -1],
    ][faceOrder.indexOf(n)],
  )
  return new T.Quaternion()
    .setFromAxisAngle(new T.Vector3(0, 0, 1), -0.19)
    .multiply(new T.Quaternion().setFromUnitVectors(normal, new T.Vector3(0, 0, 1)))
}
