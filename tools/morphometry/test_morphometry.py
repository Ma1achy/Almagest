import unittest
from pathlib import Path
from tempfile import TemporaryDirectory

import numpy as np
import pandas as pd

from compare import VETO, allowed, catalogue, energy, match, summary, valid_asymmetries
from reference import crossmatch
from survey import reference_items
from measure import JOINT, METRICS, central, fourier, process


class Measurements(unittest.TestCase):
    def test_elliptical_annuli(self):
        y, x = np.indices((256, 256)) - 128
        pa = 0.63
        q = 0.57
        u = x * np.cos(pa) + y * np.sin(pa)
        v = (y * np.cos(pa) - x * np.sin(pa)) / q
        phi = np.arctan2(v, u)
        r = np.hypot(u, v)
        mask = np.zeros_like(r, dtype=bool)
        mask[120:129, 166:175] = True

        def spiral(drift):
            light = np.exp(-r / 35) * (
                1
                + 0.12 * np.cos(phi)
                + 0.24 * np.cos(2 * phi - 5 * np.log(r.clip(1)) + drift * (r / 50) ** 2)
            )
            return fourier(light, mask, 128, 128, q, pa, 50, 0)

        modes = spiral(0)
        self.assertAlmostEqual(modes["A1_outer"], 0.12, places=2)
        self.assertAlmostEqual(modes["A2_outer"], 0.24, places=2)
        self.assertAlmostEqual(modes["A1_inner"], 0.12, places=2)
        self.assertAlmostEqual(modes["ph1_0.5"], 0, places=2)
        self.assertAlmostEqual(modes["Aerr_0.5"], 0)
        self.assertLess(modes["pitch_rms"], 0.025)
        self.assertGreater(spiral(1)["pitch_rms"], 0.12)
        self.assertEqual(fourier(r, mask, 128, 128, 0.29, pa, 50, 0), {})

    def test_central(self):
        y, x = np.indices((256, 256))
        image = np.exp(-((x - 128) ** 2 + (y - 128) ** 2) / 200) + 5 * np.exp(
            -((x - 50) ** 2 + (y - 45) ** 2) / 100
        )
        seg, label = central(image, 0.03)
        self.assertEqual(seg[128, 128], label)
        self.assertNotEqual(seg[45, 50], label)
        with self.assertRaises(ValueError):
            central(image * 0, 0.03)

    def test_cones(self):
        for ra, dec in VETO.values():
            self.assertFalse(allowed(ra + 0.1, dec))
        self.assertTrue(allowed(1.0, 0.0))
        with self.assertRaises(ValueError):
            allowed(np.nan, 0)

    def test_paired_measurement(self):
        y, x = np.indices((256, 256)) - 128
        galaxy = np.exp(-np.hypot(x, y / 0.7) / 8)
        observed = galaxy + np.random.default_rng(12).normal(0, 0.01, x.shape)
        with TemporaryDirectory() as tmp:
            root = Path(tmp)
            np.save(root / "clean.npy", galaxy)
            np.save(root / "obs.npy", observed)
            (root / "manifest.csv").write_text(
                "id,label,observed,clean,fwhm\n01,spiral,obs.npy,clean.npy,1.32\n"
            )
            obs, clean = process(next(catalogue(root, False)))
            self.assertEqual(obs["id"], "01")
            self.assertLess(obs["flag"], 2)
            self.assertAlmostEqual(obs["sky_sigma"], 0.01, places=3)
            self.assertLess(abs(clean["asymmetry"]), 0.02)
            self.assertLess(clean["A1_outer"], 0.01)
            self.assertGreater(obs["rpetro_circ"], 15)
            self.assertIn("sersic_n", obs)
            (root / "manifest.csv").write_text(
                "id,label,observed,fwhm,ra,dec\n01,spiral,bad.npy,1.32,24.17,15.78\n02,spiral,obs.npy,1.32,1,0\n"
            )
            self.assertEqual([r["id"] for r in catalogue(root, True)], ["02"])

    def test_reference(self):
        votes = pd.DataFrame(
            dict(
                object_id=["9"],
                ra=[359.99999],
                dec=[0.0],
                a14=[0.0],
                a21=[0.0],
                a24=[0.0],
                a02=[0.8],
                a04=[0.1],
                a05=[0.9],
                a01=[0.2],
                specz=[0.04],
                modelMag_r=[17.0],
            )
        )
        data = pd.DataFrame(
            dict(
                object_id=["1", "2"],
                ra=[0.00001, 24.17],
                dec=[0.0, 15.78],
                modelMag_r=[17.1, 16.0],
                psfWidth_r=[np.nan, 1.2],
            )
        )
        hit = crossmatch(data, votes)
        self.assertEqual(hit.group.tolist(), ["disc"])
        self.assertTrue(crossmatch(data.assign(ra=0.00001, dec=0.0), votes).empty)
        self.assertTrue(crossmatch(data, votes.assign(modelMag_r=15.0)).empty)
        with TemporaryDirectory() as tmp:
            items = list(reference_items(Path(tmp), data))
            self.assertEqual([x["id"] for x in items], ["1"])
            self.assertEqual(items[0]["fwhm"], 1.32)

    def test_penalty(self):
        d = pd.DataFrame(
            dict(
                shape_asymmetry=[100.0, 2.01],
                asymmetry=[-0.21, 0.3],
                rms_asymmetry2=[100.0, -0.1],
                rms_asymmetry=[10.0, np.nan],
            )
        )
        valid = valid_asymmetries(d)
        self.assertTrue(
            np.isnan(valid.shape_asymmetry[0]) and np.isnan(valid.rms_asymmetry[0])
        )
        self.assertEqual(valid.shape_asymmetry[1], 2.01)
        self.assertEqual(valid.asymmetry[0], -0.21)

    def test_match(self):
        d = pd.DataFrame({m: np.arange(10, dtype=float) + 1 for m in METRICS})
        d["fwhm"] = 1.32
        a, b = match(d, d.iloc[2:][::-1])
        self.assertEqual(len(a), 8)
        self.assertTrue(a.equals(b))
        self.assertAlmostEqual(energy(a, b)[0], 0)
        self.assertGreater(energy(a, b + 1)[0], 0)
        rows = list(summary({"real": a, "generated": b}, "spiral"))
        self.assertTrue(
            all(r["W1"] == 0 and r["KS"] == 0 and np.isfinite(r["AD"]) for r in rows)
        )
        self.assertEqual(
            len(match(a.assign(redshift=0.02), b.assign(redshift=0.08))[0]), 0
        )
        self.assertEqual(len(match(d, d.assign(sky_sigma=99))[0]), 0)
        self.assertTrue(np.isnan(energy(a, b.assign(**{JOINT[-1]: np.nan}))[0]))


if __name__ == "__main__":
    unittest.main()
