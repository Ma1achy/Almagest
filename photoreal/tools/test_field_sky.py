"""Run with python3 -m unittest discover -s tools -p test_field_sky.py."""

import unittest
import numpy as np
from field_sky import (
    blank_sky,
    correlated,
    spectrum,
    stretch,
    subtract_sky,
    synthesis_power,
)


class SurveySky(unittest.TestCase):
    def test_residual_preserves_source_flux_and_noise(self):
        image = np.random.default_rng(31).normal(size=(192, 192, 3)) * 1e-5
        image[96, 96, 2] += 0.1
        mask = blank_sky(image)
        self.assertFalse(mask[96, 96])
        before = image.copy()
        target = np.array([-2.5, -1.6, -1.1])
        subtract_sky(image, mask, target)
        np.testing.assert_allclose(image[mask].mean(0) * 1e6, target)
        np.testing.assert_allclose(
            np.diff(image, axis=1), np.diff(before, axis=1), atol=1e-16
        )
        self.assertTrue(np.array_equal(mask, blank_sky(image)))

    def test_stretch_clips_only_at_display(self):
        image = np.full((32, 32, 3), [-2e-5, 0, 1e-5])
        linear, rgb = stretch(image)
        np.testing.assert_allclose(linear, image)
        np.testing.assert_array_equal(rgb[0, 0], [0, 0, 16])

    def test_noise_transfer(self):
        shape = (384, 384)
        power = np.geomspace(8, 1, 8)
        draw = correlated(shape, synthesis_power(power), np.random.default_rng(42))
        self.assertAlmostEqual(draw.std(), 1)
        observed = spectrum(draw[:, :, None], np.ones(shape, bool))[0]
        np.testing.assert_allclose(
            observed / observed.mean(), power / power.mean(), rtol=0.2
        )
