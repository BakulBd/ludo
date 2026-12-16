import { blockedMs } from '../shared/timing.ts'
import { boot, group, wait } from './client.ts'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir, cpus } from 'node:os'
import assert from 'node:assert/strict'
const dir = mkdtempSync(tmpdir() + '/orbit-')
const { url, close } = await boot(dir + '/rooms.sqlite')
try {
  const start = performance.now()
  const rooms = await Promise.all(Array.from({ length: 20 }, () => group(url, 4)))
  await Promise.all(rooms.map(async ([h]) => assert((await h.cmd('start')).state?.game)))
  await wait(60)
  const setup = performance.now() - start
  const timings: number[] = []
  for (let i = 0; i < 4; i++) {
    await Promise.all(
      rooms.map(async (players) => {
        const p = players.find((p) => p.v.game?.turn === p.v.me)!
        const t = performance.now()
        const r = p.v.game?.phase === 'roll' ? await p.cmd('roll') : await p.cmd('move', { token: 0 })
        assert(!r.error, r.error)
        timings.push(performance.now() - t)
      }),
    )
    await wait(blockedMs + 100)
  }
  timings.sort((a, b) => a - b)
  console.log({
    cpu: cpus()[0].model,
    threads: cpus().length,
    setup,
    commands: timings.length,
    p50: timings[39],
    p95: timings[75],
    max: timings.at(-1),
    rss: process.memoryUsage().rss,
  })
} finally {
  await close()
  rmSync(dir, { recursive: true })
}
