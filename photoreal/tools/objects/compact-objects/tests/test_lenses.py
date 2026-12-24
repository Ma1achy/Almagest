import unittest
import numpy as np
from . import path  # noqa
import lenses as L, rays as R, measure_lenses as M


class Lenses(unittest.TestCase):
    def test_tail(self):
        """Tail and miss formulas against quadrature."""
        for r in (100., 1000.):
            for b in (8., r / 4, r / 2): self.assertAlmostEqual(L.exact_tail(b, r) / L.tail_bend(b, r), 1, delta=.12)
            self.assertLess(abs(R.schwarzschild_deflection(r)[0] - L.miss_bend(r)), 60 / r**3)

    def test_index_rule_single_hole(self):
        """The Schwarzschild index in isotropic coordinates gives the exact bend."""
        b = np.array([6., 10, 40]); x = np.stack([np.full(3, -1e6), b, 0 * b], -1); _, v, _ = L.index_rule(x, np.tile([1., 0, 0], (3, 1)), [(np.zeros(3), 1.)], 1e6, .02, False)
        np.testing.assert_allclose(-np.arctan2(v[:, 1], v[:, 0]), R.schwarzschild_deflection(b), rtol=3e-5)

    def test_two_holes(self):
        """Error of both rules against the exact two-hole solution falls with separation."""
        q = M.deflector(); a, b = M.compare(60., q, 150), M.compare(2000., q, 150)
        self.assertLess(b[2][0], 4e-4); self.assertLess(b[3][0], 3e-4); self.assertLess(b[2][0], a[2][0] / 5); self.assertLess(b[3][0], a[3][0] / 5)

    def test_point_lens_limit(self):
        """Far camera, small angles: two images with the textbook total gain and ring radius sqrt(4m/D)."""
        d = 1e6; s = L.StarTable(d); e = np.sqrt(4 / d); u = np.array([.2, 1., 3.]); im = s.images(u * e, 1); mu = im[0][1] + im[1][1]
        np.testing.assert_allclose(mu, (u * u + 2) / (u * np.sqrt(u * u + 4)), rtol=.01)

    def test_star_table_matches_rays(self):
        d = 30.; s = L.StarTable(d); th = np.array([.35, .5, .9]); v = np.stack([-np.cos(th), 0 * th, np.sin(th)], -1); r = R.Rays(R.camera_local(v, d, np.pi / 2, 0.), 0., 80).run()
        got = np.arctan2(r.direction[:, 1], -r.direction[:, 0]); np.testing.assert_allclose(np.abs(got), np.abs(np.interp(th, s.theta, s.off)), atol=2e-4)


if __name__ == '__main__': unittest.main()
