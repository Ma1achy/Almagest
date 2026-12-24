"""The real side of every comparison: shapes, votes given, votes read out. Fit part only, or check at the end.

real_table.py CATALOGUE.parquet SHAPE_DIR EMB_DIR LIST.csv OUT.parquet    (folders and lists may be several, with commas)"""

import hashlib
import sys

import pandas as pd

from compare_round import join


def share(i, salt):
    return int.from_bytes(hashlib.sha256(f"{salt}:{i}".encode()).digest()[:8], "big") / 2**64


if __name__ == "__main__":
    catalogue, shape, emb, stamps, out = sys.argv[1:]
    d, _ = join(shape, emb)
    d = d.drop(columns=["path", "fwhm"], errors="ignore").merge(pd.concat([pd.read_csv(f, dtype={"id": str}) for f in stamps.split(",")]), on="id")
    c = pd.read_parquet(catalogue)
    assert not d.id.isin(c.object_id[c.part == "final"].astype(str)).any(), "a galaxy of the final part"
    c = c[["object_id", "ra", "dec", "modelMag_r", "petroRad_r", "specz", *(k for k in c if k.startswith("gz_n_"))]].rename(columns={"object_id": "id"})
    c["id"] = c.id.astype(str)
    d = d.merge(c, on="id", validate="one_to_one", suffixes=("", "_cat"))
    d["unseen"] = d.id.map(lambda i: share(i, "readout-inner")) >= 0.72
    d.to_parquet(out)
    print(len(d), "real galaxies,", int(d.unseen.sum()), "new to the readout")
