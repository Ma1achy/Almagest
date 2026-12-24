import unittest
import numpy as np
from . import path  # noqa
import pbh as B, binary as X, transients as T, agn as A, population as Q
from units import *


class Hawking(unittest.TestCase):  # hypothetical objects
    def test_page_powers(self):
        self.assertAlmostEqual(B.alpha(1) / 3.37e-5, 1, 2); self.assertAlmostEqual(B.alpha(2) / 3.84e-6, 1, 2)

    def test_temperature(self): self.assertAlmostEqual(B.T_HAWK(1e13) * KB / KEV / 1e6 / 1.06 * 1, 1e0, 2)

    def test_lifetime_constant(self):
        """t = 6.24e-27 s (M/g)^3 / f with f = 1 for massive holes."""
        self.assertAlmostEqual(1 / (3 * B.total_alpha() * B.POWER / C**2) / 6.24e-27, 1, 1)
        self.assertTrue(4.5e14 < np.interp(13.8e9, B.lifetime_yr(m := np.linspace(4e14, 6.5e14, 12)), m) < 5.8e14)

    def test_transmission_limits(self):
        g = B.transmission(np.array([.0025, .005, 1.2]), 1, 1); w = np.array([.0025, .005]); c = g[:2] / w**4; self.assertAlmostEqual((2 * c[0] - c[1]) / (64 / 9), 1, delta=.01); self.assertAlmostEqual(g[2], 1, 2)


class Binaries(unittest.TestCase):
    def test_roche(self):
        self.assertAlmostEqual(X.l1(1.), .5, 9); self.assertAlmostEqual(X.roche_lobe(1.), .379, 3)

    def test_lobe_formula_against_volume(self):
        """Eggleton's radius is 1% from the volume of the real equipotential."""
        q = .5; g = np.random.default_rng(0); n = 400000; h = .4; p = g.uniform(-h, h, (n, 3)) + [1, 0, 0]; p = p[p[:, 0] > X.l1(q)]
        r = np.linalg.norm(p - [1, 0, 0], axis=1); v = ((X.potential(p[:, 0], p[:, 1], p[:, 2], q) < X.potential(X.l1(q), 0, 0, q)) & (r < h)).sum() / n * (2 * h)**3
        self.assertAlmostEqual((3 * v / 4 / np.pi)**(1 / 3) / X.roche_lobe(q), 1, delta=.015)

    def test_stream_conserves_jacobi(self):
        for q in (.1, .5): p = X.stream(q, .1); self.assertLess(np.ptp(X.jacobi(p, q)), 1e-7)

    def test_sun_like_period(self): self.assertAlmostEqual(X.separation(1, 1e-9, 365.25 * 24) / AU, 1, 3)

    def test_state_hysteresis(self): self.assertFalse(X.state(.05, False)); self.assertTrue(X.state(.05, True)); self.assertFalse(X.state(.01, True))


class Transients(unittest.TestCase):
    def test_kilonova(self):
        """GW170817 numbers: ~1e42 erg/s in the first day, slope -0.95 +- 0.06 over 1-6 d (we allow 0.15), 6400 K falling to 2100-2900 K."""
        l, t, _ = T.kilonova(np.array([.6, 1, 5, 6.])); self.assertTrue(.7e42 < l[0] < 1.6e42); self.assertAlmostEqual(np.log(l[3] / l[1]) / np.log(6), -.95, delta=.15); self.assertTrue(5000 < t[1] < 7500); self.assertTrue(2000 < t[2] < 3000)

    def test_tde_mass(self):
        """Half the star comes back, and late decline is t^-5/3."""
        t = np.arange(0, 2e5, .5); m = T.tde(t)[0]; self.assertAlmostEqual((m.sum() * .5 + 1.5 * m[-1] * t[-1]) / 365.25, .5, 1); self.assertAlmostEqual(np.log(m[200000] / m[100000]) / np.log(2), -5 / 3, 2)

    def test_nova(self):
        for t2 in (5., 30.): self.assertAlmostEqual(float(T.nova_mv(t2, t2) - T.nova_mv(0., t2)), 2, 6)

    def test_band(self):
        e = np.geomspace(1, 1e4, 4000); self.assertAlmostEqual(e[(e * e * T.band(e)).argmax()] / 300, 1, 2); self.assertAlmostEqual(np.log(T.band(4e4) / T.band(2e4)) / np.log(2), -2.3, 6)

    def test_afterglow_slopes(self):
        s = lambda a, b, j: np.log(T.afterglow(4.7e14, b, theta_j=j) / T.afterglow(4.7e14, a, theta_j=j)) / np.log(b / a)
        self.assertAlmostEqual(s(.2, .3, 9.), -.975, delta=.01); self.assertAlmostEqual(s(.01, .012, 9.), .5, delta=.01)
        self.assertAlmostEqual(s(20., 40., .1) - s(20., 40., 9.), -.75 - .15, delta=.02)  # the jet break adds this

    def test_prompt_same_any_order(self): t = np.linspace(0, 40, 50); np.testing.assert_allclose(T.prompt(t, 7)[::-1], T.prompt(t[::-1], 7))


class Nuclei(unittest.TestCase):
    def test_budget(self):
        nu = np.geomspace(1e11, 1e21, 3000); p = A.sed(nu, 1e8, .1)[1]; s = sum((p[k][1:] * np.diff(np.log(nu))).sum() for k in ('disc', 'warm', 'corona')); self.assertAlmostEqual(s / (.1 * EDD * 1e8), 1, 2)

    def test_flicker(self):
        """Damped random walk without history: variance and one-tau correlation over 3000 seeds."""
        x = np.array([A.flicker(np.array([0., 1.]), 1., 1., s) for s in range(3000)]); self.assertAlmostEqual(x.var(), 1, delta=.06); self.assertAlmostEqual((x[:, 0] * x[:, 1]).mean(), np.exp(-1), delta=.07)

    def test_radii(self): self.assertAlmostEqual(A.dust_radius(1e45) / PC, .4); self.assertAlmostEqual(A.broad_line_radius(1e44) / (C * DAY), 33.65, 1)


class Counts(unittest.TestCase):
    def test_mass_formed(self): t = (np.arange(200000) + .5) / 200000 * Q.AGE; self.assertAlmostEqual(Q.sfh(t).mean() * Q.AGE / 1e11, 1, 3); self.assertAlmostEqual(float(Q.sfh(0.)), Q.SFR0)

    def test_collapse_rate(self): self.assertAlmostEqual(sum(Q.remnants_per_mass()[1:]), .0109, 3)

    def test_events_without_history(self):
        a = Q.events(5, .02, 0, 1e6); b = Q.events(5, .02, 4.2e5, 4.3e5); np.testing.assert_array_equal(a[(a >= 4.2e5) & (a < 4.3e5)], b); self.assertAlmostEqual(len(a) / 2e4, 1, 1)


if __name__ == '__main__': unittest.main()
