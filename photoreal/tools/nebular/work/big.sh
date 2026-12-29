#!/bin/zsh
# big.sh SNAP NAME INDEX SIZE SPP PARTS [VAR=..]: one region at full size, each strip its own queued job of a few minutes
export TMPDIR="$LAB/tmp/tmpdir"; C="$LAB/tmp/bakeoff/nebulae/scratch/cpu"; S=$1; N=$2; I=$3; Z=$4; P=$5; R=$6; shift 6
cd "$LAB/tmp/bakeoff/nebulae/shoot/$S/photoreal/tools/nebular/craft"; mkdir -p "$C/$N"; rm -f "$C/$N"/*.(r??|f32)(N)
for k in {0..$((R-1))}; do
  env IDS=339.0.12,97.0.45,326.0.28 ONLY=$I ROWS=$k/$R KIND=a CORES=2 SPP=$P MAP_CACHE="$C/maps-c1" "$@" zsh "$LAB/tmp/cpulock.sh" perl -e 'alarm shift; exec @ARGV' 600 node run.mjs sheet.ts "$C/$N" 3 $Z 2>&1 | tail -3
done
python3 tone.py "$C/$N" "$C/$N.png" 1 $Z; ls -la "$C/$N"
