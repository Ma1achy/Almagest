#!/bin/zsh
# ribs.sh SNAP NAME [VAR=..]: the ripple corner of region 08, 400 px, 4 samples
export TMPDIR="$LAB/tmp/tmpdir"; B="$LAB/tmp/bakeoff/nebulae/scratch/cpu"; S=$1; N=$2; shift 2
cd "$LAB/tmp/bakeoff/nebulae/shoot/$S/photoreal/tools/nebular/craft"; mkdir -p "$B/$N"
env IDS=339.0.12,97.0.45,326.0.28 ONLY=0 KIND=a CORES=2 ROWS=0/1 SPP=4 CROP=0.45,0.6,0.35 MAP_CACHE="$B/maps-ribs${S#c5}" "$@" node run.mjs sheet.ts "$B/$N" 3 400 2>&1 | tail -3
