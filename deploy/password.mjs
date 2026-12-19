import { randomBytes, scryptSync } from 'node:crypto'
import { readFileSync, writeFileSync, renameSync, rmSync } from 'node:fs'
const role = process.argv[2] ?? 'owner'
const key = new Map([
  ['owner', 'ADMIN_HASH'],
  ['viewer', 'ADMIN_VIEWER_HASH'],
  ['moderator', 'ADMIN_MODERATOR_HASH'],
]).get(role)
if (!key) throw Error('Choose owner, viewer or moderator')
const password = readFileSync(0, 'utf8').replace(/[\r\n]+$/, '')
if (password.length < 10 || Buffer.byteLength(password) > 512)
  throw Error('Use 10 or more characters and at most 512 bytes')
const salt = randomBytes(16).toString('hex')
const hash = scryptSync(password, salt, 32).toString('hex')
const env = readFileSync('.env', 'utf8')
const lines = env.split(/\r?\n/).filter((line) => !line.startsWith(key + '='))
const candidate = '.env.' + randomBytes(12).toString('hex')
try {
  writeFileSync(candidate, lines.join('\n').trimEnd() + '\n' + key + '=' + salt + ':' + hash + '\n', {
    mode: 0o600,
    flag: 'wx',
    flush: true,
  })
  renameSync(candidate, '.env')
} finally {
  rmSync(candidate, { force: true })
}
