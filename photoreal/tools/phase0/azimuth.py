"""Matched deprojected sectors and differential colours, same inputs as stellar.py."""
from stellar import INDICES, NORTH_Z_BIAS, deproject
from replay import (
    frozen,
    source,
    observe,
    match,
    background,
    digest,
    picture,
)
from pathlib import Path
import csv
import sys
import numpy as np


def colour(zr):
    z, r = zr
    return 2.5 * np.log10(z / r) if min(z, r) > 0 else np.nan


def measure(f, j):
    plane, z, r, g = deproject(f, j)
    radius = abs(plane)
    angle = np.floor((np.angle(plane) + np.pi) * 12 / np.pi) % 24

    def flux(mask):
        return np.array([np.median(c[mask]) for c in (z, r)])

    ring = abs(radius - 3) < 0.125
    outer = (radius > 3.4) & (radius < 3.9)
    inner = (radius > 2.5) & (radius < 2.8)
    lo, hi = np.percentile(r[ring], [25, 75])
    yield [
        colour(flux(ring)),
        colour(flux(inner) - flux(outer)),
        colour(flux(ring & (r >= hi)) - flux(ring & (r <= lo))),
    ]
    # Signed flux after the same corner subtraction used by match().
    # Keep negative z values. Dropping them would bias the faintest sample.
    n = j["size"]
    sky = np.hypot(*(np.indices((n, n)) - (n - 1) / 2)) > 0.46 * n
    zero = flux(sky)
    yield [
        *((flux(ring) - zero) / j["scale"] ** 2),
        *((flux((radius > 4) & (radius < 4.5)) - zero) / j["scale"] ** 2),
    ]
    for h in np.arange(1, 4.51, 0.25):
        ann = abs(radius - h) < 0.125
        for k in range(24):
            m = ann & (angle == k)
            if m.any():
                sb = [np.median(c[m]) / j["scale"] ** 2 for c in (g, r, z)]
                mags = [22.5 - 2.5 * np.log10(v) if v > 0 else np.nan for v in sb]
                yield [h, k * 15 - 172.5, *mags, *sb]


def compare(folder, before, after):
    visits = [dict(np.load(folder / f"{b}.npz")) for b in "zrg"]
    jobs = frozen("gallery")
    sectors, cols, sky = [], [], []
    for i, idx in enumerate(INDICES):
        j = jobs[idx]
        real = np.load(folder / f"ref{i}.npy")
        assert digest(real) == j["sha256"]
        meta = j["captures"][1]
        raw = [source(p, i, j, 1) for p in (before, after)]
        models = [
            np.stack(
                [
                    observe(
                        b,
                        visits[k],
                        meta["seconds"][k],
                        meta["stack"],
                        [meta["seed"], k],
                        j["scale"],
                    )
                    for k, b in enumerate(a)
                ]
            )
            for a in raw
        ]
        frames = match([real, *models], j, background(folder, j))
        for label, f in zip(
            ["Legacy", "Before", "After", "survey", "optics", "edited"],
            [*frames, real, *raw],
        ):
            rows = measure(f, j)
            absolute, radial, azimuthal = next(rows)
            if idx in NORTH_Z_BIAS:
                absolute = np.nan
            cols.append([idx, label, j["catalogue"]["dec"], absolute, radial, azimuthal])
            sky.append([idx, label, *next(rows)])
            if label in ("Legacy", "Before", "After"):
                sectors.extend([idx, label, *row] for row in rows)
                if i == 0:
                    picture(f, j).save(after / f"{label}-ngc7479.png")
    for name, header, data in [
        ("sky", "index,column,z3,r3,z4_4.5,r4_4.5", sky),
        ("sectors", "index,column,h,angle,g,r,z,g_flux,r_flux,z_flux", sectors),
        ("outer", "index,column,dec,rz,radial_difference,azimuthal_difference", cols),
    ]:
        with (after / f"{name}.csv").open("w", newline="") as out:
            out.write(header + "\n")
            csv.writer(out).writerows(data)
    print(np.nanmedian(np.array(cols)[:, 3:].astype(float).reshape(-1, 6, 3), axis=0))


if __name__ == "__main__":
    compare(*map(Path, sys.argv[1:]))
