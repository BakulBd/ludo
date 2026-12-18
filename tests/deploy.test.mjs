import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const sha = '1'.repeat(40)
function run(t, mode, job = 'deploy', tag = 'sha-' + sha) {
  const folder = mkdtempSync(join(tmpdir(), 'orbit-release-'))
  t.after(() => rmSync(folder, { recursive: true, force: true }))
  const output = join(folder, 'outputs')
  writeFileSync(output, '')
  writeFileSync(
    join(folder, 'ssh'),
    `#!/usr/bin/env bash
set -eu
[[ "$*" == *"StrictHostKeyChecking=yes"* && "$*" == *"ConnectionAttempts=2"* ]]
[[ $(stat -c %a "$2") == 600 ]]
read -r input
[[ $input == dummy-token ]]
echo connected >> "$GITHUB_OUTPUT.calls"
case "$SIMULATE" in
  ok) echo published; exit 0 ;;
  refused) echo 'ssh: connect to host test.example port 22: Connection refused' >&2 ;;
  timeout) echo 'ssh: connect to host test.example port 22: Connection timed out' >&2 ;;
  crlf) printf 'ssh: connect to host test.example port 22: Connection timed out\\r\\n' >&2 ;;
  mixed) printf 'Permission denied (publickey).\\r\\nssh: connect to host test.example port 22: Connection refused\\r\\n' >&2 ;;
  partial) echo 'Deploying game'; echo 'ssh: connect to host test.example port 22: Connection timed out' >&2 ;;
  auth) echo 'Permission denied (publickey).' >&2 ;;
  key) echo 'Host key verification failed.' >&2 ;;
  disconnect) echo 'Connection closed by remote host' >&2 ;;
  rollback) echo 'Rolling back'; exit 1 ;;
  *) exit 99 ;;
esac
exit 255
`,
    { mode: 0o700 },
  )
  const result = spawnSync('bash', ['deploy/remote.sh'], {
    encoding: 'utf8',
    env: {
      PATH: folder + ':' + process.env.PATH,
      TMPDIR: folder,
      GITHUB_JOB: job,
      GITHUB_OUTPUT: output,
      GITHUB_SHA: sha,
      SSH_KEY: 'dummy-key',
      KNOWN_HOSTS: 'dummy-hosts',
      USER_NAME: 'tester',
      HOST: 'test.example',
      TAG: tag,
      TOKEN: 'dummy-token',
      SIMULATE: mode,
    },
  })
  assert.doesNotMatch(result.stdout + result.stderr, /dummy-(key|hosts|token)/)
  if (tag === 'sha-' + sha) assert.equal(readFileSync(output + '.calls', 'utf8'), 'connected\n')
  return [result.status, readFileSync(output, 'utf8').trim()]
}

test('production retry is limited to an unestablished connection on the first runner', (t) => {
  for (const mode of ['refused', 'timeout', 'crlf']) {
    assert.deepEqual(run(t, mode), [0, 'retry=true'])
    assert.deepEqual(run(t, mode, 'deploy-retry'), [255, ''])
  }
})
test('success, bad identity, uncertain disconnect and rollback never repeat a release', (t) => {
  for (const mode of ['auth', 'key', 'partial', 'disconnect', 'mixed'])
    assert.deepEqual(run(t, mode), [255, ''])
  assert.deepEqual(run(t, 'rollback'), [1, ''])
  assert.deepEqual(run(t, 'ok'), [0, ''])
  assert.deepEqual(run(t, 'ok', 'deploy', 'sha-' + '2'.repeat(40)), [2, ''])
})
