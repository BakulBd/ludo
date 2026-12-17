// Keep the same artwork when workers or WebAssembly are blocked.
export function pixels(height: number, size: number) {
  let seed = 115
  const rng = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296
  const noise = Float32Array.from({ length: 65536 }, rng)
  function n(x: number, y: number) {
    const i = Math.floor(x),
      j = Math.floor(y),
      u = x - i,
      v = y - j
    const at = (a: number, b: number) => noise[(a & 255) + 256 * (b & 255)]
    return (
      (at(i, j) * (1 - u) + at(i + 1, j) * u) * (1 - v) + (at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u) * v
    )
  }

  const mist = { width: 480, height }
  const img = new Uint8ClampedArray(height * 480 * 4)
  for (let x = 0; x < mist.width; x++)
    for (let y = 0; y < mist.height; y++) {
      const t = y / mist.height + x / 560 - 1.08
      const f =
        n(x * 0.012, y * 0.014) * 0.47 +
        n(x * 0.026, y * 0.026) * 0.3 +
        n(x * 0.082, y * 0.082) * 0.13 +
        n(x * 0.33, y * 0.33) * 0.1
      img.set([122, 88, 204, Math.max(0, (f - 0.32) * 158) * Math.exp(-16 * t * t)], (y * 480 + x) * 4)
    }
  const data = new Uint8ClampedArray(size * size * 4)
  seed = 515
  for (let i = 0; i < size; i++)
    for (let j = 0; j < size; j++) {
      const a = (2 * i) / size - 1,
        b = (2 * j) / size - 1,
        s = 1 - a * a - b * b
      if (s <= 0) continue
      const z = Math.sqrt(s),
        k = (a * 0.4 + b * 0.91 + z * 0.22) * 20
      const f = n(a * 9, k * 2) + n(a * 3, k) * 2 + n(a * 20, k * 6) * 0.43
      const band = n(a * 3, k + f * 0.88) + n(a * 8, k * 4 + f * 2) * 0.4 + rng() * 0.11
      const lit = Math.max(0, -a * 0.69 - b * 0.66 + z * 0.2)
      const rim = (1 - z) ** 3
      const v = lit * (0.7 + band * 0.29) + rim * (0.25 + lit * 0.6)
      data.set(
        [26 + 152 * v + rim * 37, 21 + 133 * v + rim * 48, 65 + 181 * v + rim * 48, 255],
        (j * size + i) * 4,
      )
    }

  return { cloud: img, planet: data }
}
