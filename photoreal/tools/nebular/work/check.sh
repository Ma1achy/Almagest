#!/bin/zsh
# check.sh SNAP JOBS..: shader check of a frozen copy, then its GPU jobs if there is no fault
S="$LAB/tmp/bakeoff/nebulae/scratch"; N=$1; shift
zsh "$S/run.sh" $N wgsl-$N npm run compile:wgsl
grep -q "modules compiled, 0 faults" "$S/wgsl-$N.txt" || { echo "shader check failed"; exit 1; }
grep "never ran" "$S/wgsl-$N.txt" && exit 1
SNAP=$N zsh "$S/gpu3.sh" "$@"
