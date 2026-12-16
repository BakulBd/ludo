import { randomBytes, scryptSync } from 'node:crypto'
import { readFileSync, writeFileSync, chmodSync } from 'node:fs'
const password = readFileSync(0, 'utf8').replace(/[\r\n]+$/, '')
if (password.length < 10) throw Error('Use at least 10 characters')
const salt = randomBytes(16).toString('hex')
const hash = scryptSync(password, salt, 32).toString('hex')
const env = readFileSync('.env', 'utf8').replace(/^ADMIN_HASH=.*$/m, 'ADMIN_HASH=' + salt + ':' + hash)
if (!env.includes(hash)) throw Error('Add ADMIN_HASH= to .env first')
writeFileSync('.env', env, { mode: 0o600 })
chmodSync('.env', 0o600)
