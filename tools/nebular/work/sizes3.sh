#!/bin/zsh
# sizes.sh NAME [VAR=..]: catalogue-like sizes on the CPU queue, in jobs of under ten minutes until all are measured
B="$LAB/tmp/bakeoff/nebulae"; O="$B/scratch/$1.json"; shift; rm -f "$O" "$O"l
cd "$B/shoot/$SNAP/photoreal"; export TMPDIR="$LAB/tmp/tmpdir"
for k in 1 2 3 4 5 6 7 8 9 10 11 12; do [ -f "$O" ] && break
env "$@" zsh "$LAB/tmp/cpulock.sh" perl -e 'alarm shift; exec @ARGV' 590 nice node_modules/.bin/vite-node tools/studies/_neb_sizes.ts "$O" </dev/null 2>&1 | tail -2; done
