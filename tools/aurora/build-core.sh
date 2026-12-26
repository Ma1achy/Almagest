#!/bin/zsh
# Builds the maker of aurora, src/kinds/aurora/core, and writes the version of its wasm into src/kinds/aurora/index.ts. zsh tools/aurora/build-core.sh
set -e; d="$(cd "$(dirname "$0")/../../src/kinds/aurora" && pwd)"; cd "$d/core"; out="${CARGO_TARGET_DIR:-$d/core/target}"
RUSTFLAGS="--remap-path-prefix $HOME=/build" cargo build --offline --release --target wasm32-unknown-unknown
cp "$out/wasm32-unknown-unknown/release/aurora.wasm" "../aurora.wasm"; chmod 644 "../aurora.wasm"; v="$(shasum -a 256 "../aurora.wasm" | cut -c1-12)"
sed -i '' -E "s/(new URL\('.\/aurora.wasm', import.meta.url\), ')[^']*'/\1$v'/" ../index.ts; echo "$v"
