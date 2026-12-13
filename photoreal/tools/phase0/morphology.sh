#!/bin/bash
# Capture a paired reconstruction without changing the frozen classifier inputs.
set -euo pipefail
cd "$(dirname "$0")"
root=$(cd ../.. && pwd)
disk="$LAB"
work=$(mktemp -d "$disk/tmp/morphology.XXXXXXXX")
echo "Working directory $work"
export HOME="$work" TMPDIR="$work" XDG_CONFIG_HOME="$work/config" XDG_CACHE_HOME="$work/cache"
export PYTHONDONTWRITEBYTECODE=1 OPENBLAS_NUM_THREADS=1
fits="$disk/galaxy-splat-references/roman/venv/bin/python"
mkdir -p "$work/control" "$work/results"
git -C "$root" archive 9120b75e src data public index.html headless.html package.json tsconfig.json |
  tar -x -C "$work/control"
ln -s "$root/node_modules" "$work/control/node_modules"
curl -fLsS --retry 3 https://gz2hart.s3.amazonaws.com/gz2_hart16.csv.gz -o "$work/gz.gz"
curl -fLsS --retry 3 https://www.oulu.fi/astronomy/S4G_PIPELINE4/s4g_p4_table8.dat -o "$work/s4g.dat"
(cd "$work" && shasum -a 256 -c <<'HASHES'
48b8cf496cc7c81676a1620a832292a297701892f24aeb587f6497018afd1fa7  gz.gz
34dcb88703994fe20eeac02d4f9efc976f869e1592029c8ac56b326e4436e182  s4g.dat
HASHES
)
"$fits" morphology_sample.py "$work"
python3 morphology.py "$work"
node capture.mjs "$work/control" "$work/before" --on-only
node capture.mjs "$root" "$work/after" --on-only
python3 morphology_report.py "$work" "$work/results" | tee "$work/results/summary.txt"
python3 zoo_population.py "$work/gz.gz" > "$work/results/population.json"
"$fits" cross_sky.py "$work"
cp "$work/sky.csv" "$work/results/"
echo "Results in $work/results"
