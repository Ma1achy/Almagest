"""Iron line, reflection, Kepler lines, stability, mixing."""
import unittest
import numpy as np
import path  # noqa: F401
import feeds as F, ironline as L, reflect as X, stability as S, visiblelines as V


class Iron(unittest.TestCase):
    @classmethod
    def setUpClass(cls): cls.s0 = L.polar_screen(np.radians(30), 0.); cls.s1 = L.polar_screen(np.radians(30), .998)

    def test_face_on_ring(self):
        """Seen from the pole every ring has one energy: sqrt(1-3/r) E0 without spin."""
        st = L.polar_screen(1e-3, 0., rmax=60.); h = st['hit'][0]; np.testing.assert_allclose(st['g'][0][h], np.sqrt(1 - 3 / st['R'][0][h]), atol=2e-3); self.assertAlmostEqual(6.4 * np.sqrt(.5), 4.525, 3)

    def test_against_diskline(self):
        """Far out bending is weak: extremes of g against the straight-ray formula of Fabian et al. (1989)."""
        st = self.s0; r, g = st['R'][0], st['g'][0]; ph = np.linspace(0, 2 * np.pi, 721)
        for r0 in (50., 100., 200.):
            m = st['hit'][0] & (abs(r / r0 - 1) < .02); f = L.flat_diskline_g(r0, ph, np.radians(30)); self.assertAlmostEqual(g[m].max() / f.max(), 1, 2); self.assertAlmostEqual(g[m].min() / f.min(), 1, 2)

    def test_profile_edges(self):
        """30 deg, r^-3: blue horn near 6.7 keV for both spins; red wing ends near 4 keV at spin 0 and runs below 3 keV at 0.998."""
        c = []
        for st in (self.s0, self.s1): e, f = L.profile(st); q = np.interp([.01, .99], np.cumsum(f) * (e[1] - e[0]), e); c.append(q); self.assertTrue(6.5 < e[np.argmax(L.smooth(f))] < 6.8)
        self.assertTrue(3.7 < c[0][0] < 4.3, c); self.assertLess(c[1][0], 2.6); self.assertTrue(6.6 < c[0][1] < 6.8)

    def test_photons_kept(self): e, f = L.profile(self.s0); self.assertAlmostEqual(f.sum() * (e[1] - e[0]), 1, 9)

    def test_emission_angle_far(self):
        """Direct light from far out leaves at the viewing angle. Rays aimed within 60 r_g of the hole are left out: a few of
        them swing round it and meet the far disc at a grazing angle, correctly."""
        st = self.s0; w = np.unique(st['w']); far = st['w'] > np.interp(60., np.exp(np.linspace(np.log(.8), np.log(425), w.size)), w); m = st['hit'][0] & (st['R'][0] > 200) & far
        self.assertGreater(m.sum(), 1000); np.testing.assert_allclose(st['mu'][m], np.cos(np.radians(30)), atol=.05)


class Reflection(unittest.TestCase):
    @classmethod
    def setUpClass(cls): cls.r = {n: X.reflect(F.mass_fractions(n), 1.9, 1_500_000) for n in ('solar', 'nucleus', 'he_wd', 'co_wd')}

    def test_cross_section(self):
        e = np.array([.3, .5, .8, 1, 2, 3, 5, 7, 7.2, 9]); x = X.mm_mix(); np.testing.assert_allclose(X.photo(e, x).sum(0) / F.per_gram(x)[0] / X.morrison(e), 1, atol=.12)

    def test_line_strength(self):
        """Solar cold slab: 150 to 190 eV published; carbon-oxygen: weaker by more than ten; helium: near nominal."""
        w = {n: X.equivalent_width(r) for n, r in self.r.items()}; self.assertTrue(130 < w['solar'] < 200, w); self.assertLess(w['co_wd'], w['solar'] / 10); self.assertGreater(w['he_wd'], .75 * w['solar'])

    def test_abundance_law(self): w = [X.equivalent_width(X.reflect(F.metals(s, 1.), 1.9, 600_000)) for s in (.3, 1, 3)]; self.assertTrue(w[0] < w[1]); self.assertLess(w[2] / w[1], 2.)

    def test_hump(self):
        """Reflected/incident peaks at 20 to 40 keV, is tiny at 1 keV and drops at the iron edge."""
        r = self.r['solar']; a = r['out'].sum((0, 1)) / np.maximum(r['inc'], 1e-300); a = L.smooth(a, 7); e = r['e']; b = e > 9; self.assertTrue(18 < e[b][np.argmax(a[b])] < 45, e[b][np.argmax(a[b])]); at = lambda q: np.interp(q, e, a); self.assertLess(at(1.), .05); self.assertGreater(at(30.), .3); self.assertLess(at(7.6), at(6.9))

    def test_kepler_double_peak(self):
        """Peaks at +- v_out sin i (Smak 1981); separation twice that."""
        v = np.linspace(-3000, 3000, 1201); vout, i = 700., np.radians(60)
        for thick in (False, True): f = L.smooth(L.kepler_profile(v, vout, i, thick=thick), 9); sep = v[600:][np.argmax(f[600:])] - v[:601][np.argmax(f[:601])]; self.assertLess(abs(sep / (2 * vout * np.sin(i)) - 1), .06); self.assertLess(f[600], .8)


class Balance(unittest.TestCase):
    def test_critical_temperatures(self):
        """Hot-state limit within 25% of the published fits; helium about 1.9 times hydrogen."""
        a, b = S.critical('solar')[1], S.critical('he_wd')[1]; self.assertLess(abs(a / S.PUBLISHED_HOT['solar'] - 1), .25); self.assertLess(abs(b / S.PUBLISHED_HOT['he_wd'] - 1), .25); self.assertLess(abs(b / a - 1.9), .25)

    def test_mixed(self):
        for t, rho, om in ((1e4, 1e-7, 1e-2), (1e7, 1e-3, 1e3), (1e5, 1e-9, 1e-5)): self.assertLess(F.settling_over_mixing(t, rho, om, .1), 1e-4)

    def test_line_strengths(self):
        """Hydrogen lines in a 1e4 K, log g 4 surface are like an A star's: H beta 8 to 20 A. None without hydrogen."""
        import atmosphere as A
        s = A.solve(1e4, 1e4, F.mass_fractions('solar')); self.assertTrue(8 < V.width('H beta', s)[0] < 20); self.assertEqual(V.width('H beta', A.solve(1e4, 1e4, F.mass_fractions('he_wd')))[0], 0)


if __name__ == '__main__': unittest.main()
