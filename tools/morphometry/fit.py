"""Priors of the drawing parameters from the whole joint distribution of real measures.

A bank of drawn galaxies carries its parameters T and its measures X (same camera, sky and code as the
real ones, Y). Any candidate population is the bank with weights w = exp(L . f(T)): f holds each
parameter, its square and chosen products, so a prior's centre, width and correlations can move, and
nothing outside what the bank can draw is ever claimed. L minimises the energy distance between the
weighted bank and the real sample in all measures at once (so correlations count), plus a cost on
leaving the present prior. No galaxy is matched to a galaxy; only populations meet.

Uncertainty: each parameter's centre (then spread) is pushed away while all others adapt; the allowed
range is where the distance stays within the scatter that resampling alone gives. Refits on resampled
galaxies are NOT enough: the pull towards the present prior makes a parameter the images cannot see
come back the same each time, and look known."""

import numpy as np
from scipy.optimize import minimize
from scipy.spatial.distance import cdist


def features(T, pairs=()):
    m, s = T.mean(0), T.std(0) + 1e-12
    z = np.clip((T - m) / s, -4, 4)
    f = np.column_stack([z, z**2 - 1, *(z[:, i] * z[:, j] for i, j in pairs)])
    return f - f.mean(0)


def scale(Y):
    lo, mid, hi = np.percentile(Y, [16, 50, 84], axis=0)
    return mid, np.maximum((hi - lo) / 2, 1e-9)


def solve(Dxy, Dxx, F, cost, start=None, own=None, push=None):
    """Weights' exponents. Dxy: mean distance of each bank galaxy to the real sample; own: base weights."""
    n = len(F)
    base = np.full(n, 1 / n) if own is None else own / own.sum()

    def value(L):
        e = F @ L
        w = base * np.exp(e - e.max())
        w /= w.sum()
        g = 2 * Dxy - 2 * (Dxx @ w)
        extra = 0.0
        if push is not None:
            col, target = push
            miss = w @ col - target
            extra = 100 * miss**2
            g = g + 200 * miss * col
        kl = np.sum(w * np.log(np.maximum(w / np.maximum(base, 1e-300), 1e-300)))
        dw = g + cost * np.log(np.maximum(w / np.maximum(base, 1e-300), 1e-300))
        grad = F.T @ (w * (dw - w @ dw))
        return 2 * w @ Dxy - w @ Dxx @ w + cost * kl + extra, grad

    r = minimize(value, np.zeros(F.shape[1]) if start is None else start, jac=True, method="L-BFGS-B", options=dict(maxiter=300))
    e = F @ r.x
    w = base * np.exp(e - e.max())
    return r.x, w / w.sum()


def energy(X, w, Y):
    u = np.full(len(Y), 1 / len(Y))
    return 2 * w @ cdist(X, Y) @ u - w @ cdist(X, X) @ w - u @ cdist(Y, Y) @ u


def fit(T, X, Y, pairs=(), cost=0.004, refits=60, seed=0, fault=0.0):
    mid, s = scale(Y)
    X, Y = (np.clip((a - mid) / s, -6, 6) for a in (X, Y))
    # `fault`: distance the measuring itself makes between equal populations; it widens every range.
    F = features(T, pairs)
    Dxx, Dall = cdist(X, X), cdist(X, Y)
    L, w = solve(Dall.mean(1), Dxx, F, cost)
    rng = np.random.default_rng(seed)
    n = len(T)
    dist = lambda v, D: 2 * v @ D - v @ Dxx @ v
    # Scatter of the distance when nothing but the draw of galaxies changes, at fixed weights.
    lost = []
    for _ in range(refits):
        b = np.bincount(rng.integers(0, n, n), minlength=n).astype(float)
        D = Dall[:, rng.integers(0, len(Y), len(Y))].mean(1)
        v = solve(D, Dxx, F, cost, L, b)[1]
        lost.append(dist(w, D) - dist(v, D))
    slack = np.percentile(np.abs(lost), 68) + fault
    z = (T - T.mean(0)) / (T.std(0) + 1e-12)
    D = Dall.mean(1)
    best = dist(w, D)
    ranges = {}
    for i in range(T.shape[1]):
        for kind in ("centre", "spread"):
            at = w @ z[:, i]
            col = z[:, i] if kind == "centre" else (z[:, i] - at) ** 2
            here = w @ col
            ends = []
            for way in (-1, 1):
                reach = None
                for step in (0.1, 0.2, 0.3, 0.45, 0.6, 0.8, 1.0, 1.3):
                    v = solve(D, Dxx, F, cost / 10, L, None, (col, here + way * step))[1]
                    if dist(v, D) - best > slack or abs(v @ col - here - way * step) > 0.1:
                        reach = step
                        break
                ends.append(here + way * (reach or np.inf))
            ranges[i, kind] = ends
    return dict(weights=w, exponents=L, ranges=ranges, slack=slack, effective=1 / np.sum(w**2), before=energy(X, np.full(n, 1 / n), Y), after=energy(X, w, Y))


def moments(T, w):
    m = w @ T
    return m, np.sqrt(w @ (T - m) ** 2)


def report(names, T, r):
    """Per parameter: centre and spread now, fitted, and the range the images allow (nominally 68 %; it held the truth in 45 of 45 trials, so it is wide)."""
    n = len(T)
    m0, s0 = moments(T, np.full(n, 1 / n))
    m1, s1 = moments(T, r["weights"])
    out = []
    for i, k in enumerate(names):
        lo, hi = (m0[i] + s0[i] * e for e in r["ranges"][i, "centre"])
        a, b = (s0[i] * np.sqrt(max(e, 0)) for e in r["ranges"][i, "spread"])
        known = np.isfinite(lo) and np.isfinite(hi) and hi - lo < 1.3 * s0[i]
        verdict = "not constrained" if not known else "stays" if lo <= m0[i] <= hi and a <= s0[i] <= b else "moves"
        out.append(dict(parameter=k, centre_now=m0[i], spread_now=s0[i], centre=m1[i], centre_low=lo, centre_high=hi, spread=s1[i], spread_low=a, spread_high=b, verdict=verdict))
    return out
