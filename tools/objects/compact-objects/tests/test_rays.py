import unittest
import numpy as np
from . import path  # noqa
import rays as R, disc as D, hotflow as H


class Rays(unittest.TestCase):
    def test_schwarzschild_deflection(self):
        b = np.array([5.25, 6, 10, 100, 1e4]); r = R.Rays(R.camera_infinity(b, 0 * b, np.pi / 2, 0.), 0., 80).run(); ex = R.schwarzschild_deflection(b)
        got = np.arctan2(-r.direction[:, 1], -r.direction[:, 0]); np.testing.assert_allclose(np.angle(np.exp(1j * (np.abs(got) - np.abs(np.angle(np.exp(1j * ex)))))), 0, atol=3e-5)
        self.assertAlmostEqual(ex[2], .590396, 6)  # value also checked by compact.ts and black-holes.md
        self.assertAlmostEqual(ex[-1] / (4e-4 + 15 * np.pi / 4 * 1e-8), 1, 6)

    def test_kerr_equator(self):
        for a, b in ((.9, 7.), (.9, -9.), (.5, 20.), (.998, 3.)):
            d = R.Rays(R.camera_infinity([-b], [0.], np.pi / 2, a), a, 80).run().direction[0]; ex = R.kerr_equatorial_deflection(b, a)
            self.assertAlmostEqual(abs(np.angle(np.exp(1j * ex))), np.pi - abs(np.arctan2(d[1], d[0])), 4)

    def test_shadow_edge(self):
        """Traced edge against Bardeen's curve, including near-extreme spin."""
        for a, i in ((0., 1.), (.5, .4), (.9, 1.05), (.998, 1.48)):
            x, y = R.critical_curve(a, i); c = (x.max() + x.min()) / 2; j = np.linspace(0, len(x) - 1, 9).astype(int)[1:-1]
            t, e = np.arctan2(y[j], x[j] - c), np.hypot(x[j] - c, y[j]); lo, hi = e * .8, e * 1.2
            for _ in range(24):
                m = (lo + hi) / 2; k = R.Rays(R.camera_infinity(c + m * np.cos(t), m * np.sin(t), i, a), a, 30).run().captured; lo, hi = np.where(k, m, lo), np.where(k, hi, m)
            np.testing.assert_allclose((lo + hi) / 2, e, atol=2e-4)

    def test_shadow_size(self):
        x, y = R.critical_curve(0., 1.); np.testing.assert_allclose(np.hypot(x, y), np.sqrt(27))
        x, y = R.critical_curve(.9999, np.pi / 2); self.assertAlmostEqual(x.min(), -2, 1); self.assertAlmostEqual(x.max(), 7, 1)

    def test_special_radii(self):
        self.assertEqual(R.isco(0), 6); self.assertAlmostEqual(R.isco(1), 1, 6); self.assertAlmostEqual(R.isco(-1), 9, 6)
        self.assertAlmostEqual(R.photon_orbit(0), 3); self.assertAlmostEqual(R.photon_orbit(1), 1, 6); self.assertAlmostEqual(R.photon_orbit(-1), 4, 6)
        r = np.linspace(4, 8, 40001); self.assertAlmostEqual(r[D.energy(r, .5).argmin()], R.isco(.5), 3)  # the orbit of least energy

    def test_photon_ring_demagnification(self):
        """Successive images of the disc crowd toward the shadow edge by exp(-pi) per half turn."""
        b = R.B_CRIT * (1 + np.array([1e-3, 1e-3 * np.exp(-np.pi)])); a = R.schwarzschild_deflection(b); self.assertAlmostEqual((a[1] - a[0]) / np.pi, 1, 2)

    def test_first_integral(self):
        c = R.camera_infinity([-6., 7, 3], [4., 2, 8], 1.1, .9); r = R.Rays(c, .9, 40); keep = []

        def visit(i, s):
            u = s['u1']; f = (1 + r.al[i] * u * u)**2 - (u * u - 2 * u**3 + .81 * u**4) * r.k[i]; keep.append(np.abs(s['v1']**2 - f).max()); keep.append(np.abs((s['n1']**2).sum(1) - 1).max())
        r.run(visit); self.assertLess(max(keep), 2e-4)

    def test_near_camera_agrees_with_far(self):
        """A camera at 1e5 r_g sees the shadow at the angle of the far curve."""
        a, i, d = .9, 1.05, 1e5; x, y = R.critical_curve(a, i)
        for s in (.999, 1.001):
            X, Y = x[::4000] * s, y[::4000] * s; v = np.stack([-np.ones_like(X), -Y / d, X / d], -1); v /= np.linalg.norm(v, axis=1)[:, None]
            k = R.Rays(R.camera_local(v, d, i, a), a, 60).run().captured; self.assertEqual(k[1:-1].mean(), 1. if s < 1 else 0.)

    def test_near_shadow_angle(self):
        """Static camera close in: sin(angle) = b_c sqrt(1-2/r)/r, as in compact.ts."""
        for d in (4., 6., 12., 50.):
            t = np.arcsin(R.B_CRIT * np.sqrt(1 - 2 / d) / d)
            for s in (.999, 1.001):
                v = np.array([[-np.cos(t * s), 0, np.sin(t * s)]]); self.assertEqual(R.Rays(R.camera_local(v, d, 1.2, 0.), 0., 60).run().captured[0], s < 1)


class Disc(unittest.TestCase):
    def test_flux_against_integral(self):
        for a in (0., .5, .9, .998):
            for r in (7., 20.): self.assertAlmostEqual(D.shape(r, a) / D.shape_integral(r, a), 1, 6)
        self.assertAlmostEqual(float(D.shape(1e8, .5)) * 1e16 / 1.5, 1, 3)

    def test_energy_budget(self):
        """Light at infinity equals the binding energy at the inner edge."""
        for a, e in ((0., .0572), (.5, .0821), (.998, .321)):
            r = np.geomspace(R.isco(a), 1e8, 200000); f = D.shape(r, a) * D.energy(r, a); s = np.sum((f[1:] + f[:-1]) / 2 * np.diff(r)); self.assertAlmostEqual(s, D.efficiency(a), 4); self.assertAlmostEqual(s, e, 3)

    def test_peak_temperature(self):
        r = np.geomspace(6, 100, 20000); self.assertAlmostEqual(D.t_eff(r, 0., 1, 1).max() / 1.25e7, 1, 2)

    def test_edge_on_ring_contrast(self):
        """Direct beams from an edge-on ring at r = 6: g ratio 3, so 81:1 in total light."""
        l = 6 / np.sqrt(1 - 2 / 6); self.assertAlmostEqual(D.g_circular(6., l, 0.) / D.g_circular(6., -l, 0.), 3, 10)

    def test_static_limit_face_on(self): self.assertAlmostEqual(D.g_circular(10., 0., 0.), np.sqrt(1 - 3 / 10))


class Flow(unittest.TestCase):
    def test_code_comparison(self):
        """Gold et al. 2020 totals; the codes in that paper agree to 0.6% among themselves."""
        for k in range(5): self.assertLess(abs(H.gold_test(k, 96, 30, 3)[0] / H.GOLD_FLUX[k] - 1), .012)


if __name__ == '__main__': unittest.main()
