"""Beaming, ageing, detail and merging lumps against closed forms."""
import os, sys, unittest
import numpy as np
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
import closed, detail, radio, scenes


def cell(**k):
    s = dict(rho=1., p=1., tr=1., yld=1., loss=1e-3, bx=0., by=0., bz=.5, u=0., v=0., w=0.); s.update(k); o = {a: np.full((1, 1, 1), b, np.float32) for a, b in s.items()}; o.update(dx=1., vref=10.); return o


class T(unittest.TestCase):
    def test_beaming_ratio(self):  # jet to counter-jet: ((1 + b cos)/(1 - b cos))^(2 + alpha)
        n = np.array([-.5, np.sqrt(.75), 0]); a = radio.light(cell(u=10.), n, beam=.8)[0, 0, 0, 1]; b = radio.light(cell(u=-10.), n, beam=.8)[0, 0, 0, 1]; self.assertAlmostEqual(float(a / b) / (1.4 / .6)**(2 + radio.ALPHA), 1, delta=1e-3)
        self.assertTrue(np.isfinite(radio.light(cell(u=30., v=30.), n, beam=.99)).all())

    def test_field_along_the_view_gives_no_light(self): self.assertLess(radio.light(cell(), (0, 0, 1))[0, 0, 0, 1] / radio.light(cell(), (0, 1, 0))[0, 0, 0, 1], 1e-4)

    def test_old_gas_is_redder(self): y, o = [radio.light(cell(loss=l), (0, 1, 0))[0, 0, 0] for l in (.01, 1.5)]; self.assertGreater(o[0] / o[2], 3 * y[0] / y[2]); self.assertLess(o[1], y[1])

    def test_merging_keeps_mass_and_momentum(self):
        p = closed.pulses(60., 4); g = np.random.default_rng(4); t = np.cumsum(2.2 * g.uniform(.5, 1.5, 80)); v = 3 * (1 + .19 * g.standard_normal(80)); m = g.lognormal(0, .6, 80); k = t < 60
        self.assertAlmostEqual(sum(a[2] for a in p) / m[k].sum(), 1, places=9); self.assertAlmostEqual(sum(a[1] * a[2] for a in p) / (m * v)[k].sum(), 1, places=9); x = [a[0] for a in p]; self.assertTrue(all(a >= b - 1e-9 for a, b in zip(x, x[1:]))); self.assertLess(len(p), k.sum())

    def test_detail_keeps_the_light(self):
        n = 24; L = np.ones((1, n, n, n), np.float32); z, y, x = np.mgrid[0:n, 0:n, 0:n].astype(np.float32) * .3; o = detail.sharpen(L, [x, y, z], .3, 2, size=1.6, amp=.6); self.assertAlmostEqual(float(o.mean()), 1, delta=.08); self.assertGreater(float(o.std()), .1)

    def test_line_shares_do_not_exceed_the_heat(self): self.assertLessEqual(max(scenes.lines(np.eye(3)).sum(0)), 1.)

    def test_same_seed_same_source(self): a, b = [scenes.YoungStar(n=48, seed=3) for _ in (0, 1)]; self.assertTrue((a.f.q == b.f.q).all() and (a.vt == b.vt).all())


if __name__ == '__main__': unittest.main()
