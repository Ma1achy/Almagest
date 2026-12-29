"""Pre-display diagnostic on untouched optics, and brick-block intervals."""

from pathlib import Path
import sys
import json
import numpy as np
from diagnostics import source_mask, statistics
from metrics import subtract, classify
from replay import frozen, source, MODES
from sky import background


def light(a):
    rgb = subtract(a)
    total = rgb.sum(0)
    chroma = np.ptp(rgb, axis=0) / total.clip(min=1.0e-10)
    rb = (rgb[0] - rgb[2]) / total.clip(min=1.0e-10)
    lo, hi = np.percentile(total, [90, 99])
    return {
        "linear.rb10": np.percentile(rb[total >= hi], 10),
        "linear.chroma90": np.percentile(chroma[(total >= lo) & (total < hi)], 90),
    }


def sky(a):
    # Peripheral native-sampling corners, identical masks and fixed scale.
    # Exclude the central object. Include additional bright sources in
    # the unmasked endpoint, then mask them for the depth/shape null.
    side = min(128, int(a.shape[1] * 0.16))
    means = []
    for y in (slice(side), slice(-side, None)):
        for x in (slice(side), slice(-side, None)):
            f = a[:, y, x].mean(0)
            mask = source_mask(f)
            if mask.mean() < 0.5:
                continue
            stats = statistics(f, mask)
            means.append([*stats["lag"], *stats["power"]])
    if not means:
        return None
    v = np.median(means, axis=0)
    return dict(zip(("sky.x", "sky.y", "sky.low", "sky.mid", "sky.high"), v))


def block_interval(a, b, groups):
    # Median difference of marginal distributions, with whole background
    # bricks resampled jointly across both labels.
    groups = np.array(groups)
    rng = np.random.default_rng(9031)
    idx = [np.where(groups == g)[0] for g in np.unique(groups)]
    boot = []
    for row in rng.integers(0, len(idx), size=(2000, len(idx))):
        r = np.concatenate([idx[j] for j in row])
        boot.append(np.median(b[r], axis=0) - np.median(a[r], axis=0))
    return np.percentile(boot, [2.5, 97.5], axis=0).T.tolist()


def summarise(folder, jobs):
    results = {}
    for mode in MODES:
        pairs = []
        null = []
        blocks = []
        features = ["camera/noise.lag1", "camera/noise.tail_5sigma"]
        stats = []
        folds = {}
        for i, j in enumerate(jobs):
            if "blank" not in j:
                continue
            control = json.loads((folder / f"control{i}.json").read_text())
            p = next(
                p
                for p in json.loads((folder / f"pair{i}.json").read_text())
                if p["part"] == "whole" and p["mode"] == mode
            )
            stats.append(
                [[p[label][f] for f in features] for label in ("real", "render")]
            )
            blocks.append(j["blank"]["gid"])
            folds[j["target"]] = j["fold"]
            pairs.append(
                dict(target=j["target"], real=control["real"], render=control[mode])
            )
            if all(control["sky"]):
                null.append(
                    dict(
                        target=j["target"],
                        real=control["sky"][0],
                        render=control["sky"][1],
                    )
                )
        a, b = np.array(stats).transpose(1, 0, 2)
        linear = classify(pairs, subset=("linear.",), folds=folds)
        # Same fixed regression and pair split on disjoint, source-masked real skies.
        results[mode] = dict(
            brick_ci95=dict(zip(features, block_interval(a, b, blocks))), linear=linear
        )
    results["sky_null"] = classify(null, subset=("sky.",), folds=folds)
    (folder / "controls.json").write_text(
        json.dumps(results, indent=2, allow_nan=False)
    )


if __name__ == "__main__":
    folder = Path(sys.argv[1])
    jobs = frozen("gallery")
    for i, j in enumerate(jobs):
        if "blank" not in j:
            continue
        ref = np.load(folder / f"ref{i}.npy")
        row = dict(real=light(ref), sky=[sky(ref), sky(background(folder, j))])
        for mode, label in enumerate(MODES):
            row[label] = light(source(folder, i, j, mode))
        (folder / f"control{i}.json").write_text(json.dumps(row, allow_nan=False))
    summarise(folder, jobs)
