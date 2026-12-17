import source from './sky.wasm?url&inline'

type Sky = { memory: WebAssembly.Memory; render: (height: number, size: number) => number }
const moduleReady = fetch(source)
  .then((r) => r.arrayBuffer())
  .then((bytes) => WebAssembly.instantiate(bytes))
  .then(({ instance }) => instance.exports as Sky)
  .catch(() => undefined)

self.onmessage = async ({ data: { height, size, index } }) => {
  const sky = await moduleReady
  if (!sky) {
    self.postMessage({ index, unavailable: true })
    return
  }
  // Copy out before reusing Rust's scratch buffer. Both transfers to the main
  // thread are zero-copy. The worker sleeps between viewport changes.
  const raster = (h: number, side: number) => {
    const length = 4 * (h * 480 + side * side)
    if (!length) return new Uint8ClampedArray(0)
    const ptr = sky.render(h, side)
    if (!ptr) throw new RangeError('Sky dimensions')
    return new Uint8ClampedArray(sky.memory.buffer, ptr, length).slice()
  }
  const cloud = raster(height, 0),
    planet = raster(0, size)
  self.postMessage({ index, cloud, planet }, { transfer: [cloud.buffer, planet.buffer] })
}
