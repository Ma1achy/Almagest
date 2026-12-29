#!/bin/zsh
# live.sh SNAP MAPS SIZE SPP IDX..: gathered gas with the live eddies (maps from an earlier copy with the same gas)
B="$LAB/tmp/bakeoff/nebulae"; C="$B/scratch/cpu"; export TMPDIR="$LAB/tmp/tmpdir"; S=$1; D=$2; Z=$3; P=$4; shift 4
cd "$B/shoot/$S/photoreal/tools/nebular/craft"
for i in "$@"; do M="$S-live-$i"; mkdir -p "$C/$M"
env GATHER=1 LIVE=1 IDS=339.0.12,97.0.45,326.0.28 ONLY=$i ROWS=0/1 KIND=a CORES=2 SPP=$P MAP_CACHE="$C/maps-$D" zsh "$LAB/tmp/cpulock.sh" perl -e 'alarm shift; exec @ARGV' 590 nice node run.mjs sheet.ts "$C/$M" 3 $Z 2>&1 | tail -2
python3 tone.py "$C/$M" "$C/$M.png" 1 $Z; done
