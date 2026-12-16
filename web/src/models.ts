import * as T from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { seats, marks, rotate, yard } from '../../shared/game.ts'
import { skins } from './skins.ts'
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
  const hemi = new T.HemisphereLight(0xfff9ef, 0x9f9edd, low ? 1.72 : 1.14)
  scene.add(hemi)
  for (const [x, y, z, p, col] of [
    [-5, 4, 8, 2.02, 0xfff2dc],
    [4, -3, 5, 0.68, 0xc3d5ff],
    [2, 5, 2, 1.15, 0xffefdf],
  ]) {
    const l = new T.DirectionalLight(col, p)
    l.position.set(x, y, z)
    scene.add(l)
  }
  if (low) return
  const env = new RoomEnvironment(),
    gen = new T.PMREMGenerator(gl)
  const tex = gen.fromScene(env, 0.038, 0.1, 100, { size: 128 })
  scene.environment = tex.texture
  scene.environmentIntensity = 0.65
  gen.dispose()
  env.dispose()
  return () => {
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
function gradient(colors: string[]) {
  return texture((c) => {
    const g = c.createRadialGradient(64, 64, 0, 64, 64, 64)
    colors.forEach((v, i) => g.addColorStop(i / (colors.length - 1), v))
    c.fillStyle = g
    c.fillRect(0, 0, 128, 128)
  })
}
export function shade() {
  return new T.MeshBasicMaterial({
    map: gradient(['#0d061aff', '#120717da', '#10041c72', '#0e052100']),
    transparent: true,
    depthWrite: false,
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
function star(r: number, h: number) {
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
const gold = () => material('#ffbf52', 0.25, 0.6)
const saturated = ['#f11a30', '#ffa600', '#02aa71', '#0b62ee']
export function table(low: boolean) {
  const root = new T.Group(),
    brass = gold(),
    navy = material('#191a39', 0.27, 0.32),
    cream = material('#fff1d9', 0.36)
  const track = hues.map((h) => material(h, 0.42)),
    trays = saturated.map((h) => material(h, 0.36))
  mesh(root, slab(15.97, 15.97, 0.7, 0.88, 0.14), navy, 0, 0, -0.51)
  mesh(root, slab(15.99, 15.99, 0.105, 0.85), brass, 0, 0, -0.63)
  mesh(root, slab(16, 16, 0.23, 0.88, 0.09), brass, 0, 0, -0.19)
  mesh(root, slab(15.81, 15.81, 0.21, 0.78, 0.07), navy, 0, 0, -0.115)
  mesh(root, slab(15.32, 15.32, 0.1, 0.47), brass, 0, 0, -0.036)
  mesh(root, slab(15.23, 15.23, 0.12, 0.44), navy, 0, 0, -0.025)
  const fine = new T.TorusGeometry(0.98, 0.043, 8, low ? 32 : 64),
    cup = new T.CircleGeometry(0.98, 48)
  const border = slab(5.91, 5.91, 0.18, 0.39),
    inset = slab(5.64, 5.64, 0.17, 0.37)
  const insetAO = new T.MeshBasicMaterial({
    map: gradient(['#06041c00', '#06041c00', '#0b052546', '#10051c88', '#10051c00']),
    transparent: true,
    depthWrite: false,
  })
  const pane = new T.PlaneGeometry(1, 1)
  for (const c of seats) {
    const [u, v] = rotate([2.5, 2.5], c),
      x = u - 7,
      y = 7 - v
    const dark = trays[c].clone()
    dark.color.multiplyScalar(0.43)
    trays[c].map = texture((g) => {
      const ramp = g.createLinearGradient(0, 0, 128, 128)
      ramp.addColorStop(0, '#ffffff')
      ramp.addColorStop(1, '#d9d7df')
      g.fillStyle = ramp
      g.fillRect(0, 0, 128, 128)
    })
    trays[c].map.wrapS = trays[c].map.wrapT = T.MirroredRepeatWrapping
    trays[c].map.repeat.set(0.175, 0.175)
    trays[c].map.offset.set(0.5, 0.5)
    mesh(root, border, dark, x, y, 0.102)
    mesh(root, inset, trays[c], x, y, 0.137)
    const rim = track[c].clone()
    rim.color.lerp(new T.Color('#fff4cf'), 0.32)
    for (const t of seats) {
      const [i, j] = yard(c, t)
      mesh(root, cup, dark, i - 7, 7 - j, 0.228)
      mesh(root, fine, rim, i - 7, 7 - j, 0.259)
      mesh(root, pane, insetAO, i - 7, 7 - j, 0.23).scale.set(1.95, 1.95, 1)
    }
    mesh(root, pane, label(c), x, y, 0.24).scale.set(0.83, 0.83, 1)
    const tri = new T.Shape()
    tri.moveTo(-1.45, -1.44)
    tri.lineTo(0, 0)
    tri.lineTo(-1.45, 1.44)
    tri.closePath()
    mesh(
      root,
      new T.ExtrudeGeometry(tri, { depth: 0.12, bevelThickness: 0.03, bevelSize: 0.025, bevelSegments: 2 }),
      trays[c],
      0,
      0,
      0.07,
    ).rotation.z = (-c * pi) / 2
  }
  const tile = new RoundedBoxGeometry(0.966, 0.966, 0.21, low ? 1 : 2, 0.067)
  const group = new T.InstancedMesh(tile, cream, cells.length)
  const small = star(0.336, 0.035),
    patina = material('#804816', 0.47, 0.18),
    accent = material('#ffaf15', 0.37, 0.15)
  group.material = material('#ffffff', 0.34)
  cells.forEach(({ p: [i, j], c, star: yes }, k) => {
    group.setMatrixAt(k, new T.Matrix4().makeTranslation(i - 7, 7 - j, 0.144))
    group.setColorAt(k, (track[c] || cream).color)
    if (yes) {
      mesh(root, small, patina, i - 7, 7 - j, 0.257)
      mesh(root, small, c < 0 ? accent : cream, i - 7, 7 - j, 0.284).scale.setScalar(0.84)
    }
  })
  track.forEach((m) => m.dispose())
  root.add(group)
  const disk = new T.CylinderGeometry(1.1, 1.1, 0.21, 64).rotateX(pi / 2)
  mesh(root, disk, brass, 0, 0, 0.26)
  mesh(root, disk, navy, 0, 0, 0.31).scale.setScalar(0.937)
  mesh(root, new T.TorusGeometry(0.884, 0.021, 8, 64), brass, 0, 0, 0.43)
  mesh(root, new T.TorusGeometry(0.94, 0.03, 8, 64), brass, 0, 0, 0.51).scale.y = 0.36
  root.children.at(-1)!.rotation.z = 0.43
  mesh(root, star(0.647, 0.115), accent, 0, 0, 0.465)
  const adjusted = new Set<T.Material>()
  root.traverse((m) => {
    if (m instanceof T.Mesh && m.material.isMeshStandardMaterial && !adjusted.has(m.material)) {
      adjusted.add(m.material)
      m.material.envMapIntensity = m.material.metalness > 0.4 ? 0.73 : 0.18
      m.material.color.multiplyScalar(m.material.metalness > 0.4 ? 0.95 : 0.84)
    }
  })
  return root
}
export function pawn(c: number, low: boolean) {
  const root = new T.Group()
  const paint = new T.MeshPhysicalMaterial({
    color: saturated[c],
    roughness: 0.21,
    metalness: 0.1,
    clearcoat: low ? 0 : 0.62,
    clearcoatRoughness: 0.18,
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
  mesh(root, foot, paint)
  const band = gold()
  mesh(root, new T.TorusGeometry(0.384, 0.028, 8, 32), band, 0, 0, 0.155)
  mesh(root, new T.TorusGeometry(0.196, 0.032, 8, 32), band, 0, 0, 0.643)
  mesh(root, new T.SphereGeometry(0.324, low ? 16 : 32, low ? 12 : 20), paint, 0, 0, 0.946)
  const mark = mesh(root, new T.PlaneGeometry(0.235, 0.235), label(c), 0, -0.113, 1.257)
  mark.rotation.x = 0.35
  return root
}
const dots = [
  [],
  [[0, 0]],
  [
    [-1, 1],
    [1, -1],
  ],
  [
    [-1, 1],
    [0, 0],
    [1, -1],
  ],
  [
    [-1, 1],
    [1, -1],
    [-1, -1],
    [1, 1],
  ],
  [
    [-1, 1],
    [1, -1],
    [-1, -1],
    [1, 1],
    [0, 0],
  ],
  [
    [-1, 1],
    [1, -1],
    [-1, -1],
    [1, 1],
    [-1, 0],
    [1, 0],
  ],
]
export const faceOrder = [2, 5, 3, 4, 1, 6]
export function die(skin = 0) {
  const [, , base, pip] = skins[skin]
  const mats = faceOrder.map((face) => {
    const mat = material('#ffffff', 0.255)
    mat.map = texture((c) => {
      c.fillStyle = base
      c.fillRect(0, 0, 128, 128)
      for (const [u, v] of dots[face]) {
        const x = 64 + u * 31,
          y = 64 + v * 31
        c.beginPath()
        c.arc(x, y, 10.8, 0, 2 * pi)
        const g = c.createLinearGradient(x, y - 10, x, y + 10)
        g.addColorStop(0, '#100a26')
        g.addColorStop(0.35, pip)
        g.addColorStop(1, pip)
        c.fillStyle = g
        c.fill()
        c.lineWidth = 1.1
        c.strokeStyle = '#896647'
        c.stroke()
      }
    }, 256)
    mat.bumpMap = mat.map
    mat.bumpScale = 0.025
    return mat
  })
  return new T.Mesh(new RoundedBoxGeometry(1, 1, 1, 5, 0.146), mats)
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
