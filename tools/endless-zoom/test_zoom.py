"""python3 -m unittest test_zoom      needs NumPy, SciPy, OpenCV, mpmath, Pillow, and ONE_WORLD for the shared camera (develop.py)"""
import unittest
import numpy as np
import frames as C, zoom as F, optics as O, precision as P


class Precision(unittest.TestCase):
    def test_locked_holds_everywhere(self):
        r = np.random.default_rng(1)
        for D in P.TARGETS.values():
            for fov in P.FOVS: self.assertLess(max(P.trial(r, D, fov, r.uniform(-1, 1))['locked'] for _ in range(4)), .005)
    def test_camera_origin_is_lost(self): r = np.random.default_rng(2); self.assertGreater(max(P.trial(r, 10 * P.PC, 1e-6)['camera'] for _ in range(8)), 50)
    def test_axis_in_doubles_is_not_enough(self): r = np.random.default_rng(3); self.assertGreater(max(P.trial(r, 10 * P.PC, 1e-15)['target64'] for _ in range(8)), 10)
    def test_a_stretch_reaches_500_widths(self): r = np.random.default_rng(4); self.assertLess(max(P.trial(r, 10 * P.PC, 1e-9, 500.)['locked'] for _ in range(16)), .15)


class Light(unittest.TestCase):
    def test_resample_keeps_the_mean(self):
        a = np.random.default_rng(0).random((360, 640, 3)).astype('f4')
        for s in (.5, .9, 1.4, 2., 2.2): self.assertAlmostEqual(float(C.resample(a, s, 200, 120).mean()), float(a.mean()), delta=.012)
    def test_a_point_keeps_its_light(self):
        o = np.zeros((60, 80, 3)); C.deposit(o, np.array([40.3]), np.array([30.7]), np.array([[1., 2., 3.]]), .62); np.testing.assert_allclose(o.sum((0, 1)), [1, 2, 3], rtol=1e-9)
    def disc(self, n=512):
        """A limb-darkened disc of radius 1 in a page 8 high, as the star's own pages are."""
        y, x = (np.mgrid[0:n, 0:n] + .5) / n * 8 - 4; q = x * x + y * y; return np.repeat(((q < 1) * (.4 + .6 * np.sqrt(np.maximum(1 - q, 0))))[..., None], 3, -1).astype('f4')
    def test_point_becomes_disc_at_the_same_light(self):
        z = F.Nebula.__new__(F.Nebula); z.al = 5.6e-11; z.flux = np.array([1.05, 1., .93]); z.face = z.flux / (np.pi * z.al**2 * .80); d = self.disc(1024); z.vis = [(8., d)]; z.gold = [(8., d)]
        class Dark:
            def gas(s, f, W, H): return np.zeros((H, W, 4))
            def stars(s, f, W, H): return np.zeros((H, W, 3)), 0
        z.sky = Dark(); W, H = 320, 180
        for px in (4., 2., 1.01, .99, .5, .2): fov = px * z.al * H; img, _ = z.light(fov, W, H); np.testing.assert_allclose(img.sum((0, 1)) * (px * z.al)**2, z.flux, rtol=.006)
    def test_layers_join(self):
        d = self.disc(512); q = d[128:384, 128:384]; q = C.cv2.resize(q, (512, 512), interpolation=C.cv2.INTER_LINEAR); a = C.layers([(8., d), (4., q)], 5., 160, 160); b = C.layers([(8., d)], 5., 160, 160); self.assertLess(np.abs(a.mean() - b.mean()) / b.mean(), .003)


class Optics(unittest.TestCase):
    def test_owner_example(self): self.assertAlmostEqual(O.aperture(1e6, 10 * O.PC) / 1e3, 207, delta=1)
    def test_photons_do_not_depend_on_distance(self):
        n = [O.photons(5772, O.aperture(1e6, d), 1e6 / d) for d in (O.PC, 1e3 * O.PC, 1e6 * O.PC)]; np.testing.assert_allclose(n, n[0])
    def test_telescope_keeps_light(self):
        a = np.zeros((180, 320, 3)); a[90, 160] = 1; fov = 180 * 1e-8; b = C.through(a, fov); self.assertAlmostEqual(b.sum() / 3, 1, delta=.03); self.assertLess(b.max(), .5)
    def test_past_its_limit_it_shows_an_even_blur(self): a = np.random.default_rng(0).random((180, 320, 3)); b = C.through(a, 1e-12); self.assertLess(b.std() / b.mean(), .01)


class Pace(unittest.TestCase):
    def test_steady_in_log(self):
        for z in F.ZOOMS.values(): f = F.pace(z, 400); d = -np.diff(np.log(f)); self.assertTrue((d >= -1e-12).all()); self.assertLess(d.max() / np.median(d[d > 0]), 2.6); self.assertLess(np.abs(np.diff(d)).max() / d.max(), .25); self.assertAlmostEqual(f[-1] / z.end, 1, places=6)


if __name__ == '__main__': unittest.main()
