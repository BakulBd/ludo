#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
if [[ ! -f .env ]]; then
  cp .env.example .env
  printf '%s\n' 'Admin disabled until you configure ADMIN_HASH. See docs/VPS-BN.md.'
fi
chmod 600 .env
docker compose config -q
if [[ -f orbit-ludo.image && "$(uname -m)" = x86_64 ]]; then
  docker load -i orbit-ludo.image
  docker compose up -d --no-build --wait
else
  docker compose up -d --build --wait
fi
docker compose ps
