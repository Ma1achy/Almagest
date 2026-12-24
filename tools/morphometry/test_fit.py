import unittest

import numpy as np

from fit import fit, moments, report


def draw(rng, n, tilt=None):
    """Four parameters; the measures see the first three, through curves, mixing and noise."""
    T = rng.normal(0, 1, (12 * n, 4))
    T[:, 1] = 0.5 * T[:, 0] + np.sqrt(0.75) * T[:, 1]
    p = np.exp(T @ (np.zeros(4) if tilt is None else np.asarray(tilt)))
    T = T[rng.choice(len(T), n, replace=False, p=p / p.sum())]
    X = np.c_[T[:, 0] + 0.3 * T[:, 1], np.tanh(T[:, 1]), 0.5 * T[:, 2] ** 2 + T[:, 2], T[:, 0] * T[:, 1]]
    return T, X + rng.normal(0, 0.4, X.shape)


class Fit(unittest.TestCase):
    def test_recovers_a_known_population(self):
        rng = np.random.default_rng(3)
        T, X = draw(rng, 500)
        Tt, Y = draw(rng, 900, [0.6, 0, -0.6, 1.0])
        r = fit(T, X, Y, pairs=[(0, 1)], refits=25)
        rows = {d["parameter"]: d for d in report("abcd", T, r)}
        self.assertLess(r["after"], 0.25 * r["before"])
        self.assertGreater(r["effective"], 100)
        for i, k in enumerate("abc"):
            wide = rows[k]["centre_high"] - rows[k]["centre_low"]
            self.assertLess(rows[k]["centre_low"] - wide / 2, Tt[:, i].mean())
            self.assertGreater(rows[k]["centre_high"] + wide / 2, Tt[:, i].mean())
        self.assertEqual(rows["a"]["verdict"], "moves")
        # The measures never see d, and the true population has moved in it: the fit must not claim to know.
        self.assertEqual(rows["d"]["verdict"], "not constrained")

    def test_same_population_is_not_moved(self):
        false = 0
        for seed in range(10):
            rng = np.random.default_rng(100 + seed)
            T, X = draw(rng, 400)
            _, Y = draw(rng, 800)
            false += sum(d["verdict"] == "moves" for d in report("abcd", T, fit(T, X, Y, refits=20)))
        # 40 verdicts at 68 % on both centre and spread: a few slip through, never most.
        self.assertLess(false, 12)


if __name__ == "__main__":
    unittest.main()
