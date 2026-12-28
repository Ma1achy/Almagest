"""Supernova ejecta: which layer is where, which part has been shocked, how old its ions are, what is mixed in.

One coordinate carries the chemistry: m, the share of the ejecta mass outside a point (0 surface, 1 centre). A plume
only moves gas to another m, so mixing never makes or loses an element (EXACT). Shock radii: Truelove & McKee 1999,
uniform ejecta (coefficients PRIOR; the reverse shock after the turn is made continuous here, DERIVED).
"""
import numpy as np
from table import EL, IDX, MASS, MSUN, PC, YR
from yields import cc_layers, ia_layers, SUN
TST = .495
def scales(E51, M, n0):
    """Characteristic radius (pc), time (yr), speed (km/s) for n0 hydrogen atoms per cm3."""
    return 3.07 * M ** (1 / 3) * n0 ** (-1 / 3), 423 * E51 ** -.5 * M ** (5 / 6) * n0 ** (-1 / 3), 7090 * np.sqrt(E51 / M)
def blast(t):
    t = np.asarray(t, float); e = 2.01 * t * (1 + 1.72 * t ** 1.5) ** (-2 / 3); return np.where(t < TST, e, (np.maximum(1.42 * t - .254, 1e-9)) ** .4)
def reverse(t):
    t = np.asarray(t, float); e = 1.83 * t * (1 + 3.26 * t ** 1.5) ** (-2 / 3); r0 = 1.83 * (1 + 3.26 * TST ** 1.5) ** (-2 / 3); u = np.maximum(t, TST)
    return np.where(t < TST, e, np.maximum(t * (r0 - .106 * (u - TST) - .533 * np.log(u / TST)), 0))

class Remnant:
    def __init__(s, kind="cc", m=15, E51=1., n0=1., age=340., star="II", x0=None, core=None, mix=.10):
        s.kind, s.age, s.n0, s.E = kind, age, n0, E51
        s.layers = cc_layers(m, x0, star) if kind == "cc" else ia_layers(star if star in ("chandra", "light") else "chandra")
        s.M = s.layers.sum(); s.lm = s.layers.sum(1); s.edge = np.concatenate([[0], np.cumsum(s.lm) / s.M]); s.mix = mix; s.x0 = SUN if x0 is None else x0
        s.Rch, s.tch, s.vch = scales(E51, s.M, n0); t = age / s.tch; s.Rb, s.Rr = float(blast(t)) * s.Rch, float(reverse(t)) * s.Rch
        s.vb = float((blast(t * 1.001) - blast(t)) / (t * .001)) * s.vch
        # Speed profile of the ejecta: flat core, steep edge (v^-9 for a star with an envelope, softer for Ia).
        v = np.linspace(1e-3, 4, 4000); p = 9 if kind == "cc" else 7; rho = np.where(v < 1, 1., v ** -float(p)); dm = rho * v * v; m_in = np.cumsum(dm) / dm.sum(); ke = np.sqrt((dm * v * v).sum() / dm.sum())
        s._v = v / ke * np.sqrt(2 * E51 * 1e51 / (s.M * MSUN)) / 1e5; s._mout = 1 - m_in
    def speed(s, m): return np.interp(-np.asarray(m), -s._mout, s._v)                     # km/s of mass coordinate m
    def mass_outside(s, v): return np.interp(v, s._v, s._mout)
    def shocked_mass(s): return float(s.mass_outside(s.Rr * PC / (s.age * YR * 86400) / 1e5)) if s.Rr > 0 else 1.
    def swept(s): return 4 / 3 * np.pi * (s.Rb * PC) ** 3 * s.n0 * 1.4 * 1.6726e-24 / MSUN
    def composition(s, m, soft=None):
        """Mass fractions at mass coordinate m, layer edges softened by `mix` (in m, relative to the layer itself)."""
        m = np.clip(np.asarray(m, float), 0, 1); X = s.layers / np.maximum(s.lm, 1e-9)[:, None]; w = s.mix if soft is None else soft
        def cdf(e):
            d = np.maximum(w * min(e, 1 - e) + 1e-6, 1e-6); return .5 * (1 + np.tanh((m - e) / d))
        c = [np.ones_like(m)] + [cdf(e) for e in s.edge[1:-1]] + [np.zeros_like(m)]
        W = np.stack([c[i] - c[i + 1] for i in range(len(s.lm))], -1); W = np.maximum(W, 0) * (s.lm > 0) + 1e-12 * (s.lm > 0); W /= W.sum(-1, keepdims=True); return W @ X          # a layer the star has lost has no say
    def element_mass(s): return dict(zip(EL, s.layers.sum(0)))
    def shocked_at(s, m):
        """Age (yr) when the reverse shock reached m; inf if it has not."""
        t = np.geomspace(1, max(s.age * 1.0001, 2), 400); mm = s.mass_outside(np.where(reverse(t / s.tch) > 0, reverse(t / s.tch) * s.Rch * PC / (t * YR * 86400) / 1e5, 0)); mm = np.maximum.accumulate(mm)
        return np.where(np.asarray(m) <= mm[-1], np.interp(m, mm, t), np.inf)
    def state(s, m, clump=1.):
        """Ionisation age (cm-3 s), electron temperature (K) and density (atomic mass units per cm3) of shocked ejecta at m."""
        ts = s.shocked_at(m); vol = 4 / 3 * np.pi * (s.Rb ** 3 * .75 - min(s.Rr, .9 * s.Rb) ** 3 * .6) * PC ** 3; rho = max(s.shocked_mass(), 1e-3) * s.M * MSUN / vol / 1.66e-24 * clump
        dt = np.maximum(s.age - ts, 0) * YR * 86400; tau = np.where(np.isfinite(ts), .5 * rho * dt * np.clip((ts / s.age) ** -1.5, 1, 6), 0)
        v = np.clip(.5 * s.vb + 600, 700, 4000); Te = 1.5e7 * (v / 1500) ** 1.0; return tau, np.full(np.shape(m), Te), rho

# Clumps of the inner layers thrown outwards. One rule for every kind: gas read at p shows what belongs at m + plume(p).
MIXING = {"cc": dict(plume=.85, jets=.6), "ia": dict(plume=.15, jets=0.)}
NAMED = {  # observed anchors. tags in the document
 "Cas A": dict(kind="cc", star="IIb", m=18, age=340, n0=2.1, E51=2.3, Rb=2.5, Rr=1.7, vb=5200),
 "Tycho": dict(kind="ia", age=430, n0=.25, E51=1.2, Rb=3.3 * 1.0, Rr=3.3 * .71, vb=5000), "Kepler": dict(kind="ia", age=400, n0=2.5, E51=1.2, Rb=2.6, Rr=None, vb=4500),
 "SN 1006": dict(kind="ia", age=1000, n0=.05, E51=1.2, Rb=9.6, Rr=None, vb=5000), "N132D": dict(kind="cc", star="Ib", m=20, age=2500, n0=1.4, E51=1.5, Rb=11.5, Rr=None, vb=1900)}
if __name__ == "__main__":
    for n, q in NAMED.items():
        r = Remnant(q["kind"], q.get("m", 15), q["E51"], q["n0"], q["age"], q.get("star", "chandra")); e = r.element_mass()
        print("%-8s Mej %.2f Rb %.2f (%s) Rr %.2f (%s) vb %.0f shocked %.2f swept %.1f" % (n, r.M, r.Rb, q["Rb"], r.Rr, q["Rr"], r.vb, r.shocked_mass(), r.swept()), {k: round(e[k], 3) for k in ("O", "Ne", "Mg", "Si", "S", "Ar", "Ca", "Ti", "Fe")}, "tau %.1e %.1e rho %.1f" % (*r.state(np.array([.05, .3]))[0], r.state(.1)[2]))
