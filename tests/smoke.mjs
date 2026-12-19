import assert from 'node:assert/strict'
import { io } from 'socket.io-client'
import { randomUUID } from 'node:crypto'
const base = 'http://127.0.0.1:' + (process.env.APP_PORT || 5050),
  origin = 'https://' + (process.env.DOMAIN || 'ludo.cloudclone.io')
const health = await fetch(base + '/health')
assert.equal(health.headers.get('cache-control'), 'no-store')
const { ok, revision } = await health.json()
assert.equal(ok, true)
if (process.env.EXPECT_REVISION) assert.equal(revision, process.env.EXPECT_REVISION)
const root = 'https://ludo.cloudclone.io/'
const home = await fetch(base)
assert.equal(home.headers.get('x-robots-tag'), null)
const html = await home.text()
assert(html.includes('rel="canonical" href="' + root + '"'))
for (const attr of ['og:image', 'twitter:image']) {
  assert(html.includes('"' + attr + '" content="' + root + 'preview.jpg"'))
}
assert.match(html, /no signup game/i)
assert.match(html, /no ads/i)
const graph = JSON.parse(html.match(/<script type="application\/ld\+json">([^<]+)<\/script>/)[1])['@graph']
const game = graph.find((item) => item['@type'] === 'VideoGame')
assert.equal(game.isAccessibleForFree, true)
assert.equal(game.url, root)
assert.equal((await fetch(base + '/preview.jpg')).headers.get('content-type'), 'image/jpeg')
assert((await (await fetch(base + '/robots.txt')).text()).includes('Sitemap: ' + root + 'sitemap.xml'))
const sitemap = await (await fetch(base + '/sitemap.xml')).text()
assert.deepEqual(
  [...sitemap.matchAll(/<loc>(.*?)<\/loc>/g)].map((m) => m[1]),
  [
    '',
    'bn',
    'discord',
    'discord?lang=bn',
    'terms',
    'terms?lang=bn',
    'privacy',
    'privacy?lang=bn',
    'guide',
    'guide?lang=bn',
  ].map((p) => root + p),
)
for (const [, canonical] of sitemap.matchAll(/<loc>(.*?)<\/loc>/g)) {
  const url = new URL(canonical)
  const bn = url.pathname === '/bn' || url.searchParams.get('lang') === 'bn'
  const res = await fetch(base + url.pathname + url.search, {
    headers: { 'User-Agent': 'Discordbot/2.0' },
    redirect: 'error',
  })
  const body = await res.text()
  assert.equal(res.status, 200)
  assert(!res.headers.has('x-robots-tag') && !res.headers.has('set-cookie'))
  assert(body.includes('<html lang="' + (bn ? 'bn' : 'en') + '"'))
  assert(body.includes('rel="canonical" href="' + canonical + '"'))
  assert(body.includes('property="og:url" content="' + canonical + '"'))
  for (const field of [
    'og:title',
    'og:description',
    'og:site_name',
    'og:type',
    'og:image',
    'og:image:alt',
    'og:image:width',
    'og:image:height',
    'twitter:card',
    'twitter:title',
    'twitter:image',
    'twitter:image:alt',
  ]) {
    assert.equal(body.split('="' + field + '"').length, 2, canonical + ' ' + field)
  }
  for (const language of ['en', 'bn', 'x-default']) assert(body.includes('hreflang="' + language + '"'))
  assert(body.includes('property="og:locale" content="' + (bn ? 'bn_BD' : 'en_US') + '"'))
  if (bn)
    for (const name of ['description', 'og:title', 'og:description', 'og:image:alt', 'twitter:description']) {
      const value = body
        .split('="' + name + '"')[1]
        .split('content="')[1]
        .split('"')[0]
      assert.match(value, /[\u0980-\u09ff]/, name)
    }
  if (url.pathname === '/discord')
    assert(body.includes('href="https://discord.com/activities/1583509243405795360"'))
  if (url.pathname === '/bn') {
    const schema = JSON.parse(body.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1])
    assert.equal(schema['@graph'].find((entry) => entry['@type'] === 'VideoGame').url, canonical)
    assert(body.includes('<title>বন্ধুদের'))
  }
}
for (const [file, content] of [
  ['/preview.mp4', 'video/mp4'],
  ['/orbit_ludo.png', 'image/png'],
]) {
  const res = await fetch(base + file, { headers: { Range: 'bytes=0-63' } })
  assert.equal(res.status, 206)
  assert.equal(res.headers.get('content-type'), content)
  assert.equal((await res.arrayBuffer()).byteLength, 64)
}
for (const path of ['/terms', '/privacy', '/discord', '/pages.css']) {
  const page = await fetch(base + path)
  assert(page.ok && !page.headers.has('set-cookie'))
  if (path !== '/pages.css') {
    const html = await page.text()
    assert(html.includes('href="' + root.slice(0, -1) + path + '"'))
    if (path !== '/discord')
      assert(html.includes('https://www.bakul.tech/contact') && !html.includes('mailto:'))
  }
}
assert.equal(home.headers.get('x-frame-options'), 'DENY')
const launch = await fetch(base + '/?frame_id=smoke&instance_id=i-test&platform=desktop')
assert.equal(launch.status, 200)
assert.equal(launch.headers.get('x-frame-options'), null)
assert.match(launch.headers.get('content-security-policy'), /frame-ancestors https:\/\/discord\.com/)
assert.equal(launch.headers.get('cache-control'), 'no-store')
const exchange = await fetch(base + '/api/discord/exchange', {
  method: 'POST',
  headers: { origin, 'Content-Type': 'application/json' },
  body: '{}',
})
assert([400, 503].includes(exchange.status))
for (const route of ['/admin', '/r/ABCDEF', '/api/resume', '/health']) {
  assert.equal((await fetch(base + route)).headers.get('x-robots-tag'), 'noindex, nofollow', route)
}
console.log('Public metadata, social card, sitemap and private routes verified')
const worker = await (await fetch(base + '/sw.js')).text()
const shell = JSON.parse(worker.match(/^const shell=(\[.*?\]),version=/)[1])
assert(!shell.some((path) => path.startsWith('/assets/discord-')))
assert(shell.includes('/') && shell.some((path) => path.startsWith('/assets/scene-')))
for (const path of shell) {
  assert(path === '/' || path === '/bn' || path === '/orbit.svg' || path.startsWith('/assets/'))
  const asset = await fetch(base + path, { method: 'HEAD' })
  assert.equal(asset.status, 200, path)
  assert.equal(asset.headers.get('cache-control')?.includes('immutable'), path.startsWith('/assets/'))
}
const bundle = shell.find((path) => path.startsWith('/assets/models-'))
assert(bundle)
const plain = await fetch(base + bundle, { headers: { 'Accept-Encoding': 'identity' } })
const original = await plain.text()
assert.equal(plain.headers.get('content-encoding'), null)
for (const codec of ['br', 'gzip']) {
  const response = await fetch(base + bundle, { headers: { 'Accept-Encoding': codec } })
  assert.equal(response.headers.get('content-encoding'), codec)
  assert.match(response.headers.get('vary'), /Accept-Encoding/i)
  assert.match(response.headers.get('content-type'), /javascript/)
  assert(Number(response.headers.get('content-length')) < Buffer.byteLength(original) / 2)
  assert.equal((await response.text()) === original, true)
}
console.log('Compressed 3D bundles verified against original')
console.log('Offline shell verified', shell.length, 'public files')
assert.equal((await fetch(base + '/admin')).status, 200)
assert.equal((await fetch(base + '/api/admin/report')).status, 401)
const r = await fetch(base + '/api/session', { method: 'POST', headers: { origin } })
assert.equal(r.status, 200)
const cookie = r.headers.get('set-cookie')
for (const key of ['Secure', 'HttpOnly', 'SameSite=Lax']) assert(cookie.includes(key))
const s = io(base, {
  transports: ['websocket'],
  extraHeaders: { Origin: origin, Cookie: cookie.split(';')[0] },
  reconnection: false,
})
try {
  const out = await s
    .timeout(4000)
    .emitWithAck('command', { cmd: 'create', name: 'Smoke', action: randomUUID() })
  assert.equal(out.state.players[3].name, 'Smoke')
  console.log('Health, session, private admin, HTTPS origin and room creation passed')
} finally {
  s.disconnect()
}

if (process.env.SMOKE_OWNER) {
  const login = await fetch(base + '/api/admin/login', {
    method: 'POST',
    headers: { origin, 'content-type': 'application/json' },
    body: JSON.stringify({ username: 'Bakul', password: process.env.SMOKE_OWNER }),
  })
  assert.equal(login.status, 200)
  const cookie = login.headers.get('set-cookie').split(';')[0]
  for (const path of ['history?q=staging', 'chat?q=staging', 'outcomes']) {
    const response = await fetch(base + '/api/admin/' + path, { headers: { cookie } })
    assert.equal(response.status, 200, path)
    const data = await response.json()
    assert(Array.isArray(path === 'outcomes' ? data.rows : data.items))
  }
  assert.equal(
    (await fetch(base + '/api/admin/logout', { method: 'POST', headers: { origin, cookie } })).status,
    200,
  )
  console.log('Bundled read-only worker, owner session and counters passed')
}
