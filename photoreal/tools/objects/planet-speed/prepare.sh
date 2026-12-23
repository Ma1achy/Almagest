#!/bin/bash
# prepare.sh WORK: takes the clouds job from its own branch, adds our page export, makes its maps and builds it. About 5 minutes on four cores.
set -e; here=$(cd "$(dirname "$0")" && pwd); W=$(mkdir -p "$1" && cd "$1" && pwd); src=$W/clouds; mkdir -p "$src"
git -C "$here" archive --prefix= origin/cloud/planet-clouds:photoreal/tools tools 2>/dev/null | tar x -C "$src" || (cd "$here" && git archive "origin/cloud/planet-clouds" --format=tar -- :/photoreal/tools/objects | tar x -C "$src")
d=$(find "$src" -type d -name planet-clouds | head -1); bash "$here/patch.sh" "$d"; cd "$d"
python3 -c "import scipy,numba,PIL,matplotlib" 2>/dev/null || pip install -q scipy numba pillow matplotlib
cargo build --release; B=target/release/planet-clouds; cp $B "$W/planet-clouds"
node land.ts 1152 "$W/land1152.f32" & node land.ts 4096 "$W/land4k.f32" & python3 export_air.py earth "$W/air_earth.bin" & wait
$B climate --land "$W/land1152.f32" --out "$W/c192" --nx 192 --days 26; $B fine --out "$W/c192" --w 2048
