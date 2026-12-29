"""Independent SGA targets, sorted before retrieval. Run with Astropy."""
import csv
import gzip
import json
from pathlib import Path
import subprocess
import sys

import numpy as np
from astropy.io import fits

from morphology_sample import GROUND, aperture_job, match, digest


def candidates(fresh=False):
    excluded = {j["name"] for j in json.load(gzip.open("gallery.json.gz"))}
    rows = []
    for path in sorted((GROUND.parent / "catalog").glob("*.json")):
        for a in json.loads(path.read_text()):
            if (
                a["target"] not in excluded
                and (1.35 < a["diam_arcmin"] <= 2.1 if fresh else 0.72 <= a["diam_arcmin"] <= 1.35)
                and 0.55 <= a["axis_ratio"] <= 1
                and 0.008 < (a["z"] or 0) < 0.06
                and (0 < a["dec"] < 30 if fresh else 5 < a["dec"] < 30)
                and (115 < a["ra"] < 250 if fresh else 130 < a["ra"] < 235)
                and a["group_size"] == 1
                and a["morphology"].startswith("S")
                and not a["morphology"].startswith("S0")
            ):
                rows.append(dict(name=a["target"], catalogue=a))
    return sorted(rows, key=lambda j: j["catalogue"]["sga_id"])[:600]


def prepare(d, fresh=False):
    # Use a disjoint angular diameter range for the replacement break panel.
    rows = candidates(fresh)
    match(rows, d.parent / "gz.gz", d.parent / "s4g.dat")
    jobs = []
    for row in rows:
        if "gz" not in row:
            continue
        a = row["catalogue"]
        n = 2 * round(a["diam_arcmin"] * 30 / 0.262 * 1.65)
        url = (
            "https://www.legacysurvey.org/viewer/fits-cutout?"
            f"ra={a['ra']}&dec={a['dec']}&layer=ls-dr10&pixscale=0.262&size={n}&bands=grz"
        )
        path = d / f"{a['sga_id']}.fits"
        if not path.exists():
            subprocess.run(
                ["curl", "-fsSL", "--retry", "3", url, "-o", path], check=True
            )
        data, h = fits.getdata(path, header=True)
        assert h["BANDS"] == "grz" and h["VERSION"] == "DR10"
        image = data[::-1, ::-1].astype(float)
        assert image.shape == (3, n, n) and np.isfinite(image).all()
        j, _ = aperture_job(a, image)
        np.save(d / f"ref{len(jobs)}", image)
        jobs.append(dict(j, **row, sha256=digest(image), source=url))
        print(len(jobs), j["name"], flush=True)
        if len(jobs) == 48:
            break
    assert len({j["gz"]["id"] for j in jobs}) == 48
    if fresh:
        original = []
        for panel in ("", "held-out"):
            with (Path("results/round12") / panel / "targets.csv").open() as f:
                for r in csv.DictReader(f):
                    original.append(
                        dict(name=r["name"], gz=dict(id=r["gz"]), sha256=r["ref_sha256"])
                    )
        assert {j["name"] for j in jobs}.isdisjoint(j["name"] for j in original)
    else:
        original = json.loads((d.parent / "jobs.json").read_text())
    assert {j["gz"]["id"] for j in jobs}.isdisjoint(
        j["gz"]["id"] for j in original if "gz" in j
    )
    assert {j["sha256"] for j in jobs}.isdisjoint(j["sha256"] for j in original)
    (d / "jobs.json").write_text(json.dumps(jobs, allow_nan=False))


if __name__ == "__main__":
    prepare(Path(sys.argv[1]), "--fresh" in sys.argv)
