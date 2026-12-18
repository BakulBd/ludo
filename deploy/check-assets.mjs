import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'

export async function compareReleases(site, proxy, expected, request = fetch) {
  if (expected) assert.match(expected, /^[a-f0-9]{40}$/)
  const read = async (origin, path, contentType) => {
    const url = new URL(path, origin)
    const r = await request(url, { redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(15000) })
    assert.equal(r.status, 200, url.href + ' returned ' + r.status)
    assert.match(r.headers.get('content-type') || '', contentType, url.href)
    return r
  }
  async function release(origin) {
    const h = await read(origin, '/health', /application\/json/)
    const { ok, revision } = await h.json()
    assert.equal(ok, true)
    assert.match(revision, /^(local|[a-f0-9]{40})$/, 'Invalid revision at ' + origin)
    if (expected) assert.equal(revision, expected, origin + ' is not on ' + expected)
    const embedded = origin === proxy
    const r = await read(
      origin,
      embedded ? '/?instance_id=i-check&frame_id=check&platform=desktop' : '/',
      /text\/html/,
    )
    if (embedded) assert(!r.headers.has('x-frame-options'), 'Discord launch blocked by X-Frame-Options')
    const html = await r.text()
    const files = [
      ...new Set([...html.matchAll(/(?:src|href)="(\/assets\/[\w-]+\.(?:js|css))"/g)].map((m) => m[1])),
    ].sort()
    assert(
      files.some((f) => f.endsWith('.css')) && files.some((f) => f.endsWith('.js')),
      origin + ' has no game entrypoint',
    )
    return { revision, files }
  }
  const [web, activity] = await Promise.all([release(site), release(proxy)])
  assert.deepEqual(activity, web, 'Discord and web versions differ')
  const extra = new Set()
  async function compare(path, entry) {
    const mime = path.endsWith('.css') ? /text\/css/ : /javascript/
    const bodies = await Promise.all(
      [site, proxy].map(async (origin) => {
        const res = await read(origin, path, mime)
        return Buffer.from(await res.arrayBuffer())
      }),
    )
    assert(bodies[0].length > 0, path + ' is empty')
    const digest = (b) => createHash('sha256').update(b).digest('hex')
    assert.equal(digest(bodies[1]), digest(bodies[0]), 'Asset mismatch at ' + path)
    if (entry && path.endsWith('.js'))
      for (const m of bodies[0]
        .toString('utf8')
        .matchAll(/\b((?:discord|dice|scene|models|sky-worker)-[\w-]+\.js)\b/g))
        extra.add('/assets/' + m[1])
  }
  await Promise.all(web.files.map((path) => compare(path, true)))
  assert(
    [...extra].some((f) => f.startsWith('/assets/discord-')),
    'Missing Discord SDK chunk',
  )
  await Promise.all([...extra].map((path) => compare(path, false)))
  return { revision: web.revision, assets: web.files.length + extra.size }
}
