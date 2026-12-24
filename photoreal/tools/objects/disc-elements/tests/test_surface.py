"""Opacity, atmosphere, engine table. Needs out/*.npz (python3 grid.py <feed>) for the table tests."""
import os, unittest
import numpy as np
import path  # noqa: F401
import atmosphere as A, feeds as F, plasma as P


class Plasma(unittest.TestCase):
    def test_mass_fractions(self):
        for n in F.FEEDS: self.assertAlmostEqual(F.mass_fractions(n).sum(), 1, 12)

    def test_hydrogen_saha(self):
        """Pure hydrogen against the textbook quadratic x^2/(1-x) = S(T)/n (ground weight only at low T)."""
        x = np.zeros(12); x[0] = 1; t, rho = np.array([1e4]), np.array([1e-9]); n = rho[0] / 1.008 * 6.02214e23
        s = P.SAHA / 2 * t[0]**1.5 * np.exp(-13.598 * P.EV / (P.KB * t[0])) / n; y = (-s + np.sqrt(s * s + 4 * s)) / 2
        self.assertAlmostEqual(P.saha(x, t, rho=rho)['frac']['H'][0, 1] / y, 1, 2)

    def test_scattering_limit(self):
        """Hot thin gas: Rosseland opacity is 0.2 (1 + X)."""
        for n in ('solar', 'he_wd', 'co_wd'): x = F.mass_fractions(n); self.assertAlmostEqual(P.rosseland(x, 5e7, 1e-6)[0] / (.4006 * (x * F.Z / F.A).sum()), 1, 2)

    def test_kramers_free_free(self):
        """Hydrogen free-free Rosseland mean against 3.68e22 g (1-Z)(1+X) rho T^-3.5 (textbook), scattering removed by high density."""
        x = np.zeros(12); x[0] = 1; t, r = 3e6, 10.; e = np.geomspace(.03, 25, 700) * P.KB * t / P.EV; _, _, _, q = P.opacity(x, t, e, rho=np.array([r]), parts=True); w = P.dbdt(e, t); k = np.trapezoid(w, e) / np.trapezoid(w / q['ff'][0], e)
        self.assertLess(abs(k / (3.68e22 * 2 * r * t**-3.5) - 1), .25)

    def test_iron_bump(self):
        x = F.mass_fractions('solar'); k = P.rosseland(x, np.array([1.8e5, 8e5]), 1e-8); self.assertTrue(1.5 < k[0] / .345 < 3, k); self.assertLess(k[1], .6)
        self.assertGreater(P.rosseland(F.mass_fractions('nucleus'), 1.8e5, 1e-8)[0], 1.5 * k[0]); self.assertLess(P.rosseland(F.mass_fractions('poor'), 1.8e5, 1e-8)[0], .45)

    def test_table_against_direct(self):
        x = F.mass_fractions('solar'); tab = P.OpacityTable(x); r = np.random.default_rng(3); t, p = 10**r.uniform(3.8, 7, 40), 10**r.uniform(0, 6, 40); a = tab(t, p)[0]; b = np.array([P.opacity(x, u, tab.e, p=np.array([v]))[0][0] for u, v in zip(t, p)]); ok = b > 1e-12
        self.assertLess(np.median(abs(np.log(a[ok] / b[ok]))), .05)


class Atmosphere(unittest.TestCase):
    def test_grey_limb_darkening(self):
        """Grey, no scattering: I(mu)/F against the exact Hopf solution of the Milne problem."""
        s = A.solve(1e4, 1e4, F.SUN, grey=(1., 0.)); i = np.array([np.trapezoid(u, s.e * P.EV / P.HP) for u in s.up]) / (s.flux / np.pi)
        H = [1, 1.2474, 1.4503, 1.6425, 2.0128, 2.3740, 2.5527, 2.9078]; exact = np.sqrt(3) / 4 * np.interp(A.MU, [0, .1, .2, .3, .5, .7, .8, 1.], H)  # Chandrasekhar's H-function
        np.testing.assert_allclose(i, exact, rtol=.02)

    def test_blackbody_limit(self):
        """Isothermal thick slab returns B at every energy and angle whatever the opacity, when nothing scatters."""
        e = np.geomspace(.1, 20, 40); m = np.geomspace(1e-6, 1e3, 80); b = A.planck(e, np.full(80, 1e4)); up = A.feautrier(np.ones_like(b) * e**-3 + .1, b * 0, b, m)[4]; np.testing.assert_allclose(up, np.repeat(b[:1], 5, 0), rtol=1e-6)

    def test_scattering_dims_and_heats(self):
        """Isothermal scattering slab: flux falls as 4/sqrt(3) sqrt(eps)/(1+sqrt(eps)) x B/4 form (Rybicki & Lightman)."""
        e = np.array([1., 2.]); m = np.geomspace(1e-6, 1e6, 160); b = A.planck(e, np.full(160, 1e4))
        for eps in (1e-1, 1e-2, 1e-3): h = A.feautrier(np.full_like(b, eps), np.full_like(b, 1 - eps), b, m, iters=12)[1][0]; self.assertLess(abs(h[0] / (b[0, 0] * np.sqrt(eps) / (np.sqrt(3) * (1 + np.sqrt(eps)))) - 1), .08)

    def test_energy_balance_live(self):
        for t, n in ((8e3, 'solar'), (2e4, 'he_wd'), (6e4, 'co_wd'), (1e6, 'solar')): s = A.solve(t, A.gravity(4., t), F.mass_fractions(n)); self.assertLess(abs(s.flux / (P.SB * t**4) - 1), .03, (t, n))


HAVE = os.path.exists(os.path.join(os.path.dirname(os.path.abspath(A.__file__)), 'out', 'fallback.npz'))


@unittest.skipUnless(HAVE, 'reference grid not built')
class Grid(unittest.TestCase):
    def test_energy_of_every_cell(self):
        import grid
        for n in F.FEEDS: q = grid.energy(n); self.assertLess(abs(q - 1).max(), .03, (n, np.unravel_index(abs(q - 1).argmax(), q.shape)))

    def test_colour_correction(self):
        """X-ray disc: hardening between 1.4 and 2 at 1e7 K and near 10% Eddington (Davis & El-Abd range)."""
        import engine as En
        from grid import Surface, E
        s = Surface('solar'); t = 5e6; m = (E > 600) & (E < 8000); _, f, _ = En.fit_window(np.log(s.intensity(E[m], t, 4., .5)[0]), E[m], t); self.assertTrue(1.4 < np.exp(f) < 2., np.exp(f))

    def test_helium_against_hydrogen(self):
        """Helium discs show no Balmer jump; hydrogen discs near 1e4 K do."""
        from grid import Surface
        j = lambda n: (lambda i: i[1] / i[0])(Surface(n).intensity([3.30, 3.50], 1e4, 4., .5)[0]); self.assertLess(j('solar'), .75); self.assertGreater(j('he_wd'), .85)

    def test_shift_rule(self):
        """g^3 B(e/g, T) = B(e, gT), so shading with g f T is exact for any fitted skin."""
        import engine as En
        e = np.array([2., 3.]); g, t = .7, 2e4; np.testing.assert_allclose(3 * np.log(g) + En.lnb(e / g, t), En.lnb(e, g * t), rtol=1e-12)


if __name__ == '__main__': unittest.main()
