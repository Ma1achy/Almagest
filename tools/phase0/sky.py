"""Independent, non-overlapping multiband sky observations for injection."""

import numpy as np
from detector import sample

from windows import BRICKS, WINDOWS
from fixtures import digest


def allocate(folder, jobs):
    for fold, gids in enumerate(BRICKS):
        fields = [
            (i, j)
            for i, j in enumerate(jobs)
            if j["fold"] == fold and j["survey"] == "legacy_grz"
        ]
        fields.sort(key=lambda p: -p[1]["size"] * p[1]["scale"])
        for gid in gids:
            a = np.load(folder / f"brick{gid}.npy", mmap_mode="r")
            x0, y0, x1, y1 = WINDOWS[gid]
            x, y, row = x0, y0, 0
            # Split each fold between two reserved bricks, placing large fields first.
            count = (len(fields) + 1) // 2 if gid == gids[0] else len(fields)
            for _ in range(count):
                i, j = fields[0]
                n = int(np.ceil(j["size"] * j["scale"] / 0.262)) + 12
                if x + n > x1:
                    x, y, row = x0, y + row, 0
                if y + n > y1:
                    break
                tile = a[:, y : y + n, x : x + n]
                assert np.isfinite(tile).all()
                j["blank"] = dict(gid=gid, x=x, y=y, n=n, sha256=digest(tile))
                fields.pop(0)
                x += n
                row = max(n, row)
        if fields:
            raise ValueError((fold, fields[0][0]))


def background(folder, j):
    w = j["blank"]
    x, y, n = w["x"], w["y"], w["n"]
    a = np.load(folder / f"brick{w['gid']}.npy", mmap_mode="r")[:, y : y + n, x : x + n]
    if digest(a) != w["sha256"]:
        raise ValueError("Changed background")
    # Native brick references bypass the viewer. Even at 0.262 arcsec
    # the other pointings are on new tangent grids. Draw an independent
    # subpixel origin for each pointing, shared across bands. Mimic the
    # viewer resampling in native SB units before integrating output area.
    if j["catalogue"]["wcs"] == "lane FITS":
        return a[:, 6:-6, 6:-6].astype(float)
    size = j["size"]
    q = j["scale"] / 0.262
    phase = np.random.default_rng([int(j["target"]), 4]).uniform(-0.5, 0.5, (2, 1, 1))
    xy = (np.indices((size, size))[::-1] - (size - 1) / 2) * q + (n - 1) / 2 + phase
    return np.stack([sample(b, xy) * q * q for b in a])
