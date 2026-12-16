#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p release
temp="$(mktemp -d)"
trap 'rm -rf "$temp"' EXIT
git archive --format=tar HEAD | tar -xf - -C "$temp"
if [[ "$(uname -m)" != x86_64 ]]; then echo 'Package on Linux x86_64' >&2; exit 1; fi
docker compose build
docker image save -o "$temp/orbit-ludo.image" orbit-ludo:local
tar -C "$temp" -czf release/orbit-ludo-vps.tar.gz .
(cd release && sha256sum orbit-ludo-vps.tar.gz > SHA256SUMS)
