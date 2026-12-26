#!/bin/zsh
# Builds the core of a maker, src/makers/land/<name>/core, and writes the version of its wasm into src/makers/land/<name>/index.ts. zsh tools/land-makers/build-core.sh faults|crags
set -e; n="$1"; d="$(cd "$(dirname "$0")/../../src/makers/land/$n" && pwd)"; cd "$d/core"; out="${CARGO_TARGET_DIR:-$d/core/target}"
RUSTFLAGS="--remap-path-prefix $HOME=/build" cargo build --offline --release --target wasm32-unknown-unknown
cp "$out/wasm32-unknown-unknown/release/$n.wasm" "../$n.wasm"; chmod 644 "../$n.wasm"; v="$(shasum -a 256 "../$n.wasm" | cut -c1-12)"
sed -i '' -E "s/(new URL\('.\/$n.wasm', import.meta.url\), ')[^']*'/\1$v'/" ../index.ts; echo "$v"
