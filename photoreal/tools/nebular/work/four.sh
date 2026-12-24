#!/bin/zsh
# four.sh SNAP SIZE SPP IDX..: old gas, gathered gas, live eddies at most 1/4, at most 1/8; same maps for the last three
B="$LAB/tmp/bakeoff/nebulae"; C="$B/scratch/cpu"; export TMPDIR="$LAB/tmp/tmpdir"; S=$1; Z=$2; P=$3; shift 3
cd "$B/shoot/$S/photoreal/tools/nebular/craft"
one() { M="$S-$1-$2"; mkdir -p "$C/$M"; env GATHER=$3 LIVE=$4 MOST=$5 IDS=339.0.12,97.0.45,326.0.28 ONLY=$2 ROWS=0/1 KIND=a CORES=1 SPP=$P MAP_CACHE="$C/maps-$S-$3" zsh "$LAB/tmp/cpulock.sh" perl -e 'alarm shift; exec @ARGV' 590 nice node run.mjs sheet.ts "$C/$M" 3 $Z 2>&1 | tail -1; python3 tone.py "$C/$M" "$C/$M.png" 1 $Z; }
for i in "$@"; do one old $i 0 0 1; one gas $i 1 0 1; one live $i 1 1 1; one eighth $i 1 1 0.125; done
