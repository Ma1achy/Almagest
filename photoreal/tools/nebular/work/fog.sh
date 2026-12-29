#!/bin/zsh
# fog.sh NAME SIZE SPP IDX [VAR=..]: region IDX from the working tree
export TMPDIR="$LAB/tmp/tmpdir"; C="$LAB/tmp/bakeoff/nebulae/scratch/cpu"; M=$1; Z=$2; P=$3; I=$4; shift 4
cd "$LAB/tmp/bakeoff/nebulae/next/photoreal/tools/nebular/craft"; mkdir -p "$C/$M"; rm -f "$C/$M"/*.(r??|f32)(N)
env IDS=339.0.12,97.0.45,326.0.28 ONLY=$I ROWS=0/1 KIND=a CORES=2 SPP=$P MAP_CACHE="$C/maps-c1" "$@" node run.mjs sheet.ts "$C/$M" 3 $Z 2>&1 | tail -3
python3 tone.py "$C/$M" "$C/$M.png" 1 $Z
