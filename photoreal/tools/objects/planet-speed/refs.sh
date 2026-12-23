#!/bin/bash
# refs.sh WORK [name ...]: the CPU reference picture and our pages for every view of views.json
W=$1; shift; cd "$(dirname "$0")"; for n in ${@:-$(python3 -c "import json;print(*json.load(open('views.json')))")}; do
a=$(python3 -c "
import json,sys; v=json.load(open('views.json'))['$n']; print(' '.join(f'--{k} {x}' for k,x in v.items() if k not in ('ref','gpu')), '--pages', v['ref'], '--gpu', v['gpu'])")
$W/planet-clouds draw --out $W/c192 --land $W/land4k.f32 --air $W/air_earth.bin $a --spp ${SPP:-4} --name ref-$n --export $W/$n- $MORE 2>&1 | grep -E 'steps|drawn' | sed "s/^/$n: /"; done
