#!/bin/bash
# Rebuild all observation products without mutating any live comparison output.
set -euo pipefail
cd "$(dirname "$0")"
if [[ $# -eq 0 && -z "${GALAXY_GPU_LOCK:-}" ]]; then
  echo 'Supply --gpu-lock path or --no-lock for a labelled contention run' >&2
  exit 2
fi
disk="$LAB"
work=$(mktemp -d "$disk/tmp/phase0.XXXXXXXX")
echo "Replay directory $work"
export HOME="$work" TMPDIR="$work" XDG_CONFIG_HOME="$work/config" XDG_CACHE_HOME="$work/cache"
export PYTHONDONTWRITEBYTECODE=1 OPENBLAS_NUM_THREADS=1
mkdir -p "$XDG_CONFIG_HOME" "$XDG_CACHE_HOME"
fits="$disk/galaxy-source-references/roman/venv/bin/python"
python3 -m unittest test_phase0
gzip -dc gallery.json.gz > "$work/jobs.json"
python3 fetch.py "$work"
"$fits" exposures.py "$work"
python3 fixtures.py "$work"
"$fits" prepare.py "$work"
node capture.mjs "$(cd ../.. && pwd)" "$work"
python3 replay.py "$work"
python3 controls.py "$work"
status=0
python3 gates.py "$work" || status=$?
python3 figures.py "$work"
node ../perf/run.mjs --tiers desktop,mobile --out "$work/perf.json" "$@"
python3 release.py "$work" || status=$?
echo "Review results in $work"
exit "$status"
