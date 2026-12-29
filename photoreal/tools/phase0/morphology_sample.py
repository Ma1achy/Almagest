"""Build a separate, paired Legacy morphology panel. Run under Astropy."""
import csv
import gzip
import json
from pathlib import Path
import sys

from astropy.cosmology import Planck18
from astropy.io import fits
from astropy.wcs import WCS
import numpy as np

from prepare import GROUND, reference
from fixtures import digest


def irregular(a):
    return aperture_job(a, image=brick_image(a))


def aperture_job(a, image):
    c = Planck18.angular_diameter_distance(a["z"]).value
    scale = 0.262
    kpc = c * scale / 206.265
    radius = a["diam_arcmin"] * 30 / scale
    n = 2 * round(radius * 1.65)
    q = a["axis_ratio"]
    y, x = np.indices((n, n)) - (n - 1) / 2
    r = np.hypot(x, y)
    f = image[1]
    flux = (f[r < radius] - np.median(f[r > 1.4 * radius])).sum()
    mag = 22.5 - 2.5 * np.log10(flux) - Planck18.distmod(a["z"]).value
    j = dict(
        id=f"DR10_{a['sga_id']}",
        name=a["target"],
        catalogue=a,
        morphology=a["morphology"],
        preset="spiral",
        camera="decals_decam",
        survey="legacy_grz",
        scale=scale,
        axis_ratio=q,
        z=a["z"],
        distance=c,
        size=n,
        kpc_px=kpc,
        rgb=list("zrg"),
        part="whole",
        inc=np.degrees(np.arccos(q)),
        pa=90 - a["pa"],
        params=dict(
            seed=a["sga_id"] + 1917,
            kpcPerUnit=radius * kpc / (0.55 * 3.5),
            intrinsicLum1e6LsunR=10 ** (0.4 * (4.65 - mag) - 6),
        ),
    )
    return j, image


def brick_image(a):
    n = 2 * round(a["diam_arcmin"] * 30 / 0.262 * 1.65)
    planes = []
    for b in "zrg":
        with fits.open(GROUND / f"DR10_{a['sga_id']}_{b}.fits.fz") as hd:
            h = hd[1]
            x, y = np.rint(
                WCS(h.header).world_to_pixel_values(a["ra"], a["dec"])
            ).astype(int)
            planes.append(h.section[y - n // 2 : y + n // 2, x - n // 2 : x + n // 2])
    image = np.stack(planes)[:, ::-1].astype(float)
    assert image.shape == (3, n, n) and np.isfinite(image).all()
    return image


def sample(folder):
    jobs = json.load(gzip.open("gallery.json.gz"))
    rows = [j for j in jobs if j["survey"] == "legacy_grz" and j["size"] < 600]
    for i, j in enumerate(rows):
        image = reference(j)
        assert digest(image) == j["sha256"]
        np.save(folder / f"ref{i}", image)
    for a in json.load(open(GROUND.parent / "targets.json")):
        if a["target"] in {"UGC01091", "UGC09979", "ESO359-029"}:
            j, image = irregular(a)
            np.save(folder / f"ref{len(rows)}", image)
            j["sha256"] = digest(image)
            rows.append(j)
    assert len(rows) == len(set(j["name"] for j in rows)) == 107
    return rows


def match(rows, gz, s4g):
    # Match nearest centres within 5 arcsec. Do not join by common name.
    coords = np.array([[j["catalogue"][k] for k in ("ra", "dec")] for j in rows])

    def join(table, selected, label):
        best = np.full(len(rows), 5.0)
        cells = {}
        for i, (ra, dec) in enumerate(coords):
            for cell in range(int(dec * 100) - 1, int(dec * 100) + 2):
                cells.setdefault(cell, []).append(i)
        for row in table:
            dec = float(row["dec"])
            for i in cells.get(int(dec * 100), []):
                x, y = coords[i]
                sep = 3600 * np.hypot(
                    (float(row["ra"]) - x) * np.cos(np.radians(y)), dec - y
                )
                if sep < best[i]:
                    rows[i][label] = dict(selected(row), separation=sep)
                    best[i] = sep

    with gzip.open(gz, "rt") as f:
        reader = csv.DictReader(f)
        keys = [
            k
            for k in reader.fieldnames
            if k.endswith(("_fraction", "_count")) and "_weighted_" not in k
        ]
        join(
            reader,
            lambda r: dict({k: float(r[k]) for k in keys}, id=r["dr7objid"]),
            "gz",
        )
    by_name = {j["name"]: j for j in rows}
    for line in s4g.read_text().splitlines():
        fields = line.split("|")
        labels = fields[0].split()
        if len(labels) != 5 or labels[1] not in by_name or int(labels[-1]) < 3:
            continue
        components = [v.split() for v in fields[1:]]
        by_name[labels[1]]["s4g"] = {
            v[0]: float(v[1]) for v in components if v[0] in ("BAR", "B", "D")
        }
        for v in components:
            if v[0] == "D" and v[3] != "-":
                by_name[labels[1]]["s4g"]["scale"] = float(v[3])


if __name__ == "__main__":
    d = Path(sys.argv[1])
    (d / "before").mkdir(exist_ok=True)
    (d / "after").mkdir(exist_ok=True)
    rows = sample(d)
    match(rows, d / "gz.gz", d / "s4g.dat")
    (d / "jobs.json").write_text(json.dumps(rows, allow_nan=False))
