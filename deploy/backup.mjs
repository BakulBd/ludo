import { DatabaseSync, backup } from 'node:sqlite'
import { renameSync, rmSync } from 'node:fs'
const file = process.env.DB_PATH || 'data/orbit.sqlite'
const restore = process.argv[2] === 'restore'
const input = restore ? '/data/restore.sqlite' : file
const output = restore ? file : '/data/backup.sqlite'
const db = new DatabaseSync(input, { readOnly: true })
if (db.prepare('PRAGMA integrity_check').get().integrity_check !== 'ok') throw Error('Integrity check failed')
db.prepare('SELECT count(*) FROM rooms').get()
await backup(db, output + '.temp')
db.close()
if (restore) for (const suffix of ['-wal', '-shm']) rmSync(output + suffix, { force: true })
renameSync(output + '.temp', output)
console.log(output)
