#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
if [[ "$(uname -m)" != x86_64 ]]; then echo 'Package on Linux x86_64' >&2; exit 1; fi
tag=${RELEASE_TAG:-local}
[[ "$tag" =~ ^[a-z0-9][a-z0-9-]{0,50}$ ]] || { echo 'Invalid release tag' >&2; exit 1; }
out=release
if [[ "$tag" != local ]]; then out=release/"$tag"; fi
mkdir -p "$out"
temp="$(mktemp -d)"
trap 'rm -rf "$temp"' EXIT

# Stage a single snapshot for both the binary and the rebuildable source.
# An explicit file list keeps the guest database, backups and private settings out.
tar -cf - .dockerignore .env.example .gitignore .prettierrc Dockerfile compose.yaml \
  package.json package-lock.json tsconfig.json eslint.config.js README.md PROGRESS.md \
  server/*.ts shared/*.ts tests/*.ts tests/*.mjs \
  web/index.html web/worker.js web/vite.config.ts web/public/*.{svg,jpg,png,txt,xml,css,webmanifest} web/src/*.{ts,tsx,css,rs,wasm} web/src/audio/*.mp3 web/src/emoji/*.webp \
  deploy/*.{mjs,sh} deploy/Caddyfile deploy/nginx.conf \
  deploy/vps/{compose.yaml,env.example,install.sh} deploy/vps/bin/{backup,deploy,drill,hold,lib.sh,password,proxy,restore,status,uninstall} \
  docs/*.md docs/discord/*.{png,mp4,gif} docs/screenshots/*.png docs/capture-preview.mp4 | tar -xf - -C "$temp"
# This archive is for manual installation. Keep CI setup in its own guide.
sed -i '2,/^The domain is /{ /^The domain is /!d; }' "$temp/docs/VPS.md"
if [[ "$tag" != local ]]; then
  sed -i "s/TAG:-local/TAG:-$tag/g" "$temp/compose.yaml"
  sed -i "s/orbit-ludo:local/orbit-ludo:$tag/g;s|release/orbit-ludo-vps|$out/orbit-ludo-vps|g;s|release/SHA256SUMS|$out/SHA256SUMS|g" "$temp/docs/VPS.md"
fi
revision=dev
if [[ -d .git ]] && command -v git >/dev/null && [[ -z $(git status --porcelain --untracked-files=normal) ]]; then
  revision=$(git rev-parse --verify HEAD)
fi
docker build --build-arg REVISION="$revision" -t "orbit-ludo:$tag" "$temp"
docker image save -o "$temp/orbit-ludo.image" "orbit-ludo:$tag"
tar -C "$temp" -czf "$out/orbit-ludo-vps.tar.gz.partial" .
mv "$out/orbit-ludo-vps.tar.gz.partial" "$out/orbit-ludo-vps.tar.gz"
(cd "$out" && sha256sum orbit-ludo-vps.tar.gz > SHA256SUMS)
cp "$temp/docs/VPS.md" "$out/VPS.md"
