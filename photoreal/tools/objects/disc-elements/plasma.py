"""Ionisation, level populations and opacity of an arbitrary mix, in local thermal equilibrium.

EXACT within the model: Saha, Boltzmann, charge balance, Thomson scattering, hydrogen-like edges with
unit Gaunt factor. APPROXIMATE: every edge of a many-electron ion is a scaled hydrogen edge (good to a
factor ~2), Fe has no line forest except the smooth bump marked below, no molecules (use above ~4500 K)."""
import numpy as np
import feeds as F

KB, HP, CL, ME, EV = 1.380649e-16, 6.62607015e-27, 2.99792458e10, 9.10938e-28, 1.602177e-12
SIGT, SB, RYD = 6.6524587e-25, 5.670374e-5, 13.5984
SAHA = 2 * (2 * np.pi * ME * KB / HP**2)**1.5

# Ionisation energies, eV (standard NIST values, typed from memory: PRIOR; tested for order and He+/H-like scaling).
CHI = {
    'H': [13.598], 'He': [24.587, 54.418],
    'C': [11.260, 24.383, 47.888, 64.494, 392.09, 489.99],
    'N': [14.534, 29.601, 47.445, 77.474, 97.890, 552.07, 667.05],
    'O': [13.618, 35.121, 54.936, 77.414, 113.90, 138.12, 739.33, 871.41],
    'Ne': [21.565, 40.963, 63.42, 97.19, 126.25, 157.93, 207.27, 239.10, 1195.8, 1362.2],
    'Na': [5.139, 47.286, 71.62, 98.94, 138.40, 172.23, 208.50, 264.29, 299.88, 1465.1, 1648.7],
    'Mg': [7.646, 15.035, 80.144, 109.27, 141.27, 186.76, 225.02, 265.92, 328.0, 367.5, 1761.8, 1962.7],
    'Si': [8.152, 16.346, 33.493, 45.142, 166.77, 205.27, 246.32, 303.59, 351.3, 401.38, 476.27, 523.42, 2437.7, 2673.2],
    'S': [10.360, 23.338, 34.79, 47.222, 72.595, 88.053, 280.95, 328.79, 379.8, 447.7, 504.8, 564.4, 652.2, 707.0, 3223.8, 3494.2],
    'Ca': [6.113, 11.872, 50.913, 67.27, 84.50, 108.78, 127.2, 147.24, 188.54, 211.28, 591.9, 657.2, 726.6, 817.6, 894.5, 974., 1087., 1157., 5128.8, 5469.9],
    'Fe': [7.902, 16.199, 30.651, 54.91, 75.0, 98.99, 124.98, 151.06, 233.6, 262.1, 290.9, 330.8, 361.0, 392.2, 456.2, 489.3, 1262., 1358., 1456., 1582., 1689., 1799., 1950., 2046., 8828., 9277.7]}
# Neutral-atom K edges (eV) and one-electron-pair K cross sections at the edge (Mb). The cross sections follow
# 34.6 Z^-2 x (1 + ...) roughly; O and Fe agree with the jumps in the Morrison & McCammon (1983) fit (tested).
KEDGE = {'C': (284., .95), 'N': (400., .68), 'O': (532., .53), 'Ne': (870., .35), 'Na': (1072., .29), 'Mg': (1305., .23),
         'Si': (1840., .155), 'S': (2472., .115), 'Ca': (4038., .067), 'Fe': (7112., .033)}
_GISO = [1, 2, 1, 2, 1, 6, 9, 4, 9, 6, 1, 2, 1, 6, 9, 4, 9, 6, 1, 2, 1, 10, 21, 28, 25, 6, 25]  # ground weight by electron count
# Low excited terms that make the ultraviolet edges of neutral atoms: element: (excitation eV, weight, Mb at edge)
LOW = {'C': [(1.264, 5, 12), (2.684, 1, 12), (7.5, 12, 1.)], 'N': [(2.384, 10, 5), (3.576, 6, 5)], 'O': [(1.967, 5, 5), (4.19, 1, 5)],
       'Mg': [(2.71, 9, 20), (4.346, 3, 50)], 'Si': [(.781, 5, 35), (1.909, 1, 45), (4.95, 9, 1.)], 'S': [(1.145, 5, 20), (2.75, 1, 20)],
       'Ca': [(1.888, 9, .2), (2.52, 15, 12)], 'Fe': [(.95, 40, 5), (2.4, 60, 5), (4., 150, 4)]}
OUTER = {'C': 12, 'N': 11, 'O': 4, 'Mg': 2, 'Si': 40, 'S': 45, 'Ca': 1, 'Na': .12, 'Fe': 4, 'Ne': 7}  # neutral ground edges, Mb (PRIOR)


def _shells(ne):
    out = []
    for n, cap in ((1, 2), (2, 8), (3, 18 if ne > 20 else 8), (4, 2)):
        k = min(cap, ne)
        if k > 0: out.append((n, k)); ne -= k
    return out


class Species:
    """Flat list of (element, stage, excitation, weight, edges). Cross sections depend on energy only."""

    def __init__(self):
        el, st, ex, g, edges = [], [], [], [], []
        for ie, e in enumerate(F.EL):
            zz = F.Z[ie]; chi = CHI[e]
            for s in range(len(chi)):
                c = chi[s]; ne = zz - s; zc = s + 1; hyd = ne == 1
                def add(x, w, ed): el.append(ie); st.append(s); ex.append(x); g.append(w); edges.append(ed)
                if hyd:
                    for n in range(1, 11): add(c * (1 - 1 / n**2), 2 * n * n, [(c / n**2, 6.30 * n / zc**2 * (1 if n == 1 else 1.1), 3 if n > 1 else 2.75)])
                    continue
                if e == 'He':
                    add(0, 1, [(c, 7.42, 2.1)])
                    for x, w, m, p in ((19.820, 3, 5.5, 1.5), (20.616, 1, 9., 2.), (20.964, 9, 16., 3.), (21.218, 3, 13.5, 3.)): add(x, w, [(c - x, m, p)])
                    for n in range(3, 11): add(c - RYD / n**2, 4 * n * n, [(RYD / n**2, 7.9 * n, 3)])
                    continue
                w0 = _GISO[ne] if ne < len(_GISO) else 25
                if e == 'Fe' and s < 2: w0 = (25, 30)[s]
                sh = _shells(ne); n0, k = sh[-1]
                m = OUTER.get(e, 0) if s == 0 else 7.9 * RYD / (n0 * c) * min(k, 6) * .6
                ed = [(c, m, 2.5)]
                if len(sh) > 1:  # K edge moves from the neutral value to the helium-like value as the ion is stripped
                    q = s / max(zz - 2, 1); ek = KEDGE[e][0] * (1 - q**2) + chi[-2] * q**2; ed.append((ek, KEDGE[e][1], 2.8))
                    if len(sh) > 2: ed.append((RYD * (zz - 7 + 3 * q)**2 / 4 if zz > 11 else c * 2, 7.9 * 4 / (zz - 7)**2 * 2 * .9, 2.6))
                elif ne == 2: ed = [(c, KEDGE[e][1], 2.8)]
                add(0, w0, ed)
                if s == 0:
                    for x, w, mb in LOW.get(e, []): add(x, w, [(c - x, mb, 2.)])
                gp = 1 if ne == 1 else (_GISO[ne - 1] if ne - 1 < len(_GISO) else 25)
                for n in range(n0 + 1, 9):
                    x = c - RYD * zc**2 / n**2
                    if x > 0.3 * c: add(x, 2 * n * n * gp, [(c - x, 7.9 * n / zc**2, 3)])
        self.el, self.st, self.ex, self.g, self.edges = np.array(el), np.array(st), np.array(ex), np.array(g, float), edges
        self.key = {}  # (element, stage) -> level indices
        for i, k in enumerate(zip(el, st)): self.key.setdefault(k, []).append(i)

    def sigma(self, e_ev):
        """cm^2, [levels, energies]."""
        e = np.asarray(e_ev, float); out = np.zeros((len(self.edges), e.size))
        for i, ed in enumerate(self.edges):
            for c, m, p in ed: out[i] += np.where(e >= c, m * 1e-18 * (np.maximum(c, 1e-9) / e)**p, 0)
        return out


SP = Species()


def saha(x, t, p=None, rho=None):
    """Solve charge balance. Give gas pressure or density [depths]. Returns dict with ne, rho and
    level populations per gram [depths, levels] and stage fractions."""
    t = np.atleast_1d(np.asarray(t, float)); nd = t.size; at = F.per_gram(x); kt = KB * t / EV
    use = [i for i in range(len(F.EL)) if at[i] > 0]
    # Partition functions; high levels are cut where the bound orbit exceeds the particle spacing.
    def solve_n(ne):
        spacing_n = np.sqrt((3 / (4 * np.pi * np.maximum(ne, 1e2)))**(1 / 3) / 5.29e-9)  # largest n that fits
        zbar = np.zeros(nd); keep = {}
        drop = np.minimum(1.44e-7 / np.maximum(6.90 * np.sqrt(t / np.maximum(ne, 1.)), 1e-12), 3.)  # Debye lowering per charge, eV
        for ie in use:
            zz = F.Z[ie]; n = len(CHI[F.EL[ie]]); lu = np.zeros((nd, n + 1)); pops = []
            for s in range(n):
                k = SP.key[(ie, s)]; c = CHI[F.EL[ie]][s]
                neff = np.sqrt(RYD * (s + 1)**2 / np.maximum(c - SP.ex[k], 1e-6)) / (s + 1)
                b = SP.g[k] * np.exp(-np.minimum(SP.ex[k] / kt[:, None], 600)) * np.where(neff > 1.6, 1 / (1 + (neff / spacing_n[:, None])**8), 1.); pops.append((k, b))
                lu[:, s] = np.log(b.sum(1))
            lf = np.zeros((nd, n + 1))
            for s in range(n):
                nxt = lu[:, s + 1] if s + 1 < n else 0.
                lf[:, s + 1] = lf[:, s] + np.log(SAHA * t**1.5 / np.maximum(ne, 1e-30)) + nxt - lu[:, s] - (CHI[F.EL[ie]][s] - (s + 1) * drop) / kt
            lf -= lf.max(1, keepdims=True); f = np.exp(np.maximum(lf, -600)); f /= f.sum(1, keepdims=True)
            zbar += at[ie] * (f * np.arange(n + 1)).sum(1); keep[ie] = (f, pops)
        return zbar, keep
    tot = at.sum(); top = np.log10(p / (KB * t)) if p is not None else np.log10(rho * tot * 27 * np.ones(nd)); lo, hi = top - 14, top + 0.
    for _ in range(26):
        mid = (lo + hi) / 2; ne = np.exp(mid * np.log(10)); zb, keep = solve_n(ne)
        r = (p / (KB * t) - ne) / tot if p is not None else rho * np.ones(nd)
        up = zb * r > ne; lo, hi = np.where(up, mid, lo), np.where(up, hi, mid)
    rho_ = ne / np.maximum(zb, 1e-300) if p is None else np.maximum(r, 1e-30)
    if rho is not None: rho_ = rho * np.ones(nd)
    lev = np.zeros((nd, len(SP.edges))); z2 = np.zeros(nd); frac = {}
    for ie in use:
        f, pops = keep[ie]; frac[F.EL[ie]] = f; z2 += at[ie] * (f * np.arange(f.shape[1])**2).sum(1)
        for s, (k, b) in enumerate(pops): lev[:, k] = at[ie] * f[:, s:s + 1] * b / b.sum(1, keepdims=True)
    return dict(t=t, ne=ne, rho=rho_, lev=lev, z2=z2, frac=frac, per_gram=at, ye=zb)


def hminus(nu, t, n_h_per_g, ne):
    """H- bound-free (John 1988 fit) and free-free (Kurucz fit), cm^2/g before stimulated emission. PRIOR."""
    lam = CL / nu * 1e4; z = np.maximum(1 / lam - 1 / 1.6419, 0); c = [152.519, 49.534, -118.858, 92.536, -34.194, 4.982]
    s = 1e-18 * lam**3 * z**1.5 * sum(c[k] * z**(k / 2) for k in range(6)) * (lam > .125)
    pop = ne * 1 / 4 * (HP**2 / (2 * np.pi * ME * KB * t))**1.5 * np.exp(np.minimum(.7542 * EV / (KB * t), 500))  # n(H-)/n(H I ground), weights 1 and 2x2
    ff = (1.3727e-25 + (4.3748e-10 - 2.5993e-7 / t[:, None]) / nu) / nu * ne[:, None]
    return n_h_per_g[:, None] * (pop[:, None] * np.maximum(s, 0) + np.maximum(ff, 0) / (1 - np.exp(-np.minimum(HP * nu / (KB * t[:, None]), 500))))


def heminus(nu, t, n_he, ne):
    """He- free-free (Kurucz fit), cm^2/g, already net of stimulated emission. PRIOR."""
    a = 3.397e-46 + (-5.216e-31 + 7.039e-15 / nu) / nu; b = -4.116e-42 + (1.067e-26 + 8.135e-11 / nu) / nu; c = 5.081e-37 + (-8.724e-23 - 5.659e-8 / nu) / nu
    t = t[:, None]; return np.maximum(a * t + b + c / t, 0) * (ne * n_he)[:, None]


def fe_bump(e_ev, eos):
    """APPROXIMATE stand-in for the bound-bound iron forest (Fe VI to Fe XIV, 40-200 eV) that makes the
    published opacity peak near 1.8e5 K. One smooth hump per iron ion, its height set so that the solar
    Rosseland mean at 1.8e5 K, 1e-8 g/cm3 is about twice scattering (PRIOR target; tested to lie in 1.5-3)."""
    f = eos['frac'].get('Fe')
    if f is None: return np.zeros((eos['ne'].size, np.size(e_ev)))
    act = f[:, 5:14].sum(1); return (eos['per_gram'][-1] * act)[:, None] * 5e-20 * np.exp(-.5 * (np.log(e_ev / 75.) / .55)**2)


def opacity(x, t, e_ev, p=None, rho=None, bump=True, parts=False):
    """Absorption (net of stimulated emission) and scattering, cm^2/g, [depths, energies]."""
    eos = saha(x, t, p, rho); t = eos['t']; e = np.asarray(e_ev, float); nu = e * EV / HP
    stim = 1 - np.exp(-np.minimum(e / (KB * t[:, None] / EV), 600))
    if not hasattr(SP, '_c') or SP._c[0].size != e.size or not np.array_equal(SP._c[0], e): SP._c = (e.copy(), SP.sigma(e))
    bf = eos['lev'] @ SP._c[1] * stim
    ff = 3.692e8 * 1.15 * (eos['z2'] * eos['ne'] / np.sqrt(t))[:, None] / nu**3 * stim
    h1 = eos['lev'][:, SP.key[(0, 0)]].sum(1); he1 = eos['lev'][:, SP.key[(1, 0)]].sum(1)
    neg = hminus(nu, t, h1, eos['ne']) * stim + heminus(nu, t, he1, eos['ne'])
    fe = fe_bump(e, eos) * stim if bump else 0.
    sc = np.repeat((eos['ye'] * SIGT)[:, None], e.size, 1)  # Rayleigh scattering left out
    ab = bf + ff + neg + fe
    return (ab, sc, eos, dict(bf=bf, ff=ff, neg=neg, fe=fe)) if parts else (ab, sc, eos)


def dbdt(e, t):
    u = np.minimum(e / (KB * t / EV), 500); return u**4 * np.exp(-u) / (1 - np.exp(-u))**2 / e


def rosseland(x, t, rho, n=700):
    """Rosseland mean opacity cm^2/g at each (t, rho) pair."""
    t = np.atleast_1d(np.asarray(t, float)); rho = np.broadcast_to(rho, t.shape).astype(float); out = []
    for a, b in zip(t, rho):
        e = np.geomspace(.03, 25, n) * KB * a / EV; k, s, _ = opacity(x, a, e, rho=np.array([b])); w = dbdt(e, a)
        out.append(np.trapezoid(w, e) / np.trapezoid(w / (k + s)[0], e))
    return np.array(out)


def common_energies(per_decade=90):
    """One photon-energy grid (eV) for all tables, with a pair of points hugging each visible or UV edge."""
    e = np.geomspace(.03, 3e5, 7 * per_decade + 1); ed = [13.598 / k**2 for k in range(1, 6)] + [24.587, 4.768, 3.623, 54.418, 13.6045, 6.046, 11.26, 9.996, 13.618, 7.37, 7.646, 8.152]
    return np.unique(np.concatenate([e, [k * (1 - 2e-4) for k in ed], [k * (1 + 2e-4) for k in ed]]))


class OpacityTable:
    """Opacity on a (temperature, gas pressure) grid for one mix, read back bilinearly in logs.
    Checked against direct evaluation in the tests: median error under 2%."""

    def __init__(self, x, e=None, lt=(3.3, 8.2, 141), lp=(-6., 13., 39)):
        self.x = x; self.e = common_energies() if e is None else e
        self.lt, self.lp = np.linspace(*lt), np.linspace(*lp); T, Q = np.meshgrid(self.lt, self.lp, indexing='ij')
        ab, sc, eos = opacity(x, 10**T.ravel(), self.e, p=10**Q.ravel()); s = T.shape
        self.ab = np.log(np.maximum(ab, 1e-30)).reshape(*s, -1).astype(np.float32); self.sc = np.log(np.maximum(sc[:, 0], 1e-12)).reshape(s)

    def __call__(self, t, p, sel=slice(None)):
        a = np.clip((np.log10(t) - self.lt[0]) / (self.lt[1] - self.lt[0]), 0, self.lt.size - 1.001); b = np.clip((np.log10(p) - self.lp[0]) / (self.lp[1] - self.lp[0]), 0, self.lp.size - 1.001)
        i, j = a.astype(int), b.astype(int); a, b = a - i, b - j; w = [((1 - a) * (1 - b), i, j), (a * (1 - b), i + 1, j), ((1 - a) * b, i, j + 1), (a * b, i + 1, j + 1)]
        ab = np.exp(sum(q[:, None] * self.ab[k, l][:, sel] for q, k, l in w)); sc = np.exp(sum(q * self.sc[k, l] for q, k, l in w))
        return ab, np.repeat(sc[:, None], ab.shape[1], 1)
