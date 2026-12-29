"""The flow solver against known answers."""
import os, sys, time, unittest
import numpy as np
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
from flow import *


def sod(x, t, g=1.4):
    """Exact Riemann solution of Sod's tube: left (1, 0, 1), right (.125, 0, .1)."""
    from math import sqrt
    pr, pl, rr, rl = .1, 1., .125, 1.; cl, cr = sqrt(g * pl / rl), sqrt(g * pr / rr); lo, hi = pr, pl
    for _ in range(80):
        p = .5 * (lo + hi); ul = 2 * cl / (g - 1) * (1 - (p / pl)**((g - 1) / 2 / g)); ur = (p - pr) * sqrt(2 / rr / ((g + 1) * p + (g - 1) * pr)); lo, hi = (p, hi) if ul > ur else (lo, p)
    u = ul; r2 = rl * (p / pl)**(1 / g); r1 = rr * (p / pr + (g - 1) / (g + 1)) / ((g - 1) / (g + 1) * p / pr + 1); s = cr * sqrt((g + 1) / 2 / g * p / pr + (g - 1) / 2 / g); c2 = cl * (p / pl)**((g - 1) / 2 / g); z = x / t
    c = 2 / (g + 1) * (cl - (g - 1) / 2 * z); return np.where(z < -cl, rl, np.where(z < u - c2, rl * (np.maximum(c, 1e-9) / cl)**(2 / (g - 1)), np.where(z < u, r2, np.where(z < s, r1, rr))))


class T(unittest.TestCase):
    def test_sod_along_each_axis(self):
        for ax in range(3):
            sh = [16, 16, 16]; sh[2 - ax] = 256; f = Flow(sh, ns=1, dx=1 / 256, gam=1.4); x = (np.arange(256) + .5) / 256 - .5; v = np.where(x < 0, 0, 1).reshape([-1 if k == 2 - ax else 1 for k in range(3)]); f.q[RHO] = 1 - .875 * v; f.q[P] = 1 - .9 * v
            while f.t < .15: f.step(.15 - f.t)
            r = np.moveaxis(f.q[RHO], 2 - ax, -1)[8, 8]; self.assertLess(np.abs(r - sod(x, .15)).mean(), .004)

    def test_magnetic_shock_tube(self):  # Brio and Wu 1988: density plateaux at t = 0.1, their figures give 0.27 and 0.70 (PRIOR)
        f = Flow((16, 16, 512), ns=1, dx=1 / 512, gam=2., bc=(3,) * 6); l = np.arange(512) < 256; f.q[RHO] = np.where(l, 1, .125); f.q[P] = np.where(l, 1, .1); f.q[BX] = .75; f.q[BY] = np.where(l, 1, -1)
        while f.t < .1: f.step(.1 - f.t)
        r = f.q[RHO, 8, 8]; self.assertAlmostEqual(float(r[310]), .234, delta=.04); self.assertAlmostEqual(float(r[250]), .70, delta=.05); self.assertLess(np.abs(f.q[BX, 8, 8] - .75).max(), 1e-3)

    def test_conserves_and_leaves_quiet_gas_alone(self):
        g = np.random.default_rng(1); f = Flow((48, 48, 48), ns=2, quiet=1., pmin=1e-9); f.q[RHO] = g.lognormal(0, 1, (48, 48, 48)); a = f.q.copy(); f.q[P, 20:28, 20:28, 20:28] = 30; m0 = f.totals()
        for _ in range(12): f.step()
        m1 = f.totals(); self.assertLess(abs(m1[0] / m0[0] - 1), 2e-5); self.assertLess(abs(m1[1] / m0[1] - 1), 2e-5); self.assertLess(np.abs(f.q[:, :3] / np.maximum(a[:, :3], 1e-9) - 1)[RHO].max(), 4e-6)

    def test_divergence_stays_small(self):  # a field loop cut by a sheared flow
        n = 64; f = Flow((16, n, n), ns=1, bc=(0, 0, 0, 0, 0, 0)); y, x = np.mgrid[0:n, 0:n] - n / 2 + .5; r = np.hypot(x, y); b = .3 * np.clip((20 - r) / 4, 0, 1); f.q[BX] = -b * y / r; f.q[BY] = b * x / r; f.q[U] = .5 * np.tanh(y / 6); f.q[V] = .1 * np.sin(x / 8)
        for _ in range(60): f.step()
        d = [np.gradient(f.q[BX + k], axis=2 - k) for k in range(3)]; self.assertLess(np.abs(sum(d))[4:-4, 8:-8, 8:-8].mean(), .06 * np.abs(d[0]).mean() + .06 * np.abs(d[1]).mean() + 1e-3)

    def test_light_equals_heat_lost(self):
        f = Flow((16, 16, 16), ns=2, gam=5 / 3); f.q[P] = 10; f.src = Src(Tu=1e4, kc=1., Tfl=1e3, tmin=0.); f.local = True; f.light = np.zeros((3, 16, 16, 16), np.float32); e = f.totals()[1]; s = 0
        for _ in range(20): dt = f.step(.01); s += dt * f.light.sum(dtype=float)
        self.assertGreater(s, .05 * e); self.assertAlmostEqual(s / (e - f.totals()[1]), 1, delta=2e-3)


if __name__ == '__main__': unittest.main()
