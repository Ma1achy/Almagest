#!/bin/sh
# tools/made/build.sh : the core of made things (src/made/core) as src/made/made.wasm. Needs cargo with the target wasm32-unknown-unknown.
set -e; cd "$(dirname "$0")/../../src/made/core"; T="${CARGO_TARGET_DIR:-${TMPDIR:-/tmp}/made-core}"
CARGO_ENCODED_RUSTFLAGS="$(printf '%s\037%s\037%s\037%s' --remap-path-prefix "$HOME=/build" --remap-path-prefix "$PWD=made")" cargo build --release --offline --lib --target wasm32-unknown-unknown --target-dir "$T"
cp "$T/wasm32-unknown-unknown/release/made.wasm" ../made.wasm; ls -l ../made.wasm | awk '{print $5, "bytes"}'; shasum -a 256 ../made.wasm | cut -c1-12
