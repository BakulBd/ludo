import test from 'node:test'
import assert from 'node:assert/strict'
import { compareReleases } from '../deploy/check-assets.mjs'

const site = 'https://web.example',
  proxy = 'https://activity.example'
const sha = 'a'.repeat(40)
function fixture(change = {}) {
  return async (url) => {
    const edits = url.origin === proxy ? change : {}
    if (url.pathname === '/health') return Response.json({ ok: true, revision: edits.revision ?? sha })
    if (url.pathname === '/')
      return new Response(
        '<link href="/assets/index-1.css"><script src="/assets/index-' +
          (edits.version ?? '1') +
          '.js"></script>',
        { headers: { 'content-type': 'text/html', ...edits.headers } },
      )
    const css = url.pathname.endsWith('.css')
    let text = css ? 'body{}' : url.pathname.includes('index') ? 'import("./discord-1.js")' : 'console.log(1)'
    if (url.pathname === edits.file) text = 'unexpected'
    return new Response(text, { headers: { 'content-type': css ? 'text/css' : 'application/javascript' } })
  }
}
test('deployment compares entry files and the lazy Discord chunk through both hosts', async () => {
  assert.deepEqual(await compareReleases(site, proxy, sha, fixture()), { assets: 3, revision: sha })
})
test('deployment rejects a wrong release, stale HTML, altered JS or CSS and broken framing', async () => {
  for (const edits of [
    { revision: 'b'.repeat(40) },
    { version: '0' },
    { file: '/assets/index-1.css' },
    { file: '/assets/discord-1.js' },
    { headers: { 'x-frame-options': 'DENY' } },
  ]) {
    await assert.rejects(compareReleases(site, proxy, sha, fixture(edits)), assert.AssertionError)
  }
  await assert.rejects(compareReleases(site, proxy, 'b'.repeat(40), fixture()), /not on/)
})
