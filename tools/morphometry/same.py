"""The same draws from two engines: pixels, light and shapes. Repeats of one engine are identical, so any
difference is the engine's. same.py OLD_DIR NEW_DIR"""

import sys
from pathlib import Path

import numpy as np
import pandas as pd

from shape import full
from stamp import observe

MEASURES = ["mag_r", "gr_all", "ri_all", "concentration", "A1_outer", "arm_strength", "pitch", "bar", "shape_asymmetry"]


def main(old, new):
    rows = []
    for f in sorted(Path(new).glob("*.scene.f32")):
        g = Path(old) / f.name
        if not g.exists():
            continue
        a, b = (np.fromfile(p, "<f4").reshape(3, 512, 512)[::-1].astype(float) for p in (g, f))
        row = dict(id=f.name[:-10], pixels=np.abs(a - b).sum() / np.abs(a).sum(), light=2.5 * np.log10(b[1].sum() / a[1].sum()))
        m, bright = [], 10 ** (0.4 * (22.5 - 14)) / a[1].sum()  # as if of magnitude 14
        for scene in (a, b):  # same photons and a quiet sky for both, so that only the engine differs
            rng = np.random.default_rng(1)
            m.append(full(observe(scene * bright, 1.2, rng.normal(0, 0.002, (3, 256, 256)), rng), 1.2))
        rows.append(row | {k: m[1][k] - m[0][k] for k in MEASURES if k in m[0] and k in m[1]})
    d = pd.DataFrame(rows)
    print(d.round(4).to_string(index=False))
    return not d.empty and d.pixels.max() < 0.01


if __name__ == "__main__":
    sys.exit(0 if main(*sys.argv[1:]) else 1)
