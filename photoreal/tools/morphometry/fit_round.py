"""First fit of a round: which population of the engine's own parameters looks like the real one.

fit_round.py REAL.parquet ROUND_DIR OUT.csv
Measures: only those that survive the known-disc test at survey size, and the votes. Real and drawn galaxies both
get their votes from the readout, drawn from its whole predicted distribution with a real galaxy's number of
voters, so what the readout gets wrong is on both sides. The real side is only galaxies it did not learn from.
Votes really given are printed beside it, as the check on the absolute shares. Drawn galaxies outside the voted
cloud are left out and counted; the fit is refused when they are most of them."""

import sys
from pathlib import Path

import numpy as np
import pandas as pd
from scipy.spatial.distance import cdist

from fit import fit, report
from targets import ready
from votes import TREE

# Not used, whatever they say: pitch, clumps, smoothness, arm strength and arm number of small stamps (prove.py).
# `bar` is in: on real stamps it follows the bar votes as well as the readout does (rank .45 to .58), by another way.
SHAPES = ["concentration", "gini", "m20", "gr_all", "ri_all", "gr_step", "shape_asymmetry", "A1_outer", "ellipticity_asymmetry", "bar"]
SELECT = ["mag_r", "log_rp"]
VOTES = {"features": "a02", "edge-on": "a04", "bar": "a06", "spiral": "a08", "bulge none": "a10", "bulge obvious": "a12", "odd": "a14", "round": "a16", "ring": "a19",
         "disturbed": "a21", "irregular": "a22", "merger": "a24", "tight": "a28", "loose": "a30", "two arms": "a32", "cannot tell": "a37"}
OF = {a[:3]: (q, i) for q, A in TREE.items() for i, a in enumerate(A)}
# A question deep in the tree counts by how many galaxies reach it.
PATH = {"t02": ["a02"], "t03": ["a02", "a05"], "t04": ["a02", "a05"], "t05": ["a02", "a05"], "t10": ["a02", "a05", "a08"], "t11": ["a02", "a05", "a08"], "t07": ["a01"], "t08": ["a14"]}


def counts(d):
    return {q: d[["gz_n_" + a[:3] for a in A]].fillna(0).to_numpy(float) for q, A in TREE.items()}


def predicted(d, voters, rng):
    """Votes as `voters` people would give them, through the tree, from the readout's distribution."""
    out, share = {}, {}
    n1 = rng.choice(voters, len(d))
    for q in ("t01", "t02", "t03", "t04", "t05", "t06", "t07", "t08", "t09", "t10", "t11"):
        n = n1.copy()
        for a in PATH.get(q, []):
            n = n * share[a]
        p = d[["p_" + a[:3] for a in TREE[q]]].to_numpy(float)
        s = d["s_" + q].to_numpy(float)
        k = np.zeros_like(p)
        for i in range(len(p)):
            g = rng.gamma(np.maximum(p[i] * s[i], 1e-3)) + 1e-12
            k[i] = rng.multinomial(int(round(n[i])), g / g.sum() * (1 - 1e-12))
        out[q] = k
        for j, a in enumerate(TREE[q]):
            share[a[:3]] = k[:, j] / np.maximum(k.sum(1), 1)
    return out


def columns(d, k):
    """Joint shares: a bar vote counts as much as its question was reached."""
    f = {a[:3]: k[q][:, i] / np.maximum(k[q].sum(1), 1) for q, A in TREE.items() for i, a in enumerate(A)}
    X = {}
    for name, a in VOTES.items():
        v = f[a].copy()
        for up in PATH.get(OF[a][0], []):
            v = v * f[up]
        X["v " + name] = v
    for m in SHAPES:
        X[m] = d[m].to_numpy(float)
    X["mag_r"], X["log_rp"] = d.mag_r.to_numpy(float), np.log(d.rpetro_circ.to_numpy(float))
    return pd.DataFrame(X, index=d.index)


def parameters(d):
    """The engine's drawing parameters, with the choices it makes as shares."""
    g = lambda k: d.get("d_" + k, pd.Series(0.0, d.index)).fillna(0).astype(float)
    T = pd.DataFrame(index=d.index)
    T["collision (share)"] = g("mergerActive")
    T["no arms (share)"] = (g("arms") == 0) * 1.0
    T["three or more arms (share)"] = (g("arms") >= 3) * 1.0
    T["bar (share)"] = (g("bar") > 0.3) * 1.0
    T["ring (share)"] = ((g("ring") > 0.3) | (g("outerRing") > 0.3)) * 1.0
    T["companions (share)"] = (g("companions") > 0) * 1.0
    for k in ("bulge", "bulgeSize", "sersicN", "armStrength", "flocc", "dust", "knots", "gasFraction", "pitchDeg", "thick", "halo", "clumpVdi", "lopsidedM1"):
        T[k] = g(k)
    T["log light"] = np.log10(d["d_intrinsicLum1e6LsunR"].astype(float) * 1e6)
    return T.loc[:, T.std() > 1e-6]


def main(real, folder, out):
    rng = np.random.default_rng(0)
    R, D = ready(pd.read_parquet(real)), ready(pd.read_parquet(Path(folder) / "drawn.parquet"))
    D = D[D.tier == "usual"]
    R = R[~R.id.isin(set(pd.read_csv(Path(real).with_name("bright_new.csv"), dtype=str).id))]  # chosen for being bright
    outside = D.cloud > 1
    print(f"{outside.mean():.0%} of the drawn galaxies look like no voted one")
    if outside.mean() > 0.5:
        sys.exit("no fit: the votes of most drawn galaxies mean nothing; the stamps come first")
    D, R = D[~outside], R[R.unseen & (R.cloud <= 1)]
    kr = counts(R)
    voters = kr["t01"].sum(1)
    given, X, Y = columns(R, kr), columns(D, predicted(D, voters, rng)), columns(R, predicted(R, voters, rng))
    use = [c for c in Y if c not in ("A1_outer",) or X[c].notna().mean() > 0.5]
    fill = Y.median()
    T = parameters(D)
    X, Y, given = (a[use].fillna(fill[use]) for a in (X, Y, given))
    r = fit(T.to_numpy(), X.to_numpy(), Y.to_numpy())
    t = pd.DataFrame(report(T.columns, T.to_numpy(), r))
    t.to_csv(out, index=False)
    pd.DataFrame(dict(id=D.id.to_numpy(), weight=r["weights"])).to_csv(str(out).replace(".csv", "_weights.csv"), index=False)
    print(f"distance to the real population: now {r['before']:.3f}, best mix of this bank {r['after']:.3f}; slack {r['slack']:.4f}; effective draws {r['effective']:.0f} of {len(T)}")
    w = r["weights"]
    m = pd.DataFrame(dict(votes_given=given.mean(), real=Y.mean(), now=X.mean(), best=w @ X.to_numpy(), real_spread=Y.std(), now_spread=X.std(), best_spread=np.sqrt(w @ (X - w @ X.to_numpy()).to_numpy() ** 2)))
    pd.set_option("display.width", 220)
    print(m.round(3).to_string())
    print(t.round(2).to_string(index=False))


if __name__ == "__main__":
    main(*sys.argv[1:])
