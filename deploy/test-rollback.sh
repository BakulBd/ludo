#!/usr/bin/env bash
# Exercise the real deploy tool and its failure paths with disposable data only.
set -euo pipefail
umask 077
candidate=${1:?usage: test-rollback.sh IMAGE}
revision=${EXPECT_REVISION:?Set EXPECT_REVISION to a 40-character commit}
[[ $revision =~ ^[a-f0-9]{40}$ ]]
tmp=$(mktemp -d)
unset IMAGE TAG APP_PORT DATA_DIR PROXY_CONTAINER COMPOSE_FILE COMPOSE_ENV_FILES
export COMPOSE_PROJECT_NAME=orbitcheck$(openssl rand -hex 6) ORBIT_HOME="$tmp" ORBIT_NO_PULL=1
repo=$COMPOSE_PROJECT_NAME
target=sha-$revision
old=v0.0.1
fault=v0.0.2
box='' proxy='' hold=''
cleanup() {
  local result=$?
  if (( result )) && [[ -n $proxy ]]; then
    docker logs --tail 30 "$proxy" 2>&1 | cut -c 1-240 || true
  fi
  [[ -z $hold ]] || docker rm -f "$hold" >/dev/null 2>&1 || true
  [[ -z $proxy ]] || docker rm -f "$proxy" >/dev/null 2>&1 || true
  if [[ -e $tmp/.env ]]; then
    (cd "$tmp" && docker compose down --timeout 6) || true
  fi
  [[ -z $box ]] || docker rm -v "$box" >/dev/null 2>&1 || true
  for version in "$old" "$target" "$fault"; do docker image rm "$repo:$version" >/dev/null 2>&1 || true; done
  rm -rf "$tmp"
}
trap cleanup EXIT
cp -a deploy/vps/{bin,compose.yaml,env.example} "$tmp/"
cd "$tmp"
# The image runs as uid 1000. GitHub's runner may use a different uid.
mkdir data
printf 'services:\n  game:\n    user: "%s:%s"\n    networks:\n      default: {aliases: [orbit-ludo]}\n' "$(id -u)" "$(id -g)" > compose.edge.yaml
export COMPOSE_FILE="$tmp/compose.yaml:$tmp/compose.edge.yaml"
port=$(node --input-type=module -e "import {createServer} from 'node:net'
  const s=createServer().listen(0,'127.0.0.1',()=>{console.log(s.address().port);s.close()})")
cat >.env <<ENV
TAG=$old
IMAGE=$repo
APP_PORT=$port
ADMIN_HASH=test:$(openssl rand -hex 32)
ENV
docker tag "$candidate" "$repo:$target"
docker tag "$candidate" "$repo:$old"
# Simulate an earlier schema with a valid message and an expired one.
node --input-type=module <<'JS'
import {DatabaseSync} from 'node:sqlite'
const db=new DatabaseSync('data/orbit.sqlite')
db.exec('CREATE TABLE messages(id INTEGER PRIMARY KEY AUTOINCREMENT,channel TEXT,stamp INTEGER,receipt TEXT UNIQUE,name TEXT,avatar INTEGER,body TEXT)')
const put=db.prepare("INSERT INTO messages(channel,stamp,receipt,name,avatar,body) VALUES('fixture',?,?,'tester',1,'synthetic')")
put.run(Date.now()-3600000,'retain')
put.run(Date.now()-8*86400000,'expired')
db.close()
JS
docker compose up -d --wait --wait-timeout 60 --no-build
before=$(docker compose ps -q game)
[[ -n $before ]]
# Give the game its normal edge alias and a disposable HTTPS reverse proxy.
proxy=$(docker run -d --rm --network "${repo}_default" -p 127.0.0.1::443 nginx:1.29-alpine)
echo "PROXY_CONTAINER=$proxy" >>.env
domain=ludo.cloudclone.io
mkdir -p "certs/live/$domain"
cert="certs/live/$domain/fullchain.pem"
openssl req -x509 -newkey rsa:2048 -nodes -days 1 -subj "/CN=$domain" -addext 'subjectAltName=IP:127.0.0.1' \
  -keyout "certs/live/$domain/privkey.pem" -out "$cert" 2>/dev/null
docker cp -q certs "$proxy:/etc/letsencrypt"
bin/proxy apply
endpoint=$(docker port "$proxy" 443/tcp)
probe() { curl -sS --max-time 13 --cacert "$cert" "$@" ; }
for _ in {1..20}; do
  if probe -f "https://$endpoint/health" >/dev/null 2>&1; then break; fi
  sleep .25
done
probe -f "https://$endpoint/health" | grep -F "$revision"
[[ $(probe -o /dev/null -w '%{http_code}' "https://$endpoint/__orbit_ready") == 404 ]]
hold=$(bin/hold "$before")
docker compose stop game
# Stop long enough to guarantee the reads and upgrade arrive during the outage.
probe -f "https://$endpoint/health" >health.result &
read_pid=$!
probe -f "https://$endpoint/?instance_id=i-qa&frame_id=qa&platform=mobile" -D launch.headers -o /dev/null &
frame_pid=$!
NODE_EXTRA_CA_CERTS="$cert" node --input-type=module - "$endpoint" <<'JS' &
import { get } from 'node:https'
import { randomBytes } from 'node:crypto'
const req = get('https://'+process.argv[2]+'/socket.io/?EIO=4&transport=websocket', {
  headers: {Origin:'https://ludo.cloudclone.io', Connection:'Upgrade', Upgrade:'websocket',
    'Sec-WebSocket-Version':'13', 'Sec-WebSocket-Key':randomBytes(16).toString('base64')},
  signal:AbortSignal.timeout(12000)
})
req.on('response', res => {throw Error('WSS did not upgrade: '+res.statusCode)})
req.on('upgrade', (res,socket) => {socket.destroy();if(res.statusCode!==101)process.exit(1)})
JS
socket_pid=$!
# The restart must never depend on a response from the stopped game. Exercise
# POST concurrently with the reads, including runners with a stale Docker DNS entry.
probe -X POST -o /dev/null -w '%{http_code}' "https://$endpoint/api/session" >post.result &
post_pid=$!
sleep 3
docker compose start game
wait "$post_pid"
[[ $(cat post.result) == 503 ]] || { echo "Unexpected POST result $(cat post.result)"; exit 1; }
wait "$read_pid"
wait "$frame_pid"
wait "$socket_pid"
grep -F "$revision" health.result
grep -iq 'frame-ancestors https://discord.com' launch.headers
docker stop --timeout 10 "$hold" >/dev/null
hold=''
echo 'Held HTTPS and WSS through a stopped game, preserved Activity parameters and refused POST replay'
cp bin/backup good-backup
printf '#!/usr/bin/env bash\nexit 1\n' >bin/backup
if bin/deploy "$target" </dev/null; then echo 'Deployment ignored failed backup' >&2; exit 1; fi
[[ $(docker compose ps -q game) == "$before" ]]
grep -qx "TAG=$old" .env
mv good-backup bin/backup
echo 'Failed backup kept the original container running'
bin/deploy "$target" </dev/null
grep -qx "TAG=$target" .env
test -s "$(find backups -name '*.sqlite' -print -quit)"
sha256sum bin/* compose.yaml env.example > previous.sha
# The deliberately broken image starts and exits. Never push this temporary tag.
box=$(docker create "$repo:$target")
docker commit --change 'CMD ["node","-e","process.exit(1)"]' "$box" "$repo:$fault" >/dev/null
if bin/deploy "$fault" </dev/null; then echo 'Broken release was accepted' >&2; exit 1; fi
grep -qx "TAG=$target" .env
sha256sum -c previous.sha --quiet
[[ $(docker inspect --format '{{.Image}}' "$(docker compose ps -q game)") == "$(docker image inspect --format '{{.Id}}' "$repo:$target")" ]]
curl -fsS "http://127.0.0.1:$port/health" | grep -F "$revision"
[[ -z $(docker ps --filter "network=${repo}_default" --filter label=io.cloudclone.ludo.role=handover -q) ]]
probe -f "https://$endpoint/health" | grep -F "$revision"
docker compose exec -T game node --input-type=module <<'JS'
import {DatabaseSync} from 'node:sqlite'
import assert from 'node:assert/strict'
const db=new DatabaseSync('/data/orbit.sqlite',{readOnly:true})
assert.equal(db.prepare('PRAGMA integrity_check').get().integrity_check,'ok')
assert.equal(db.prepare('PRAGMA foreign_key_check').all().length,0)
assert.equal(db.prepare("SELECT count(*) n FROM messages WHERE receipt='retain' AND sender IS NULL AND round_id IS NULL").get().n,1)
assert.equal(db.prepare("SELECT count(*) n FROM messages WHERE receipt='expired'").get().n,0)
db.close()
JS
echo 'Rollback restored the working image, tag, deployment files and migrated fixture'
