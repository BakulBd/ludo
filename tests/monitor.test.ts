import assert from 'node:assert/strict'
import test from 'node:test'
import { monitor, describeLink } from '../server/monitor.ts'
import type { Server, Socket } from 'socket.io'

test('timeout, missing and non-adjacent samples do not become zero latency or jitter', () => {
  assert.deepEqual(describeLink([]), { average: null, jitter: null, timeouts: 0 })
  assert.deepEqual(describeLink([null, null]), { average: null, jitter: null, timeouts: 2 })
  assert.deepEqual(describeLink([30, 50, null, 120, 80]), { average: 70, jitter: 30, timeouts: 1 })
})
test('a missing ack counts as a timeout and repeated reports share a single probe', (t) => {
  const sockets = new Map<string, Socket>()
  const metrics = monitor({
    sockets: { sockets, adapter: { rooms: new Map([['room', new Set(['session'])]]) } },
  } as unknown as Server)
  t.after(metrics.close)
  let sent = 0
  let reply: (e: Error) => void
  const s = {
    connected: true,
    handshake: { issued: Date.now() },
    data: { uid: 'example' },
    timeout(ms: number) {
      assert.equal(ms, 4000)
      return {
        emit(name: string, callback: typeof reply) {
          assert.equal(name, 'latencyProbe')
          sent++
          reply = callback
        },
      }
    },
  } as unknown as Socket
  sockets.set('session', s)
  metrics.connect(s)
  const pending = metrics.health()
  assert.equal(pending.timeouts, 0)
  assert.equal(pending.measured, 0)
  assert.equal(pending.p95, null)
  assert.equal(metrics.seat('room', 'other'), null)
  assert.equal(metrics.seat('other', 'example'), null)
  reply!(new Error('timeout'))
  assert.equal(metrics.health().timeouts, 1)
  assert.equal(metrics.seat('room', 'example')?.ms, null)
  assert.deepEqual(metrics.seat('room', 'example')?.samples, [null])
  assert.equal(sent, 1)
})

test('player CSV quotes user names and keeps formula triggers inert', async () => {
  const { playerCsv } = await import('../web/src/admin-export.ts')
  const csv = playerCsv([
    {
      players: [{ name: '=SUM(4,2)"নাম', online: true }],
      mode: 'classic',
      code: 'ABCDE2',
      game: null,
      links: [null],
    } as unknown as import('../shared/protocol.ts').AdminRoom,
  ])
  assert(csv.startsWith('\ufeff"Room"'))
  assert(csv.includes(`"'=SUM(4,2)""নাম"`))
  assert.equal(csv.split('\r\n').length, 2)
})
