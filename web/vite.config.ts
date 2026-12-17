import { defineConfig } from 'vite'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
export default defineConfig({
  server: {
    proxy: { '/api': 'http://localhost:3000', '/socket.io': { target: 'http://localhost:3000', ws: true } },
  },
  build: { chunkSizeWarningLimit: 1050 },
  plugins: [
    {
      name: 'orbit-offline',
      apply: 'build',
      enforce: 'post',
      generateBundle(_, bundle) {
        const paths = [
          '/',
          '/orbit.svg',
          ...Object.keys(bundle)
            // Font subsets for scripts this game never shows, and the admin panel, load on demand only.
            .filter(
              (n) =>
                n.startsWith('assets/') &&
                !/-(devanagari|cyrillic|cyrillic-ext|vietnamese)-|^assets\/admin-/.test(n),
            )
            .map((n) => '/' + n),
        ]
        const src = readFileSync(new URL('./worker.js', import.meta.url), 'utf8')
        const hash = createHash('sha256')
          .update(JSON.stringify(paths))
          .update(src)
          .update(readFileSync(new URL('./index.html', import.meta.url)))
          .digest('hex')
          .slice(0, 16)
        this.emitFile({
          type: 'asset',
          fileName: 'sw.js',
          source: 'const shell=' + JSON.stringify(paths) + ',version="orbit-shell-' + hash + '";\n' + src,
        })
      },
    },
  ],
})
