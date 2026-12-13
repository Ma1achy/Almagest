import unittest

import numpy as np

from morphology import break_fit, condition, measure, votes


class Morphology(unittest.TestCase):
    def test_break_sign_and_location(self):
        r = np.linspace(0.05, 3.8, 76)
        for change in (0, 0.8, -0.5):
            f = np.exp(-r - change * np.maximum(0, r - 2.45))
            slope, radius = break_fit(r, f)
            self.assertAlmostEqual(slope, change)
            if change:
                self.assertAlmostEqual(radius, 2.45)
            else:
                self.assertIsNone(radius)

    def test_winding_and_count(self):
        y, x = np.indices((240, 240)) - 119.5
        plane = (x + 1j * y / 0.7) / 26
        job = dict(
            pa=0, axis_ratio=0.7, size=240, params={"kpcPerUnit": 26 / 0.55}, kpc_px=1
        )
        for m, p in [(1, -23), (2, 17), (3, 12), (4, -28), (5, 15)]:
            r = abs(plane)
            a = np.exp(-r) * (
                1
                + 0.36
                * np.cos(m * (np.angle(plane) - np.log(r) / np.tan(np.radians(p))))
            )
            obs = measure(a, job)
            self.assertEqual(obs["arms"], m)
            self.assertLessEqual(abs(obs["pitch"] - p), 1)

    def test_same_psf_preserves_identical_profiles(self):
        from morphology_report import matched_profiles
        from match import BANDS, PRIOR

        j = dict(
            pa=0,
            size=128,
            axis_ratio=1,
            params={"kpcPerUnit": 20},
            kpc_px=1,
            scale=0.262,
        )
        r = np.hypot(*(np.indices((128, 128)) - 63.5))
        image = np.stack([np.exp(-r / 11)] * 3)
        result = matched_profiles([image] * 3, j, PRIOR[1] * (BANDS[1] / 0.55) ** 0.2)
        self.assertEqual(result["psf_stars"], 0)
        for prop in ("mu_core", "mu_h3", "contrast", "detail", "edge"):
            self.assertAlmostEqual(result["ref_" + prop], result["after_" + prop])

    def test_sparse_questions(self):
        j = dict(gz={"t03_bar_a06_bar_count": 4, "t03_bar_a06_bar_fraction": 1})
        self.assertIsNone(votes(j, "t03"))
        self.assertIsNone(votes(j, "t11"))

    def test_s0_and_uncertain(self):
        obs = dict(bar=0.04, angle=0, bt=0.28, rd=1, strength=0.1, arms=2, pitch=-13)
        j = dict(
            morphology="S0", params={"kpcPerUnit": 5, "intrinsicLum1e6LsunR": 25000}
        )
        self.assertEqual(condition(j, obs)["params"]["arms"], 0)
        j.update(
            morphology="SBb",
            gz={
                "t11_n_count": 20,
                **{f"t11_n_a{i}_fraction": float(i == 5) for i in range(6)},
            },
        )
        p = condition(j, obs)["params"]
        self.assertEqual(p["bar"], 0)
        self.assertEqual(p["arms"], 2)
        self.assertEqual(p["pitchDeg"], 13 * 1.27)
        p = condition(j, dict(obs, strength=0.03))["params"]
        self.assertGreaterEqual(p["arms"], 3)
        self.assertGreater(p["flocc"], 0.6)

    def test_photometric_extent_and_bar(self):
        y, x = np.indices((240, 240)) - 119.5
        z = (x + 1j * y) / 26
        r = abs(z)
        f = (r < 4) * np.exp(-r) * (1 + 0.6 * np.cos(2 * np.angle(z)) * (r < 1.35))
        j = dict(
            pa=0, axis_ratio=1, size=240, params={"kpcPerUnit": 26 / 0.55}, kpc_px=1
        )
        obs = measure(f, j)
        self.assertGreater(obs["ellipticity"], 0.15)
        self.assertGreater(obs["bar_contrast"], 2)
        self.assertAlmostEqual(obs["rd"], 1, delta=0.1)
        self.assertGreater(obs["bar"], 0.12)
        self.assertAlmostEqual(obs["extent"], 0.55 * 1.35, delta=0.12)
        self.assertAlmostEqual(obs["coherent_h"], 1.35, delta=0.12)
        self.assertLess(measure(np.exp(-r), j)["bar"], 1e-4)

    def test_northern_mask_is_specific_to_the_panel(self):
        from stellar import NORTH_Z_BIAS, INDICES
        from replay import frozen

        jobs = frozen("gallery")
        self.assertEqual(
            NORTH_Z_BIAS, {i for i in INDICES if jobs[i]["catalogue"]["dec"] > 32.375}
        )


class LocalStructure(unittest.TestCase):
    def test_detects_companion_but_excludes_distant_star(self):
        from structure_tells import cores

        j = dict(size=181, params={"kpcPerUnit": 20 / 0.55}, kpc_px=1)
        y, x = np.indices((181, 181)) - 90

        def spot(dx):
            return np.exp(-((x - dx) ** 2 + y**2) / 12)

        a = spot(0) + spot(65)
        self.assertEqual(cores(a, j)["separation"], 0)
        self.assertAlmostEqual(cores(a + 0.5 * spot(30), j)["separation"], 1.5)

    def test_opposite_bar_ends_and_single_vertical_peak(self):
        from structure_tells import profiles
        from edge_profiles import vertical

        j = dict(
            size=241, params={"kpcPerUnit": 24 / 0.55}, kpc_px=1, pa=0, axis_ratio=1
        )
        y, x = np.indices((241, 241)) - 120
        disc = np.exp(-np.hypot(x, y) / 24)
        bar = np.exp(-((x / 36) ** 4) - (y / 6) ** 2)
        scores = profiles(disc + bar, j)
        self.assertEqual(scores["bend_deg"], 0)
        self.assertAlmostEqual(scores["end_ratio"], 1)
        for _, _, width, peaks in vertical(np.exp(-0.5 * (y / 4) ** 2), j):
            self.assertEqual(peaks, 1)
            self.assertAlmostEqual(width, 4 / 24, delta=0.02)
