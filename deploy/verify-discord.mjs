// Run from a trusted host with Node 24. No Discord credentials or real accounts needed.
import assert from 'node:assert/strict'
import { randomBytes, createHash } from 'node:crypto'
import { get } from 'node:https'
import { compareReleases } from './check-assets.mjs'
const origin = 'https://ludo.cloudclone.io'
const base = new URL(process.argv[2] || origin)
assert.equal(base.protocol, 'https:')
const application = '1583509243405795360'
async function check(path, expected) {
  const r = await fetch(new URL(path, base), { redirect: 'error', signal: AbortSignal.timeout(10000) })
  assert.equal(r.status, 200, path + ' returned ' + r.status)
  const html = await r.text()
  assert(html.includes(expected), 'Missing page content on ' + path)
  assert(!r.headers.has('set-cookie'), 'Public page set a cookie')
  return r.headers
}
await check('/health', '"ok":true')
const home = await check('/', 'Orbit Ludo')
assert.equal(home.get('x-frame-options'), 'DENY')
for (const [path, text] of [
  ['terms', 'Terms of Service'],
  ['privacy', 'Privacy Policy'],
  ['discord', 'https://discord.com/oauth2/authorize?client_id=' + application],
]) {
  await check('/' + path, text)
  if (path !== 'discord') await check('/' + path, 'href="https://www.bakul.tech/contact"')
}
await check('/discord', 'https://discord.com/activities/' + application)
// The style file has a new name in every release. Follow the link that is on the page.
const page = await (await fetch(new URL('/terms', base), { signal: AbortSignal.timeout(10000) })).text()
const styles = page.match(/<link rel="stylesheet" href="([^"]+)">/)?.[1]
assert(styles, 'The public pages have no style file')
await check(styles, 'color-scheme')
const frame = await check('/?instance_id=i-check&frame_id=test&platform=desktop', 'Orbit Ludo')
assert(!frame.has('x-frame-options'))
assert(frame.get('content-security-policy')?.includes('frame-ancestors https://discord.com'))
const r = await fetch(new URL('/api/discord/exchange', base), {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', Origin: 'https://' + application + '.discordsays.com' },
  body: '{}',
  signal: AbortSignal.timeout(10000),
  redirect: 'error',
})
assert.equal(
  r.status,
  400,
  r.status === 503 ? 'Configure the Discord environment variables' : 'Unexpected exchange status ' + r.status,
)
console.log('HTTPS, public links, frame policy and exchange configuration passed')
const proxy = 'https://' + application + '.discordsays.com'
async function upgrade(target, source) {
  const key = randomBytes(16).toString('base64')
  const expected = createHash('sha1')
    .update(key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11')
    .digest('base64')

  await new Promise((resolve, reject) => {
    const req = get(new URL('/socket.io/?EIO=4&transport=websocket', target), {
      headers: {
        Origin: source,
        Connection: 'Upgrade',
        Upgrade: 'websocket',
        'Sec-WebSocket-Version': '13',
        'Sec-WebSocket-Key': key,
      },
      signal: AbortSignal.timeout(10000),
    })
    req.on('upgrade', (res, socket) => {
      socket.destroy()
      if (res.statusCode === 101 && res.headers['sec-websocket-accept'] === expected) resolve()
      else reject(Error('Invalid WebSocket handshake'))
    })
    req.on('error', reject)
    req.on('response', (res) => {
      res.resume()
      reject(Error('Upgrade failed ' + res.statusCode))
    })
  })
}
await Promise.all([upgrade(base, origin), upgrade(base, proxy)])
console.log('Both direct WSS origins upgraded')
if (base.origin === origin) {
  const result = await compareReleases(origin, proxy, process.env.EXPECT_REVISION)
  await upgrade(proxy, proxy)
  console.log('Real Discord proxy WSS passed. Matching release and SHA-256 assets', result)
}
