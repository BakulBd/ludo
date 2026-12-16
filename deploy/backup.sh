#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
umask 077
mkdir -p backups
target="backups/orbit-$(date -u +%Y%m%d-%H%M%S)-$$.sqlite"
docker compose exec -T game node deploy/backup.mjs >/dev/null
docker compose exec -T game cat /data/backup.sqlite > "$target.partial"
test -s "$target.partial"
mv "$target.partial" "$target"
docker compose exec -T game rm -f /data/backup.sqlite
printf '%s\n' "$target"
