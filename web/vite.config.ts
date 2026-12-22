import { defineConfig } from 'vite'
import { createHash } from 'node:crypto'
import { copyFileSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { brotliCompressSync, constants, gzipSync } from 'node:zlib'

export default defineConfig({
  server: {
    proxy: {
      '/api': 'http://localhost:3000',
      '/preview.mp4': 'http://localhost:3000',
      '/orbit_ludo.png': 'http://localhost:3000',
      '^/(privacy|terms|discord|guide)([/?]|$)': 'http://localhost:3000',
      '/portraits': 'http://localhost:3000',
      '/socket.io': { target: 'http://localhost:3000', ws: true },
    },
  },
  build: {
    chunkSizeWarningLimit: 1050,
    // Short recordings would otherwise be packed into the start script as text. Nobody needs them before a tap.
    assetsInlineLimit: (file) => (file.endsWith('.mp3') ? false : undefined),
    // The styles of the public pages (server/pages.ts) share the fonts of the game.
    rolldownOptions: {
      input: {
        index: resolve(import.meta.dirname, 'index.html'),
        pages: resolve(import.meta.dirname, 'src/pages.css'),
      },
    },
  },
  plugins: [
    {
      name: 'orbit-offline',
      apply: 'build',
      enforce: 'post',
      // Encode the final bytes on the build host. Only canonical paths belong in
      // the offline shell, so each browser caches just its negotiated version.
      writeBundle({ dir }, bundle) {
        if (!dir) return
        // The public guide and Discord use the same artwork. Neither file belongs in the offline game shell.
        for (const name of ['orbit_ludo.png', 'preview.mp4'])
          copyFileSync(new URL('../docs/discord/' + name, import.meta.url), resolve(dir, name))
        for (const name of Object.keys(bundle)) {
          if (!/^assets\/[\w-]+\.(js|css)$/.test(name)) continue
          const file = resolve(dir, name)
          const bytes = readFileSync(file)
          writeFileSync(file + '.gz', gzipSync(bytes, { level: 9 }))
          writeFileSync(
            file + '.br',
            brotliCompressSync(bytes, {
              params: { [constants.BROTLI_PARAM_QUALITY]: 9 },
            }),
          )
        }
      },
      generateBundle(_, bundle) {
        const paths = [
          '/',
          '/orbit.svg',
          ...Object.keys(bundle)
            // Supplementary fonts for names in other scripts and the private
            // admin panel load only when requested.
            .filter(
              (n) =>
                n.startsWith('assets/') &&
                !/-(devanagari|cyrillic|cyrillic-ext|vietnamese|latin-ext)-|^assets\/(admin-|discord-|diagnostics-|pages-)/.test(
                  n,
                ),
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
