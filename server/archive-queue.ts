import { Worker } from 'node:worker_threads'
import type { DatabaseSync } from 'node:sqlite'
import { reader, type Job, type Result } from './history-read.ts'
// File-backed databases use a dedicated read-only WAL connection. Keep the
// queue bounded so repeated searches cannot exhaust room memory.
export function archiveQueue(db: DatabaseSync) {
  const path = db.location()
  const local = path ? undefined : reader(db)
  let worker: Worker | undefined,
    seq = 0,
    stopped = false
  const pending = new Map<number, (r?: Result) => void>()
  function launch() {
    const url = new URL(
      import.meta.url.endsWith('.ts') ? './history-worker.ts' : './history-worker.mjs',
      import.meta.url,
    )
    const w = new Worker(url, { workerData: path })
    w.on('message', ({ id, result }) => pending.get(id)?.(result))
    const stop = () => {
      if (worker !== w) return
      worker = undefined
      for (const done of pending.values()) done()
    }
    w.on('error', stop)
    w.on('exit', stop)
    return w
  }
  async function search(job: Job) {
    if (stopped || pending.size >= 8) return
    if (local) return local(job)
    return new Promise<Result | undefined>((resolve) => {
      const id = ++seq
      const timer = setTimeout(() => pending.get(id)?.(), 5000)
      pending.set(id, (result) => {
        clearTimeout(timer)
        pending.delete(id)
        resolve(result)
      })
      try {
        ;(worker ??= launch()).postMessage({ id, job })
      } catch {
        pending.get(id)?.()
      }
    })
  }
  return {
    search,
    close: async () => {
      stopped = true
      await worker?.terminate()
    },
  }
}
