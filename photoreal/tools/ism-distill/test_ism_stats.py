"""Run with python -m unittest discover -s tools/ism-distill -p 'test_*.py' (numpy, scipy)."""

import unittest
import numpy as np
import fixtures as F
import ism_stats as S


class T0Ref(unittest.TestCase):
    """Exact fixtures: statistics to 1 % of their analytic values."""

    def test_log_sigma_and_power_slope(self):
        f = F.exact_power_field(256, 2.8)
        self.assertAlmostEqual(S.pdf_stats(np.exp(0.45 * f))['sigma_s'], 0.45, delta=0.0045)
        kb, E, _, _ = S.shell_spectrum(f)
        r = (kb >= 4) & (kb <= 64)
        self.assertAlmostEqual(S.fit_slope(kb[r], E[r]), -2.8, delta=0.028)
        self.assertAlmostEqual(S.power_stats(np.exp(0.45 * f))['slope_s'], -2.8, delta=0.028)

    def test_lognormal_with_power_law_tail(self):
        f = F.exact_power_field(256, 2.8)
        s = F.tail_quantiles(f.size, 0.8, 1.2, -2.0)
        p = S.pdf_stats(np.exp(F.remap(f, s)), tail_q=0.98)
        self.assertAlmostEqual(p['tail_alpha'], -2.0, delta=0.02)
        self.assertAlmostEqual(p['sigma_s'], s.std(), delta=0.01 * s.std())

    def test_b_from_density_variance(self):
        rho = F.lognormal_cube(64, 1.0)
        ms = 5.0
        self.assertAlmostEqual(rho.std() / ms, np.sqrt(np.expm1(1.0)) / ms, delta=0.01 * np.sqrt(np.expm1(1.0)) / ms)
        self.assertAlmostEqual(S.pdf_stats(rho)['sigma_s'], 1.0, delta=0.01)

    def test_delta_variance_slope_follows_spectrum(self):
        # Shell sums E(k) ∝ k^-beta mean P(k) ∝ k^-(beta + 1), and
        # Δ-variance ∝ L^(beta - 1) (Stutzki+1998). A scaling check, not 1 %.
        f = F.exact_power_field(128, 2.8)
        d = S.delta_variance(np.exp(0.3 * f), lags=[4, 5.66, 8, 11.3, 16])
        self.assertAlmostEqual(d['slope'], 1.8, delta=0.1)

    def test_gaussian_euler_characteristic(self):
        # Many features and a resolved gradient: within cosmic variance.
        f = F.exact_power_field(512, 1.5, seed=9)
        m = S.minkowski(np.exp(f), sigma=2)
        self.assertLess(m['v2_dev'], 0.3)
        self.assertLess(abs(m['v2_asym']), 0.15)


class T0Control(unittest.TestCase):
    """Phase randomisation keeps the spectrum and must fail S4 and S5 at > 5 sigma."""

    @classmethod
    def setUpClass(cls):
        def vec(a):
            m, w = S.minkowski(a), S.scattering(a)
            return (np.array(m['v0'] + m['v1'] + m['v2']),
                    np.array([x for r in w['s2'] for x in r if x is not None] + w['s1_aniso']))
        a = F.bubble_map()
        rng = np.random.default_rng(5)
        cls.real = vec(a)
        cls.sur = [vec(S.phase_randomise(a, rng)) for _ in range(30)]

    def z(self, i):
        A = np.array([s[i] for s in self.sur])
        return np.abs((self.real[i] - A.mean(0)) / A.std(0)).max()

    def test_minkowski_sees_phase(self):
        self.assertGreater(self.z(0), 5)

    def test_scattering_sees_phase(self):
        self.assertGreater(self.z(1), 5)

    def test_spectrum_does_not(self):
        a = F.bubble_map()
        b = S.phase_randomise(a, np.random.default_rng(1))
        self.assertAlmostEqual(S.power_stats(a)['slope_s'], S.power_stats(b)['slope_s'], delta=0.05)


class Others(unittest.TestCase):
    def test_orientation_of_stripes(self):
        y, x = np.mgrid[0:96, 0:96]
        a = np.exp(np.sin(2 * np.pi * y / 12) + 0.01 * np.sin(2 * np.pi * x / 48))
        o = S.orientation(a)
        self.assertGreater(o['xi'], 0.95)
        self.assertLess(S.orientation(a, ref_deg=90)['xi'], -0.95)

    def test_holes_find_cavities(self):
        h = S.holes(F.bubble_map())
        self.assertGreater(h['n'], 10)
        self.assertGreater(h['rim_contrast'], 0.5)

    def test_spacing_and_profiles(self):
        sp = S.spacing_stats([1, 3, 5, 7], period=8)
        self.assertEqual(sp['median'], 2)
        self.assertEqual(sp['cv'], 0)
        self.assertEqual(S.crossings([0, 1, 1, 0, 0, 1, 0]), [1.5, 5.0])
        z = np.linspace(-500, 500, 101)
        a = np.exp(-np.abs(z) / 100)[:, None] * np.ones((101, 8))
        self.assertAlmostEqual(S.vertical_profile(a, z)['h'], 100, delta=1)
        b = np.linspace(2, 30, 15)
        tau = (0.1 / np.sin(np.radians(b)))[:, None] * np.ones((15, 4))
        self.assertAlmostEqual(S.cosecant(tau, b)['tau_perp'], 0.1, delta=1e-6)

    def test_islands_contrast_and_correlation(self):
        a = F.bubble_map()
        self.assertGreater(S.islands(1 / a)['n'], 5)
        m = np.zeros(a.shape, bool)
        m[:64] = True
        self.assertGreater(S.contrast(a * (1 + m), m, ~m), 1)
        self.assertAlmostEqual(S.scale_correlation(a, a)['corr'][0], 1.0, places=9)


if __name__ == '__main__':
    unittest.main()
