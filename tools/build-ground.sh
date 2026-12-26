#!/bin/zsh
# Builds a maker of ground, src/makers/ground/<name>, and writes the version of its wasm into src/makers/ground/core.ts. zsh tools/build-ground.sh rivers
set -e; n="$1"; d="$(cd "$(dirname "$0")/../src/makers/ground/$n" && pwd)"; cd "$d"; out="${CARGO_TARGET_DIR:-$d/target}"
RUSTFLAGS="--remap-path-prefix $HOME=/build" cargo build --offline --release --target wasm32-unknown-unknown
cp "$out/wasm32-unknown-unknown/release/$n.wasm" "../$n.wasm"; chmod 644 "../$n.wasm"; v="$(shasum -a 256 "../$n.wasm" | cut -c1-12)"
sed -i '' -E "s/(new URL\('.\/$n.wasm', import.meta.url\), ')[^']*'/\1$v'/" ../core.ts; echo "$v"
