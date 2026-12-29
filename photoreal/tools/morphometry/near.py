"""The few well resolved real pictures and drawn galaxies framed alike, through shape.full.

near.py REAL_ROOT DRAWN_DIR OUT.csv TILES.npz   measures (needs photutils)
near.py sheet TILES.npz SHEET.png                draws (needs matplotlib only)
Real: nearby SDSS g r i mosaics (512 px). Names and one-degree cones are checked before opening pixels.
Drawn: DIR/ID.scene.f32 of a `near` plan. Both are taken to 256 px; drawn ones get the seeing of the
mosaics (1.3") and the sky noise of a real mosaic drawn at random, in surface brightness."""

import json
import sys
from pathlib import Path

import numpy as np

from veto import allowed

NEVER = {"NGC3031", "NGC5474", "NGC0628", "NGC1300", "NGC0891", "NGC5457", "NGC3034", "NGC4676", "NGC3351", "NGC4321", "NGC2403", "NGC4594", "NGC5907", "NGC5055", "NGC4736", "NGC5236", "MilkyWay"}


def half(a):
    return a.reshape(3, 256, 2, 256, 2).sum((2, 4))


def real(root):
    from astropy.io import fits

    for d in sorted(Path(root).iterdir()):
        f = d / "sdss.fits"
        if d.name in NEVER or not f.exists():
            continue
        h = fits.getheader(f)
        if not allowed(h["CRVAL1"], h["CRVAL2"]) or str(h.get("BANDS")).strip() != "gri":
            continue
        a = np.nan_to_num(fits.getdata(f).astype(float))
        yield d.name, half(a), abs(h["CD2_2"]) * 3600 * 2


def rgb(a, top):
    i = np.clip(a.mean(0), 1e-9, None)
    k = np.arcsinh(i / top * 12) / np.arcsinh(12) / (i / top) / top
    return np.clip(np.stack([a[2] * k * 0.8, a[1] * k, a[0] * k * 1.45], -1), 0, 1)


def main(root, drawn, out, tile_file):
    import pandas as pd

    from shape import background, full
    from stamp import SEEING, blur

    rows, tiles, skies = [], {"real": [], "drawn": []}, []
    for name, a, px in real(root):
        try:
            _, sky = background(a)
            row = full(a, 1.3)
        except ValueError as e:
            print(name, e)
            continue
        skies.append(sky / px**2)
        rows.append(dict(id=name, side="real", px=px, **row))
        tiles["real"].append((name, background(a)[0]))
    rng = np.random.default_rng(4)
    for f in sorted(Path(drawn).glob("n*.json")):
        d = json.loads(f.read_text())
        a = np.fromfile(f.with_suffix(".scene.f32"), "<f4").reshape(3, 512, 512)[::-1]
        px = d["scale"] * 2
        s = skies[rng.integers(len(skies))] * px**2
        a = half(np.array([blur(b.astype(float), 1.3 * k, d["scale"]) for b, k in zip(a, SEEING)]))
        a = a + rng.normal(0, 1, a.shape) * s[:, None, None]
        try:
            rows.append(dict(id=d["id"], side="drawn", px=px, preset=d["preset"], **full(a, 1.3)))
        except ValueError as e:
            print(d["id"], e)
            continue
        tiles["drawn"].append((d["id"] + " " + d["preset"], background(a)[0]))
    pd.DataFrame(rows).to_csv(out, index=False)
    names = [(side, name) for side in tiles for name, _ in tiles[side]]
    np.savez(tile_file, names=names, light=np.array([a for side in tiles for _, a in tiles[side]], "f4"))


def sheet(tile_file, out):
    import matplotlib

    matplotlib.use("Agg")
    import matplotlib.pyplot as plt

    z = np.load(tile_file)
    n = min(18, *(sum(z["names"][:, 0] == s) for s in ("real", "drawn")))
    fig, ax = plt.subplots(6, 6, figsize=(24, 24.6), layout="constrained")
    for x in ax.flat:
        x.axis("off")
    for side, block in (("real", ax[:, :3]), ("drawn", ax[:, 3:])):
        for x, k in zip(block.flat, np.flatnonzero(z["names"][:, 0] == side)[:n]):
            a = z["light"][k]
            x.imshow(rgb(a, np.percentile(a[1], 99.7)), origin="lower")
            x.set_title(f"{side.upper()}: {z['names'][k, 1]}", fontsize=13)
    fig.savefig(out, dpi=80)


if __name__ == "__main__":
    sheet(*sys.argv[2:]) if sys.argv[1] == "sheet" else main(*sys.argv[1:])
