import type { TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID, scryptSync } from 'node:crypto'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { boot, origin } from './client.ts'

// A server with all three staff accounts, a clock to move and a database that survives a restart.
const sealed = (password: string) => 'salt:' + scryptSync(password, 'salt', 32).toString('hex')
export async function setup(t: TestContext) {
  const dir = mkdtempSync(join(tmpdir(), 'ludo-panel-'))
  const file = join(dir, 'game.db')
  const passwords = { owner: randomUUID(), moderator: randomUUID(), viewer: randomUUID() }
  let now = Date.now()
  async function open() {
    process.env.ADMIN_HASH = sealed(passwords.owner)
    process.env.ADMIN_MODERATOR_HASH = sealed(passwords.moderator)
    process.env.ADMIN_VIEWER_HASH = sealed(passwords.viewer)
    try {
      return await boot(file, 900000, () => now)
    } finally {
      for (const key of ['ADMIN_HASH', 'ADMIN_MODERATOR_HASH', 'ADMIN_VIEWER_HASH']) delete process.env[key]
    }
  }
  let app = await open()
  t.after(async () => {
    await app.close()
    rmSync(dir, { recursive: true, force: true })
  })
  const post = (path: string, body: object, cookie = '', agent = '') =>
    fetch(app.url + '/api/admin/' + path, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin, cookie, 'user-agent': agent },
      body: JSON.stringify(body),
    })
  const get = (path: string, cookie = '') => fetch(app.url + '/api/admin/' + path, { headers: { cookie } })
  async function login(role: keyof typeof passwords = 'owner', agent = '') {
    const username = role === 'owner' ? process.env.ADMIN_USERNAME || 'Bakul' : role
    const res = await post('login', { username, password: passwords[role] }, '', agent)
    assert.equal(res.status, 200)
    return res.headers.get('set-cookie')!.split(';')[0]
  }
  return {
    file,
    passwords,
    get,
    post,
    login,
    get url() {
      return app.url
    },
    json: async <T>(path: string, cookie: string): Promise<T> => {
      const res = await get(path, cookie)
      assert.equal(res.status, 200, path)
      return res.json()
    },
    async restart() {
      await app.close()
      app = await open()
    },
    add: (ms: number) => (now += ms),
  }
}
