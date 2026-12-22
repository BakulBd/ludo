import * as T from 'three'

export type Bench = {
  gpu: string
  picture: string
  bake: string
  frame: number
  costs: Record<string, number>
}
// Times real frames of the current match view, then leaves out one part at a
// time. Reading a pixel back waits for the graphics chip, so the numbers include it.
export async function bench(
  gl: T.WebGLRenderer,
  scene: T.Scene,
  camera: T.Camera,
  parts: Record<string, (T.Object3D | undefined)[]>,
): Promise<Bench> {
  const ctx = gl.getContext()
  const pixel = new Uint8Array(4)
  const breathe = () => new Promise(requestAnimationFrame)
  const measure = async () => {
    const runs: number[] = []
    for (let i = 0; i < 7; i++) {
      await breathe()
      const start = performance.now()
      for (let k = 0; k < 8; k++) gl.render(scene, camera)
      ctx.readPixels(0, 0, 1, 1, ctx.RGBA, ctx.UNSIGNED_BYTE, pixel)
      runs.push((performance.now() - start) / 8)
    }
    return runs.sort((a, b) => a - b)[3]
  }
  const round = (ms: number) => Math.round(ms * 100) / 100
  const frame = await measure()
  const costs: Record<string, number> = {}
  for (const [name, objects] of Object.entries(parts)) {
    const shown = objects.filter((o): o is T.Object3D => !!o?.visible)
    for (const o of shown) o.visible = false
    costs[name] = round(Math.max(0, frame - (await measure())))
    for (const o of shown) o.visible = true
  }
  const info = ctx.getExtension('WEBGL_debug_renderer_info')
  return {
    gpu: String(info ? ctx.getParameter(info.UNMASKED_RENDERER_WEBGL) : 'unknown'),
    picture: ctx.drawingBufferWidth + ' × ' + ctx.drawingBufferHeight,
    bake: gl.domElement.dataset.baked ?? 'not finished',
    frame: round(frame),
    costs,
  }
}
