import unittest
import numpy as np
from . import path  # noqa
import neutron as N, pulsar as P
from units import *

R3 = 3 * 2 * rg(1.4) / 1e5  # km, radius of three Schwarzschild radii


class Neutron(unittest.TestCase):
    def test_visible_fraction(self):
        self.assertAlmostEqual(N.Star(1.4, R3).visible_fraction(), .743, 3)  # exact value printed as 0.742 in the literature
        self.assertAlmostEqual(N.Star(1e-6, 12).visible_fraction(), .5, 4)

    def test_beloborodov(self):
        """The cosine rule is within a degree wherever the surface faces us in flat space."""
        s = N.Star(1.4, R3); p = np.radians(np.arange(1, 91.)); self.assertLess(np.degrees(np.abs(s.beloborodov(p) - s.alpha_of(p))).max(), 1.)

    def test_uniform_star(self):
        """Flux of a uniform star is that of a blackbody of radius R(1+z) and temperature T/(1+z)."""
        s = N.Star(1.6, 11., 1e3); e = s.image(500, 1.6, 1., lambda a, b: 1e6 + 0 * a); px = 3.2 / 500 * s.R
        self.assertAlmostEqual(planck_nu(1e17, e['g'] * e['t']).sum() * px * px / (np.pi * s.bmax**2 * planck_nu(1e17, 1e6 * s.red)), 1, 2)

    def test_image_equals_surface_sum(self):
        """Two independent routes, with Doppler, aberration, light delay and moving-area effects, down to 2 ms."""
        for per in (1e3, .0333, .002):
            s = N.Star(1.4, 12, per); _, f = s.pulse(1.2, [(1., 0, .4, .2)], [.5], 256)
            for k in (0, 32, 64, 100):
                n = 1600 if k == 64 else 500; e = s.image(n, 1.4, 1.2, N.spots_map(0, [(1., 0, .4, .2 * KEV / KB)], .002), k / 128); px = 2.8 / n * s.R  # k = 64: a thin sliver at the limb
                self.assertAlmostEqual(planck_nu(.5 * KEV / H, e['g'] * e['t']).sum() * px * px / f[0, 2 * k], 1, delta=.012)

    def test_antipodal_limit(self):
        """Slow star, two small opposite caps: pulsed fraction stays below (R-2rs)/(R+2rs) + 1%."""
        s = N.Star(1.4, 2.6 * R3 / 3, 1e3); top = 0
        for i in (.4, 1., 1.5):
            for t in (.5, 1., 1.5):
                f = s.pulse(i, [(t, 0, .05, .2), (np.pi - t, np.pi, .05, .2)], [.3], 128)[1][0]; top = max(top, (f.max() - f.min()) / (f.max() + f.min()))
        self.assertLess(top, (2.6 - 2) / (2.6 + 2) + .01); self.assertGreater(top, .08)

    def test_polar_cap(self): self.assertAlmostEqual(np.degrees(N.polar_cap(1e6, 1.)), .83, 2)


class Pulsar(unittest.TestCase):
    def test_spin_law(self):
        p, pd = P.spin(970, .0186, 3.8e12); h = 1.; q = P.spin(970 + h, .0186, 3.8e12)[0]; self.assertAlmostEqual((q - p) / (h * YR) / pd, 1, 2)
        b = 3.2e19 * np.sqrt(.0334 * 4.2e-13); self.assertAlmostEqual(b / 3.8e12, 1, 1); self.assertAlmostEqual(P.edot(.0334, 4.2e-13) / 4.5e38, 1, 1)

    def test_exposure_exact(self):
        f = P.crab_optical(np.arange(256) / 256); e = P.Exposure(f); g = np.append(f, f[0])
        for T in (.05, .5, .7, 3.3, 40.2):
            x = (np.arange(400000) + .5) / 400000; y = np.interp((.23 + T * x) % 1, np.arange(257) / 256, g).mean(); self.assertAlmostEqual(float(e.box(.23, T)), y, 5)
            u = (np.arange(400000) + .5) / 400000 * 2 - 1; w = 1 - np.abs(u); y = (np.interp((.23 + T / 2 + T * u) % 1, np.arange(257) / 256, g) * w).sum() / w.sum(); self.assertAlmostEqual(float(e.triangle(.23, T)), y, 5)

    def test_light_is_conserved_over_frames(self):
        e = P.Exposure(P.crab_optical(np.arange(256) / 256)); f = 29.95; t = np.arange(60000) / 60; self.assertAlmostEqual(e.box(f * t, f / 60).mean() / e.mean, 1, 4)

    def test_no_flashing(self):
        """The Crab at 60 frames a second: raw exposure still flips by a third every frame; the shown value is steady."""
        e = P.Exposure(P.crab_optical(np.arange(256) / 256)); t = np.arange(600) / 60; raw = e.box(29.95 * t, 29.95 / 60); self.assertGreater(np.ptp(raw) / e.mean, .3)
        self.assertLess(np.ptp(P.display_flux(e, 29.95, t)) / e.mean, 1e-12); self.assertGreater(np.ptp(P.display_flux(e, 1., t)) / e.mean, 2)

    def test_bow_shock(self):
        self.assertAlmostEqual(float(P.wilkin(1e-3)), 1, 4); self.assertAlmostEqual(float(P.wilkin(np.pi / 2)), np.sqrt(3), 6)

    def test_flare_energy(self):
        t = np.linspace(.2, 400, 400001); self.assertAlmostEqual(np.sum(P.giant_flare(t)) * (t[1] - t[0]) / 1e44, 1, 1)


if __name__ == '__main__': unittest.main()
