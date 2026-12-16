import assert from 'node:assert/strict'
import { io } from 'socket.io-client'
import { randomUUID } from 'node:crypto'
const base = 'http://127.0.0.1:' + (process.env.APP_PORT || 5050),
  origin = 'https://' + (process.env.DOMAIN || 'ludo.cloudclone.io')
assert.equal((await (await fetch(base + '/health')).json()).ok, true)
const worker = await (await fetch(base + '/sw.js')).text()
const shell = JSON.parse(worker.match(/^const shell=(\[.*?\]),version=/)[1])
assert(shell.includes('/') && shell.some((path) => path.startsWith('/assets/scene-')))
for (const path of shell) {
  assert(path === '/' || path === '/orbit.svg' || path.startsWith('/assets/'))
  const asset = await fetch(base + path, { method: 'HEAD' })
  assert.equal(asset.status, 200, path)
}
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
