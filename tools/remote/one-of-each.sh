#!/bin/bash
# Old makers and new ones side by side: every top-level function of the changed files over many inputs; every answer of each maker in Rust through the engine's own doors.
set -u; R=$PWD; mkdir -p out; export WORK=$R/../work OLD=$R/../old; mkdir -p "$WORK" "$OLD"; S() { tee -a "$R/out/said.txt"; }
git archive HEAD | tar x -C "$OLD"; (cd "$OLD" && git init -q . && git apply tools/remote/old.patch && echo "old tree made"); ln -s "$R/node_modules" "$OLD/node_modules"; rustc -V | S
npx vitest run --maxWorkers=2 tests/unit/one-of-each.test.ts 2>&1 | tail -8 | S
for f in $(cat tools/remote/changed.txt); do timeout 400 node tools/remote/same.mjs $f 2>&1 | cut -c1-1500; done > out/functions.txt; grep -A6 'DIFFERS\|NOT RUN' out/functions.txt; echo "functions: files differing $(grep -c DIFFERS out/functions.txt), not run $(grep -c 'NOT RUN' out/functions.txt), files asked $(grep -c '^ALL SAME' out/functions.txt) same" | S
P=$R/../at; B() { rm -rf "$P"; mkdir -p "$P"; cp -r "$1/src" "$P/src"; while read d n w x; do cd "$P/src/$d"; fl="--remap-path-prefix=$HOME=/build"$'\x1f'"--remap-path-prefix=$(cd "$P" && pwd)=/src"; [ -n "$x" ] && fl="$fl"$'\x1f'"-C"$'\x1f'"target-feature=+simd128"
  CARGO_TARGET_DIR="$WORK/target-$2" CARGO_ENCODED_RUSTFLAGS="$fl" cargo build --release --lib --target wasm32-unknown-unknown >"$WORK/$2-$n.log" 2>&1 || { echo "FAIL $2 $n"; grep -A8 '^error' "$WORK/$2-$n.log" | head -40; continue; }
  cp "$WORK/target-$2/wasm32-unknown-unknown/release/$n.wasm" "$WORK/$2-$n.wasm"; done < "$R/tools/remote/crates.txt"; cd "$R"; }
B "$OLD" old | S; B "$R" new | S
while read d n w x; do cmp -s "$WORK/old-$n.wasm" "$WORK/new-$n.wasm" && echo "$n: same bytes" || echo "$n: other bytes $(stat -c%s "$WORK/old-$n.wasm") $(stat -c%s "$WORK/new-$n.wasm")"; done < tools/remote/crates.txt | S
for t in old new; do for d in ground/valley land-makers/crags/core sea-maker/core weather/core land-makers/geology/core alien-seas/core ground/niches ground/rivers fauna/cast/core flora/fungi; do r=$R; [ $t = old ] && r=$OLD; (cd "$r/src/$d" && CARGO_TARGET_DIR="$WORK/target-t" cargo check --tests >"$WORK/t.log" 2>&1 && echo "tests of $d build, $t" || { echo "tests of $d DO NOT build, $t"; grep -A3 '^error' "$WORK/t.log" | head -8; }); done; done | S
# the answers: one tree, the same TypeScript, only the wasm changed
node tools/remote/which.mjs | S
sed -i 's/      const made = f(c); core = c;/      const made = f(c); core = c; (globalThis as any).__told?.(name, made);/' src/engine/wasm.ts; grep -c __told src/engine/wasm.ts
put() { while read d n w x; do cp "$WORK/$1-$n.wasm" "src/$w"; done < tools/remote/crates.txt; }
A() { put $1; rm -f "$WORK/told-$2"; TOLD="$WORK/told-$2" timeout 1500 npx vitest run --config tools/remote/told.config.ts --maxWorkers=4 --reporter=json --outputFile="$WORK/r-$2.json" $(cat out/tests.txt) >"$WORK/v-$2.log" 2>&1; echo "$2: $? ends, $(wc -l < "$WORK/told-$2") answers" | S; sort "$WORK/told-$2" > out/told-$2.txt; node -e 'const r=JSON.parse(require("fs").readFileSync(process.argv[1]));require("fs").writeFileSync(process.argv[2],r.testResults.flatMap(f=>f.assertionResults.map(a=>a.status+" "+f.name.replace(/.*tests\/unit\//,"")+" "+a.fullName)).sort().join("\n"));console.log(process.argv[2],r.numPassedTests,"passed",r.numFailedTests,"failed")' "$WORK/r-$2.json" out/pass-$2.txt | S; }
A old old; A new new; A old again
echo "old beside old again:" | S; diff out/told-old.txt out/told-again.txt | grep -c '^[<>]' | S; diff out/pass-old.txt out/pass-again.txt | head -20 | S
echo "OLD BESIDE NEW:" | S; diff out/told-old.txt out/told-new.txt | grep -c '^[<>]' | S; diff out/told-old.txt out/told-new.txt | grep '^[<>]' | awk '{print $1,$2,$3}' | sort | uniq -c | sort -rn | head -40 | S; diff out/pass-old.txt out/pass-new.txt | head -40 | S
echo "answers by maker:" | S; awk '{n[$2]++; b[$2]+=$3} END{for(k in n) print k, n[k], "answers", b[k], "bytes or numbers"}' out/told-new.txt | sort | S
grep '^failed' out/pass-old.txt | head -20 | S; rm -f out/told-again.txt; gzip out/told-*.txt
