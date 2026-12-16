#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
test -s "${1:?Provide a backup file}" || exit 2
echo "Saving pre-restore backup"
bash deploy/backup.sh
docker compose exec -T game sh -c 'cat > /data/restore.sqlite' < "$1"
docker compose stop game
docker compose run --rm --no-deps game node deploy/backup.mjs restore
docker compose up -d --no-build --wait
docker compose exec -T game rm -f /data/restore.sqlite
