"""Measure a list of stamps with everything in shape.full, resumable.

sample.py LIST.csv OUT_DIR SECONDS [SKIES.npy SKIES.txt]
LIST needs id, path, fwhm. Paths ending .scene.f32 are drawn galaxies (i, r, g at 0.198"):
they are blurred and put on a real sky first, chosen by id, and the stamp is kept beside OUT."""

import sys
import time
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import numpy as np
import pandas as pd
from astropy.io import fits

from shape import full
from stamp import observe

SKY = None


def start(skies):
    global SKY
    SKY = np.load(skies, mmap_mode="r") if skies else None


def one(job):
    r, out = job
    row = dict(id=r["id"])
    try:
        if r["path"].endswith(".scene.f32"):
            a = np.fromfile(r["path"], "<f4").reshape(3, 512, 512)[::-1]
            rng = np.random.default_rng(abs(hash_id(r["id"])))
            a = observe(a, r["fwhm"], np.asarray(SKY[rng.integers(len(SKY))]), rng)
            np.save(out / f"{r['id']}.npy", a)
        elif r["path"].endswith(".f32"):
            a = np.fromfile(r["path"], "<f4").reshape(3, 256, 256)[::-1]
        elif r["path"].endswith(".npy"):
            a = np.load(r["path"])
        else:
            a = fits.getdata(r["path"]).astype(np.float32)
        if a.shape != (3, 256, 256) or not np.isfinite(a).all():
            raise ValueError("bad stamp")
        row.update(full(a, r["fwhm"]))
    except Exception as e:  # a failed stamp is a row with an error, never a gap
        row["error"] = f"{type(e).__name__}: {e}"
    return row


def hash_id(s):
    import zlib

    return zlib.crc32(str(s).encode())


def table(out):
    return pd.concat([pd.read_csv(p, dtype={"id": str}) for p in sorted(Path(out).glob("part*.csv"))], ignore_index=True)


if __name__ == "__main__":
    items, out, seconds = pd.read_csv(sys.argv[1], dtype={"id": str}), Path(sys.argv[2]), float(sys.argv[3])
    skies = sys.argv[4] if len(sys.argv) > 4 else None
    out.mkdir(parents=True, exist_ok=True)
    t0 = time.time()
    left = 0
    with ProcessPoolExecutor(2, initializer=start, initargs=(skies,)) as pool:
        for c in range(0, len(items), 200):
            f = out / f"part{c // 200:05d}.csv"
            if f.exists():
                continue
            if time.time() - t0 > seconds:
                left += 1
                continue
            rows = list(pool.map(one, [(r, out) for r in items.iloc[c : c + 200].to_dict("records")], chunksize=5))
            pd.DataFrame(rows).to_csv(f.with_suffix(".tmp"), index=False)
            f.with_suffix(".tmp").rename(f)
            print(f.name, round(time.time() - t0), flush=True)
    print("parts left", left)
