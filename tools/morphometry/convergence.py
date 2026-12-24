"""The same drawn galaxy near and far: does the far picture keep the structure of the near one?

convergence.py NEAR_DIR   pairs nSEED-I and cSEED-I; the near one is taken down to the far one's scale."""

import json
import sys
from pathlib import Path

import numpy as np
from scipy.ndimage import gaussian_filter, map_coordinates


def r_band(f):
    return np.fromfile(f.with_suffix(".scene.f32"), "<f4").reshape(3, 512, 512)[1].astype(float)


def main(root):
    for f in sorted(Path(root).glob("c*.json")):
        g = f.with_name("n" + f.name[1:])
        if not g.exists():
            continue
        far, near = json.loads(f.read_text()), json.loads(g.read_text())
        a, b = r_band(f), r_band(g)
        k = lambda d: d["distanceMpc"] / (1 + d["redshiftZ"]) ** 2 * d["scale"]  # length a pixel
        step = k(far) / k(near)
        n = int(256 / step) - 2
        at = (np.indices((2 * n, 2 * n)) - n + 0.5) * step + 255.5
        # Pixel averages: smooth the near one to one far pixel, then both by a pixel more against resampling.
        b = gaussian_filter(map_coordinates(gaussian_filter(b, step * 0.29), at, order=1), 1)
        a = gaussian_filter(a, 1)[256 - n : 256 + n, 256 - n : 256 + n]
        a, b = a / a.sum(), b / b.sum()
        use = b > 0.02 * np.percentile(b, 99.5)
        fine = lambda x: (np.log(np.clip(x, 1e-12, None)) - gaussian_filter(np.log(np.clip(x, 1e-12, None)), 5))[use]
        p, q = fine(a), fine(b)
        print(f.stem, far["preset"], f"scale {step:.2f}", f"light differs {np.abs(a - b).sum():.3f}", f"fine structure rms far {p.std():.3f} near {q.std():.3f} match {np.corrcoef(p, q)[0, 1]:.2f}")


if __name__ == "__main__":
    main(*sys.argv[1:])
