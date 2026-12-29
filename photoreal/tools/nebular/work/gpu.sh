#!/bin/zsh
# gpu.sh JOBS..: a small test of the scene first; the pictures only if it builds. Copy g6.
B="$LAB/tmp/bakeoff/nebulae"; export TMPDIR="$LAB/tmp/tmpdir"; cd "$B/shoot/g6/photoreal"
go() { zsh "$LAB/tmp/gpulock.sh" perl -e 'alarm shift; exec @ARGV' 890 node "$B/next/photoreal/tools/_neb_capture.mjs" "$B/shots/$1" "$B/shots/$2.json" 2>&1 | cut -c1-700; return ${pipestatus[1]}; }
go smoke2 smoke2 || { echo "smoke failed"; exit 1; }
for k in "$@"; do go "${k%%[nw0-9]*}2" $k; done
