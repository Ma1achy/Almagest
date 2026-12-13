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
git -C "$root" archive 63949c45 src data public index.html headless.html package.json tsconfig.json |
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
mkdir -p "$work/hold"/{before,after}
"$fits" holdout.py "$work/hold" --fresh
git show 63949c45:photoreal/tools/phase0/morphology.py > "$work/control.py"
for panel in "$work" "$work/hold"; do
  cp "$panel/jobs.json" "$panel/before/jobs.json"
  PYTHONPATH="$PWD" python3 "$work/control.py" "$panel"
  mv "$panel/after/jobs.json" "$panel/before/jobs.json"
  python3 morphology.py "$panel"
  node capture.mjs "$work/control" "$panel/before" --on-only
  node capture.mjs "$root" "$panel/after" --on-only
  mkdir -p "$panel/results"
  python3 morphology_report.py "$panel" "$panel/results" | tee "$panel/results/summary.txt"
  python3 structure_tells.py "$panel" "$panel/results/tells.csv" > "$panel/results/tells.txt"
  python3 bar_distribution.py "$work/s4g.dat" "$panel/results/targets.csv" > "$panel/results/bars.txt"
done
echo "Results in $work/results and $work/hold/results"
mkdir -p "$work/edge"/{before,after,flat}
"$fits" edge_profiles.py "$work/edge"
node capture.mjs "$work/control" "$work/edge/before" --on-only
node capture.mjs "$work/control" "$work/edge/flat" --on-only
node capture.mjs "$root" "$work/edge/after" --on-only
python3 edge_profiles.py "$work/edge" "$work/results"
python3 structure_seeds.py "$work"
node capture.mjs "$work/control" "$work/seeds/before" --on-only
node capture.mjs "$root" "$work/seeds/after" --on-only
python3 structure_seeds.py "$work" "$work/results"
