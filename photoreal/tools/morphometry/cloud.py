"""Does a stamp look, to the encoder, like the voted galaxies the readout learned from? Outside, its votes mean nothing.

cloud.py build VOTED.npz OUT.npz      VOTED: x, held (bool). `limit` is the distance that 1 % of held-back voted ones pass.
From Python: distance(cloud, x) and cloud["limit"]."""

import sys

import numpy as np
from scipy.spatial import cKDTree

NEAR, DIMS = 10, 50


def _project(c, x):
    return (np.asarray(x, "f4") - c["mean"]) @ c["axes"]


def distance(c, x):
    """Mean distance to the ten nearest voted galaxies, along the fifty strongest directions, each scaled to its spread."""
    return cKDTree(c["points"]).query(_project(c, x), NEAR)[0].mean(1)


def build(x, held):
    a = x[~held].astype("f8")
    mean = a.mean(0)
    _, s, v = np.linalg.svd(a - mean, full_matrices=False)
    c = dict(mean=mean.astype("f4"), axes=(v[:DIMS].T / (s[:DIMS] / np.sqrt(len(a)))).astype("f4"))
    c["points"] = _project(c, a)
    d = distance(c, x[held])
    return c | dict(limit=np.percentile(d, 99), usual=np.median(d))


if __name__ == "__main__":
    z = np.load(sys.argv[2])
    c = build(z["x"], z["held"])
    np.savez(sys.argv[3], **c)
    print("points", len(c["points"]), "usual", round(float(c["usual"]), 2), "limit", round(float(c["limit"]), 2))
