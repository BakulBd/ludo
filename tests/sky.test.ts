import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { pixels } from '../web/src/sky-fallback.ts'

test('Rust textures match the fallback byte for byte after resize and buffer reuse', async () => {
  const bytes = readFileSync(new URL('../web/src/sky.wasm', import.meta.url))
  const { instance } = await WebAssembly.instantiate(bytes)
  const { memory, render } = instance.exports as {
    memory: WebAssembly.Memory
    render: (height: number, side: number) => number
  }
  assert.equal(render(861, 0), 0)
  assert.equal(render(0, 1081), 0)
  assert.equal(render(-1, 0), 0)
  for (const [height, size] of [
    [860, 440],
    [248, 512],
    [1, 80],
  ]) {
    const { cloud, planet } = pixels(height, size)
    for (const [h, s, expected] of [
      [height, 0, cloud],
      [0, size, planet],
    ] as const) {
      const ptr = render(h, s)
      assert(ptr > 0)
      const image = new Uint8Array(memory.buffer, ptr, expected.length)
      assert.equal(Buffer.compare(new Uint8Array(expected.buffer), image), 0)
    }
  }
})
