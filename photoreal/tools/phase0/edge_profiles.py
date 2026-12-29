"""Supplemental edge-on controls. Prepare with Astropy, report with SciPy."""
import csv
import json
from pathlib import Path
import subprocess
import sys
import numpy as np
from fixtures import digest


def prepare(d):
    from astropy.cosmology import Planck18
    from astropy.io import fits

    jobs = []
    for name, ra, dec, scale, pa, inc, dist, rad in [
        (4565, 189.084914, 25.9867, 3.6, -44.5, 87, 13, 120),
        (5746, 221.233, 1.9547, 1.6, -79.5, 85, 27, 145),
    ]:
        url = (
            f"https://www.legacysurvey.org/viewer/fits-cutout?ra={ra}&dec={dec}"
            f"&layer=ls-dr10&pixscale={scale}&size=512&bands=grz"
        )
        path = d / f"{name}.fits"
        if not path.exists():
            subprocess.run(
                ["curl", "-fsSL", "--retry", "3", url, "-o", path], check=True
            )
        a = fits.getdata(path)[::-1, ::-1].astype(float) * (scale / 0.262) ** 2
        np.save(d / f"ref{len(jobs)}", a)
        z = dist * 0.00023
        distance = Planck18.angular_diameter_distance(z).value
        k = distance * scale / 206.265
        jobs.append(
            dict(
                name=f"NGC {name}",
                id=str(name),
                camera="decals_decam",
                preset="edge_on",
                inc=inc,
                pa=pa,
                size=512,
                survey="legacy_grz",
                distance=distance,
                z=z,
                rgb=list("zrg"),
                scale=scale,
                kpc_px=k,
                morphology="Sb",
                sha256=digest(a),
                params=dict(seed=name, kpcPerUnit=k * rad / 1.925),
            )
        )
    for folder in [d, d / "before", d / "after"]:
        (folder / "jobs.json").write_text(json.dumps(jobs))

    for j in jobs:
        j["params"]["warpStrength"] = 0
    (d / "flat/jobs.json").write_text(json.dumps(jobs))


def vertical(f, j):
    from scipy.ndimage import gaussian_filter, map_coordinates
    from scipy.signal import find_peaks
    from structure_tells import geometry

    c, h = geometry(j)
    f = gaussian_filter(f.astype(float) - np.median(f), 1.1)
    for r in [1.5, 2.5, 3.25, 3.75]:
        for side in [-1, 1]:
            z = np.linspace(-1, 1, 161)
            u = (
                h
                * (side * r + np.linspace(-0.2, 0.2, 31) + 1j * z[:, None])
                * np.exp(1j * np.radians(j["pa"]))
            )
            p = np.median(
                map_coordinates(f, [c + u.imag, c + u.real], order=1), 1
            ).clip(0)
            q = np.interp([0.16, 0.5, 0.84], p.cumsum() / p.sum(), z)
            yield side * r, q[1], (q[2] - q[0]) / 2, len(
                find_peaks(p, prominence=0.15 * p.max(), distance=7)[0]
            )


def report(d, out):
    from morphology_report import read, sheet

    jobs = json.load(open(d / "jobs.json"))
    sheet(d, out / "edge.jpg", jobs, range(len(jobs)), 512, 1)
    with open(out / "edge.csv", "w") as f:
        w = csv.writer(f, lineterminator="\n")
        w.writerow(
            ["name", "frame", "r_h", "median_z", "half68", "peaks", "ref_sha256"]
        )
        for i, j in enumerate(jobs):
            frames = read(d, i, j)
            frames.append(
                np.fromfile(d / "flat" / f"{i}-1.bin", "<f4").reshape(3, 512, 512)
            )
            for k, frame in zip(["ref", "before", "after", "before_flat"], frames):
                for row in vertical(frame[1], j):
                    w.writerow([j["name"], k, *row, j["sha256"]])


if __name__ == "__main__":
    if len(sys.argv) == 2:
        prepare(Path(sys.argv[1]))
    else:
        report(*map(Path, sys.argv[1:]))
