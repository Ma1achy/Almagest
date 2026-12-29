import unittest
from pathlib import Path
from itertools import combinations

import numpy as np
from detector import observe, sample, shift, stack
from diagnostics import compare, ee
from replay import frozen, scores
from windows import BRICKS


class Protocol(unittest.TestCase):
    def test_stellar_profile(self):
        from stellar import photometry, profile

        # Tilted exponential with a known scale length and a two-arm signal.
        y, x = np.indices((321, 321)) - 160
        u, v = y / 40, -x / 24
        light = np.exp(-np.hypot(u, v))
        job = dict(size=321, params={"kpcPerUnit": 8}, kpc_px=.11,
                   pa=90, axis_ratio=.6, scale=.262)
        flat = profile(np.stack([light] * 3), job)
        self.assertAlmostEqual(flat[5] - flat[1], 5 * np.log10(np.e), delta=.03)
        arm = np.cos(2 * np.arctan2(v, u)) > 0
        bands = np.stack([light * (1 + a * arm) for a in (.4, 1, 2)])
        regions = {name: (mr, gr, rz) for name, mr, gr, rz in
                   photometry(bands, dict(job, preset="barred"))}
        self.assertLess(regions["bar"][0], regions["cross"][0])
        self.assertAlmostEqual(regions["bar"][1], -2.5 * np.log10(3 / 2), places=3)
        self.assertAlmostEqual(regions["bar"][2], -2.5 * np.log10(2 / 1.4), places=3)
        from azimuth import measure

        # A constant error in the z sky changes the absolute colour but
        # cancels in both independently constructed flux differences.
        clean = next(measure(bands, job))
        biased = next(measure(bands + np.array([.03, 0, 0])[:, None, None], job))
        self.assertGreater(biased[0], clean[0])
        np.testing.assert_allclose(biased[1:], clean[1:], atol=1e-10)
        result = profile(bands, job)
        np.testing.assert_allclose(result[7:10], [3, 2, 1.4], rtol=.06)
        self.assertLess(result[10], result[11])
        self.assertAlmostEqual(result[-1], 0, delta=.01)
        asymmetric = bands * (1 + .25 * np.cos(np.arctan2(v, u)))
        self.assertGreater(profile(asymmetric, job)[-1], .2)

    def test_replay(self):
        base = frozen("baseline")
        self.assertTrue(base["tip"].startswith("0718d2d"))
        for mode, correct, restricted in (("off", 213, 195), ("on", 214, 181)):
            row = scores(base["pairs"])[mode]
            self.assertEqual(row["samples"], 224)
            self.assertEqual(row["all"], correct)
            self.assertEqual(row["restricted"], restricted)
            self.assertEqual(len(base["ranking"][mode]), 7)

    def test_recorded_intervention(self):
        import json
        from freeze import HERE

        frozen_jobs = frozen("gallery")
        folds = {j["target"]: j["fold"] for j in frozen_jobs}
        rows = frozen("results/after")
        self.assertEqual(sum(p["part"] != "whole" for p in rows), 90)
        expected = json.loads((HERE / "results/scores.json").read_text())["after"]
        for mode, values in scores(rows, folds).items():
            for panel in ("all", "structure", "camera", "display", "restricted"):
                self.assertEqual(values[panel], expected[mode][panel])

    def test_footprints(self):
        jobs = frozen("gallery")
        self.assertEqual(len({j["target"] for j in jobs}), 112)
        self.assertEqual(sum(len(j["crops"]) for j in jobs), 45)
        hosts = {int(j["target"]) for j in jobs}
        windows = []
        for job in jobs:
            if job["survey"] == "ps1_gri":
                continue
            w = job["blank"]
            self.assertNotIn(w["gid"], hosts)
            self.assertIn(w["gid"], BRICKS[job["fold"]])
            windows.append(w)
        self.assertEqual(len(windows), 106)
        for a, b in combinations(windows, 2):
            if a["gid"] == b["gid"]:
                self.assertTrue(
                    any(
                        a[k] + a["n"] <= b[k] or b[k] + b["n"] <= a[k]
                        for k in ("x", "y")
                    )
                )


class Observation(unittest.TestCase):
    def test_constant_and_dither(self):
        a = np.ones((24, 24))
        xy = np.mgrid[5:19, 5:19][::-1] + 0.23
        np.testing.assert_allclose(sample(a, xy), 1)
        psf = np.zeros_like(a)
        psf[12, 12] = 1
        self.assertAlmostEqual(shift(psf, [0.33, -0.46]).sum(), 1)
        self.assertTrue(np.all(ee(psf) == 1))
        with self.assertRaises(ValueError):
            sample(a, xy - 5)

    def test_viewer_phase(self):
        from sky import background
        from fixtures import digest
        from unittest.mock import patch

        # No interpolation for the native tile. A shifted viewer pointing
        # must have a different covariance even at the same nominal pitch.
        rng = np.random.default_rng(142)
        tile = np.repeat(rng.normal(size=(1, 140, 140)), 3, axis=0)
        job = dict(
            size=128,
            scale=0.262,
            target="3",
            catalogue=dict(wcs="lane FITS"),
            blank=dict(gid=0, x=0, y=0, n=140, sha256=digest(tile)),
        )
        with patch("sky.np.load", return_value=tile):
            direct = background(Path("."), job)
            np.testing.assert_array_equal(direct, tile[:, 6:-6, 6:-6])
            job["catalogue"]["wcs"] = "FITS"
            viewer = background(Path("."), job)
            self.assertFalse(np.array_equal(viewer, direct))
            np.testing.assert_array_equal(viewer[0], viewer[2])
            np.testing.assert_array_equal(viewer, background(Path("."), job))

    def test_bad_pixel_and_weight(self):
        xy = np.mgrid[5:19, 5:19][::-1].astype(float)
        a = np.ones((24, 24))
        visits = dict(weight=np.stack([a, 3 * a]), xy=np.stack([xy, xy]))
        visits["weight"][1, 8, 8] = 0
        expected = np.full((14, 14), 2.5)
        expected[3, 3] = 1
        np.testing.assert_allclose(stack(visits, [a, 3 * a]), expected)
        visits["weight"][0, 8, 8] = 0
        with self.assertRaises(ValueError):
            stack(visits, [a, 3 * a])

    def test_no_double_sky(self):
        d = dict(
            adu=np.ones(3) * 1100,
            gain=np.ones(3) * 4,
            seconds=np.ones(3) * 90,
            xy=np.zeros((3, 2, 64, 64)),
        )
        a = np.zeros((128, 128))
        np.testing.assert_array_equal(observe(a, d, 270, 3, 35, 0.262), a)
        b = observe(a + 1, d, 270, 3, 35, 0.262)
        np.testing.assert_array_equal(observe(a + 1, d, 270, 3, 35, 0.262), b)
        self.assertLess(abs(b.mean() - 1), 0.001)
        self.assertLess(abs(b.var() * 13200 - 1), 0.05)
        self.assertEqual(compare(b, b)["power"], 0)
        self.assertGreater(compare(b, b * 2)["power"], 2.9)


if __name__ == "__main__":
    unittest.main()
