#!/bin/bash
# Made fingers and a made mouse on the interface, in a software browser.
mkdir -p out; npx playwright install --with-deps chromium-headless-shell > out/install.log 2>&1 || { tail -20 out/install.log; exit 1; }
node tools/interface/fingers.mjs 2>&1 | tee out/fingers.txt; a=${PIPESTATUS[0]}
node tools/interface/pointer.mjs 2>&1 | tee out/pointer.txt; b=${PIPESTATUS[0]}
echo "fingers $a, pointer $b"; exit $((a + b))
