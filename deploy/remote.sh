#!/usr/bin/env bash
# Runs in a disposable GitHub runner. The key is restricted to the VPS deploy command.
set -euo pipefail
umask 077
[[ ${TAG:?} =~ ^sha-[a-f0-9]{40}$ ]] && [[ $TAG == "sha-${GITHUB_SHA:?}" ]] || exit 2
dir=$(mktemp -d)
trap 'rm -rf "$dir"' EXIT
printf '%s\n' "${SSH_KEY:?}" > "$dir/key"
printf '%s\n' "${KNOWN_HOSTS:?}" > "$dir/hosts"
unset SSH_KEY KNOWN_HOSTS
# OpenSSH retries TCP establishment only. Never repeat a command after the SSH session starts.
if LC_ALL=C ssh -i "$dir/key" -o IdentitiesOnly=yes -o StrictHostKeyChecking=yes \
    -o "UserKnownHostsFile=$dir/hosts" -o BatchMode=yes -o ConnectionAttempts=2 \
    -o ConnectTimeout=12 -o ServerAliveInterval=15 -o ServerAliveCountMax=4 \
    "${USER_NAME:?}@${HOST:?}" "$TAG" >"$dir/out" 2>"$dir/err" <<<"${TOKEN:?}"; then
  cat "$dir/out"
  cat "$dir/err" >&2
  exit 0
else
  status=$?
fi
cat "$dir/out"
cat "$dir/err" >&2
# Only a definite pre-connect failure can move to a different GitHub runner.
# Fail closed for a host key error, denied login, remote error, or interrupted session.
# OpenSSH can terminate stderr lines with CRLF even on Linux runners.
# Accept exactly one optional trailing CR, never other diagnostics.
unreachable=$'^ssh: connect to host [^ ]+ port [0-9]+: (Connection timed out|Connection refused|Network is unreachable|No route to host)\r?$'
if [[ $GITHUB_JOB == deploy && $status == 255 && ! -s $dir/out ]] &&
   grep -Eq "$unreachable" "$dir/err" &&
   ! grep -Evq "$unreachable" "$dir/err"; then
  echo '::warning::No TCP connection to the VPS. Retrying once from a new runner.'
  echo 'retry=true' >> "${GITHUB_OUTPUT:?}"
  exit 0
fi
exit "$status"
