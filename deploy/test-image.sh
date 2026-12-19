#!/usr/bin/env bash
# Smoke-test the exact packaged image against an isolated, transient database.
set -euo pipefail
image=${1:?usage: test-image.sh IMAGE}
export SMOKE_OWNER
SMOKE_OWNER=$(openssl rand -hex 32)
ephemeral_hash=$(node -p 'crypto.scryptSync(process.env.SMOKE_OWNER,"ci",32).toString("hex")')
box=$(docker run --detach --init --read-only --security-opt no-new-privileges \
  --cap-drop ALL --memory 256m --tmpfs /data:rw,mode=0700,uid=1000,gid=1000 \
  --publish 127.0.0.1::3000 --env ORIGIN=https://ludo.cloudclone.io \
  --env TRUST_PROXY=1 --env ADMIN_HASH="ci:$ephemeral_hash" \
  --env DISCORD_CLIENT_SECRET="$(openssl rand -hex 32)" \
  --env DISCORD_PUBLIC_KEY=08f4a1580e5c49cbc95b8921148de9f47212b37cf8f22a202d539fde9ae133d8 "$image")
trap 'docker rm -f -v "$box" >/dev/null' EXIT
port=$(docker port "$box" 3000/tcp)
export APP_PORT="${port##*:}" DOMAIN=ludo.cloudclone.io
# Docker can open the host port before Node is listening inside the container.
for attempt in {1..30}; do
  if curl -fs --max-time 2 "http://127.0.0.1:$APP_PORT/health" >/dev/null; then break; fi
  if [[ $attempt == 30 || $(docker inspect --format '{{.State.Running}}' "$box") != true ]]; then
    docker logs --tail 20 "$box" >&2
    echo 'Staged game did not become ready' >&2
    exit 1
  fi
  sleep 1
done
node tests/smoke.mjs
docker exec "$box" node --input-type=module -e "
  const r=await fetch('http://127.0.0.1:3000/api/discord/exchange',{
    method:'POST',headers:{'Content-Type':'application/json'},body:'{}'
  })
  if(r.status!==400)throw Error('Discord server configuration failed')
"
