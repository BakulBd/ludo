import { existsSync, readdirSync } from 'node:fs'
import { resolve } from 'node:path'

/** The files that Vite built, each with a fingerprint in its name. */
export const assets = resolve('web/dist/assets')
export const files = new Set(existsSync(assets) ? readdirSync(assets) : [])
/** The address of a built file, such as built('roll', 'webp'). Nothing before the first build. */
export function built(name: string, type: string) {
  const file = [...files].find((f) => f.startsWith(name + '-') && f.endsWith('.' + type))
  return file && '/assets/' + file
}
