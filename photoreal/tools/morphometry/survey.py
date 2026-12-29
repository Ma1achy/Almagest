"""Measure a vetoed SDSS sample and report pooled and GZ2 comparisons separately."""

import argparse
import json
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import pandas as pd

from compare import allowed, catalogue, process, report


def reference_items(root, sample):
    for row in sample.itertuples():
        if not allowed(row.ra, row.dec):
            continue
        if not row.object_id.isdecimal():
            raise ValueError("invalid SDSS object ID")
        path = root / (row.object_id + ".fits")
        if path.is_symlink():
            raise ValueError("expected regular FITS file")
        yield dict(
            id=row.object_id,
            label="all",
            population="real",
            ra=row.ra,
            dec=row.dec,
            observed=str(path),
            fwhm=row.psfWidth_r if pd.notna(row.psfWidth_r) else 1.32,
        )


def measurements(items, jobs, out):
    with ProcessPoolExecutor(jobs) as pool:
        df = pd.DataFrame(row for rows in pool.map(process, items) for row in rows)
    df.to_csv(out, index=False)


def compare(sample, real, gen, draws, out):
    real = real.merge(
        sample[["object_id", "pool", "group", "specz", "psfWidth_r"]],
        left_on="id",
        right_on="object_id",
        validate="one_to_one",
    )
    if not all(allowed(r.ra, r.dec) for r in real.itertuples()):
        raise ValueError("veto violation")
    gen["group"] = gen.label.map(
        {"elliptical": "smooth", "disturbed": "disturbed", "edge-on": "edge-on"}
    ).fillna("disc")
    gen["subtype"] = gen.label
    gen["z_draw"] = gen.id.map(draws)
    if gen.z_draw.isna().any():
        raise ValueError("missing renderer metadata")
    for split in ("pooled", "labelled"):
        folder = out / split
        folder.mkdir(parents=True)
        if split == "pooled":
            data = pd.concat([real[real.pool], gen], ignore_index=True)
            data["label"] = "all"
        else:
            z = real.specz.between(0.001, 0.3)
            refs = real[z & real.group.isin(gen.group)]
            data = pd.concat([refs, gen], ignore_index=True)
            data["label"] = data.group
            data["redshift"] = data.specz.fillna(data.z_draw)
        report(data, folder, True)
        pairs = pd.read_csv(folder / "pairs.csv", dtype=str)
        audit = []
        for pop in ("real", "generated"):
            obs = data[(data.layer == "observed") & (data.population == pop)]
            matched = obs[obs.id.isin(pairs[pop])]
            for label, g in matched.groupby("label"):
                for col in (
                    "mag_r",
                    "rpetro_circ",
                    "sky_sigma",
                    "sn_per_pixel",
                    "fwhm",
                    "z_draw",
                    "specz",
                    "psfWidth_r",
                ):
                    values = g[col].dropna()
                    if len(values):
                        audit.append(
                            dict(
                                label=label,
                                population=pop,
                                key=col,
                                n=len(values),
                                **{
                                    f"p{i}": values.quantile(i / 100)
                                    for i in (5, 25, 50, 75, 95)
                                },
                            )
                        )
        pd.DataFrame(audit).to_csv(folder / "balance.csv", index=False)


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("sample", type=Path)
    p.add_argument("stamps", type=Path)
    p.add_argument("out", type=Path)
    src = p.add_mutually_exclusive_group(required=True)
    src.add_argument("--fits", type=Path)
    src.add_argument("--real-stats", nargs="+", type=Path)
    p.add_argument("--generated-stats", type=Path)
    p.add_argument("--jobs", type=int, default=4)
    a = p.parse_args()
    a.out.mkdir(parents=True, exist_ok=False)
    sample = pd.read_csv(a.sample, dtype={"object_id": str, "vote_id": str})
    if a.fits:
        measurements(reference_items(a.fits, sample), a.jobs, a.out / "real.csv")
        a.real_stats = [a.out / "real.csv"]
    if not a.generated_stats:
        a.generated_stats = a.out / "generated.csv"
        measurements(catalogue(a.stamps, False), a.jobs, a.generated_stats)
    real = pd.concat([pd.read_csv(f, dtype={"id": str}) for f in a.real_stats])
    gen = pd.read_csv(a.generated_stats, dtype={"id": str})
    draws = {
        f.stem: json.loads(f.read_text())["redshiftZ"] for f in a.stamps.glob("*.json")
    }
    compare(sample, real, gen, draws, a.out)
