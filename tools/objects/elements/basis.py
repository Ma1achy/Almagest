"""Proof that a few source amounts carry every element: errors in abundance and in light.

Gas and stars: amounts of core collapse, Ia, dying stars, r-process (4 numbers; H and He follow). The one bend in the
line is nitrogen, made from the carbon and oxygen the star was born with: a fixed rule of the stored oxygen, not a
fifth number. Debris: one layer coordinate. Planetary nebulae: birth mass and birth metals.
"""
import numpy as np
from table import EL, IDX, SOLAR, MASS, Z as NUC
from yields import SUN, METAL, dying
from galaxy import Disc, carry, R, T
import importance as im
def nitrogen(x, a):
    """N of the model mixture: prompt share plus the secondary share scaled by oxygen."""
    o = x[..., IDX["O"]] / SUN[IDX["O"]]; return SUN[IDX["N"]] * (.25 * a[..., 0] + .75 * a[..., 2] * (.25 + .75 * np.clip(o, 0, 3) * .80))
def rebuilt(x, n=4):
    """Mixture from n numbers: 1 = oxygen only (all in solar ratio), 2 = + iron, 3 = + barium, 4 = + europium."""
    x = np.atleast_2d(x)
    if n == 1: a = np.repeat(x[:, IDX["O"]][:, None] / SUN[IDX["O"]], 4, 1)
    else:
        a, _ = carry(x)
        if n == 2: a[:, 2] = a[:, 3] = .5 * (a[:, 0] + a[:, 1])
        if n == 3: a[:, 3] = a[:, 0]
    from galaxy import basis_vectors
    y = a @ basis_vectors()
    if n > 1: y[:, IDX["N"]] = nitrogen(y, a)
    z = y[:, METAL].sum(1); y[:, 1] = .247 + 1.4 * z; y[:, 0] = 1 - z - y[:, 1]; return y
def per_h(x): return {e: x[IDX[e]] / MASS[e] / (x[0] / MASS["H"]) for e in EL if x[IDX[e]] > 0}
def abundance_error(d=None):
    d = d or Disc(); sel = [(r, t) for r in range(2, len(R), 3) for t in range(12, len(T), 24)]; x = np.array([d.x[r, t] for r, t in sel]); w = np.array([d.S[r, t] * R[r] for r, t in sel]); w /= w.sum(); out = {}
    for n in (1, 2, 3, 4):
        e = np.log10(np.maximum(rebuilt(x, n), 1e-14) / np.maximum(x, 1e-14)); out[n] = {k: (float(np.sqrt((w * e[:, IDX[k]] ** 2).sum())), float(np.abs(e[:, IDX[k]]).max())) for k in EL if SOLAR[k] > 0 and k not in ("Li", "Be", "B", "Zn", "Cu")}
    return out
def light_error(d=None):
    """Star-forming region and swept-up X-ray gas made from the rebuilt mixture against the full one: worst dE and mag."""
    d = d or Disc(); rows = []
    for r, t in ((4., 13.4), (8.2, 13.4), (14., 13.4), (8.2, 2.), (4., 1.)):
        x = np.array([np.interp(r, R, d.x[:, np.argmin(abs(T - t)), k]) for k in range(len(EL))])
        for name, f, mix in (("region", im.hii, im.gasmix), ("X-ray gas", lambda q: im.hot(q, 2e7, 1e11), lambda q: {e: v for e, v in q.items() if e in im.NET})):
            full = f(mix(per_h(x))); al = {b: full.total(b) for b in im.BANDS}; tot = sum(al.values())
            for n in (1, 2, 4):
                L = f(mix(per_h(rebuilt(x, n)[0]))); rows.append((name, r, t, n, im.delta_e(full.XYZ(), L.XYZ()), max(abs(2.5 * np.log10(L.total(b) / al[b])) for b in im.BANDS if al[b] > 1e-3 * tot)))
    return rows
def layer_error(rows=64):
    """A table of `rows` layer coordinates, linear between them, against the exact layering: worst error in the mass of
    each element, and the largest local error in mass fraction."""
    from remnant import Remnant; out = {}
    for k, s, m in (("cc", "II", 15), ("cc", "IIb", 18), ("ia", "chandra", 0), ("ia", "light", 0)):
        q = Remnant(k, m, star=s); u = (np.arange(rows)) / (rows - 1); c = lambda u: 1 - (1 - u) ** 1.5 if k == "cc" else u; f = np.linspace(0, 1, 20001); tab = q.composition(c(u)); uf = 1 - (1 - f) ** (1 / 1.5) if k == "cc" else f
        got = np.stack([np.interp(uf, u, tab[:, i]) for i in range(len(EL))], 1); true = q.composition(f); mt, mg = true.mean(0), got.mean(0); big = mt > 1e-5; out[k + " " + s] = (float(np.abs(mg[big] / mt[big] - 1).max()), float(np.abs(got - true).max()), float(np.abs(true.mean(0) * q.M / np.maximum(q.layers.sum(0), 1e-12) - 1)[big].max()))
    return out
if __name__ == "__main__":
    d = Disc(); a = abundance_error(d); print("dex rms (worst) by element with n stored numbers")
    for e in ("C", "N", "O", "Ne", "Na", "Mg", "Al", "Si", "S", "Ar", "Ca", "Ti", "Cr", "Mn", "Fe", "Co", "Ni", "Kr", "Sr", "Ba", "Eu"): print("  %-3s" % e, "  ".join("%.3f (%.2f)" % a[n][e] for n in (1, 2, 3, 4)))
    print("light: object, R, t, n, dE, mag"); [print("  %-10s R %4.1f t %4.1f n %d  dE %5.2f  dm %.3f" % r) for r in light_error(d)]
    for n in (32, 64, 128): print("layers", n, {k: tuple(round(x, 4) for x in v) for k, v in layer_error(n).items()})
