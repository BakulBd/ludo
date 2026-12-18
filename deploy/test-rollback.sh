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
box=''
cleanup() {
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
printf 'services:\n  game:\n    user: "%s:%s"\n' "$(id -u)" "$(id -g)" > compose.edge.yaml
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
docker compose up -d --wait --wait-timeout 60 --no-build
before=$(docker compose ps -q game)
[[ -n $before ]]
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
echo 'Rollback restored the working image, tag and deployment files'
