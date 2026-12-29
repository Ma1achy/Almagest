#!/bin/zsh
# dense.sh SNAP NAME [VAR=..]: light-weighted densities, on the CPU queue
B="$LAB/tmp/bakeoff/nebulae"; D=$1; N=$2; shift 2; cd "$B/shoot/$D/photoreal"; export TMPDIR="$LAB/tmp/tmpdir"
env "$@" zsh "$LAB/tmp/cpulock.sh" perl -e 'alarm shift; exec @ARGV' 590 nice node tools/nebular/craft/run.mjs ../../_neb_dense.ts > "$B/scratch/$N.txt" 2>&1 </dev/null; cut -c1-300 "$B/scratch/$N.txt"
