"""Prepare SDSS candidates without enumerating the image directory."""

import argparse
import numpy as np
import pandas as pd
from scipy.spatial import cKDTree

from compare import allowed


def xyz(d):
    a, b = np.deg2rad(d.ra), np.deg2rad(d.dec)
    return np.c_[np.cos(a) * np.cos(b), np.sin(a) * np.cos(b), np.sin(b)]


def classify(v):
    # Require parent votes as well as a conditional fraction on the GZ2 tree.
    odd = (v.a14 >= 0.5) & (v.a21 + v.a24 >= 0.5)
    disc = v.a02 >= 0.5
    return np.select(
        [odd, disc & (v.a04 >= 0.5), disc & (v.a05 >= 0.5), v.a01 >= 0.65],
        ["disturbed", "edge-on", "disc", "smooth"],
        "uncertain",
    )


def crossmatch(m, t):
    # Different SDSS observations may have different objIDs for the same source.
    dist, idx = cKDTree(xyz(t)).query(xyz(m), k=2)
    tol = np.deg2rad(1 / 3600)
    ok = (dist[:, 0] < tol) & (dist[:, 1] >= tol)
    j = idx[ok, 0]
    v = t.iloc[j].copy()
    v.index = m.index[ok]
    v["sep_arcsec"] = np.rad2deg(dist[ok, 0]) * 3600
    v["group"] = classify(v)
    v = v[
        ~v.object_id.duplicated(False)
        & ((v.modelMag_r - m.loc[v.index, "modelMag_r"]).abs() < 0.4)
    ]
    return v[["object_id", "group", "sep_arcsec", "specz"]].rename(
        columns={"object_id": "vote_id"}
    )


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("metadata")
    p.add_argument("votes")
    p.add_argument("output")
    p.add_argument("--count", type=int, default=4200)
    p.add_argument("--extra", type=int, default=300)
    a = p.parse_args()
    keys = ["run", "camcol", "field"]
    m = pd.read_csv(a.metadata, dtype={"object_id": str})
    t = pd.read_csv(
        a.votes,
        dtype={"object_id": str},
        usecols=lambda k: (
            k in keys + ["object_id", "ra", "dec", "specz", "modelMag_r", "psfWidth_r"]
            or k.endswith("weighted_fraction")
        ),
    )
    t = t.rename(
        columns={
            k: next(
                x
                for x in k.split("_")
                if len(x) == 3 and x.startswith("a") and x[1:].isdigit()
            )
            for k in t
            if k.endswith("weighted_fraction")
        }
    )
    m = m.join(t.groupby(keys).psfWidth_r.median(), on=keys).join(crossmatch(m, t))
    print(m.group.value_counts())
    main = m.sample(a.count, random_state=8926042)
    extra = m.drop(main.index)
    extra = pd.concat(
        [
            d.sample(min(len(d), a.extra), random_state=8926042)
            for k, d in extra.groupby("group")
            if k != "uncertain"
        ]
    )
    sample = pd.concat([main.assign(pool=True), extra.assign(pool=False)])
    sample = sample[[allowed(r.ra, r.dec) for r in sample.itertuples()]]
    print(sample.groupby(["pool", "group"]).size(), sample.pool.value_counts())
    sample.to_csv(a.output, index=False)
