#!/bin/zsh
# pairs.sh SNAP SIZE SPP IDX..: regions with the old (o) and the gathered (g) birth gas, from a frozen copy
B="$LAB/tmp/bakeoff/nebulae"; C="$B/scratch/cpu"; export TMPDIR="$LAB/tmp/tmpdir"; S=$1; Z=$2; P=$3; shift 3
cd "$B/shoot/$S/photoreal/tools/nebular/craft"
for i in "$@"; do for g in 0 1; do M="$S-$g-$i"; mkdir -p "$C/$M"
env GATHER=$g IDS=339.0.12,97.0.45,326.0.28 ONLY=$i ROWS=0/1 KIND=a CORES=2 SPP=$P MAP_CACHE="$C/maps-$S-$g" zsh "$LAB/tmp/cpulock.sh" perl -e 'alarm shift; exec @ARGV' 590 nice node run.mjs sheet.ts "$C/$M" 3 $Z 2>&1 | tail -2
python3 tone.py "$C/$M" "$C/$M.png" 1 $Z; done; done
