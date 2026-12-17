#!/usr/bin/env bash
# Optional rebuild of the bundled browser module. No compiler needed on the VPS.
set -euo pipefail
cd "$(dirname "$0")/.."
rustc --edition 2021 --target wasm32-unknown-unknown --crate-type cdylib \
  -C opt-level=3 -C panic=abort -C lto=fat -C strip=symbols web/src/sky.rs -o web/src/sky.wasm
