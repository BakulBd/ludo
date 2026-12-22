import * as T from 'three'

// Without a graphics chip the processor draws every pixel.
export function software(gl: T.WebGLRenderer) {
  const ctx = gl.getContext(),
    info = ctx.getExtension('WEBGL_debug_renderer_info')
  return !!info && /swiftshader|llvmpipe|basic render/i.test(ctx.getParameter(info.UNMASKED_RENDERER_WEBGL))
}

// A small photo studio: one large warm softbox, a cool strip, a bright rim behind
// the board and a dim violet room. Everything glossy reflects the same place.
export function studio(gl: T.WebGLRenderer) {
  const scene = new T.Scene()
  const room = new T.Mesh(
    new T.SphereGeometry(20, 24, 16),
    new T.MeshBasicMaterial({ color: new T.Color(0.1, 0.1, 0.16), side: T.BackSide }),
  )
  scene.add(room)
  const panel = (at: [number, number, number], w: number, h: number, power: number, color: string) => {
    const mesh = new T.Mesh(
      new T.PlaneGeometry(w, h),
      new T.MeshBasicMaterial({ color: new T.Color(color).multiplyScalar(power), side: T.DoubleSide }),
    )
    mesh.position.set(...at)
    mesh.lookAt(0, 0, 0)
    scene.add(mesh)
  }
  panel([-9, 7, 10], 8, 6, 7, '#fff6ea')
  panel([0.5, 4.6, 15], 9, 5.5, 0.95, '#fff3e4')
  panel([12, -1, 6], 2.4, 11, 3.4, '#d5e0ff')
  panel([1, 14, 4], 13, 2.6, 4, '#fff2e2')
  panel([-3, -12, 6], 9, 1.8, 1.2, '#dcd2ff')
  const gen = new T.PMREMGenerator(gl)
  const plain = software(gl)
  const map = gen.fromScene(scene, plain ? 0 : 0.012, 0.1, 60, { size: plain ? 64 : 256 })
  gen.dispose()
  scene.traverse((o) => {
    if (o instanceof T.Mesh) {
      o.geometry.dispose()
      o.material.dispose()
    }
  })
  return map
}

// Evenly spread points in a unit square. Every prefix is evenly spread too, so
// the picture is already balanced after a few passes.
const spread = (i: number) => [(0.5 + i * 0.7548776662466927) % 1, (0.5 + i * 0.5698402909980532) % 1]

const screen = 'void main() { gl_Position = vec4(position.xy, 0., 1.); }'

// The table is a still life. Render it many times with a slightly different light
// and camera, and average the results in linear light. That gives true soft shadows,
// ambient occlusion and clean edges. Play then reuses one finished picture.
export class TableBake {
  readonly output = { value: null as T.Texture | null }
  done = 0
  total = 0
  private scene = new T.Scene()
  private camera = new T.OrthographicCamera()
  private key = new T.SpotLight(0xfff6ea, 1, 0, 0.62, 0.5, 0.8)
  private sky = new T.DirectionalLight(0xf6f4ff, 1)
  private pass?: T.WebGLRenderTarget
  private sum?: T.WebGLRenderTarget
  private picture?: T.WebGLRenderTarget
  private plane = new T.Mesh(new T.PlaneGeometry(2, 2))
  private flat = new T.Scene()
  private add = new T.ShaderMaterial({
    uniforms: { image: { value: null }, share: { value: 1 } },
    vertexShader: screen,
    fragmentShader:
      'uniform sampler2D image; void main() { gl_FragColor = texelFetch(image, ivec2(gl_FragCoord.xy), 0); }',
    blending: T.CustomBlending,
    blendSrc: T.ConstantAlphaFactor,
    blendDst: T.OneMinusConstantAlphaFactor,
    blendSrcAlpha: T.ConstantAlphaFactor,
    blendDstAlpha: T.OneMinusConstantAlphaFactor,
    transparent: true,
    depthTest: false,
    depthWrite: false,
  })
  // Tone mapping comes last, on the average. Averaging encoded colors would
  // darken every edge. The tiny noise hides banding in the dark lacquer.
  private develop = new T.ShaderMaterial({
    uniforms: { image: { value: null }, toneMappingExposure: { value: 1 } },
    vertexShader: screen,
    fragmentShader: `uniform sampler2D image;
#include <tonemapping_pars_fragment>
void main() {
  vec4 c = texelFetch(image, ivec2(gl_FragCoord.xy), 0);
  vec3 rgb = NeutralToneMapping(c.rgb / max(c.a, 1e-4));
  rgb = mix(rgb * 12.92, 1.055 * pow(max(rgb, 0.0), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, rgb));
  float grain = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5;
  gl_FragColor = vec4(clamp(rgb + grain / 255.0, 0.0, 1.0) * c.a, c.a);
}`,
    blending: T.NoBlending,
    depthTest: false,
    depthWrite: false,
  })
  constructor(gl: T.WebGLRenderer, room: T.WebGLRenderTarget) {
    this.plain = software(gl)
    gl.shadowMap.enabled = true
    gl.shadowMap.type = this.plain ? T.PCFShadowMap : T.BasicShadowMap
    this.scene.environment = room.texture
    for (const light of [this.key, this.sky]) {
      light.castShadow = true
      light.shadow.mapSize.setScalar(this.plain ? 1024 : 1536)
      light.shadow.bias = -0.0008
      light.shadow.normalBias = 0.012
      this.scene.add(light, light.target)
    }
    if (this.plain) this.sky.castShadow = false
    const view = this.sky.shadow.camera
    Object.assign(view, { left: -12, right: 12, top: 12, bottom: -12, near: 1, far: 60 })
    Object.assign(this.key.shadow.camera, { near: 8, far: 45 })
    this.plane.frustumCulled = false
    this.flat.add(this.plane)
  }
  // The center opens up while a piece is on its way there.
  urgent = false
  // Leaves a slow device time for taps between two passes.
  get rest() {
    return this.slow ? 300 : 0
  }
  // One plain pass with one soft shadow.
  readonly plain: boolean
  get finished() {
    return this.done >= this.total
  }
  begin(group: T.Object3D, camera: T.OrthographicCamera, w: number, h: number, passes: number) {
    if (this.pass?.width !== w || this.pass.height !== h) {
      this.release()
      const linear = { type: T.HalfFloatType, minFilter: T.NearestFilter, magFilter: T.NearestFilter }
      this.pass = new T.WebGLRenderTarget(w, h, { ...linear, samples: this.plain ? 4 : 0 })
      this.sum = new T.WebGLRenderTarget(w, h, { ...linear, depthBuffer: false })
      if (this.picture?.width !== w || this.picture.height !== h) {
        this.picture?.dispose()
        this.picture = new T.WebGLRenderTarget(w, h, {
          depthBuffer: false,
          minFilter: T.NearestFilter,
          magFilter: T.NearestFilter,
        })
        this.output.value = null
      }
    }
    this.scene.add(group)
    // The second glossy layer costs a processor over a second and hardly shows on the table.
    if (this.plain)
      group.traverse((o) => {
        if (o instanceof T.Mesh && o.material instanceof T.MeshPhysicalMaterial) o.material.clearcoat = 0
      })
    this.camera.copy(camera)
    this.done = this.last = this.spent = this.gaps = 0
    this.total = this.plain ? 1 : passes
  }
  compile(gl: T.WebGLRenderer) {
    this.aim(0)
    gl.setRenderTarget(this.pass!)
    const ready = gl.compileAsync(this.scene, this.camera)
    gl.setRenderTarget(null)
    return ready
  }
  private aim(i: number) {
    const [u, v] = this.plain ? [0, 1] : spread(i)
    // The key light is a round softbox close enough to shade across the board.
    const r = 2.7 * Math.sqrt(u),
      a = 2 * Math.PI * v
    this.key.position.set(-11 + r * Math.cos(a), 12.5 + r * Math.sin(a), 16)
    this.key.intensity = 32
    // The rest of the light comes from everywhere above. It stays clear of the
    // one direction that would mirror straight into the camera.
    const z = 0.17 + 0.62 * v,
      side = Math.sqrt(1 - z * z),
      b = 2 * Math.PI * ((u + v * 3.17) % 1)
    this.sky.position.set(Math.cos(b) * side, Math.sin(b) * side, z).multiplyScalar(30)
    this.sky.intensity = 1.25
    const [x, y] = this.plain ? [0.5, 0.5] : spread(i + 7)
    const { width, height } = this.pass!
    this.camera.setViewOffset(width, height, x - 0.5, y - 0.5, width, height)
  }
  private last = 0
  private spent = 0
  private gaps = 0
  private slow = false
  step(gl: T.WebGLRenderer, count: number) {
    if (!this.pass || !this.sum) return
    // A device that needs this long for one pass, such as one without a graphics
    // chip, gets a plainer picture instead of a busy second. The average decides: one long
    // gap is only the page loading or a piece on its way.
    const now = performance.now()
    if (this.done > 1) {
      this.spent += Math.min(400, Math.max(0, now - this.last - this.rest))
      this.gaps++
      if (this.spent > 600) {
        this.slow = this.spent / this.gaps > 70
        if (this.slow) this.total = this.done
      }
    }
    this.last = now
    for (let k = 0; k < count && !this.finished; k++) {
      this.aim(this.done)
      gl.setRenderTarget(this.pass)
      gl.clear()
      gl.render(this.scene, this.camera)
      this.add.uniforms.image.value = this.pass.texture
      this.add.blendAlpha = 1 / (this.done + 1)
      this.draw(gl, this.add, this.sum)
      this.done++
    }
  }
  // Publish the average so far. Switching the picture is free for the match.
  show(gl: T.WebGLRenderer) {
    if (!this.sum || !this.picture) return
    this.develop.uniforms.image.value = this.sum.texture
    this.draw(gl, this.develop, this.picture)
    this.output.value = this.picture.texture
    if (this.finished) this.release()
  }
  private draw(gl: T.WebGLRenderer, material: T.ShaderMaterial, target: T.WebGLRenderTarget) {
    this.plane.material = material
    const auto = gl.autoClear
    gl.autoClear = false
    gl.setRenderTarget(target)
    gl.render(this.flat, this.camera)
    gl.setRenderTarget(null)
    gl.autoClear = auto
  }
  private release() {
    this.pass?.dispose()
    this.sum?.dispose()
    this.pass = this.sum = undefined
  }
  dispose() {
    this.release()
    this.picture?.dispose()
    this.output.value = null
    this.key.dispose()
    this.sky.dispose()
    this.add.dispose()
    this.develop.dispose()
    this.plane.geometry.dispose()
  }
}
