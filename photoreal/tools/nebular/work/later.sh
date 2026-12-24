#!/bin/zsh
# later.sh: after 15:40Z, the pairs, near then wide, then the read counts, from copy g5
B="$LAB/tmp/bakeoff/nebulae"; export TMPDIR="$LAB/tmp/tmpdir"; s=$(( $(date -ju -f "%Y-%m-%d %H:%M:%S" "2026-12-23 15:40:30" +%s) - $(date +%s) )); [ $s -gt 0 ] && sleep $s
cd "$B/shoot/g5/photoreal"
for k in ${=1}; do zsh "$LAB/tmp/gpulock.sh" perl -e 'alarm shift; exec @ARGV' 890 node "$B/next/photoreal/tools/_neb_capture.mjs" "$B/shots/${k%%[nw0-9]*}2" "$B/shots/$k.json" 2>&1 | cut -c1-500; done
