import { defineConfig } from 'vite'
import { createHash } from 'node:crypto'
import { copyFileSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { brotliCompressSync, constants, gzipSync } from 'node:zlib'
// Keep one game entry point. Generate translated metadata at build time for
// link unfurlers and crawlers that do not execute the game's JavaScript.
function bengaliPage(html: string) {
  const title = 'বন্ধুদের সঙ্গে ফ্রি অনলাইন লুডু খেলুন | Orbit Ludo'
  const desc =
    'ওয়েব বা Discord-এ ব্যক্তিগত রুমে ২–৪ জন মিলে থ্রিডি লুডু খেলুন। দল বেঁধে, কম্পিউটারের সঙ্গে বা এক ফোনে অফলাইনেও খেলুন। নিবন্ধন লাগে না, বিজ্ঞাপনও নেই।'
  const alt = 'মহাকাশের পটভূমিতে চার রঙের গুটি আর পাশাসহ Orbit Ludo বোর্ড'
  const url = 'https://ludo.cloudclone.io/bn'
  const local = html
    .replace('<html lang="en"', '<html lang="bn"')
    .replace(/<title>[^<]+<\/title>/, '<title>' + title + '</title>')
    .replace(/(<link rel="canonical" href=")[^"]+/, '$1' + url)
    .replace(/(<meta\s+(?:name|property)="([\w:]+)"\s+content=")[^"]+/g, (tag, prefix, field) => {
      const values: Record<string, string> = {
        description: desc,
        'og:title': title,
        'twitter:title': title,
        'og:description': desc,
        'twitter:description': desc,
        'og:url': url,
        'og:locale': 'bn_BD',
        'og:locale:alternate': 'en_US',
        'og:image:alt': alt,
        'twitter:image:alt': alt,
      }
      return Object.hasOwn(values, field) ? prefix + values[field] : tag
    })
    .replace(/(<script type="application\/ld\+json">)([\s\S]*?)<\/script>/, (_, open, json) => {
      const data = JSON.parse(json)
      const game = data['@graph'].find((entry: { '@type': string }) => entry['@type'] === 'VideoGame')
      Object.assign(game, { description: desc, url })
      game.softwareHelp.url = 'https://ludo.cloudclone.io/discord?lang=bn'
      return open + JSON.stringify(data) + '</script>'
    })
    .replace(
      /<h1>Orbit Ludo<\/h1>[\s\S]+?<\/nav>/,
      `<h1>Orbit Ludo</h1><p>${desc}</p>
      <p>খেলা শুরু করতে জাভাস্ক্রিপ্ট চালু করুন।</p>
      <nav><a href="/guide?lang=bn">খেলার নিয়ম</a> <a href="/discord?lang=bn">Discord-এ খেলুন</a> <a href="/privacy?lang=bn">গোপনীয়তা</a> <a href="/terms?lang=bn">শর্ত</a></nav>`,
    )
  if (!local.includes('property="og:url" content="' + url + '"') || !local.includes('<html lang="bn"'))
    throw Error('Missing Bengali game metadata')
  return local
}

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
  build: { chunkSizeWarningLimit: 1050 },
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
        writeFileSync(resolve(dir, 'bn.html'), bengaliPage(readFileSync(resolve(dir, 'index.html'), 'utf8')))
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
          '/bn',
          '/orbit.svg',
          ...Object.keys(bundle)
            // Both UI languages are available offline. Supplementary fonts for
            // other names and the private admin panel load only when requested.
            .filter(
              (n) =>
                n.startsWith('assets/') &&
                !/-(devanagari|cyrillic|cyrillic-ext|vietnamese|latin-ext)-|^assets\/(admin-|discord-|noto-sans-bengali-latin-)/.test(
                  n,
                ),
            )
            .map((n) => '/' + n),
        ]
        const src = readFileSync(new URL('./worker.js', import.meta.url), 'utf8')
        const hash = createHash('sha256')
          .update(JSON.stringify(paths))
          .update(src)
          .update(bengaliPage.toString())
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
