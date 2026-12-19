import { DatabaseSync } from 'node:sqlite'
import { workerData, parentPort } from 'node:worker_threads'
import { reader, type Job } from './history-read.ts'
const db = new DatabaseSync(workerData, { readOnly: true })
db.exec('PRAGMA query_only=ON; PRAGMA busy_timeout=1200')
const search = reader(db)
parentPort!.on('message', ({ id, job }: { id: number; job: Job }) => {
  try {
    db.exec('BEGIN')
    const result = search(job)
    db.exec('COMMIT')
    parentPort!.postMessage({ id, result })
  } catch {
    if (db.isTransaction) db.exec('ROLLBACK')
    parentPort!.postMessage({ id })
  }
})
