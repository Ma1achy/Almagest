"""Gas to light on one network of ions: photoionised nebulae, cooling shocks, shock-heated ejecta.

Any composition is allowed, hydrogen-free included: electrons come from whatever is ionised, and nothing is scaled
from H-beta. Composition = number of atoms per hydrogen, or per any atom if there is no hydrogen (dict).
"""
import numpy as np
from table import SOLAR, MASS, KB, HC, Z as NUC, EL
import atoms as at
EV = at.EV
NET = [e for e in EL if e in at.IP]
IONS = [(e, j) for e in NET for j in range(len(at.IP[e]) + 1)]
POS = {k: i for i, k in enumerate(IONS)}
SPAN = {e: slice(POS[e, 0], POS[e, 0] + len(at.IP[e]) + 1) for e in NET}
CHARGE = np.array([j for _, j in IONS], float)

class Rates:
    """Rate coefficients of every ion on a temperature grid, at up to three electron densities."""
    def __init__(s, ne=(100.,), Tmin=150., Tmax=1e9, n=130):
        s.T = np.logspace(np.log10(Tmin), np.log10(Tmax), n); s.lT = np.log(s.T); s.ne = np.atleast_1d(np.asarray(ne, float))
        s.ion = np.zeros((len(IONS), n)); s.rec = np.zeros((len(IONS), n)); s.cool = np.zeros((len(s.ne), len(IONS), n))
        s.lines = [None] * len(IONS); s.um = [None] * len(IONS); s.owner = []
        for i, (e, j) in enumerate(IONS):
            if j < min(len(at.IP[e]), NUC[e]): s.ion[i] = at.ion_rate(e, j, s.T)
            if j > 0: s.rec[i] = at.rec_rate(e, j, s.T)
            per = []
            for k, ne_ in enumerate(s.ne):
                L = at.ion_lines((e, j), s.T, ne_)
                per.append(np.array([q for _, q in L]).reshape(len(L), n) / ne_); um = np.array([l for l, _ in L])
                if len(L): s.cool[k, i] = (per[-1] * (HC * 1e4 / um)[:, None]).sum(0)
            s.lines[i] = np.array(per); s.um[i] = um
        s.um_all = np.concatenate(s.um); s.ion_of = np.concatenate([np.full(len(u), i) for i, u in enumerate(s.um)])
        s.q_all = np.concatenate([l for l in s.lines if l.shape[1]], axis=1)      # [ne, line, T], photons cm3 s-1 per ion and electron
    def at(s, T, ne):
        T = float(np.clip(T, s.T[0], s.T[-1])); x = (np.log(T) - s.lT[0]) / (s.lT[1] - s.lT[0]); i = min(int(x), len(s.T) - 2); f = x - i
        if len(s.ne) == 1: k, h = 0, 0.
        else:
            y = np.interp(np.log(max(ne, 1e-9)), np.log(s.ne), np.arange(len(s.ne))); k = min(int(y), len(s.ne) - 2); h = y - k
        return i, f, k, h
    def pick(s, tab, i, f): return (1 - f) * tab[:, i] + f * tab[:, i + 1]
    def pickn(s, tab, i, f, k, h):
        a = (1 - f) * tab[k][:, i] + f * tab[k][:, i + 1]
        return a if h == 0 else (1 - h) * a + h * ((1 - f) * tab[k + 1][:, i] + f * tab[k + 1][:, i + 1])

def solve_chain(up, down):
    """Steady shares of one element: up[j] leaves j, down[j] leaves j+1."""
    l = np.concatenate([[0.], np.cumsum(np.log(np.maximum(up, 1e-60)) - np.log(np.maximum(down, 1e-60)))]); x = np.exp(l - l.max()); return x / x.sum()

def step_chain(x, up, down, dt):
    """One implicit step of the chain (tridiagonal); keeps the total exactly."""
    n = len(x); M = np.eye(n)
    for j in range(n - 1):
        M[j, j] += dt * up[j]; M[j + 1, j] -= dt * up[j]; M[j + 1, j + 1] += dt * down[j]; M[j, j + 1] -= dt * down[j]
    return np.linalg.solve(M, x)

def alphaB(T): t = T / 1e4; return 2.59e-13 * t ** (-.833 - .034 * np.log(t))
def hbeta(T): return 1.235e-25 * (T / 1e4) ** -.87
# He I and He II lines per He+ or He++ and electron, erg cm3/s at 1e4 K (Osterbrock table 4.6 kind of values). PRIOR.
RECL = [("H", 1, .6563, 2.86, .07), ("H", 1, .4861, 1., 0), ("H", 1, .4340, .469, 0), ("H", 1, .4102, .259, 0), ("H", 1, .3970, .159, 0), ("H", 1, 1.875, .336, .1), ("H", 1, 1.282, .162, .1), ("H", 1, 2.166, .0275, .1), ("H", 1, 4.051, .0777, .1), ("H", 1, 12.37, .0095, .1),
        ("He", 1, .5876, 1.29, .1), ("He", 1, .4471, .49, .1), ("He", 1, .6678, .37, .1), ("He", 1, .7065, .26, 0), ("He", 1, 1.083, 3.0, -.6), ("He", 1, .3889, 1.2, 0), ("He", 2, .4686, 12.6, .1), ("He", 2, .1640, 80., .1), ("He", 2, 1.012, 3., .1)]
def freefree(T, zz): return 1.42e-27 * 1.2 * np.sqrt(T) * zz        # erg cm3/s per n_e and sum n_i z^2

def ab_vec(ab): return np.concatenate([np.full(len(at.IP[e]) + 1, ab.get(e, 0.)) for e in NET])

def nebula(R, ab, spectrum, nH, r0, rmax, area=True, zones=140, stop=.05, dust=0.):
    """Photoionised gas around a source. EXACT conservation of photons per zone; on-the-spot diffuse field (APPROXIMATE).
    spectrum(E eV) -> photons/s/eV (area=True, spherical) or photons/s/cm2/eV (plane slab)."""
    E = np.concatenate([np.linspace(5, 13.59, 14), np.geomspace(13.6, 24.58, 16), np.geomspace(24.6, 54.4, 20), np.geomspace(54.5, 400, 26)]); dE = np.gradient(E)
    S = spectrum(E) * dE; sig = np.array([at.photo(e, j, E) if j < min(len(at.IP[e]), NUC[e]) else 0 * E for e, j in IONS])
    IPv = np.array([at.IP[e][j] if j < len(at.IP[e]) else 1e9 for e, j in IONS]); a = ab_vec(ab); n = nH; tau = np.zeros_like(E)
    x = np.zeros(len(IONS));
    for e in NET: x[SPAN[e].start + 1] = 1.
    T, r = 9000., r0; out = []; dust_s = dust * 1e-21 * nH
    ih0, ihe0, ihe1 = POS["H", 0], POS["He", 0], POS["He", 1]
    for z in range(zones):
        geo = 1 / (4 * np.pi * r * r) if area else 1.
        F = S * np.exp(-tau) * geo; G = sig @ F; H = (sig * np.maximum(E[None] - IPv[:, None], 0)) @ F * EV
        lo, hi = 300., 6e4
        for it in range(26):
            i, f, k, h = R.at(T, n); C, A = R.pick(R.ion, i, f), R.pick(R.rec, i, f)
            for sub in range(3):
                ne = max(float((x * a * CHARGE).sum()) * n, 1e-6 * n); nh0 = x[ih0] * a[ih0] * n; nhp = x[ih0 + 1] * a[ih0] * n; nhe1 = x[ihe1] * a[ihe1] * n
                for e in NET:
                    if ab.get(e, 0) <= 0: continue
                    sl = SPAN[e]; up = G[sl][:-1] + ne * C[sl][:-1]; dn = ne * A[sl][1:].copy()
                    for j in range(1, min(5, sl.stop - sl.start)): dn[j - 1] += nh0 * at.CX.get((e, j), 0)
                    if e == "O": up[0] += nhp * 9.1e-10 * np.exp(-227 / T)
                    if e == "N": up[0] += nhp * 1.1e-12 * np.exp(-10800 / T)
                    if e == "H":
                        dn[0] = ne * alphaB(T); up[0] += .96 * ne * nhe1 * 2.73e-13 * (T / 1e4) ** -.7 / max(nh0, 1e-3 * n * a[ih0])
                    if e == "He": dn[0] = ne * 2.73e-13 * (T / 1e4) ** -.7; dn[1] = ne * 1.55e-12 * (T / 1e4) ** -.72
                    x[sl] = .5 * x[sl] + .5 * solve_chain(up, dn)
            heat = float((x * a * H).sum()) * n; cl = R.pickn(R.cool, i, f, k, h); ne = float((x * a * CHARGE).sum()) * n
            zz = float((x * a * CHARGE ** 2).sum()) * n
            cool = ne * n * float((x * a * cl).sum()) + ne * freefree(T, zz) + ne * .7 * KB * T * (alphaB(T) * nhp + 2.7e-13 * nhe1)
            if heat > cool: lo = T
            else: hi = T
            T = np.sqrt(lo * hi) if it else T
            if hi / lo < 1.003: break
        kap = n * ((a * x) @ sig) + dust_s
        ion = (E > 13.6); Q0, w = S[ion] * np.exp(-tau[ion]), 0
        kbar = float((Q0 * kap[ion]).sum() / max(Q0.sum(), 1e-99)); left = float(Q0.sum() / S[ion].sum())
        dr = min(.12 / max(kbar, 1e-40), (rmax - r0) / 40, rmax - r) if left > 1e-4 else 0
        out.append(dict(r=r, dr=dr, T=T, ne=ne, n=n, x=x.copy(), heat=heat, cool=cool, vol=4 * np.pi * r * r * dr if area else dr, left=left))
        tau = tau + kap * dr; r += dr
        if r >= rmax * .9999 or left < 1e-3 or x[ih0 + 1] < stop: break
    return dict(zones=out, ab=ab, a=a, R=R)

def emit(R, a, zones):
    """Line luminosities of a list of zones: arrays (um, erg/s, ion index), recombination lines and continuum included."""
    L = np.zeros(len(R.um_all)); rec = np.zeros(len(RECL)); ff = np.zeros(len(IONS))
    for z in zones:
        i, f, k, h = R.at(z["T"], z["ne"]); q = R.pickn(R.q_all, i, f, k, h); y = z["x"] * a * z["n"]
        L += q * y[R.ion_of] * z["ne"] * z["vol"] * HC * 1e4 / R.um_all
        for m, (e, j, um, c, p) in enumerate(RECL): rec[m] += c * hbeta(z["T"]) * (z["T"] / 1e4) ** -p * y[POS[e, j]] * z["ne"] * z["vol"]
        ff += freefree(z["T"], y * CHARGE ** 2) * z["ne"] * z["vol"]
    return dict(um=np.concatenate([R.um_all, [r[2] for r in RECL]]), erg=np.concatenate([L, rec]), ion=np.concatenate([R.ion_of, [POS[r[0], r[1]] for r in RECL]]), ff=ff)

def blackbody(T, Q):
    """Photon spectrum of a star with Q photons/s above 13.6 eV."""
    f = lambda E: E ** 2 / np.expm1(np.minimum(E * EV / KB / T, 600)); g = np.linspace(13.6, 13.6 + 60 * KB * T / EV, 20000); n = Q / np.trapezoid(f(g), g); return lambda E: n * f(E)

def flow(R, ab, T0, n0, x0=None, Tend=6000., steps=2500, photo=None, isobaric=True, tmax=None, fixT=False):
    """Gas parcel behind a shock, cooling at constant pressure, ions followed in time (no equilibrium assumed).
    Returns zones per cm2 of front; energy lost = 2.5 k n T exactly for a constant particle number."""
    a = ab_vec(ab); x = np.zeros(len(IONS)) if x0 is None else x0.copy(); nat = sum(ab.values())
    if x0 is None:
        for e in NET: x[SPAN[e].start + 1] = 1.
    T, t = T0, 0.; part0 = nat + (x * a * CHARGE).sum(); P = n0 * T0 * part0; out = []; n = n0; lost = 0.; G = photo if photo is not None else np.zeros(len(IONS))
    for s in range(steps):
        i, f, k, h = R.at(T, n); C, A = R.pick(R.ion, i, f), R.pick(R.rec, i, f); fe = max(float((x * a * CHARGE).sum()), 1e-9); part = nat + fe
        if isobaric and not fixT: n = P / (T * part)
        ne = fe * n; cl = float((x * a * R.pickn(R.cool, i, f, k, h)).sum()) * ne + ne * freefree(T, float((x * a * CHARGE ** 2).sum()))   # per unit of ab
        ionl = ne * float(sum((x[SPAN[e]][:-1] * C[SPAN[e]][:-1] * np.array(at.IP[e])).sum() * ab.get(e, 0) for e in NET)) * EV
        eth = 2.5 * KB * T * part; tc = eth / max(cl + ionl, 1e-60)
        big = max((ne * (C[SPAN[e]] * x[SPAN[e]]).sum() * ab.get(e, 0) for e in NET)) / max(fe, .05)
        dt = min(.02 * tc, .05 / max(big, 1e-60), t * .15 + 1e5 / ne)
        if tmax: dt = min(dt, tmax - t)
        for e in NET:
            if ab.get(e, 0) > 0: sl = SPAN[e]; x[sl] = step_chain(x[sl], ne * C[sl][:-1] + G[sl][:-1], ne * A[sl][1:], dt)
        out.append(dict(T=T, ne=ne, n=n, x=x.copy(), dt=dt, t=t, vol=n0 / n * dt))    # column per unit flux: v0 is applied by the caller
        t += dt; lost += (cl + ionl) * dt
        if not fixT:
            fe2 = float((x * a * CHARGE).sum()); T = max((eth - (cl + ionl) * dt) / (2.5 * KB * (nat + fe2)), 100.)
        if (T < Tend and not fixT) or (tmax and t >= tmax * .99999): break
    return dict(zones=out, ab=ab, a=a, R=R, lost=lost)
MU = lambda ab: sum(v * MASS[e] for e, v in ab.items())
def shock_T(v_kms, ab, x=1.):
    """3/16 mu m v^2 / k; x free electrons per atom ahead count as particles."""
    return 3 / 16 * MU(ab) * 1.6605e-24 * (v_kms * 1e5) ** 2 / KB / (sum(ab.values()) * (1 + x))

def shock(R, ab, v_kms, n0, photo_zone=True):
    """Cooling shock: the flow, then the slab its own ionising light keeps warm. Fluxes per cm2 of front."""
    ns, T0 = 4 * n0, shock_T(v_kms, ab); F = flow(R, ab, T0, ns); flux = n0 * v_kms * 1e5
    # A parcel of n0 v dt atoms per cm2 passes; each zone's light = emissivity / n x flux x dt.
    for z in F["zones"]: z["vol"] = flux * z["dt"] / z["n"]
    L = emit(R, F["a"], F["zones"]); hv = HC * 1e4 / L["um"] / EV; on = hv > 13.6; res = dict(flow=F, flux=flux, T0=T0)
    if photo_zone and on.any() and L["erg"][on].sum() > 0:
        ph = L["erg"][on] / (hv[on] * EV) * .5; edges = np.geomspace(13.6, 400, 24)
        hist, _ = np.histogram(np.clip(hv[on], 13.61, 399), edges, weights=ph); mid, wid = np.sqrt(edges[1:] * edges[:-1]), np.diff(edges)
        spec = lambda E: np.interp(np.log(E), np.log(mid), hist / wid, left=hist[0] / wid[0]) * (E >= 13.6) + (E < 13.6) * hist.sum() * .1
        nz = F["zones"][-1]["n"]; slab = nebula(R, ab, spec, nz, 0., 1e21 / nz, area=False, stop=.03)
        M = emit(R, slab["a"], slab["zones"]); L = {k: (L[k] + M[k] if k in ("erg", "ff") else L[k]) for k in L}; res["slab"] = slab
    res["light"] = L; return res

def pick(L, um, el=None, tol=.004):
    """Sum of the lines near any of the wavelengths; each line counts once."""
    w = np.any([np.abs(L["um"] / u - 1) < tol for u in np.atleast_1d(um)], axis=0)
    if el: w &= np.array([IONS[i][0] == el for i in L["ion"]])
    return float(L["erg"][w].sum())
