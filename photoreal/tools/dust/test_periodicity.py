import unittest

import numpy as np
from scipy.ndimage import gaussian_filter

from periodicity import LIMITS, scores


class Periodicity(unittest.TestCase):
    def setUp(self):
        y, x = (np.indices((320, 320)) - 159.5) * 12.5
        self.r = np.hypot(x, y)
        self.phi = np.arctan2(y, x)
        self.noise = gaussian_filter(np.random.default_rng(628).normal(size=x.shape), 1.3)

    def test_broadband(self):
        self.assertTrue(np.all(scores(self.noise, 12.5) < LIMITS))

    def test_radial(self):
        rings = self.noise + .5 * np.sin(2 * np.pi * self.r / 160)
        self.assertGreater(scores(rings, 12.5)[0], LIMITS[0])

    def test_azimuthal(self):
        spokes = self.noise + .5 * np.sin(32 * self.phi)
        self.assertGreater(scores(spokes, 12.5)[1], LIMITS[1])

    def test_aperiodic_arcs(self):
        profile = np.random.default_rng(715).normal(size=240)
        arcs = np.interp(self.r / 20 + np.sin(self.phi * 4), np.arange(240), profile)
        self.assertGreater(scores(arcs + self.noise, 12.5)[2], LIMITS[2])
