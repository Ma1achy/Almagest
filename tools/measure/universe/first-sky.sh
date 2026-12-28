#!/bin/bash
# The first sky the page ships, on all cores: four parts, then one file in out/.
set -e
mkdir -p out
npx esbuild tools/measure/universe/first-sky.ts --bundle --platform=node --format=esm --loader:.txt=text --loader:.wgsl=text --outfile=/tmp/first-sky.mjs
N=4; pids=()
for i in 0 1 2 3; do PART=$i/$N node --max-old-space-size=3500 /tmp/first-sky.mjs & pids+=($!); done
for p in "${pids[@]}"; do wait "$p"; done
JOIN=$N node /tmp/first-sky.mjs
rm -f out/part-*.bin; ls -l out; gzip -9 -c out/first-sky.bin | wc -c; sha256sum out/first-sky.bin
