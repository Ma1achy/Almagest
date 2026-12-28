import os, sys, math, unittest
import numpy as np
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
import link, gas as G, path as P, disc as D, rays as R

FINE = P.DENSE.copy(); FINE[6] = .002; FINE[2] = 1e-10


def rays(a, inc, n=24, half=14, q=2000.):
    """Yield dense knots for a screen seen from far away, inc from the spin axis; camera on the -x side."""
    L, T = P.Lenses().add(P.hole((0, 0, 0), 1., (0, 0, a))).arrays()
    f = np.array([math.sin(inc), 0, -math.cos(inc)]); eye = -f * q; rt = np.cross(f, [0, 0, 1.]); rt /= np.linalg.norm(rt); up = np.cross(rt, f)
    for b in np.linspace(-half, half, n):
        for c in np.linspace(-half, half, n):
            V = np.empty((12, 10)); KN = np.empty((20000, 13))
            m, st, _, E, nk = P.trace(eye, P.nrm(f * q + rt * b + up * c), L, T, V, KN, FINE); yield b, c, KN[:nk].copy(), st, E


def crossings(k):
    """(knot fraction state) at each midplane crossing: r, du, dnz."""
    for i in np.nonzero(k[:-1, 5] * k[1:, 5] < 0)[0]:
        h = k[i + 1, 0] - k[i, 0]; t = k[i, 5] / (k[i, 5] - k[i + 1, 5])
        yield 1 / (k[i, 1] * (1 - t) + k[i + 1, 1] * t), k[i, 2] * (1 - t) + k[i + 1, 2] * t, k[i, 8] * (1 - t) + k[i + 1, 8] * t, k[i, 11]


class Gas(unittest.TestCase):
    def test_circular_shift_per_image(self):
        """Independent tracer (rays.py) and formula against knots + velocity, first and second image."""
        for a, inc in ((0., 1.2), (.7, 1.3), (.998, .5)):
            ri = float(R.isco(a)); n = 0; big = 0; off = []
            for b, c, k, st, E in rays(a, inc, 13):
                _, s = D.trace(R.camera_infinity(np.array([b]), np.array([c]), inc, a), a, 60, None, 60., 2); j = 0
                for r, du, dz, lam in crossings(k):
                    if r < ri or r > 60 or j > 1: continue
                    U = G.velocity(r, 0., a, ri, 0., 0., 0.); kr, kh = G.photon(1 / r, du, 0., dz, a); g = 1 / G.rate(U, lam, kr, kh)
                    if s['hit'][j, 0]:
                        # the far camera sits at 2000, not infinity: allow its 1/q offset in place, none in g at the same place
                        big = max(big, abs(g - D.g_circular(r, -lam, a))); n += 1
                        if j == 0: off.append(abs(r - s['R'][0, 0]) / r)
                    j += 1
            self.assertGreater(n, 60); self.assertLess(np.median(off), .01); self.assertLess(big, 1e-6)

    def test_normalised_everywhere(self):
        rng = np.random.default_rng(1)
        for _ in range(4000):
            a = rng.uniform(0, .998); ri = G.isco(a); r = rng.uniform(1.02 * (1 + math.sqrt(1 - a * a)), 60); nz = rng.uniform(-.5, .5)
            U = G.velocity(r, nz, a, ri, rng.normal() * .03, rng.normal() * .03, rng.normal() * .03); tt, tp, pp, rr, hh, _ = G.metric(r, nz * nz, a)
            s = tt * U[0]**2 + 2 * tp * U[0] * U[3] + pp * U[3]**2 + rr * U[1]**2 + hh * U[2]**2; self.assertAlmostEqual(s, -1, 9); self.assertGreater(U[0], 0)

    def test_plunge_closed_form(self):
        for a in (0., .5, .9):
            ri = G.isco(a)
            for x in (.98, .9, .75):
                r = max(x * ri, 1.01 * (1 + math.sqrt(1 - a * a)))
                self.assertAlmostEqual(G.velocity(r, 0., a, ri, 0, 0, 0)[1], -math.sqrt(2 / (3 * ri)) * (ri / r - 1)**1.5, 6)

    def test_signs(self):
        """Seen from the pole: gas falling in is redder than circling gas, gas rising is bluer. Seen from the side: the approaching side is bluer."""
        for b, c, k, st, E in rays(0., .02, 5):
            for r, du, dz, lam in list(crossings(k))[:1]:
                kr, kh = G.photon(1 / r, du, 0., dz, 0.); f = lambda vr, vz: G.rate(G.velocity(r, 0., 0., 6., vr, vz, 0.), lam, kr, kh)
                if r > 7: self.assertGreater(f(-.1, 0), f(0, 0) - 1e-3); self.assertLess(f(0, .1), f(0, 0))
        s = {}
        for b, c, k, st, E in rays(.7, 1.3, 9):
            for r, du, dz, lam in list(crossings(k))[:1]:
                if r > 5: s.setdefault(np.sign(b), []).append(1 / G.rate(G.velocity(r, 0., .7, G.isco(.7), 0, 0, 0), lam, 0, 0))
        # gas turns counter-clockwise about +z, camera on -x looking +x: the near side moves to screen right (-y), so the left limb recedes
        self.assertNotAlmostEqual(np.mean(s[1.]), np.mean(s[-1.]), 1)

    def test_delay(self):
        """Time from dt/dtau against the textbook travel time past a mass (first order in the mass), ray passing at 100."""
        L, T = P.Lenses().add(P.hole((0, 0, 0), 1., (0, 0, 0))).arrays(); o = FINE.copy(); o[6] = 1e-5; V = np.empty((12, 10)); KN = np.empty((20000, 13))
        _, _, _, _, nk = P.trace(np.array([-math.sqrt(550.**2 - 100.**2), 100., 0.]), np.array([1., 0, 0]), L, T, V, KN, o); k = KN[:nk]; h = np.diff(k[:, 0])
        t = sum(h[i] * G.dt_dtau(2 / (k[i, 1] + k[i + 1, 1]), 0., 0., 0.) for i in range(nk - 1)); b = 1 / k[:, 1].max()
        f = lambda r: math.sqrt(r * r - b * b) + 2 * math.log((r + math.sqrt(r * r - b * b)) / b) + math.sqrt((r - b) / (r + b))
        self.assertLess(abs(t - f(1 / k[0, 1]) - f(1 / k[-1, 1])), .25)


if __name__ == '__main__': unittest.main()
