"""The reference grid: surface intensity for every feed, temperature, gravity and 5 angles. `python3 grid.py`
writes out/<feed>.npz (a few minutes on 4 cores). `Surface` reads it back for any photon energy and angle."""
import os, sys
import numpy as np
import atmosphere as A, feeds as F, plasma as P

HERE = os.path.dirname(os.path.abspath(__file__)); OUT = os.path.join(HERE, 'out')
LT = np.arange(3.70, 7.0001, .06); GC = np.array([3., 4., 5.])
E = P.common_energies(); E = E[E < 6e4]


def build(name):
    """ln(I / B(Teff)) on E for each (T, gravity, angle). Outside the solved band: held at the edge value."""
    x = F.mass_fractions(name); out = np.zeros((LT.size, GC.size, 5, E.size), np.float32); err = np.zeros((LT.size, GC.size, 3))
    for i, lt in enumerate(LT):
        for k, g in enumerate(GC):
            T = 10**lt; s = A.solve(T, A.gravity(g, T), x); b = np.log(np.maximum(A.planck(s.e, np.array([T]))[0], 1e-290)); scale = np.log(P.SB * T**4 / s.flux)
            for m in range(5): out[i, k, m] = np.interp(np.log(E), np.log(s.e), np.log(np.maximum(s.up[m], 1e-290)) - b + scale)
            err[i, k] = abs(s.flux / (P.SB * T**4) - 1), s.err, s.clear
    np.savez(os.path.join(OUT, name + '.npz'), r=out, err=err); return name, err[..., 0].max(), err[..., 1].max(), (err[..., 2] > .3).sum()


class Surface:
    """I(e, T, gravity coordinate, mu) in erg/s/cm2/Hz/sr. Linear in log T, gravity, mu and log e."""

    def __init__(self, name): d = np.load(os.path.join(OUT, name + '.npz')); self.r, self.err, self.name = d['r'], d['err'], name

    def ratio(self, e, t, g=4., mu=.5):
        """[points, e]: ln(I/B(Teff)) for broadcast t, g, mu [points] at energies e [e] or [points, e]."""
        t, g, mu = [np.atleast_1d(a).astype(float) for a in np.broadcast_arrays(t, g, mu)]
        def ax(v, v0, dv, n): f = np.clip((v - v0) / dv, 0, n - 1.0001); i = f.astype(int); return i, f - i
        i, a = ax(np.log10(t), LT[0], LT[1] - LT[0], LT.size); k, b = ax(g, GC[0], 1., GC.size)
        m = np.clip(np.searchsorted(A.MU, mu) - 1, 0, 3); c = (np.clip(mu, 0, 1) - A.MU[m]) / (A.MU[m + 1] - A.MU[m])
        e = np.broadcast_to(np.atleast_2d(e), (t.size, np.atleast_2d(e).shape[1])); f = np.interp(np.log(e), np.log(E), np.arange(E.size)); f = np.minimum(f, E.size - 1.0001); n = f.astype(int); d = f - n; out = 0
        for wi, ii in ((1 - a, i), (a, i + 1)):
            for wk, kk in ((1 - b, k), (b, k + 1)):
                for wm, mm in ((1 - c, m), (c, m + 1)):
                    r = self.r[ii[:, None], kk[:, None], mm[:, None], n] * (1 - d) + self.r[ii[:, None], kk[:, None], mm[:, None], n + 1] * d
                    out = out + (wi * wk * wm)[:, None] * r
        return out

    def intensity(self, e, t, g=4., mu=.5):
        t = np.atleast_1d(np.asarray(t, float)); e2 = np.broadcast_to(np.atleast_2d(e), (t.size, np.atleast_2d(e).shape[1]))
        nu = e2 * P.EV / P.HP; u = np.minimum(e2 / (P.KB * t[:, None] / P.EV), 680)
        return 2 * P.HP * nu**3 / P.CL**2 / np.expm1(u) * np.exp(np.clip(self.ratio(e2, t, g, mu), -60, 60))


def energy(name):
    """Flux of the stored table / sigma T^4 for every cell: must be 1."""
    d = np.load(os.path.join(OUT, name + '.npz'))['r']; q = np.zeros(d.shape[:2])
    for i, lt in enumerate(LT):
        b = A.planck(E, np.array([10**lt]))[0]
        for k in range(GC.size): q[i, k] = 2 * np.pi * sum(w * m * np.trapezoid(np.exp(d[i, k, n]) * b, E * P.EV / P.HP) for n, (m, w) in enumerate(zip(A.MU, A.WM))) / (P.SB * 10**(4 * lt))
    return q


if __name__ == '__main__':
    os.makedirs(OUT, exist_ok=True); print(build(sys.argv[1]))
