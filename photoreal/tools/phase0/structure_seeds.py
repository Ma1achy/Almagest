"""Repeat the first six two-arm reconstructions in each panel at fixed seed offsets."""
import csv
import json
from pathlib import Path
import sys

import numpy as np

from morphology import reference
from structure_tells import profiles


def sweep(d, out=None):
    rows = []
    for mode in ("before", "after"):
        trials = []
        folder = d / "seeds" / mode
        folder.mkdir(parents=True, exist_ok=True)
        for split, p in [("tune", d), ("held-out", d / "hold")]:
            jobs = json.load(open(p / "jobs.json"))
            params = json.load(open(p / mode / "jobs.json"))
            original = json.load(open(p / "before/jobs.json"))
            sample = [
                i
                for i, j in enumerate(jobs)
                if j["axis_ratio"] >= 0.5
                and original[i]["params"].get("arms") == 2
                and not j["id"].startswith("gz_mergers")
            ][:6]
            for i in sample:
                j = jobs[i]
                for offset in (None, 0, 7919, 15838):
                    if offset is None and mode == "after":
                        continue
                    seed = j["params"]["seed"] + (offset or 0)
                    path = p / mode / f"{i}-1.bin"
                    if offset:
                        path = folder / f"{len(trials)}-1.bin"
                        job = params[i]
                        trials.append(dict(job, params=dict(job["params"], seed=seed)))
                    if out:
                        image = (
                            reference(p, i, j)[1]
                            if offset is None
                            else np.fromfile(path, "<f4").reshape(
                                3, j["size"], j["size"]
                            )[1]
                        )
                        rows.append(
                            dict(
                                split=split,
                                name=j["name"],
                                frame="ref" if offset is None else mode,
                                seed=None if offset is None else seed,
                                **profiles(image, j),
                            )
                        )
        if not out:
            (folder / "jobs.json").write_text(json.dumps(trials))
    if out:
        with open(out / "seeds.csv", "w") as f:
            w = csv.DictWriter(f, fieldnames=rows[0], lineterminator="\n")
            w.writeheader()
            w.writerows(rows)


if __name__ == "__main__":
    sweep(*map(Path, sys.argv[1:]))
