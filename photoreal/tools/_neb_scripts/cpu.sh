#!/bin/zsh
# cpu.sh NAME REGIONS SIZE [VAR=.. ANG=..]: one variant of the CPU picture
export TMPDIR="$LAB/tmp/tmpdir"; B="$LAB/tmp/bakeoff/nebulae/scratch/cpu"; N=$1; R=$2; Z=$3; shift 3
cd "$LAB/rosse-worktrees/exp-nebulae/photoreal/tools/nebular/craft"
mkdir -p "$B/$N"; rm -f "$B/$N"/*.f32
env "$@" KIND=a ONLY=$R CORES=2 SPP=${SPP:-2} MAP_CACHE="$B/maps2" node run.mjs sheet.ts "$B/$N" 12 $Z 2>&1 | tail -4
python3 tone.py "$B/$N" "$B/$N.png" 2 $Z
