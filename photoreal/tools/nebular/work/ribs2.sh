#!/bin/zsh
# each part of the step rule halved alone, on a small window over the ribs
export TMPDIR="$LAB/tmp/tmpdir"; B="$LAB/tmp/bakeoff/nebulae/scratch/cpu"
cd "$LAB/tmp/bakeoff/nebulae/shoot/c5/photoreal/tools/nebular/craft"
for v in STEP=0.25 A=1 PACE=0 SPLIT=1 SPLIT=2 FREE=0.5 NEAR=0.5 MID=0.5 CAP=0.5 HOLE=0.5; do mkdir -p "$B/W-$v"
env IDS=339.0.12,97.0.45,326.0.28 ONLY=0 KIND=a CORES=2 ROWS=0/1 SPP=3 CROP=0.58,0.68,0.16 MAP_CACHE="$B/maps-ribs" $v node run.mjs sheet.ts "$B/W-$v" 3 160 2>&1 | tail -1; done
