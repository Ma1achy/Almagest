"""Compare column statistics on a fixed physical grid. All scales in kpc."""

import json
import sys
from pathlib import Path
import numpy as np
from scipy.ndimage import gaussian_filter, map_coordinates

root, refs = map(Path, sys.argv[1:3])
beam = 18 * 8580 / 206265
pixel = beam / 4
n = 62
yy, xx = np.indices((n, n)) - (n - 1) / 2
r = np.hypot(xx, yy)


def stats(a, dx, scales):
    h, w = a.shape
    y, x = np.indices(a.shape) - (h - 1) / 2
    radius = np.hypot(y, x)
    mask = (radius < 0.47 * h) & (radius > 0.1 * h)
    # Remove radial gradient from the PDF and excursion sets.
    ratio = a.copy()
    ring = np.floor(radius / 3)
    for j in np.unique(ring):
        sel = ring == j
        ratio[sel] /= max(1e-9, np.mean(a[sel]))
    logs = np.log(ratio[mask & (ratio > 0)])

    # Hessian eigenvalue coherence on positive high-contrast ridges.
    # A line has one large negative curvature, a round peak two.
    def shape(s):
        sm = gaussian_filter(ratio, s)
        xx = gaussian_filter(ratio, s, order=(0, 2))
        yy = gaussian_filter(ratio, s, order=(2, 0))
        xy = gaussian_filter(ratio, s, order=(1, 1))
        d = np.hypot(xx - yy, 2 * xy)
        lo, hi = (xx + yy - d) / 2, (xx + yy + d) / 2
        use = (
            mask & (sm > np.percentile(sm[mask], 80)) & (lo < 0) & (abs(hi) <= abs(lo))
        )
        q = abs(hi[use] / lo[use])
        return dict(
            samples=int(q.size),
            filament=float(np.mean(q < 1 / 3)),
            blob=float(np.mean(q > 2 / 3)),
        )

    # Average 2D power per Fourier mode, not power per shell.
    f = (
        np.abs(
            np.fft.fftshift(
                np.fft.fft2((a - a.mean()) * np.outer(np.hanning(h), np.hanning(w)))
            )
        )
        ** 2
    )
    k = np.round(np.hypot(y - 0.5, x - 0.5)).astype(int)
    power = np.bincount(k.ravel(), weights=f.ravel()) / np.maximum(
        1, np.bincount(k.ravel())
    )
    ii = np.arange(scales[0], scales[1] + 1)
    slope = np.polyfit(np.log(ii), np.log(power[ii]), 1)[0]
    hist, edges = np.histogram(logs, bins=40, density=True)
    return dict(
        sigmaLn=float(logs.std()),
        skewLn=float(np.mean(((logs - logs.mean()) / logs.std()) ** 3)),
        pdf=hist.tolist(),
        edges=edges.tolist(),
        slope=float(slope),
        power=power.tolist(),
        scalesKpc=[dx * h / i for i in scales],
        shape={round(s * dx, 3): shape(s) for s in (1, 2, 4)},
    )


def sample(d):
    st = json.loads((d / "report512.json").read_text())["results"][0]["state"]
    cam = st["camera"]
    g = json.loads((d / "metrics.json").read_text())["catalogues"]["628"]
    scale = cam["zoom"] * cam["baseScale256"] * 2
    if cam.get("orbitDistance") and cam.get("sensorShortMm") and cam.get("focalLength_mm"):
        scale = (cam["focalLength_mm"] * cam.get("framingCrop", 1)
                 * 512 / cam["sensorShortMm"] / cam["orbitDistance"])
    dx = g["kpcPerUnit"] / scale
    a = np.fromfile(d / "spiral_faceon.f32", "<f4").reshape(512, 512)
    # M51 inclination is close to the 22 degree spiral view.
    blur = gaussian_filter(a, beam / (2.355 * dx))
    grid = map_coordinates(
        blur, [255.5 + yy * pixel / dx, 255.5 + xx * pixel / dx], order=1
    )
    return dict(matched=stats(grid, pixel, (3, 10)), native=stats(a, dx, (10, 100)))


a = np.load(refs / "data/m51_z0mgs_dust.npy")[0, 29:91, 29:91]
assert np.isfinite(a).all()
out = dict(M51=dict(matched=stats(10.0**a, pixel, (3, 10))))
rounds = [("R1", root.parent), ("R2", root)]
if root.name.lower() == "r3":
    rounds = [("R2", root.parent / "r2"), ("R3", root)]
for cell in ["offoff", "offon", "onon"]:
    for label, directory in rounds:
        d = directory / cell
        if (d / "metrics.json").exists():
            out[label + cell] = sample(d)
for k, v in out.items():
    for mode, row in v.items():
        print(
            k,
            mode,
            *(round(row[t], 3) for t in ["sigmaLn", "skewLn", "slope"]),
            row["shape"][list(row["shape"])[0]],
        )
(root / "structure.json").write_text(json.dumps(out, indent=2))
