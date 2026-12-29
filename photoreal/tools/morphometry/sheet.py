"""Matched real and drawn stamps side by side, same scale, same display law.

sheet.py GAPS_REAL.parquet GAPS_DRAWN.parquet STAMPS OUT.png [per_type]   (rows from targets.gaps, matched)"""

import sys

import numpy as np
import pandas as pd
from astropy.io import fits

from shape import background
from targets import kinds


def picture(path, half=64):
    a = np.load(path) if str(path).endswith(".npy") else fits.getdata(path)
    a = background(a)[0][:, 128 - half : 128 + half, 128 - half : 128 + half]
    # One law for both sides: Lupton with the survey's usual g r i weights.
    r, g, b = a[2], a[1] * 1.0, a[0] * 1.35
    i = np.clip((r + g + b) / 3, 1e-9, None)
    k = np.arcsinh(8 * i / 0.12) / 8 / i / 0.45
    return np.clip(np.stack([r * k, g * k, b * k], -1), 0, 1)


def main(real, drawn, out, per=6):
    import matplotlib

    matplotlib.use("Agg")
    import matplotlib.pyplot as plt

    R, D = pd.read_parquet(real).reset_index(drop=True), pd.read_parquet(drawn).reset_index(drop=True)
    per = int(per)
    types = [t for t in kinds(D)]
    fig, ax = plt.subplots(len(types), 2 * per, figsize=(2 * per * 2.6, len(types) * 2.75), layout="constrained")
    for y, t in enumerate(types):
        for x in ax[y]:
            x.axis("off")
        for side, d, o in (("real", R, 0), ("drawn", D, per)):
            k = kinds(d)[t].to_numpy()
            # Not the clearest few, which flatter: evenly through all that pass the rule.
            i = np.argsort(-k)[: max(int((k > 0.35).sum()), 1)]
            i = i[np.linspace(0, len(i) - 1, min(per, len(i))).astype(int)]
            i = i[k[i] > 0.35]
            for j, n in enumerate(i):
                ax[y, o + j].imshow(picture(d.path[n]), origin="lower", interpolation="nearest")
                ax[y, o + j].set_title(f"{side} {t}\nr {d.mag_r[n]:.1f}", fontsize=9)
    fig.savefig(out, dpi=100)


if __name__ == "__main__":
    main(*sys.argv[1:])
