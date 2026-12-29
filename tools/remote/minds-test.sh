#!/bin/bash
# The herds' and chases' own tests, and the page's tests of the built files. Ends red if any fails.
set -o pipefail; mkdir -p out; RED=""; export CARGO_TARGET_DIR="$PWD/../target"
for c in minds motion; do ( cd src/fauna/$c/core && cargo test --release > "$OLDPWD/out/$c.txt" 2>&1 ) || RED="$RED $c"; grep -E "^test |test result|panicked|jumps|^error" "out/$c.txt"; done
npx tsc --noEmit -p . > out/types.txt 2>&1 || { head -30 out/types.txt; RED="$RED types"; }
node_modules/.bin/vitest run --maxWorkers=3 --reporter=default --reporter=json --outputFile.json=out/tests.json tests/unit/kinds/minds.test.ts tests/unit/kinds/bred.test.ts tests/unit/wasm-paths > out/tests.txt 2>&1 || true
grep -E "→|×|FAIL" out/tests.txt | head -30
node -e "const r = JSON.parse(require('fs').readFileSync('out/tests.json')); console.log('PAGE TESTS', r.numPassedTests, 'passed', r.numFailedTests, 'failed'); process.exit(r.numTotalTests > 0 && !r.numFailedTests && r.testResults.every(f => f.status === 'passed') ? 0 : 1)" || RED="$RED page"
rm -f out/tests.json; if [ -n "$RED" ]; then echo "RED:$RED"; exit 1; fi; echo "ALL GREEN"
