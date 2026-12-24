"""Line emissivity of every CHIANTI ion in collisional ionisation equilibrium.

  python3 chianti_lines.py CHIANTI_DIR OUT.npz

Low-density limit (n_e = 1 cm^-3, as hot interstellar gas): electron
excitation out of levels that live longer than a second, radiative cascades,
recombination and inner-shell ionisation into levels where CHIANTI lists them,
and dielectronic satellites from its autoionisation rates by detailed balance.
Proton excitation is left out. Output: erg cm^3 s^-1 per n_e n_H at
abundance 1 (element per hydrogen), on the grid of emissivity_grid.py.
"""
import sys, glob, os
from multiprocessing import Pool
import numpy as np
from emissivity_grid import LOGT, EDGES, KB_EV, SYMBOLS

T = 10.0 ** LOGT
RYD_CM, RYD_K, HC = 109737.316, 157887.5, 12398.42   # cm^-1, K, eV A
NE = 1.0


def rows(path):
    out = []
    for line in open(path, errors='replace'):
        if line.split()[:1] == ['-1']:
            break
        if line.strip() and not line.startswith('%'):
            out.append(line)
    return out


def ioneq(root):
    r = rows(f'{root}/ioneq/chianti.ioneq')
    lt = np.array(r[1].split(), float)
    f = {}
    for line in r[2:]:
        v = [float(line[6 + 10 * i:16 + 10 * i]) for i in range(len(lt))]
        f[int(line[:3]), int(line[3:6])] = np.interp(LOGT, lt, np.log10(np.maximum(v, 1e-60)), left=-60, right=-60)
    return {k: 10 ** v for k, v in f.items()}


def level_rates(path):
    """Pairs of rows: temperatures, then rates into a level."""
    out, r = {}, rows(path)
    for a, b in zip(r[::2], r[1::2]):
        p, q = a.split(), b.split()
        t, v = np.array(p[4:], float), np.array(q[4:], float)
        n = min(len(t), len(v))
        t, v = t[:n], v[:n]
        lt = t if t.max() < 20 else np.log10(t)
        ok = v > 0
        if p[2] != '1' or ok.sum() < 2:
            continue
        y = 10 ** np.interp(LOGT, lt[ok], np.log10(v[ok]), left=-99, right=-99)
        out[int(p[3])] = out.get(int(p[3]), 0) + y
    return out


def spline(x, y, n, xt):
    """Cubic Hermite through each transition's own knots (rows of x, y; n valid)."""
    i = np.clip((x <= xt[:, None]).sum(1) - 1, 0, n - 2)
    k = np.arange(len(xt))
    g = lambda a, j: a[k, np.clip(j, 0, n - 1)]
    x0, x1, y0, y1 = g(x, i), g(x, i + 1), g(y, i), g(y, i + 1)
    h = np.maximum(x1 - x0, 1e-12)
    d = (y1 - y0) / h
    dl = np.where(i > 0, (y0 - g(y, i - 1)) / np.maximum(x0 - g(x, i - 1), 1e-12), d)
    dr = np.where(i < n - 2, (g(y, i + 2) - y1) / np.maximum(g(x, i + 2) - x1, 1e-12), d)
    m0 = np.where(dl * d > 0, 2 * dl * d / np.where(dl + d == 0, 1, dl + d), 0)
    m1 = np.where(dr * d > 0, 2 * dr * d / np.where(dr + d == 0, 1, dr + d), 0)
    u = np.clip((xt - x0) / h, 0, 1)
    return (1 + 2 * u) * (1 - u) ** 2 * y0 + u * (1 - u) ** 2 * h * m0 + u * u * (3 - 2 * u) * y1 + u * u * (u - 1) * h * m1


def ion(args):
    root, sym, st, z, frac, up, down, ip = args
    d = f'{root}/{sym}/{sym}_{st}/{sym}_{st}'
    out = np.zeros((len(LOGT), len(EDGES) - 1))
    if not all(os.path.exists(f'{d}.{x}') for x in ('elvlc', 'wgfa', 'scups')) or frac.max() < 1e-12:
        return z, st, out, None
    lv = {}
    for line in rows(f'{d}.elvlc'):
        i, j, eo, et = int(line[:7]), float(line[52:57]), float(line[57:72]), float(line[72:87])
        lv[i] = (2 * j + 1, eo if eo >= 0 and (eo > 0 or i == 1) else max(et, 0.0))
    N = max(lv)
    g, E = np.ones(N + 1), np.zeros(N + 1)
    for i, (a, b) in lv.items():
        g[i], E[i] = a, b
    A = np.zeros((N + 1, N + 1))
    lines = []
    for line in rows(f'{d}.wgfa'):
        p = line[:55].split()
        a, b, w, av = int(p[0]), int(p[1]), abs(float(p[2])), float(p[4])
        if b > N or a > N:
            continue
        A[a, b] += av            # b -> a
        if w > 0 and av > 0:
            lines.append((a, b, w, av))
    auto = np.zeros(N + 1)
    cap = []
    if os.path.exists(f'{d}.auto'):
        for line in rows(f'{d}.auto'):
            p = line.split()
            a, b, v = int(p[0]), int(p[1]), float(p[2])
            if b <= N:
                auto[b] += v
                if a == 1:
                    cap.append((b, v))
    Atot = A.sum(0)
    slow = (Atot + auto) < 1.0
    slow[0] = False
    # Collision strengths out of the long-lived levels.
    H, X, Y = [], [], []
    with open(f'{d}.scups', errors='replace') as f:
        for h in f:
            p = h.split()
            if not p or p[0] == '-1':
                break
            x = next(f); y = next(f)
            a, b = int(p[0]), int(p[1])
            if a > N or b > N or not (slow[a] or slow[b]):
                continue
            H.append((a, b, float(p[2]), int(p[6]), float(p[7])))
            X.append(np.array(x.split(), float)); Y.append(np.array(y.split(), float))
    if not H:
        return z, st, out, None
    n = np.array([min(len(a), len(b)) for a, b in zip(X, Y)])
    xs, ys = np.full((len(H), n.max()), 9.0), np.zeros((len(H), n.max()))
    for i, (a, b) in enumerate(zip(X, Y)):
        xs[i, :n[i]], ys[i, :n[i]] = a[:n[i]], b[:n[i]]
    lo, hi = np.array([h[0] for h in H]), np.array([h[1] for h in H])
    dE, bt, c = np.array([h[2] for h in H]), np.array([h[3] for h in H]), np.array([h[4] for h in H])
    hole = [(level_rates(f'{d}.{x}'), y) for x, y in (('rrlvl', up), ('reclvl', up), ('cilvl', down)) if os.path.exists(f'{d}.{x}') and not (x == 'reclvl' and os.path.exists(f'{d}.rrlvl'))]
    gup = 2.0
    nx = f'{root}/{sym}/{sym}_{st + 1}/{sym}_{st + 1}.elvlc'
    if os.path.exists(nx):
        gup = 2 * float(rows(nx)[0][52:57]) + 1
    elif st == z:
        gup = 1.0
    la, lb = np.array([q[0] for q in lines]), np.array([q[1] for q in lines])
    lw, lA = np.array([q[2] for q in lines]), np.array([q[3] for q in lines])
    ev = HC / lw
    k = np.searchsorted(EDGES, ev) - 1
    ok = (k >= 0) & (k < len(EDGES) - 1)
    keep = [i for i in lv]
    pops = []
    for it, t in enumerate(T):
        if frac[it] < 1e-12:
            continue
        kt = np.maximum(t / RYD_K / np.maximum(dE, 1e-12), 1e-30)
        xt = np.where((bt == 1) | (bt == 4), 1 - np.log(c) / np.log(kt + c), kt / (kt + c))
        s = spline(xs, ys, n, xt)
        ups = np.select([bt == 1, bt == 2, bt == 3, bt == 4, bt == 5, bt == 6],
                        [s * np.log(kt + np.e), s, s / (kt + 1), s * np.log(kt + c), s / kt, 10 ** np.clip(s, -99, 99)], 0)
        q = 8.629e-6 / np.sqrt(t) * np.maximum(ups, 0)
        M = A.copy()
        M[hi, lo] += NE * q / g[lo] * np.exp(-np.minimum(1 / kt, 700)) * slow[lo]
        M[lo, hi] += NE * q / g[hi] * slow[hi]
        np.fill_diagonal(M, 0)
        M -= np.diag(M.sum(0) + auto)
        src = np.zeros(N + 1)
        for table, other in hole:
            r = other[it] / frac[it] * NE
            for level, v in table.items():
                if level <= N and r < 1e12:
                    src[level] += r * v[it]
        if cap and up[it] / frac[it] < 1e12:
            r = up[it] / frac[it] * NE * 2.0708e-16 / t ** 1.5 / gup
            for b, v in cap:
                de = (E[b] - ip) * 1.4387769
                if de > 0:
                    src[b] += r * g[b] * v * np.exp(-min(de / t, 700))
        S = M[np.ix_(keep, keep)]
        b = -src[keep]
        i0 = keep.index(1)
        S[i0], b[i0] = 1.0, 1.0
        p = np.zeros(N + 1)
        try:
            p[keep] = np.linalg.solve(S, b)
        except np.linalg.LinAlgError:
            continue
        p = np.maximum(p, 0)
        e = p[lb] * lA * ev * 1.602177e-12 / NE * frac[it]
        np.add.at(out[it], k[ok], e[ok])
        pops.append((it, e))
    # The brightest lines, kept unbinned for narrow filters and for checks.
    best = np.zeros(len(lines)); full = np.zeros((len(lines), len(T)))
    for it, e in pops:
        full[:, it] = e; best = np.maximum(best, e / max(e.sum(), 1e-99))
    top = np.argsort(-full.max(1))[:200]
    return z, st, out, (lw[top], full[top])


def main(root, dest):
    ie, ips = ioneq(root), {}
    for path in glob.glob(f'{root}/ip/chianti.ip'):
        for line in rows(path):
            p = line.split()
            ips[int(p[0]), int(p[1])] = float(p[2])
    jobs = []
    for z, sym in enumerate(SYMBOLS, 1):
        for st in range(1, z + 1):
            if os.path.isdir(f'{root}/{sym}/{sym}_{st}'):
                zero = np.zeros(len(LOGT))
                jobs.append((root, sym, st, z, ie.get((z, st), zero), ie.get((z, st + 1), zero), ie.get((z, st - 1), zero), ips.get((z, st), 1e99)))
    # Largest files first, so that no worker is left with one at the end.
    size = lambda j: -os.path.getsize(p) if os.path.exists(p := f'{root}/{j[1]}/{j[1]}_{j[2]}/{j[1]}_{j[2]}.scups') else 0
    jobs.sort(key=size)
    lines = np.zeros((len(SYMBOLS), len(LOGT), len(EDGES) - 1))
    ions, tops = [], {}
    with Pool(6) as pool:
        for z, st, out, top in pool.imap_unordered(ion, jobs):
            lines[z - 1] += out
            if out.any():
                ions.append((z, st)); tops[f'w{z}_{st}'], tops[f'e{z}_{st}'] = top
            print(SYMBOLS[z - 1], st, f'{out.sum(1).max():.2e}', flush=True)
    np.savez_compressed(dest, lines=lines, ions=np.array(sorted(ions)), **tops)


if __name__ == '__main__':
    main(*sys.argv[1:])
