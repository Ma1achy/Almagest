#!/usr/bin/env bash
# Manual J4 GPU verification. Run from a checkout with photoreal dependencies installed.
# No tolerance changes or writes to the pinned anchor. Keep captures for inspection.
set -euo pipefail
web=$(cd "$(dirname "$0")/.." && pwd)
cd "${1:?Pass the Galaxy-JEPA worktree as the first argument}"
jepa=$PWD
out=$(mktemp -d "${TMPDIR:-/tmp}/j4-gpu.XXXXXXXX")
old="$out/before"
echo "J4 captures and logs in $out"
export GALAXY_GPU_LOCK="$jepa/datasets/splat_realism_bench/.gpu.lock"
export SPLAT_FIXTURE_DIR="$jepa/tests/fixtures/splats/parity_v1"
export CI=1
uv run python src/galaxy_jepa/splats/generate_config.py --web-root "$web" --check
git -C "$web" worktree add --detach "$old" 3f166a2
cleanup() {
  if [[ -L "$old/photoreal/node_modules" ]]; then unlink "$old/photoreal/node_modules"; fi
  if [[ -L "$old/tests/fixtures/splats/parity_v1" ]]; then unlink "$old/tests/fixtures/splats/parity_v1"; fi
  git -C "$web" worktree remove "$old"
}
trap cleanup EXIT
ln -s "$web/node_modules" "$old/photoreal/node_modules"
# The original Playwright suite resolves its v1 fixture path relative to the repository.
git archive b2c48e3 tests/fixtures/splats/parity_v1 | tar -x -C "$out"
mkdir -p "$old/tests/fixtures/splats"
ln -s "$out/tests/fixtures/splats/parity_v1" "$old/tests/fixtures/splats/parity_v1"

# Report every failed gate even if the historical frame-time assertions fail first.
failed=0
gate() {
  local label=$1
  shift
  echo "Running $label"
  if ! "$@" 2>&1 | tee "$out/$label.log"; then
    echo "FAILED $label" >&2
    failed=1
  fi
}
locked() {
  uv run python -c '
from tools.realism_loop.golden import gpu_lock
import subprocess, sys
with gpu_lock(owner="J4 " + sys.argv[2]):
    sys.exit(subprocess.call(sys.argv[2:], cwd=sys.argv[1]))
' "$@"
}
golden() {
  uv run python tools/realism_loop/golden.py "$@"
}

for entry in app headless; do
  gate "before-$entry" golden capture --web-root "$old/photoreal" --entry "$entry" --out "$out/v1-$entry"
  gate "after-$entry" golden capture --web-root "$web" --entry "$entry" --out "$out/v2-$entry"
  gate "compare-$entry" golden diff "$out/v1-$entry" "$out/v2-$entry" --out "$out/diff-$entry"
  gate "anchor-$entry" golden check --web-root "$web" --entry "$entry"
done

# Do not let a tolerance pass obscure a changed byte in a linear tap or display pixel.
gate exact uv run python - "$out" <<'PY'
import json
import sys
from pathlib import Path
import numpy as np
from PIL import Image

root = Path(sys.argv[1])
changes = []
for entry in ("app", "headless"):
    a, b = root / f"v1-{entry}", root / f"v2-{entry}"
    for scene in json.loads((a / "metadata.json").read_text())["scenes"]:
        for tap in ("raster.npy", "scene.npy", "display.png"):
            def pixels(path):
                if path.suffix == ".npy":
                    return np.load(path, allow_pickle=False).tobytes()
                with Image.open(path) as image:
                    return image.convert("RGB").tobytes()
            if pixels(a / scene / tap) != pixels(b / scene / tap):
                changes.append((entry, scene, tap))
if changes:
    raise SystemExit(f"Changed taps (review alongside the harness race report): {changes}")
print("Every captured tap matches 3f166a2 byte for byte.")
PY

gate native locked "$web" npm run validate:wgsl -- --native
for version in before after; do
  package="$old/photoreal"
  if [[ "$version" == after ]]; then package=$web; fi
  npm --prefix "$package" run build
  gate "parity-$version" locked "$package" npx --no-install playwright test tests/webgpu-parity.spec.ts
done
# perf:gate owns the lock itself and stamps a dirty tree in its results.
gate performance npm --prefix "$web" run perf:gate -- --allow-dirty --out "$out/perf.json"
echo "Review captures and per-scene parity logs in $out"
exit "$failed"
