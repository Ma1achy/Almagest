#!/bin/bash
# Builds the maker of the alien seas and holds it to the old program and to its own rules of motion. Results in out/.
set -eo pipefail
R="$PWD"; mkdir -p out; RED=""; export CARGO_TARGET_DIR="$R/../target"
export CARGO_ENCODED_RUSTFLAGS="$(printf '%s\037%s\037%s\037%s' --remap-path-prefix "$HOME=/build" --remap-path-prefix "$R=/src")"
( cd src/alien-seas/core && cargo build --release --target wasm32-unknown-unknown > "$R/out/build.txt" 2>&1 ) || { grep -E "^error" -A14 out/build.txt > out/errors.txt; sed -n 1,140p out/errors.txt; echo "RED: build"; exit 1; }
W="$CARGO_TARGET_DIR/wasm32-unknown-unknown/release/alien_seas.wasm"; cp "$W" src/alien-seas/alien-seas.wasm; cp "$W" out/; v=$(sha256sum "$W" | cut -c1-12); echo "VERSION alien-seas.wasm $v $(wc -c < "$W") bytes; paths in it: $(strings "$W" | grep -cE '/home/|/Users/|/root/' || true)"
sed -i -E "s/(alien-seas.wasm', import.meta.url\), ')[0-9a-f]{12}/\1$v/" src/alien-seas/seas.ts
npx tsc --noEmit -p . > out/types.txt 2>&1 || { head -30 out/types.txt; RED="$RED types"; }
node_modules/.bin/vitest run --maxWorkers=3 --reporter=default --reporter=json --outputFile.json=out/tests.json tests/unit/kinds/sea-swim.test.ts tests/unit/kinds/alien-seas tests/unit/kinds/laid-film.test.ts tests/unit/interface/listed.test.ts > out/tests.txt 2>&1 || true
grep -v "^$" out/tests.txt | tail -150
node -e "const r = JSON.parse(require('fs').readFileSync('out/tests.json')); console.log('PAGE TESTS', r.numPassedTests, 'passed', r.numFailedTests, 'failed'); process.exit(r.numTotalTests > 0 && !r.numFailedTests && r.testResults.every(f => f.status === 'passed') ? 0 : 1)" || RED="$RED page"
rm -f out/tests.json; if [ -n "$RED" ]; then echo "RED:$RED"; exit 1; fi; echo "ALL GREEN"
