#!/bin/sh
# Every proof picture at full size: sh batch.sh outdir [name filter]. Freezes the code first, so work can go on. Two pictures at a time.
o=$(realpath -m "$1"); d=${TMPDIR:-/tmp}/ground-frozen-$$; mkdir -p "$o" "$d/tools/studies/objects"; cp ../../../package.json "$d/"; for m in ground-history land-kinds planet-surfaces planet-land landforms terrain planet-lava; do mkdir -p "$d/tools/studies/objects/$m"; (cd ../$m && find . -name '*.ts' -not -path './out/*' | tar cf - -T -) | tar xf - -C "$d/tools/studies/objects/$m"; done
cd "$d/tools/studies/objects/ground-history"; L=$(node -e "import('./scenes.ts').then(m => console.log(Object.keys(m.LANDS).join('\n')))" | grep -E "${2:-.}" | grep -vE '^(flow-(wet|dry)-(year|10k|10M)-over|c-(dry-mud|dry-salt|wind|lag|heat|run|cool-top|cool-columns|cool-glass|hits|crusts|spring|rot|granite|slate|limestone|basalt)-over)$')
draw() { # two threads each
  [ -n "$1" ] && node ../land-kinds/draw.ts "$1" --book scenes.ts --spp 3 --n ${N:-1024} --threads 2 --out "$o" --linear '' --skip 1; }
a=$(echo "$L" | awk 'NR%2' | paste -sd,); b=$(echo "$L" | awk 'NR%2==0' | paste -sd,); draw "$a" & draw "$b"; wait
