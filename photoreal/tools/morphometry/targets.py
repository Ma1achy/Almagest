"""Targets by type and the gap of a drawn sample, both sides through the same code and the same selector.

targets.py REAL.parquet OUT.csv [DRAWN.parquet GAPS.csv]
Tables: one row a galaxy, measures of shape.full plus vote shares p_a01 ... from the readout
(for real galaxies too, so that both sides are sorted by the same rule)."""

import sys

import numpy as np
import pandas as pd
from scipy.optimize import linear_sum_assignment
from scipy.spatial.distance import cdist
from scipy.stats import wasserstein_distance

GROUPS = {
    "symmetry": ["asymmetry", "shape_asymmetry", "outer_asymmetry", "A1_inner", "A1_outer", "lop_turn", "lop_scatter"],
    "arms": ["arm_number", "arm_strength", "contrast", "pitch", "pitch_rms", "arm_unequal", "arm_purity", "A2_outer"],
    "bar": ["bar", "bar_a2", "bar_len", "A2_inner"],
    "profile": ["concentration", "sersic_n", "gini", "m20", "edge"],
    "clumps": ["smoothness", "clump_fine", "clump_mid", "clump_coarse", "skew_fine", "skew_mid"],
    "colour": ["gr_all", "ri_all", "gr_in", "gr_step", "ri_step"],
    "edge-on": ["thick", "warp_s", "warp_u", "mid_peak", "mid_red", "mid_uneven"],
}
MEASURES = [m for g in GROUPS.values() for m in g]
RADII = [f"{r:.1f}" for r in np.arange(3, 16) / 10]


def ready(d):
    """Quality cuts, and the turn and scatter of the one-sided light with radius."""
    d = d[(d.flag < 2) & (d.sn_per_pixel > 0) & (d.rpetro_circ > 0) & d.mag_r.notna()].copy()
    d = d[np.hypot(d.xc_asymmetry - 127.5, d.yc_asymmetry - 127.5) <= 5]
    for k in ("asymmetry", "shape_asymmetry", "outer_asymmetry"):
        d.loc[d[k] == 100, k] = np.nan
    ph = d.reindex(columns=[f"ph1_{r}" for r in RADII[2:12]]).to_numpy(float)
    a = d.reindex(columns=[f"A1_{r}" for r in RADII[2:12]]).to_numpy(float)
    e = d.reindex(columns=[f"Aerr_{r}" for r in RADII[2:12]]).to_numpy(float)
    lr = np.log(np.array([float(r) for r in RADII[2:12]]))
    turn, scatter = np.full(len(d), np.nan), np.full(len(d), np.nan)
    for i in range(len(d)):
        g = np.isfinite(ph[i]) & (a[i] > 3 * e[i])
        if g.sum() >= 5:
            p = np.unwrap(ph[i][g])
            c = np.polyfit(lr[g], p, 1, w=a[i][g])
            turn[i], scatter[i] = abs(c[0]), np.std(p - np.polyval(c, lr[g]))
    d["lop_turn"], d["lop_scatter"] = turn, scatter
    return d


def kinds(d):
    """Chance of each type from vote shares. Flocculent and lenticular are stand-ins: the survey never asked."""
    p = {k: d["p_" + k].to_numpy() for k in ("a01", "a02", "a04", "a06", "a08", "a14", "a18", "a21", "a22", "a24", "a32", "a33", "a34", "a36", "a37")}
    disc = p["a02"] * (1 - p["a04"])
    odd = p["a14"] * (p["a21"] + p["a22"] + p["a24"])
    calm = 1 - odd
    out = pd.DataFrame(index=d.index)
    out["edge-on"] = p["a02"] * p["a04"]
    out["barred"] = disc * p["a06"] * calm
    un = disc * (1 - p["a06"]) * calm
    out["two-armed"] = un * p["a08"] * p["a32"]
    out["flocculent*"] = un * p["a08"] * (p["a33"] + p["a34"] + p["a36"] + p["a37"])
    out["lenticular*"] = un * (1 - p["a08"])
    out["elliptical*"] = p["a01"] * (1 - p["a18"]) * calm
    out["disturbed"] = odd
    return out


def quantile(x, w, q):
    i = np.argsort(x)
    c = np.cumsum(w[i])
    return np.interp(np.array(q) * c[-1], c - w[i] / 2, x[i])


def spread(x, w):
    lo, hi = quantile(x, w, (0.16, 0.84))
    return (hi - lo) / 2


def match(real, drawn):
    """One real partner for each drawn galaxy: brightness, size, seeing; never one twice."""
    f = lambda d: np.c_[d.mag_r / 0.4, np.log(d.rpetro_circ) / 0.2, d.fwhm / 0.35]
    a, b = f(real), f(drawn)
    far = cdist(a, b, "chebyshev") > 1
    cost = np.where(far, 1e6, cdist(a, b))
    i, j = linear_sum_assignment(cost)
    ok = cost[i, j] < 1e6
    return real.iloc[i[ok]], drawn.iloc[j[ok]]


def targets(d, draws=200):
    rng = np.random.default_rng(0)
    K = kinds(d)
    rows = []
    for t in ["all", *K]:
        w = np.ones(len(d)) if t == "all" else np.where(K[t] > 0.35, K[t], 0)
        for g, ms in GROUPS.items():
            for m in ms:
                x = d[m].to_numpy(float)
                ok = np.isfinite(x) & (w > 0)
                n = w[ok].sum() ** 2 / max((w[ok] ** 2).sum(), 1e-9)
                if ok.sum() < 20:
                    continue
                q = quantile(x[ok], w[ok], (0.05, 0.16, 0.5, 0.84, 0.95))
                bs = [quantile(x[ok][i], w[ok][i], (0.5,))[0] for i in (rng.integers(0, ok.sum(), ok.sum()) for _ in range(draws))]
                rows.append(dict(type=t, group=g, measure=m, n=round(n), p5=q[0], p16=q[1], p50=q[2], p84=q[3], p95=q[4], p50_err=np.std(bs)))
    return pd.DataFrame(rows)


def gaps(real, drawn, draws=200):
    """Shift of the middle and distance of the whole distribution, both over the real half-width (16 to 84 %)."""
    rng = np.random.default_rng(1)
    R, D = match(real, drawn)
    KR, KD = kinds(R), kinds(D)
    rows = []
    for t in ["all", *KR]:
        wr, wd = (np.ones(len(k)) if t == "all" else np.where(k[t] > 0.35, k[t], 0) for k in (KR, KD))
        # By type the two sides are weighted apart, so the real side is matched in brightness only on the whole.
        for m in MEASURES:
            x, y = R[m].to_numpy(float), D[m].to_numpy(float)
            a, b = np.isfinite(x) & (wr > 0), np.isfinite(y) & (wd > 0)
            if min(a.sum(), b.sum()) < 12:
                continue
            s = spread(x[a], wr[a])
            if not s > 0:
                continue
            f = lambda i, j: (wasserstein_distance(x[a][i], y[b][j], wr[a][i], wd[b][j]) / s, (quantile(y[b][j], wd[b][j], (0.5,))[0] - quantile(x[a][i], wr[a][i], (0.5,))[0]) / s)
            dist, shift = f(slice(None), slice(None))
            bs = np.array([f(rng.integers(0, a.sum(), a.sum()), rng.integers(0, b.sum(), b.sum())) for _ in range(draws)])
            null = np.median([wasserstein_distance(*np.split(rng.permutation(x[a]), [a.sum() // 2])) / s for _ in range(40)])
            rows.append(dict(type=t, measure=m, n_real=int(a.sum()), n_drawn=int(b.sum()), real=quantile(x[a], wr[a], (0.5,))[0], drawn=quantile(y[b], wd[b], (0.5,))[0],
                             shift=shift, shift_err=bs[:, 1].std(), distance=dist, distance_err=bs[:, 0].std(), distance_real_halves=null, width=spread(y[b], wd[b]) / s))
    return pd.DataFrame(rows), R, D


if __name__ == "__main__":
    real = ready(pd.read_parquet(sys.argv[1]))
    targets(real).to_csv(sys.argv[2], index=False)
    if len(sys.argv) > 3:
        gaps(real, ready(pd.read_parquet(sys.argv[3])))[0].to_csv(sys.argv[4], index=False)
