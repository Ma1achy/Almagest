"""FITS adapters. Run with Astropy, separately from sklearn."""

from pathlib import Path
import sys
import json
from windows import WINDOWS
import numpy as np
from astropy.io import fits
from astropy.wcs import WCS

HERE = Path(__file__).parent
ROOT = Path("$LAB/galaxy-source-references")
GROUND = ROOT / "lanes/ground/data"


def reference(job):
    n = job["size"]
    x, y = job["catalogue"]["xy"]
    x, y = round(x + 0.5) - n // 2, round(y + 0.5) - n // 2
    src = job["source"]
    if isinstance(src, list):
        planes = []
        c = job["catalogue"]
        for f in src:
            with fits.open(ROOT / f, memmap=False) as hd:
                h = hd[0 if job["survey"] == "ps1_gri" else 1]
                cx, cy = np.rint(
                    WCS(h.header).world_to_pixel_values(c["ra"], c["dec"])
                ).astype(int)
                r = int(
                    min(
                        np.ceil(1.66 * c["radius_px"]),
                        cx,
                        cy,
                        h.shape[1] - cx,
                        h.shape[0] - cy,
                    )
                )
                u, v = cx - r + x, cy - r + y
                plane = h.section[v : v + n, u : u + n].astype(float)
                if job["survey"] == "ps1_gri":
                    plane *= 0.1 / h.header["EXPTIME"]
                planes.append(plane)
        a = np.stack(planes)
    else:
        if src.endswith(".fits"):
            a, h = fits.getdata(ROOT / src, header=True)
            assert h["BANDS"].replace(",", "") == "grz"
        else:
            a = np.load(ROOT / src)
        a = a[::-1, y : y + n, x : x + n].astype(float)
    if job["survey"] == "legacy_grz":
        a *= (job["scale"] / 0.262) ** 2
    assert a.shape == (3, n, n) and np.isfinite(a).all()
    return a[:, ::-1]


def brick(gid):
    frames = []
    for b in "zrg":
        with fits.open(GROUND / f"DR10_{gid}_{b}.fits.fz") as hd:
            h = hd[1]
            assert h.header["MAGZERO"] == 22.5 and h.header["FILTER"][0] == b
            frames.append(h.data)
    return np.stack(frames)


def prepare(folder):
    jobs = json.loads((folder / "jobs.json").read_text())
    for i, j in enumerate(jobs):
        np.save(folder / f"ref{i}", reference(j))
    for g in WINDOWS:
        a = brick(g)
        print(g, np.mean(a == 0, axis=(1, 2)), flush=True)
        np.save(folder / f"brick{g}", a)


if __name__ == "__main__":
    prepare(Path(sys.argv[1]))
