"""Measure paired Almagest readbacks and optionally compare with native SDSS cutouts."""

import argparse
import json
import warnings
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import numpy as np
import pandas as pd
from scipy.optimize import linear_sum_assignment
from scipy.spatial.distance import cdist
from scipy.stats import anderson_ksamp, ks_2samp, wasserstein_distance

from measure import JOINT, METRICS, process, read, subtract
from veto import VETO, allowed  # noqa: F401

def catalogue(root, real):
    manifest = root / "manifest.csv"
    if manifest.exists():
        rows = pd.read_csv(manifest, dtype={"id": str}, keep_default_na=False).to_dict(
            "records"
        )
    elif not real:
        rows = []
        for path in sorted(root.glob("*.json")):
            d = json.loads(path.read_text())
            rows.append(
                {
                    "id": d["id"],
                    "label": d["label"],
                    "observed": path.stem + ".observed.f32",
                    "clean": path.stem + ".clean.f32",
                    "fwhm": 1.32,
                    "preset": d["preset"],
                    "key": d["key"],
                }
            )
    else:
        raise ValueError("real manifest.csv with ra,dec required")
    seen = set()
    for row in rows:
        if real and not allowed(float(row["ra"]), float(row["dec"])):
            continue
        if row["id"] in seen or not row["id"] or not row["label"]:
            raise ValueError("missing id/label or duplicate id")
        seen.add(row["id"])
        item = {
            "id": row["id"],
            "label": row["label"],
            "population": "real" if real else "generated",
            "fwhm": float(row["fwhm"]),
            "preset": row.get("preset"),
            "key": row.get("key"),
        }
        if not 0 < item["fwhm"] < 10:
            raise ValueError("expected FWHM in arcsec")
        for k in ["observed"] if real else ["observed", "clean"]:
            path = (root / row[k]).resolve()
            if not path.is_relative_to(root.resolve()) or not path.is_file():
                raise ValueError(f"invalid cutout path {path}")
            item[k] = str(path)
        yield item
    if not seen:
        raise ValueError(f"no eligible inputs in {root}")


def match(real, gen):
    # One-to-one, maximum cardinality first. Never reuse a good match to pad the tails.
    def features(d):
        columns = [
            d.mag_r / 0.4,
            np.log(d.rpetro_circ) / 0.2,
            np.log(d.sn_per_pixel) / 0.3,
            np.log(d.sky_sigma) / 0.25,
            d.fwhm / 0.35,
        ]
        if "redshift" in real and "redshift" in gen:
            columns.append(d.redshift / 0.025)
        return np.column_stack(columns)

    a, b = features(real), features(gen)
    cost = cdist(a, b)
    cost[(cdist(a, b, "chebyshev") > 1) | ~np.isfinite(cost)] = 1e6
    i, j = linear_sum_assignment(cost)
    ok = cost[i, j] < 1e6
    return real.iloc[i[ok]], gen.iloc[j[ok]]


def scales(x):
    lo, hi = np.percentile(x, [25, 75], axis=0)
    return np.where(hi > lo, hi - lo, np.std(x, axis=0))


def energy(real, gen):
    columns = JOINT
    a, b = [d[columns].dropna().to_numpy() for d in (real, gen)]
    if min(len(a), len(b)) < 5:
        return np.nan, len(a), len(b)
    scale = scales(a)
    if np.any(scale == 0):
        return np.nan, len(a), len(b)
    a, b = a / scale, b / scale
    return (
        2 * cdist(a, b).mean() - cdist(a, a).mean() - cdist(b, b).mean(),
        len(a),
        len(b),
    )


def summary(groups, label):
    for key in METRICS:
        row = {"label": label, "metric": key}
        samples = {}
        for name, d in groups.items():
            x = d[key].dropna().to_numpy()
            samples[name] = x
            row[name + "_n"] = len(x)
            if len(x):
                for p in (5, 25, 50, 75, 95):
                    row[f"{name}_p{p}"] = np.percentile(x, p)
        if (
            "real" in samples
            and min(map(len, [samples["real"], samples["generated"]])) >= 5
        ):
            x, y = samples["real"], samples["generated"]
            row["KS"], row["KS_p"] = ks_2samp(x, y)
            if np.ptp(np.r_[x, y]) > 0:
                with warnings.catch_warnings():
                    warnings.filterwarnings(
                        "ignore", message="p-value (capped|floored).*"
                    )
                    warnings.filterwarnings(
                        "ignore", message="Parameter .variant. has been introduced.*"
                    )
                    ad = anderson_ksamp([x, y])
                row["AD"], row["AD_p"] = ad.statistic, ad.pvalue
            row["W1"] = wasserstein_distance(x, y)
            if scales(x) > 0:
                row["normalised"] = row["W1"] / scales(x)
        yield row


def plots(groups, folder):
    import matplotlib.pyplot as plt

    for start in range(0, len(METRICS), 12):
        if not any(
            d[METRICS[start : start + 12]].notna().any().any() for d in groups.values()
        ):
            continue
        fig, axes = plt.subplots(3, 4, figsize=(14, 9), layout="constrained")
        for ax, key in zip(axes.flat, METRICS[start : start + 12]):
            values = [d[key].dropna().to_numpy() for d in groups.values()]
            bins = np.histogram_bin_edges(np.concatenate(values), bins=18)
            for (name, x), colour in zip(
                zip(groups, values), ["#184e83", "#d46023", "#478359"]
            ):
                if len(x):
                    ax.hist(
                        x,
                        bins,
                        density=True,
                        histtype="step",
                        label=f"{name} {len(x)}",
                        color=colour,
                    )
            ax.set_title(key)
            if ax.has_data():
                ax.legend(fontsize=7)
        for ax in axes.flat:
            if not ax.has_data():
                ax.axis("off")
        fig.savefig(folder / f"hist-{start // 12}.png")
        plt.close(fig)
    fig, axes = plt.subplots(1, 3, figsize=(13, 4), layout="constrained")
    for ax, (x, y) in zip(
        axes,
        [
            ("concentration", "asymmetry"),
            ("gini", "m20"),
            ("asymmetry", "shape_asymmetry"),
        ],
    ):
        for name, d in groups.items():
            ax.scatter(d[x], d[y], s=10, alpha=0.6, label=name)
        ax.set(xlabel=x, ylabel=y)
        ax.legend()
    fig.savefig(folder / "planes.png")
    plt.close(fig)


def contact(d, folder, real=None):
    import matplotlib.pyplot as plt

    fig, axes = plt.subplots(3, 4, figsize=(12, 9), layout="constrained")
    for pair, key in zip(axes, ["asymmetry", "shape_asymmetry", "A1_outer"]):
        valid = d.dropna(subset=[key]).sort_values(key)
        for ax in pair:
            ax.axis("off")
        if valid.empty:
            continue
        for j, extreme in enumerate(["min", "max"]):
            row = valid.iloc[0 if j == 0 else -1]
            layers = [(row, "observed"), (row, "clean")]
            if real is not None:
                refs = real.dropna(subset=[key]).sort_values(key)
                layers = [(row, "generated")]
                if len(refs):
                    layers.insert(0, (refs.iloc[0 if j == 0 else -1], "real"))
            for k, (obj, layer) in enumerate(layers):
                ax = pair[2 * j + k]
                image = read(obj["clean" if layer == "clean" else "observed"])
                if layer != "clean":
                    image, _ = subtract(image)
                ax.imshow(
                    np.arcsinh(image / 0.04),
                    vmin=-0.6,
                    vmax=5,
                    cmap="magma",
                )
                ax.set_title(
                    f"{extreme} {key} {obj[key]:.3f}  {layer}\n{obj.id}", fontsize=9
                )
    fig.savefig(folder / ("extremes.png" if real is None else "matched.png"))
    plt.close(fig)


def valid_asymmetries(df):
    # statmorph 0.7.3 _asymmetry_function returns the optimiser penalty
    # for zero flux or a centre outside the image, sometimes with flag 1.
    df = df.copy()
    for key in ("asymmetry", "shape_asymmetry", "outer_asymmetry", "rms_asymmetry2"):
        if key in df:
            bad = df[key] == 100
            df.loc[bad, key] = np.nan
            if key == "rms_asymmetry2" and "rms_asymmetry" in df:
                df.loc[bad, "rms_asymmetry"] = np.nan
    return df


def report(df, out, compare):
    df = valid_asymmetries(df)
    # In crowded fields a segment can touch the target yet converge on a distant star.
    df["offset_px"] = np.hypot(df.xc_asymmetry - 127.5, df.yc_asymmetry - 127.5)
    df.to_csv(out / "stats.csv", index=False)
    data = df.reindex(columns=df.columns.union(METRICS))
    observed = data[(data.layer == "observed") & (data.flag < 2)]
    observed = observed[
        (observed.sn_per_pixel > 0)
        & (observed.rpetro_circ > 0)
        & observed.mag_r.notna()
        & (observed.offset_px <= 5)
    ]
    contact(observed[observed.population == "generated"], out)
    summaries = []
    scores = []
    matches = []
    labels = sorted(data[data.population == "generated"].label.unique())
    for i, label in enumerate(labels):
        folder = out / f"{i:02d}"
        folder.mkdir(exist_ok=True)
        sub = observed[observed.label == label]
        gen = sub[sub.population == "generated"]
        real = sub[sub.population == "real"]
        contact(gen, folder)
        score = {
            "label": label,
            "folder": folder.name,
            "eligible_gen": len(gen),
            "eligible_real": len(real),
        }
        if compare:
            real, gen = match(real, gen)
            contact(gen, folder, real)
            matches.extend(
                {"label": label, "real": a, "generated": b}
                for a, b in zip(real.id, gen.id)
            )
            score["matched"] = len(gen)
            score["energy"], score["joint_real"], score["joint_generated"] = energy(
                real, gen
            )
        # Positive PSF wings can trip statmorph's sky check on noise-free renders.
        # Retain only this specific isolated warning in the diagnostic overlay.
        clean = data[(data.layer == "clean") & data.id.isin(gen.id)]
        sky_only = (clean.flag == 2) & (
            clean.warnings == "Image is not background-subtracted."
        )
        score["clean_sky_warnings"] = int(sky_only.sum())
        clean = clean[(clean.flag < 2) | sky_only]
        groups = {"generated": gen, "clean": clean}
        if compare:
            groups["real"] = real
        rows = list(summary(groups, label))
        summaries.extend(rows)
        # Fixed objective, so dropping a poorly measured mode cannot improve the score.
        keys = JOINT[:-1] if label == "edge-on" else JOINT
        w = [r.get("normalised", np.nan) for r in rows if r["metric"] in keys]
        score["score"] = np.mean(w)
        scores.append(score)
        plots(groups, folder)
    pd.DataFrame(summaries).to_csv(out / "summary.csv", index=False)
    pd.DataFrame(scores).to_csv(out / "classes.csv", index=False)
    if compare:
        pd.DataFrame(matches, columns=["label", "real", "generated"]).to_csv(
            out / "pairs.csv", index=False
        )
        value = np.mean([s["score"] for s in scores])
        (out / "score.txt").write_text(f"{value}\n")
    print(pd.DataFrame(scores).to_string(index=False))


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("generated", type=Path)
    p.add_argument("--real", type=Path)
    p.add_argument("--out", type=Path, required=True)
    p.add_argument("--jobs", type=int, default=2)
    args = p.parse_args()
    items = list(catalogue(args.generated, False))
    if args.real:
        items.extend(catalogue(args.real, True))
    args.out.mkdir(parents=True, exist_ok=False)
    with ProcessPoolExecutor(args.jobs) as pool:
        rows = [row for results in pool.map(process, items) for row in results]
    df = pd.DataFrame(rows)
    if not (
        (df.population == "generated") & (df.layer == "observed") & (df.flag < 2)
    ).any():
        df.to_csv(args.out / "stats.csv", index=False)
        raise RuntimeError("no usable generated observations")
    report(df, args.out, args.real is not None)


if __name__ == "__main__":
    main()
