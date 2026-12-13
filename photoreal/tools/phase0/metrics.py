"""All paired statistics use the same linear tap, footprint and estimators."""

import numpy as np
from scipy import ndimage as nd
from scipy.optimize import least_squares
from sklearn.linear_model import LogisticRegression
from sklearn.model_selection import GroupKFold
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler

EPS = 1.0e-10


def geometry(n):
    y, x = np.indices((n, n)) - (n - 1) / 2
    return x, y, np.hypot(x, y)


def subtract(a):
    _, _, r = geometry(a.shape[-1])
    return a - np.median(a[:, r > 0.46 * len(r)], axis=1)[:, None, None]


def ps1_limits(a):
    return np.nanpercentile(a, [0.25, 99.5], axis=(1, 2)).tolist()


def stretch(a, scale=0.262, survey="legacy_grz", limits=None):
    """AB nMgy per output pixel to a fixed survey display, without crop renormalisation."""
    if survey == "ps1_gri":
        lo, hi = np.asarray(limits if limits is not None else ps1_limits(a))[
            :, :, None, None
        ]
        linear = np.clip((a - lo) / np.maximum(hi - lo, EPS), 0, 1)
        return np.arcsinh(10 * linear) / np.arcsinh(10)
    native, gains, offset = {
        "legacy_grz": (0.262, [2.2, 3.4, 6.0], 0.03),
        "sdss_gri": (0.396, [1.0, 1.5, 2.5], 0.02),
    }[survey]
    rgb = np.maximum(
        0, a * (native / scale) ** 2 * np.array(gains)[:, None, None] + offset
    )
    light = rgb.mean(0)
    return np.clip(rgb * np.arcsinh(20 * light) / (np.sqrt(20) * light.clip(EPS)), 0, 1)


def regions(a, j):
    """Identical pixel boxes in all three registered fields."""
    yield j["part"], a, [0, 0]
    for name, (x, y) in j.get("crops", {}).items():
        h = j["half_crop"]
        if h <= 0 or min(x, y) < h or max(x, y) + h > a.shape[-1]:
            raise ValueError("crop outside field")
        yield name, a[:, y - h : y + h, x - h : x + h], [x - h, y - h]


def sersic(r, light):
    rings = np.linspace(1, len(light) * 0.45, 21)
    t = (rings[:-1] + rings[1:]) / 2
    v = np.array(
        [np.median(light[(r >= a) & (r < b)]) for a, b in zip(rings, rings[1:])]
    )
    ok = v > EPS
    if ok.sum() < 6:
        return {}

    def loss(p):
        amp, re, n = p
        return amp - (2 * n - 1 / 3) * ((t[ok] / re) ** (1 / n) - 1) - np.log(v[ok])

    fit = least_squares(
        loss,
        [np.log(np.median(v[ok])), len(light) * 0.15, 2],
        bounds=([-80, 1, 0.3], [80, len(light), 8]),
        loss="soft_l1",
    )
    return {"morphology.sersic_n": fit.x[2], "morphology.Re_px": fit.x[1]}


def objects(light, noise, deep, calibrated):
    sm = nd.gaussian_filter(light, 1)
    residual = sm - nd.gaussian_filter(light, 5)
    peaks = (residual == nd.maximum_filter(residual, 5)) & (
        residual > max(EPS, noise * 2)
    )
    mask = residual > max(EPS, noise * 0.65)
    labels, _ = nd.label(mask)
    ids = np.unique(labels[peaks])
    size = np.sqrt(np.bincount(labels.ravel())[ids] / np.pi)
    flux = np.bincount(labels.ravel(), weights=residual.ravel())[ids]
    out = {
        "stars.point_candidates": (size <= 2).sum(),
        "stars.cluster_candidates": (size > 2).sum(),
    }

    def hist(prefix, values, edges):
        for i, v in enumerate(np.histogram(values, [-np.inf, *edges, np.inf])[0]):
            out[f"{prefix}_{i}"] = v

    if deep:
        hist("camera/noise.field_radius", size, [1, 2, 4, 8])
        if calibrated:
            hist(
                "camera/noise.N_AB",
                22.5 - 2.5 * np.log10(np.maximum(flux, EPS)),
                [18, 20, 22, 24, 26],
            )
    else:
        extended = size > 2
        hist("HII.radius", size[extended], [3, 5, 8])
        hist(
            "HII.relative_L",
            flux[extended] / max(EPS, light.clip(0).sum()),
            [1e-5, 1e-4, 1e-3, 1e-2],
        )
        out["gas.diffuse_fraction"] = sm.clip(0)[~mask].sum() / max(
            EPS, sm.clip(0).sum()
        )
    return out


def measure(a, part, scale, calibrated, survey="legacy_grz", limits=None):
    n = a.shape[-1]
    x, y, r = geometry(n)
    rgb = subtract(a) if part in ("whole", "deep field") else a
    light = rgb.mean(0)
    smooth = nd.gaussian_filter(light, 2)
    sky = r > 0.46 * n
    high = light - smooth
    sigma = max(EPS, 1.4826 * np.median(abs(high[sky] - np.median(high[sky]))))
    out = {
        "camera/noise.sky_MAD": sigma,
        "camera/noise.lag1": np.mean((high * np.roll(high, 1, 1))[sky])
        / (np.mean(high[sky] ** 2) + EPS),
        "camera/noise.tail_5sigma": np.mean(abs(high[sky]) > 5 * sigma),
    }
    deep = part == "deep field"
    out.update(objects(light, sigma, deep, calibrated))
    window = np.hanning(n)
    power = abs(np.fft.fft2(light * window[:, None] * window)) ** 2
    freq = np.fft.fftfreq(n)
    f = np.hypot(freq[:, None], freq)
    for k in [2, 4, 8, 16, 32, 64]:
        out[f"gas.power_{k}px"] = power[(f > 1 / (2 * k)) & (f <= 1 / k)].sum() / max(
            EPS, power[f > 0].sum()
        )
    if calibrated:
        # Absolute surface brightness bins (AB per square arcsecond).
        mu = 22.5 - 2.5 * np.log10(np.maximum(light / scale**2, EPS))
        for mag in [16, 18, 20, 22, 24, 26]:
            sel = (mu >= mag) & (mu < mag + 2)
            if sel.sum() >= 32:
                c = (rgb[0] - rgb[2]) / (3 * light.clip(EPS))
                for pct, q in zip([10, 50, 90], np.percentile(c[sel], [10, 50, 90])):
                    out[f"display.RB_AB{mag}_p{pct}"] = q
        for p in [50, 95, 99]:
            out[f"display.SB{p}"] = np.percentile(light, p) / scale**2
    color = stretch(a, scale, survey, limits)
    for i, (lo, hi) in enumerate([(0, 50), (50, 90), (90, 99), (99, 100)]):
        u, v = np.percentile(light, [lo, hi])
        sel = (light >= u) & (light <= v)
        for name, c in [
            ("R-B", color[0] - color[2]),
            ("chroma", np.ptp(color, axis=0)),
        ]:
            for p, val in zip([10, 50, 90], np.percentile(c[sel], [10, 50, 90])):
                out[f"display.{name}_SB{i}_p{p}"] = val
    if not calibrated:
        out.pop("camera/noise.sky_MAD")
    if deep:
        return out
    profile = nd.gaussian_filter(light, 1) - nd.gaussian_filter(light, 5)
    for k in range(4):
        ann = (r >= n * (0.06 + 0.1 * k)) & (r < n * (0.16 + 0.1 * k))
        low, mid, top = np.percentile(smooth[ann], [10, 50, 90])
        out[f"gas.arm_interarm_{k}"] = (top - low) / (abs(mid) + sigma)
        out[f"dust.lane_depth_{k}"] = -np.percentile(profile[ann], 5) / (
            abs(mid) + sigma
        )
    if part != "whole":
        return out
    out.update(sersic(r, light))
    w = np.where((smooth > sigma) & (r < 0.46 * n), smooth, 0)
    total = w.sum()
    if total < EPS:
        return out
    radius = np.hypot(x - (w * x).sum() / total, y - (w * y).sum() / total)
    order = np.argsort(radius.ravel())
    r20, r80 = np.interp(
        [0.2, 0.8], np.cumsum(w.ravel()[order]) / total, radius.ravel()[order]
    )
    values = np.sort(w[w > 0])
    count = len(values)
    moment = w * radius**2
    bright = np.argsort(-w.ravel())
    cut = np.searchsorted(np.cumsum(w.ravel()[bright]), 0.2 * total) + 1
    out.update(
        {
            "morphology.C": 5 * np.log10((r80 + EPS) / (r20 + EPS)),
            "morphology.A": abs(w - w[::-1, ::-1]).sum() / total,
            "morphology.S": (w - nd.gaussian_filter(w, 3)).clip(0).sum() / total,
            "morphology.Gini": np.sum((2 * np.arange(count) + 1 - count) * values)
            / (total * max(1, count - 1)),
            "morphology.M20": np.log10(
                EPS + moment.ravel()[bright[:cut]].sum() / (moment.sum() + EPS)
            ),
        }
    )
    return out


def classify(pairs, structure=False, subset=None, folds=None):
    # One field per sample, same target and both labels always in one fold.
    groups = [p["target"] for p in pairs for _ in range(2)]
    if len(set(groups)) < 4:
        return None
    rows = [p[label] for p in pairs for label in ("real", "render")]
    # Fixed feature schema. No validation row determines feature selection.
    keys = [
        "camera/noise.sky_MAD",
        "camera/noise.lag1",
        "camera/noise.tail_5sigma",
        "stars.point_candidates",
        "stars.cluster_candidates",
        "gas.diffuse_fraction",
    ]
    keys += [f"gas.power_{k}px" for k in [2, 4, 8, 16, 32, 64]]
    keys += [
        f"{metric}_{i}"
        for metric in ("gas.arm_interarm", "dust.lane_depth")
        for i in range(4)
    ]
    keys += [
        f"display.{metric}_SB{i}_p{p}"
        for metric in ("R-B", "chroma")
        for i in range(4)
        for p in (10, 50, 90)
    ]
    if structure:
        keys = [
            k
            for k in keys
            if k.startswith(
                (
                    "gas.arm_interarm",
                    "dust.lane_depth",
                    "gas.power_16",
                    "gas.power_32",
                    "gas.power_64",
                    "display.R-B_SB3",
                    "display.chroma_SB3",
                )
            )
        ]
    if subset:
        extras = [
            "linear.rb10",
            "linear.chroma90",
            "sky.x",
            "sky.y",
            "sky.low",
            "sky.mid",
            "sky.high",
        ]
        keys = [k for k in keys + extras if k.startswith(subset)]
        if not keys:
            raise ValueError("Empty feature selection")

    X = [[np.arcsinh(row[k]) for k in keys] for row in rows]
    y = np.arange(len(rows)) % 2
    model = make_pipeline(StandardScaler(), LogisticRegression(C=0.25, max_iter=500))
    X = np.asarray(X)
    pred = np.empty_like(y)
    contributions = np.zeros_like(X)
    splits = GroupKFold(min(5, len(set(groups)))).split(X, y, groups)
    if folds is not None:
        # Preserve whole survey footprints if scoring a subset of the gallery.
        assignment = np.array([folds[g] for g in groups])
        splits = [
            (np.where(assignment != i)[0], np.where(assignment == i)[0])
            for i in np.unique(assignment)
        ]
    for train, test in splits:
        model.fit(X[train], y[train])
        pred[test] = model.predict(X[test])
        contributions[test] = model[0].transform(X[test]) * model[1].coef_[0]
    # Signed contributions sum to the render-minus-real held-out logit gap.
    gaps = (contributions[1::2] - contributions[::2]).mean(0)
    drivers = [
        dict(
            feature=keys[k],
            logit_gap=gaps[k],
            real=np.median([r[keys[k]] for r in rows[::2]]),
            render=np.median([r[keys[k]] for r in rows[1::2]]),
        )
        for k in np.argsort(-gaps)
    ]
    return dict(
        accuracy=float(np.mean(pred == y)),
        fields=len(pairs),
        features=keys,
        drivers=drivers,
        correct=int(sum(pred == y)),
        samples=len(y),
    )
