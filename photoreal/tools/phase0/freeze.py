"""One-time import of protocol 4. Never reselect hosts on replay."""

from pathlib import Path
import gzip
from fixtures import digest
from sky import allocate
import json
import sys

import numpy as np
from sklearn.model_selection import GroupKFold

from metrics import classify

HERE = Path(__file__).parent


def dump(name, obj):
    data = json.dumps(obj, separators=(",", ":"), allow_nan=False).encode()
    (HERE / name).write_bytes(gzip.compress(data, mtime=0))


def freeze(folder):
    d = json.loads((folder / "GAPS.json").read_text())
    jobs = d["jobs"]
    assert len(jobs) == len({j["target"] for j in jobs}) == 112
    pairs = [p for p in d["pairs"] if p["part"] == "whole"]
    for mode, correct in zip(("off", "on"), (213, 214)):
        assert classify([p for p in pairs if p["mode"] == mode])["correct"] == correct
    groups = [j["target"] for j in jobs for _ in range(2)]
    for fold, (_, idx) in enumerate(GroupKFold(5).split(groups, groups=groups)):
        for i in idx[::2]:
            jobs[i // 2]["fold"] = fold
    for i, j in enumerate(jobs):
        j["sha256"] = digest(np.load(folder / f"ref{i}.npy"))
    allocate(folder, jobs)
    dump("gallery.json.gz", jobs)
    dump(
        "baseline.json.gz",
        dict(
            tip=d["tip"],
            protocol=d["protocol"],
            pairs=pairs,
            ranking={m: v["ranking"] for m, v in d["modes"].items()},
        ),
    )


if __name__ == "__main__":
    freeze(Path(sys.argv[1]))
