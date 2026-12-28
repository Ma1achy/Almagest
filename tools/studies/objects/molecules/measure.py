"""Every form of table against the exact solver on the same random gas. Writes measured.json. Run: python measure.py"""
import json, sys, time
import numpy as np
import matter as m, solve as so, bands as bd, sheets as s
OUT = {}; pc = lambda d: [float(v) for v in np.percentile(d, [50, 95, 99])]
rng = np.random.default_rng(3); AB = np.array([m.ORION[e] for e in m.EL]); W = {k: bd.matrix(v, so.UM) for k, v in bd.SETS.items()}
def draw(N, u=(-4.5, -1), v=(.5, 5.5), r=(0, 11)): return rng.uniform(*u, N), rng.uniform(*v, N), rng.uniform(*r, N)
def score(ref, y): return dict(dE=pc(s.delta_e(ref, y)), rel=pc(np.abs(y / np.maximum(ref, 1e-99) - 1).max(-1)))
SRC = {"H II region, 38 kK star": s.Source("star", 38000.), "planetary nebula, 120 kK star": s.Source("star", 1.2e5), "active nucleus, power law -1.4": s.Source("power", -1.4)}

def grids():
    src = SRC["H II region, 38 kK star"]; U, n, r = draw(12000); X, _ = s.exact(src, U, n, r, AB); rows = []
    for nu, nv, nr in ((5, 4, 3), (9, 7, 3), (13, 10, 5), (17, 13, 5), (25, 19, 8), (33, 25, 8), (49, 37, 12)):
        ax = s.Axes(nu, nv, rows=np.linspace(0, 12, nr)); L = s.library(src, ax, AB)
        for e in s.ENC:
            for half in (False, True):
                if half and e == "log" and nu < 10: continue
                q = {k: score(X @ W[k].T, s.read(L @ W[k].T, (ax.rows, ax.u, ax.v), (r, U, n), e, half)) for k in ("narrow", "sdss", "miri")}
                rows.append(dict(nu=nu, nv=nv, rows=nr, enc=e, f16=half, bytes=nu * nv * nr * 8, **q))
    OUT["grid"] = rows

def ranks():
    """Library of lines: memory by rank, for one source and one basis shared by several compositions."""
    res = {}
    for name, src in SRC.items():
        hi = 1. if "H II" not in name else -1.; ax = s.Axes(33, 25, rows=np.linspace(0, 12, 8)); L = s.library(src, ax, AB); U, n, r = draw(6000, (-4.5, min(hi, -.5)))
        X, _ = s.exact(src, U, n, r, AB); res[name] = []
        for g in ((17, 13, 8), (25, 19, 8), (33, 25, 8)):
            ay = s.Axes(g[0], g[1], rows=np.linspace(0, 12, g[2])); M = s.library(src, ay, AB); OUT.setdefault("kinds", {}).setdefault(name, []).append(dict(grid=g, bytes=g[0] * g[1] * g[2] * 8, **{k: score(X @ W[k].T, s.read(M @ W[k].T, (ay.rows, ay.u, ay.v), (r, U, n), "sqrt")) for k in ("narrow", "sdss", "miri")}))
        for R in (2, 3, 4, 6, 8, 10, 12, 16, 24, 40):
            V, C, S = s.factor(L, R); Y = np.maximum(V @ C, 0)
            only = {k: pc(s.delta_e((L @ W[k].T).reshape(-1, 3), (Y @ W[k].T).reshape(-1, 3))) for k in ("narrow", "sdss", "miri")}
            big = L > .02 * L.max(-1, keepdims=True); res[name].append(dict(R=R, bytes=(V.size + C.size) * 2, full=L.size * 2, dE=only, line95=float(np.percentile(np.abs(Y / np.maximum(L, 1e-99) - 1)[big], 95)),
                          read={k: score(X @ W[k].T, s.read(Y @ W[k].T, (ax.rows, ax.u, ax.v), (r, U, n), "sqrt")) for k in ("narrow", "sdss", "miri")}))
    res["kinds"] = OUT.pop("kinds"); OUT["rank"] = res

def mixing():
    """Composition: per-element light of a normal mix scaled by the abundance, against the true answer with its own temperature."""
    src = SRC["H II region, 38 kK star"]; U, n, r = draw(5000); res = []; base = {}
    anchors = (.1, .3, 1., 3.); pick = np.array([1., 1.] + [0] * 6)
    def ab(z, no=1.): a = AB * np.where(pick, 1, z); a[3] *= no; return a
    for z in anchors: base[z] = s.exact(src, U, n, r, ab(z), True)[0]
    for z, no in ((.2, .5), (.5, .7), (.7, 1.), (1.5, 1.5), (2.2, 2.), (1., 3.)):
        a = ab(z, no); X, _ = s.exact(src, U, n, r, a); f = np.where(so.LEL == 0, 1, a[so.LEL])
        cool = z                                                       # metals carried by the mix
        lin = base[1.] * f; lo = max(q for q in anchors if q <= cool); hi = min(q for q in anchors if q >= cool)
        w = 0 if lo == hi else np.log(cool / lo) / np.log(hi / lo); two = np.sqrt(np.maximum(base[lo], 1e-60)) * (1 - w) + np.sqrt(np.maximum(base[hi], 1e-60)) * w; two = two ** 2 * f
        res.append(dict(z=z, NO=no, linear={k: score(X @ W[k].T, lin @ W[k].T) for k in ("narrow", "sdss", "miri")}, anchors={k: score(X @ W[k].T, two @ W[k].T) for k in ("narrow", "sdss", "miri")}))
    t = time.time(); ax = s.Axes(17, 13); s.library(src, ax, ab(1.7)); OUT["mix"] = dict(cases=res, solve_states=17 * 13 * 5)

def closed():
    """Closed forms per line: the five-level ion cut to two levels (one upper term, collisions only from the ground term) and to three."""
    T = rng.uniform(5000, 15000, 4000); ne = 10 ** rng.uniform(0, 6, 4000); res = {}
    w = np.zeros((7, 160)); out = np.zeros((4000, 160)); one = np.ones(so.NI)
    for i in range(4000): so.coll_lines(T[i], ne[i], out[i], w[1], w[2:7, :5], one, True)
    k = 0
    for i, ion in enumerate(so.FI):
        E, g, tr = m.FIVE[ion]; st = 8.629e-6 / np.sqrt(T) * ne; tot = out[:, k:k + len(tr)]
        for q, (u, l, A, o) in enumerate(tr):
            if A <= 0 or tot[:, q].max() <= 0 or (E[u] - E[l]) < 10: continue
            Au = sum(t[2] for t in tr if t[0] == u); same = [j for j in range(5) if abs(E[j] - E[0]) < 2500]; dn = sum(t[3] for t in tr if t[0] == u and t[1] in same) * st / g[u]
            G0 = sum(g[j] for j in same); up = dn * g[u] / G0 * np.exp(-m.HCK * E[u] / T) if u not in same else st * o / g[0] * np.exp(-m.HCK * E[u] / T)
            two = up / (up + dn + Au) * A * m.H * m.C * (E[u] - E[l]); e = np.abs(two / np.maximum(tot[:, q], 1e-60) - 1)
            res[f"{ion[0]}{ion[1]} {1e4 / (E[u] - E[l]):.4g}"] = pc(e)
        k += len(tr)
    trip = {}; k = 0
    for i, ion in enumerate(so.FI):
        E, g, tr = m.FIVE[ion]; tot = out[:, k:k + len(tr)]
        if E[2] < 4000 and E[1] > 0 and E[1] < 3000:
            st = 8.629e-6 / np.sqrt(T) * ne; c = {(t[0], t[1]): t for t in tr}; x1, x2 = (g[j] / g[0] * np.exp(-m.HCK * E[j] / T) for j in (1, 2))
            p1, p2 = so.three_level(g, x1, x2, c[1, 0][3] * st / g[1], c[2, 0][3] * st / g[2], c[2, 1][3] * st / g[2], c[1, 0][2], c[2, 0][2], c[2, 1][2])
            for q, t in enumerate(tr[:3]):
                if t[2] > 0: y = (p1 if t[0] == 1 else p2) * t[2] * m.H * m.C * (E[t[0]] - E[t[1]]); trip[f"{ion[0]}{ion[1]} {1e4 / (E[t[0]] - E[t[1]]):.4g}"] = pc(np.abs(y / tot[:, q] - 1))
        k += len(tr)
    three = 0
    for _ in range(300):
        g, x, c, a = rng.integers(1, 9, 3).astype(float), None, 10 ** rng.uniform(-7, -1, 3), 10 ** rng.uniform(-7, -1, 3); b1, b2 = sorted(rng.uniform(.05, .9, 2))[::-1]; x1, x2 = g[1] / g[0] * b1, g[2] / g[0] * b2
        M = np.array([[1, 1, 1], [c[0] * x1, -(a[0] + c[0] + c[2] * x2 / x1), a[2] + c[2]], [c[1] * x2, c[2] * x2 / x1, -(a[1] + c[1] + a[2] + c[2])]]); y = np.linalg.solve(M, [1, 0, 0])
        three = max(three, abs(so.three_level(g, x1, x2, *c, *a)[1] / y[2] - 1))
    OUT["closed"] = dict(two=res, three=trip, three_max=float(three))

def score_at(ref, y, still): return dict(dE=pc(s.delta_e(ref, y, .6 / still.max(-1, keepdims=True))))
def shifts():
    """Bands made before the velocity is known: none, first order in v, a few velocity layers, against the exact shift."""
    src = SRC["H II region, 38 kK star"]; U, n, r = draw(3000, r=(4, 11)); X, _ = s.exact(src, U, n, r, AB); v = rng.uniform(-1, 1, 3000); res = []
    for name in ("narrow", "sdss"):
        b = bd.SETS[name]
        for vmax in (30, 100, 300, 1000, 3000, 10000):
            vs = v * vmax; ref = np.array([bd.matrix(b, so.UM, 0, q) @ x for q, x in zip(vs, X)]); at = lambda q: X @ bd.matrix(b, so.UM, 0, q).T
            first = at(0) + (at(vmax * .5) - at(-vmax * .5)) * (vs / vmax)[:, None]; row = dict(set=name, v=vmax, none=score_at(ref, at(0), at(0)), first=score_at(ref, np.maximum(first, 0), at(0)))
            for K in (5, 9, 17, 33):
                g = np.linspace(-vmax, vmax, K); t = np.array([at(q) for q in g]); f = (vs + vmax) / (2 * vmax) * (K - 1); i = np.minimum(f.astype(int), K - 2); f = (f - i)[:, None]; a = np.arange(3000)
                row[f"layers{K}"] = score_at(ref, (1 - f) * t[i, a] + f * t[i + 1, a], at(0))
            res.append(row)
    OUT["shift"] = res

def clumps():
    """Averages over unresolved clumps: mean density, clumping factor alone, the spread axis; truth by 121-point quadrature."""
    src = SRC["H II region, 38 kK star"]; res = []; N = 300; y = np.linspace(-5, 5, 121); wy = np.exp(-y * y / 2); wy /= wy.sum()
    grids_ = {k: s.Axes(25, 19, rows=np.linspace(0, 12, 8), sig=np.sqrt(np.linspace(0, 6, k))) for k in (4, 7, 13)}; libs = {k: s.library(src, a, AB, spread=True) for k, a in grids_.items()}
    for sg in (.25, .75, 1.25, 1.75, 2.25):
        U, n, r = draw(N, (-4, -1), (1.5, 4.)); d = (1.5 * sg ** 2 + sg * y) / np.log(10); X = np.einsum("nql,q->nl", s.exact(src, U[:, None] - d, n[:, None] + d, r[:, None], AB)[0], wy); base, _ = s.exact(src, U, n, r, AB)
        row = dict(s=sg, clumping=float(np.exp(sg ** 2)))
        for k in ("narrow", "sdss", "miri"):
            ref = X @ W[k].T; row[k] = dict(mean_density=score(ref, base @ W[k].T * np.exp(-sg ** 2)), factor_only=score(ref, base @ W[k].T))
            for q, a in grids_.items(): row[k][f"spread{q}"] = score(ref, s.read(libs[q] @ W[k].T, (a.rows, a.u, a.v, a.sig ** 2), (r, U, n, np.full(N, sg * sg)), "sqrt"))
        res.append(row)
    OUT["clumps"] = res

def thick():
    """Rotor lines: three-axis table of (T, density, molecules per velocity) against the solver."""
    res = {}
    for mol in ("CO", "13CO", "HCO+", "HCN"):
        E, nu, A, q = so.rotor(mol); N = 5000; T = 10 ** rng.uniform(.95, 2.2, N); n = 10 ** rng.uniform(2, 6.5, N); c = 10 ** rng.uniform(12, 18.5, N) if "CO" == mol else 10 ** rng.uniform(11, 15.5, N); X, tau = so.rotor_lines(T, n, c, E, nu, A, q); X = X[:, :4]; res[mol] = []
        thin, _ = so.rotor_lines(T, n, c * 0 + 1., E, nu, A, q); r1 = pc(np.abs(thin[:, 0] / X[:, 0] - 1))
        for g in ((9, 9, 9), (13, 13, 13), (17, 17, 17), (25, 25, 25)):
            a = [np.linspace(.95, 2.2, g[0]), np.linspace(2, 6.5, g[1]), np.linspace(12, 18.5, g[2]) if mol == "CO" else np.linspace(11, 15.5, g[2])]; Q = np.meshgrid(*a, indexing="ij"); t, _ = so.rotor_lines(10 ** Q[0].ravel(), 10 ** Q[1].ravel(), 10 ** Q[2].ravel(), E, nu, A, q)
            t = t[:, :4].reshape(*g, 4); y = s.read(np.maximum(t, 1e-40), a, (np.log10(T), np.log10(n), np.log10(c)), "sqrt"); hot = X > .03 * X.max(0)
            res[mol].append(dict(grid=g, bytes=int(np.prod(g)) * 8, rel=pc(np.abs(y / np.maximum(X, 1e-60) - 1)[hot]), thin_guess=r1))
    OUT["thick"] = res

def spectrum_band(kind, nk=20000, seed=5, T=1000., w=.006, raw=False):
    """Depth of a molecular band per unit column on a fine grid. 'CO' is a real fundamental band from rotor constants (Lorentz lines at
    0.1 bar, 1000 K); 'dense' is a random band (exponential strengths, lines closer than their widths), the usual stand-in for TiO or steam."""
    if kind == "CO":
        x = np.linspace(2000, 2300, 60000); k = np.zeros_like(x)
        for v in range(3):
            B0, B1 = 1.9313 - .0175 * v, 1.9313 - .0175 * (v + 1); G = 2143.27 - 26.6 * v
            for J in range(70):
                for d in (1, -1):
                    j = J + d
                    if j < 0: continue
                    nu = G + B1 * j * (j + 1) - B0 * J * (J + 1); st = (v + 1) * max(J, j) * np.exp(-1.4388 * (B0 * J * (J + 1) + 2143 * v) / T); k += st * w / ((x - nu) ** 2 + w ** 2)
        return x, k / k.mean()
    r = np.random.default_rng(seed); x = np.linspace(0, 100, 50000); c = r.uniform(-2, 102, 3000); st = r.exponential(1, 3000) ** 2; w = .02; k = np.zeros_like(x)
    for a, b in zip(c, st): i = np.abs(x - a) < 5; k[i] += b * w / ((x[i] - a) ** 2 + w * w)
    return x, k / k.mean()
def gpoints(k, ng):
    """Sorted depths averaged in ng Gauss-Legendre-like bins crowded at the strong end."""
    q = np.sort(k); y, w = np.polynomial.legendre.leggauss(ng); e = np.concatenate([[0], np.cumsum(w / 2)]); e = 1 - np.clip(1 - e, 0, 1) ** 1.7; i = np.round(e * len(q)).astype(int); return np.array([q[a:b].mean() for a, b in zip(i[:-1], i[1:])]), np.diff(i) / len(q)
def fit_sum(N, T, ng):
    """Transmission as a sum of ng exponentials, fitted: non-negative least squares on a grid of depths, then the best ng kept."""
    from scipy.optimize import least_squares
    p0 = np.concatenate([np.log(np.geomspace(.1, 10, ng)), np.zeros(ng)])
    f = lambda p: (np.exp(-N[:, None] * np.exp(p[:ng])) * (np.exp(p[ng:]) / np.exp(p[ng:]).sum())).sum(1) - T
    p = least_squares(f, p0, max_nfev=400).x; return np.exp(p[:ng]), np.exp(p[ng:]) / np.exp(p[ng:]).sum()
def corrk():
    N = np.geomspace(1e-3, 1e3, 121); res = {}
    for kind in ("CO", "dense"):
        x, k = spectrum_band(kind); T = np.array([np.exp(-k * q).mean() for q in N]); grey = np.exp(-N); rows = [dict(form="one mean depth", err=float(np.abs(grey - T).max()), ops=1)]
        for ng in (2, 3, 4, 6, 8, 16):
            g, w = gpoints(k, ng); y = (np.exp(-N[:, None] * g) * w).sum(1); rows.append(dict(form="sorted depths", ng=ng, err=float(np.abs(y - T).max()), ops=ng))
            if ng <= 4: g, w = fit_sum(N, T, ng); y = (np.exp(-N[:, None] * g) * w).sum(1); rows.append(dict(form="fitted sum", ng=ng, err=float(np.abs(y - T).max()), ops=ng, k=g.tolist(), w=w.tolist()))
        # A second absorber in the same band: random overlap against the true product of two unrelated bands.
        _, k2 = spectrum_band("dense", seed=9); k2 = np.interp(np.linspace(0, 1, len(k)), np.linspace(0, 1, len(k2)), k2); t = np.array([[np.exp(-k * a - k2 * b).mean() for a in N[::8]] for b in N[::8]]); T2 = np.array([np.exp(-k2 * q).mean() for q in N])
        if kind == "CO":
            # A cool thin layer over a hot dense one: same order of depths assumed in both (correlated-k), or independent layers.
            ka, kb = spectrum_band("CO", T=500., w=.002)[1], spectrum_band("CO", T=1600., w=.02)[1]; pairs = [(a, b) for a in N[20:110:10] for b in N[20:110:10]]; ex = np.array([np.exp(-ka * a - kb * b).mean() for a, b in pairs])
            for ng in (4, 8, 16):
                (ga, w), (gb, _) = gpoints(ka, ng), gpoints(kb, ng); y = np.array([(np.exp(-ga * a - gb * b) * w).sum() for a, b in pairs]); rows.append(dict(form="two layers, same order", ng=ng, err=float(np.abs(y - ex).max()), ops=ng))
            Ta, Tb = (np.array([np.exp(-q * a).mean() for a in N]) for q in (ka, kb)); y = np.array([np.interp(np.log(a), np.log(N), Ta) * np.interp(np.log(b), np.log(N), Tb) for a, b in pairs]); rows.append(dict(form="two layers, product", err=float(np.abs(y - ex).max()), ops=1))
        rows.append(dict(form="product of two bands", err=float(np.abs(T2[::8, None] * T[None, ::8] - t).max()), ops=0)); res[kind] = rows
    OUT["bands"] = res

def hot():
    """Collisional gas from the solver on cloud/elements (needs its folder: git archive origin/cloud/elements ... into out/)."""
    import os
    here = os.path.dirname(os.path.abspath(__file__)); e = os.path.join(here, "out/photoreal/tools/objects/elements"); sys.path.insert(0, e); import atoms as at, table as tb
    els = [k for k in ("H", "He", "C", "N", "O", "Ne", "Mg", "Si", "S", "Ar", "Ca", "Fe", "Ni") if k in at.IP]; box = {"xray": ((.5, 1.2), (1.2, 2.), (2., 7.)), "optical": ((.5, .7), (.6, .75), (.45, .52)), "euv": ((.05, .1), (.1, .25), (.25, .5))}
    def light(T):
        out = {k: np.zeros((len(T), 3)) for k in box}
        for el in els:
            x = at.equilibrium(el, T)
            for j in range(x.shape[0]):
                for um, q in at.ion_lines((el, j), T, 1.):
                    p = q * x[j] * tb.SOLAR[el] * 1.986e-12 / um; kev = 1.2398e-3 / um
                    for k, b in box.items():
                        z = um if k == "optical" else kev
                        for c, (lo, hi) in enumerate(b): out[k][:, c] += p * (lo < z < hi)
        # Free-free with a flat Gaunt factor: thermal cut-off per band.
        for k in ("xray", "euv"):
            for c, (lo, hi) in enumerate(box[k]): out[k][:, c] += 1.42e-27 * 1.2 * np.sqrt(T) * 1.4 * (np.exp(-lo * 1.16e7 / T) - np.exp(-hi * 1.16e7 / T))
        return out
    T = 10 ** rng.uniform(4.6, 8.3, 3000); X = light(T); res = []
    for g in (17, 33, 65, 129):
        a = np.linspace(4.5, 8.5, g); L = light(10 ** a)
        for enc in ("sqrt", "log"): res.append(dict(grid=g, enc=enc, bytes=g * 8, **{k: score(X[k] + 1e-40, s.read(L[k], (a,), (np.log10(T),), enc) + 1e-40) for k in box}))
    OUT["hot"] = res
def neutral():
    """Gas at a cloud's edge on the plane (ultraviolet field, density), the field being what a clump shares: C+, O and H2 lines."""
    import chem as c
    def light(lg, ln, x):
        G, n = 10 ** lg, 10 ** ln; T = np.array([c.pdr_T(a, b, q, 1.6e-4 * 1., 3.2e-4, 0.) for a, b, q in zip(n, G, x)]); h = c.h2_lines(T, n, x, c.PUMP * c.R_H2 * n * (1 - x), ["1-0S1", "0-0S3", "0-0S1"])
        cH = 7.6e-10 * (T / 100) ** .14 * (1 - x) + 3.8e-10 * (T / 100) ** .14 * x / 2; C2 = so.two_level(n * cH, 2.3e-6, 2 * np.exp(-91.2 / T), 0) * 1.6e-4 * 2.3e-6 * 1.26e-14
        q1, q2 = 9.2e-11 * (T / 100) ** .67 * n, 4.3e-11 * (T / 100) ** .8 * n; p1, p2 = so.three_level(None, .6 * np.exp(-227.7 / T), .2 * np.exp(-326.6 / T), q1, q2, q2, 8.9e-5, 1e-10, 1.75e-5)
        return np.stack([C2, p1 * 3.2e-4 * 8.9e-5 * 3.14e-14, p2 * 3.2e-4 * 1.75e-5 * 1.37e-14, *h], 1)
    N = 3000; g, n, x = rng.uniform(0, 5, N), rng.uniform(1.5, 6, N), rng.uniform(.01, .99, N); X = light(g, n, x); res = []
    for q in ((13, 13, 3), (17, 17, 5), (25, 25, 5), (33, 33, 9)):
        a = [np.linspace(0, 5, q[0]), np.linspace(1.5, 6, q[1]), np.linspace(0.005, .995, q[2])]; M = np.meshgrid(*a, indexing="ij"); L = light(*(z.ravel() for z in M)).reshape(*q, 6)
        for enc in ("sqrt", "log"): y = s.read(L, a, (g, n, x), enc); res.append(dict(grid=q, enc=enc, bytes=int(np.prod(q)) * 16, rel=pc(np.abs(y / X - 1).max(1)), dE=pc(s.delta_e(X[:, [3, 0, 1]] / X[:, [3, 0, 1]].max(0), y[:, [3, 0, 1]] / X[:, [3, 0, 1]].max(0)))))
    OUT["neutral"] = res
STEPS = dict(grid=grids, rank=ranks, mix=mixing, closed=closed, shift=shifts, clumps=clumps, thick=thick, bands=corrk, hot=hot, neutral=neutral)
if __name__ == "__main__":
    # python measure.py            all steps, one after another
    # python measure.py thick ...  only these; each step has its own file in out/, joined into measured.json at the end
    import os
    os.makedirs("out", exist_ok=True)
    for k in sys.argv[1:] or STEPS:
        if k == "join": continue
        t = time.time(); rng = np.random.default_rng(3); STEPS[k](); json.dump(OUT[k], open(f"out/{k}.json", "w")); print(k, round(time.time() - t, 1), "s", flush=True)
    if len(sys.argv) == 1 or "join" in sys.argv: json.dump({k: json.load(open(f"out/{k}.json")) for k in STEPS}, open("measured.json", "w"), indent=0)
