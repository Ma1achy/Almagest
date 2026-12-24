#!/bin/zsh
# cpu24.sh NAME COUNT SIZE [VAR=..]: sheet of the first COUNT unpicked regions
export TMPDIR="$LAB/tmp/tmpdir"; B="$LAB/tmp/bakeoff/nebulae/scratch/cpu"; N=$1; K=$2; Z=$3; shift 3
cd "$LAB/tmp/bakeoff/nebulae/shoot/sheet24/photoreal/tools/nebular/craft"
mkdir -p "$B/$N"; rm -f "$B/$N"/*.f32(N)
env "$@" KIND=a CORES=2 SPP=${SPP:-2} MAP_CACHE="$B/maps3" node run.mjs sheet.ts "$B/$N" $K $Z 2>&1 | tail -30
python3 tone.py "$B/$N" "$B/$N.png" 6 $Z
