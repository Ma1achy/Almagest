#!/bin/bash
# Counts what the rays of the volume march do, in software, with the lists of prims as they are and with the finer ones. For one run, never to join.
set -u
npx playwright install --with-deps chromium-headless-shell > /dev/null 2>&1 || npx playwright install --with-deps chromium > /dev/null 2>&1
python3 -m pip install --user numpy > /dev/null 2>&1 || python3 -m pip install --break-system-packages numpy > /dev/null 2>&1
mkdir -p out; V=${VIEWS:-sun26,i60,triple,sky,disc60}
one() { timeout ${2} node tools/count/run.mjs --views $V --settle 1500 --out /tmp/count/$1 2>&1 | grep -v "waits for" | cut -c1-500
  for f in /tmp/count/$1/*.json; do n=$(basename $f .json); python3 tools/count/read.py /tmp/count/$1 $n . | tee out/$1-$n.txt; done; tar cJf out/$1.txz -C /tmp/count $1; }
one before 3300; git apply tools/count/finer.patch && one after 3300; ls -la out
