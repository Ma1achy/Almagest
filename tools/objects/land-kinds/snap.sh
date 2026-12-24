#!/bin/sh
# Freezes the code into $1 and draws every picture there, so that work can go on: sh snap.sh dir outdir [draw.ts options]
d=$1; o=$(realpath -m "$2"); shift 2; mkdir -p "$d" "$o"; for m in land-kinds planet-surfaces planet-land landforms terrain planet-lava; do rm -rf "$d/$m"; mkdir -p "$d/$m"; (cd ../$m && find . -name '*.ts' -o -name '*.sh' | tar cf - -T -) | tar xf - -C "$d/$m"; done; cp ../../../package.json "$d/"; cd "$d/land-kinds" && exec sh batch.sh "$o" "$@"
