"""Pin the science arrays, independent of tar order, gzip timestamps or FITS dates."""

import hashlib
import json
from pathlib import Path
import sys
import numpy as np


def digest(a):
    return hashlib.sha256(np.ascontiguousarray(a).tobytes()).hexdigest()


def fingerprints(folder):
    out = {}
    for key in ("standard", "p330e", "hst", "jwst", "g", "r", "z"):
        arrays = (
            dict(np.load(folder / f"{key}.npz"))
            if len(key) == 1
            else {key: np.load(folder / f"{key}.npy")}
        )
        for name, a in arrays.items():
            # Avoid dependency on the last digits of wcslib arithmetic.
            if name in ("xy", "output"):
                a = a.round(6)
            out[key + "/" + name] = digest(a)
    return out


if __name__ == "__main__":
    values = fingerprints(Path(sys.argv[1]))
    expected = json.loads(Path(__file__).with_name("fixtures.json").read_text())
    changed = [
        k for k in set(values) | set(expected) if values.get(k) != expected.get(k)
    ]
    if changed:
        raise ValueError(f"Science input drift: {changed}")
