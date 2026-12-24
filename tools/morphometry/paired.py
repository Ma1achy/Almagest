"""Compare candidate renders on the same baseline matches, including attrition."""

import argparse
from pathlib import Path
import numpy as np
import pandas as pd

from compare import JOINT, METRICS, contact, plots, energy, summary, valid_asymmetries


def observed(d):
    return d[
        (d.layer == "observed")
        & (d.flag < 2)
        & (d.sn_per_pixel > 0)
        & (d.rpetro_circ > 0)
        & d.mag_r.notna()
        & (np.hypot(d.xc_asymmetry - 127.5, d.yc_asymmetry - 127.5) <= 5)
    ].set_index("id", verify_integrity=True, drop=False)


def evaluate(baseline, candidates, out, figures=False):
    df = pd.read_csv(baseline / "stats.csv", dtype={"id": str})
    ref = observed(df[df.population == "real"])
    base = observed(df[df.population == "generated"])
    pairs = pd.read_csv(baseline / "pairs.csv", dtype=str)
    runs = {"baseline": base}
    for path in candidates:
        data = valid_asymmetries(pd.read_csv(path, dtype={"id": str}))
        pairs = pairs[pairs.generated.isin(data.id)]
        runs[path.stem] = observed(data)
    out.mkdir(parents=True, exist_ok=False)
    retained = []
    scores = []
    tables = []
    for label, p in pairs.groupby("label"):
        n = len(p)
        for d in runs.values():
            p = p[p.generated.isin(d.index)]
        if p.empty:
            continue
        retained.append(p)
        real = ref.loc[p.real]
        if figures:
            if len(runs) != 2:
                raise ValueError("figures require exactly one candidate")
            folder = out / f"{len(retained) - 1:02d}"
            folder.mkdir()
            gen = runs[candidates[0].stem].loc[p.generated]
            groups = {"real": real, "baseline": base.loc[p.generated], "candidate": gen}
            plots(
                {
                    key: d.reindex(columns=d.columns.union(METRICS))
                    for key, d in groups.items()
                },
                folder,
            )
            contact(gen, folder, real)
            contact(gen, folder)
        for name, d in runs.items():
            gen = d.loc[p.generated]
            groups = {"real": real, "generated": gen}
            for k, sub in groups.items():
                groups[k] = sub.reindex(columns=sub.columns.union(METRICS))
            rows = pd.DataFrame(summary(groups, label))
            rows["run"] = name
            tables.append(rows)
            keys = JOINT[:-1] if label == "edge-on" else JOINT
            w = rows.set_index("metric").reindex(index=keys, columns=["normalised"])
            scores.append(
                dict(
                    label=label,
                    run=name,
                    attempted=n,
                    common=len(gen),
                    score=np.mean(w.to_numpy()),
                    energy=energy(*groups.values())[0],
                )
            )
    if not tables:
        raise ValueError("no valid matches shared by the supplied runs")
    pd.concat(retained).to_csv(out / "pairs.csv", index=False)
    pd.concat(tables).to_csv(out / "summary.csv", index=False)
    pd.DataFrame(scores).to_csv(out / "scores.csv", index=False)
    print(pd.DataFrame(scores).to_string(index=False))


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("baseline", type=Path)
    p.add_argument("runs", type=Path, nargs="+")
    p.add_argument("--out", type=Path, required=True)
    p.add_argument("--figures", action="store_true")
    a = p.parse_args()
    evaluate(a.baseline, a.runs, a.out, a.figures)
