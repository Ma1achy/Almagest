"""python3 -m unittest discover -s tests   (about 20 s). Targets are tagged in docs/objects/elements.md."""
import os, sys, unittest
sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
import numpy as np
from table import *
from yields import *
import atoms as at, galaxy, planetary, basis
from plasma import *
from remnant import Remnant, blast, reverse, TST
from extras import gamma

class Atoms(unittest.TestCase):
    def test_o3_thermometer(s):
        d = {round(l, 3): q[0] / l for l, q in at.levels(("O", 2), 1e4, 1.)}
        s.assertAlmostEqual((d[.501] + d[.496]) / d[.436] / (7.90 * np.exp(3.29)), 1, delta=.05); s.assertAlmostEqual(d[.501] / d[.496], 2.98, delta=.1)
    def test_density_limits(s):
        # Low density: ratio of collision strengths. High density: statistical weights times decay rates.
        r = lambda ne: (lambda L: L[0][1][0] / L[1][1][0])([q for q in at.levels(("S", 1), 1e4, ne) if .66 < q[0] < .68]); lo, hi = r(1.), r(1e7); lo, hi = max(lo, 1 / lo), max(hi, 1 / hi)
        s.assertAlmostEqual(lo, 1.45, delta=.1); s.assertAlmostEqual(hi, 1 / .44, delta=.25)
    def test_cooling_curve(s):
        # Solar gas in collisional balance (Sutherland & Dopita 1993, Gnat & Ferland 2012: within a factor 1.7).
        R = Rates((1.,)); a = ab_vec(SOLAR)
        for T, ref in ((1e5, -21.2), (10 ** 5.5, -21.35), (1e6, -22.0), (1e7, -22.65), (1e8, -22.55)):
            x = np.concatenate([at.equilibrium(e, T)[:, 0] for e in NET]); i, f, k, h = R.at(T, 1.); L = (x * a * R.pickn(R.cool, i, f, k, h)).sum() + freefree(T, (x * a * CHARGE ** 2).sum()); s.assertLess(abs(np.log10(L) - ref), .25, T)
class Balance(unittest.TestCase):
    def test_hii40(s):
        R = Rates((30., 100., 300.)); N = nebula(R, dict(H=1, He=.1, C=2.2e-4, N=4e-5, O=3.3e-4, Ne=5e-5, S=9e-6), blackbody(4e4, 4.26e49), 100, 3e18, 3e19); L = emit(R, N["a"], N["zones"]); hb = pick(L, .4861, "H")
        s.assertAlmostEqual(hb / 2.05e37, 1, delta=.08)
        for um, e, ref, tol in ((.5876, "He", .116, .15), ((.6549, .6585), "N", .72, .2), ((.3727, .37295), "O", 2.1, .25), (57.3, "N", .3, .2), ((51.8, 88.3), "O", 2.3, .25), ((.4959, .5007), "O", 2.2, .45), (12.81, "Ne", .2, .3)): s.assertAlmostEqual(pick(L, um, e) / hb / ref, 1, delta=tol, msg=str(um))
        z = N["zones"][5:-3]; s.assertLess(max(abs(q["heat"] / q["cool"] - 1) for q in z), .03)                             # heating equals cooling
        rec = sum(alphaB(q["T"]) * q["ne"] * q["x"][POS["H", 1]] * q["n"] * q["vol"] for q in N["zones"]); s.assertAlmostEqual(rec / 4.26e49, 1, delta=.08)   # photons in = recombinations
    def test_chain_conserves(s):
        x = step_chain(np.array([.2, .5, .3]), np.array([3., 1.]), np.array([.1, 9.]), 5.); s.assertAlmostEqual(x.sum(), 1, places=12); s.assertTrue((x > 0).all())
    def test_shock(s):
        R = Rates((1., 30., 300., 3e3)); ab = {e: v for e, v in SOLAR.items() if e in NET}; q = shock(R, ab, 150., 1.); L = q["light"]; hb = pick(L, .4861, "H")
        s.assertAlmostEqual(hb / (7.44e-6 * 1.5 ** 2.41), 1, delta=.3); s.assertGreater(pick(L, (.6716, .6731), "S") / pick(L, .6563, "H"), .4)
        a = q["flow"]["zones"]; e0 = 2.5 * KB * a[0]["T"] * (sum(ab.values()) + a[0]["ne"] / a[0]["n"]); e1 = 2.5 * KB * a[-1]["T"] * (sum(ab.values()) + a[-1]["ne"] / a[-1]["n"]); s.assertAlmostEqual((e0 - e1) / q["flow"]["lost"], 1, delta=.03)
class Galaxy(unittest.TestCase):
    @classmethod
    def setUpClass(c): c.d = galaxy.Disc()
    def test_every_element_is_booked(s):
        b = s.d.books; bad = np.abs(b["made"] + b["inflow"] - b["gas"] - b["stars"] - b["outflow"]) / np.maximum(b["gas"] + b["stars"] + b["outflow"], 1e-30); s.assertLess(bad.max(), 1e-9)
    def test_milky_way(s):
        d = s.d; r = np.argmin(abs(galaxy.R - 8.2)); fe, o = d.feh()[r], d.feh("O")[r]
        s.assertAlmostEqual(np.interp(-1., fe, o - fe), .26, delta=.08); s.assertLess(abs(np.interp(0., fe, o - fe)), .04)
        g = np.polyfit(galaxy.R[8:24], d.feh("O")[8:24, -1], 1)[0]; s.assertAlmostEqual(g, -.037, delta=.006)
        no = np.log10(d.x[:, :, IDX["N"]] / 14 / (d.x[:, :, IDX["O"]] / 16)); s.assertGreater(no[8, -1], no[24, -1]); s.assertAlmostEqual(no[r, 20], -1.45, delta=.2)
    def test_scale(s): s.assertAlmostEqual(12 + np.log10(s.d.gas(8.2)[IDX["O"]] / 16 / s.d.gas(8.2)[0]), 8.69, delta=.04)
    def test_four_numbers(s): e = basis.abundance_error(s.d)[4]; s.assertLess(max(v[1] for v in e.values()), .08)
class Nebulae(unittest.TestCase):
    def test_population(s):
        p = planetary.population(3000); s.assertAlmostEqual(p["He"].mean(), .112, delta=.012); s.assertTrue(.10 < (p["NO"] > .8).mean() < .28); s.assertTrue(.2 < (p["CO"] > 1).mean() < .5)
    def test_mass_trend(s): s.assertGreater(dying(6)["N"] / dying(6)["O"], 1); s.assertGreater(dying(3)["C"], dying(3)["O"]); s.assertLess(dying(1)["C"], dying(1)["O"]); s.assertGreater(dying(2, -.7)["C"] / dying(2, -.7)["O"], dying(2)["C"] / dying(2)["O"])
class Debris(unittest.TestCase):
    def test_mixing_keeps_mass(s):
        for q in (Remnant("cc", 15), Remnant("cc", 25), Remnant("ia"), Remnant("ia", star="light")):
            m = (np.arange(40000) + .5) / 40000; got = q.composition(m).mean(0) * q.M; big = got > 1e-6; s.assertLess(np.abs(got[big] / q.layers.sum(0)[big] - 1).max(), .02)
    def test_fractions_sum_to_one(s):
        for k in ('II', 'IIb', 'Ib', 'Ic'): s.assertLess(np.abs(Remnant('cc', 20, star=k).composition(np.linspace(0, 1, 999)).sum(1) - 1).max(), 1e-6, k)
    def test_order(s): q = Remnant("cc", 20); m = np.linspace(0, 1, 4000); X = q.composition(m); at_ = [m[X[:, IDX[e]].argmax()] for e in ("H", "He", "Ne", "S", "Fe")]; s.assertEqual(at_, sorted(at_))
    def test_shock_radii(s):
        s.assertLess(abs(float(reverse(TST * 1.0001) / reverse(TST * .9999)) - 1), .002); t = np.linspace(.05, 2, 60); s.assertTrue((reverse(t) < blast(t)).all()); s.assertAlmostEqual(float(blast(20.)) / (1.15 * (20 ** .4) * 1.0), 1, delta=.02)
    def test_cas_a(s):
        q = Remnant("cc", 18, 2.3, 2.1, 340, "IIb"); s.assertAlmostEqual(q.Rb / 2.5, 1, delta=.15); s.assertAlmostEqual(q.Rr / q.Rb, .67, delta=.1); s.assertAlmostEqual(q.element_mass()["Fe"], .13, delta=.05)
    def test_tycho(s): q = Remnant("ia", 0, 1.2, .25, 430); s.assertAlmostEqual(q.Rr / q.Rb, .71, delta=.05)
    def test_decay(s):
        g, _ = gamma("cc", 340 * YR, 3.6, 2.); s.assertGreater(g["Ti44"] / sum(g.values()), .99); r = RADIO["cc"]; s.assertTrue(.14 < r["Fe60"] / 60 / (r["Al26"] / 26) < .23)
        n0 = .07 * MSUN / (56 * 1.6605e-24); t = np.linspace(0, 3000, 300001); s.assertAlmostEqual(np.trapezoid(decay_rate("Co56", 0, t, "Ni56", .07), t * 86400) / n0, 1, delta=.002)
if __name__ == "__main__": unittest.main()
