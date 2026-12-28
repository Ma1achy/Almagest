"""Two-point clustering of galaxies from slice.ts dumps, against the measured power law.
usage: check_clustering.py X0 X1 Y0 Y1 Z0 Z1 FILES.f64...   (box in Mpc; a border of 20 Mpc is left out)"""
import sys
import json
from pathlib import Path
import subprocess
import numpy as np
from scipy.spatial import cKDTree

H = json.loads(subprocess.check_output(["node", Path(__file__).with_name("history.mjs")]))["hubbleOver100"]
RB = np.geomspace(0.1, 25, 13)


def xi(p, lo, hi):
    r = np.random.default_rng(1).uniform(lo, hi, (max(4 * len(p), 60000), 3))
    t, u = cKDTree(p), cKDTree(r)
    dd = np.diff(t.count_neighbors(t, RB)) / len(p) ** 2
    rr = np.diff(u.count_neighbors(u, RB)) / len(r) ** 2
    dr = np.diff(t.count_neighbors(u, RB)) / len(p) / len(r)
    return (dd - 2 * dr + rr) / np.maximum(rr, 1e-12)


if __name__ == "__main__":
    b = np.array(list(map(float, sys.argv[1:7]))).reshape(3, 2)
    A = np.concatenate([np.fromfile(f).reshape(-1, 20) for f in sys.argv[7:]])
    m = np.minimum(20, (b[:, 1] - b[:, 0]) * 0.15)
    lo, hi = b[:, 0] + m, b[:, 1] - m
    x = A[:, 1:4]
    inside = np.all((x > lo) & (x < hi), 1)
    Mr = 4.65 - 2.5 * np.log10(A[:, 16]) - 5 * np.log10(H)
    rc = np.sqrt(RB[1:] * RB[:-1])
    print("r Mpc      ", *(f"{v:6.2f}" for v in rc))
    for cut, r0, g in ((-19.5, 5.2, 1.88), (-20.8, 5.98, 1.96)):
        s = inside & (Mr < cut)
        print(f"Mr<{cut} n={s.sum() / np.prod(hi - lo) / H**3:.4f} h3", *(f"{v:6.2f}" for v in xi(x[s], lo, hi) / (r0 / H / rc) ** g), " over the power law")
