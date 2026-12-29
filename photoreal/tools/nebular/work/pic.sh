#!/bin/zsh
# pic.sh SNAP NAME IDX SIZE SPP ENV..: one region's picture on one thread, in the queue
B="$LAB/tmp/bakeoff/nebulae"; C="$B/scratch/cpu"; S=$1; M=$2; I=$3; Z=$4; P=$5; shift 5; export TMPDIR="$LAB/tmp/tmpdir"
cd "$B/shoot/$S/photoreal/tools/nebular/craft"; mkdir -p "$C/$M"
env IDS=339.0.12,97.0.45,326.0.28 ONLY=$I KIND=a CORES=1 SPP=$P PARTS=1 "$@" MAP_CACHE="$C/maps-$S-${M%%.*}" zsh "$LAB/tmp/cpulock.sh" perl -e 'alarm shift; exec @ARGV' 890 nice node run.mjs sheet.ts "$C/$M" 3 $Z 2>&1 | tail -1
