import os, sys, math, unittest
import numpy as np
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
import link, model as M, march as X, swirl as S, units as U, disc as D, rays as R

SMOOTH = dict(sig=(0., 0.), sig_t=0., hump=0., irr=0., tear=0., haze=0.)


def smooth(**k):
    d = M.Disc(**{**dict(m=1e10, lam=.01, a=.7, rout=60.), **SMOOTH, **k}); d.R[:, 3:5] = 0; return d


class Light(unittest.TestCase):
    def test_input_energy(self):
        """Light sent out by both faces, as energy at infinity, is (eta + extra) Mdot c^2, here L_Edd lam."""
        for a, de in ((0., 0.), (.7, 0.), (.7, .01), (.95, .02)):
            r = float(R.isco(a)) + np.geomspace(1e-7, 3e6, 60000); L = M.trap(4 * np.pi * r * M.flux(r, a, 1e8, .1, de) * D.energy(r, a), r) * U.rg(1e8)**2
            self.assertAlmostEqual(L / (.1 * U.EDD * 1e8), 1, 2)

    def test_thin_limit_flux_and_shift(self):
        """A smooth, very flat disc gives the flat-sheet picture: same shift, same brightness g^4 sigma T^4/pi."""
        for a, inc in ((0., 60.), (.7, 75.)):
            d = smooth(a=a, h=.002, limb=0., deta=0., tau=3000.); s = X.Scene(d, band='total', nr=64, npn=4, nq=64)
            cam, (im, tr, dr, rec, cn) = s.shoot(X.orbit_eye(1500., inc), fov=5., w=96, h=60, step=.3, dtau=.1)
            p = cam[2] * 1500; y, x = np.mgrid[0:60, 0:96]; ry, st = D.trace(R.camera_infinity(((x + .5 - 48) * p).ravel(), ((30 - y - .5) * p).ravel(), math.radians(inc), a), a, 40, None, 40., 1)
            hit = (st['hit'][0].reshape(60, 96)) & (rec[..., 0] > R.isco(a) * 1.4) & (rec[..., 0] < 40); g = st['g'][0].reshape(60, 96)
            self.assertGreater(hit.sum(), 700); self.assertLess(np.median(abs(rec[..., 1][hit] / g[hit] - 1)), .004)
            T = D.t_eff(rec[..., 0][hit], a, 1e10, .01); I = rec[..., 1][hit]**4 * U.SIGMA * T**4 / np.pi; self.assertLess(np.median(abs(im[..., 0][hit] / I - 1)), .01)

    def test_deep_body_returns_its_surface_law(self):
        """Face-on and slanted, the marched body gives (1-u+u mu)/(1-u/2)."""
        d = smooth(h=.01, deta=0., tau=3000.); s = X.Scene(d, band='total', nr=64, npn=4, nq=160, Q=8.); out = []
        for inc in (1., 60.):
            cam, (im, tr, dr, rec, cn) = s.shoot(X.orbit_eye(4000., inc), fov=1.6, w=64, h=40, step=.15, dtau=.05); r, g = rec[..., 0], rec[..., 1]; k = (r > 30) & (r < 45); T = np.interp(r[k], np.exp(d.lr), d.T); out.append(np.median(im[..., 0][k] / (g[k]**4 * U.SIGMA * T**4 / np.pi)))
        print('slab against its law', out[0] * .7, out[1] / out[0] / .7); self.assertLess(abs(out[0] * .7 - 1), .03); self.assertLess(abs(out[1] / out[0] / .7 - 1), .04)


    def test_light_that_gets_away(self):
        """Seen from all sides, a flat disc shines a little less than the binding energy it is given: some light falls into the hole, and light that
        returns to the disc is stopped there and not given out again in this test. Never more, and not much less."""
        for a, lo in ((0., .93), (.7, .90)):
            d = smooth(a=a, h=.003, limb=0., deta=0., rout=150.); s = X.Scene(d, band='total', nr=64, npn=4, nq=64); L = 0.; x, w = np.polynomial.legendre.leggauss(8)
            for c, k in zip((x + 1) / 2, w / 2):
                q = 3000.; cam, (im, tr, dr, rec, cn) = s.shoot(X.orbit_eye(q, math.degrees(math.acos(c))), fov=8.5, w=300, h=300, step=.3, dtau=.15, err=.005); p = cam[2] * q; L += k * 4 * np.pi * im[..., 0].sum() * p * p * U.rg(d.m)**2
            r = np.exp(d.lr); f = U.SIGMA * d.T**4 * D.energy(np.maximum(r, d.ri), a) * (r > d.ri) * (r < d.rout * 1.2); given = M.trap(4 * np.pi * r * r * f, d.lr) * U.rg(d.m)**2; print('spin', a, 'light that gets away', L / given); self.assertLess(L / given, 1.005); self.assertGreater(L / given, lo)

    def test_falling_gas_keeps_the_mass_flow(self):
        """Well inside the last stable orbit the depth is 2 (lam/eta) / (r u^r): clear at 0.1% of Eddington, ten times deeper at 1%."""
        import gas as G
        t = [np.interp(math.log(3.), d.lr, d.tau) for d in (M.Disc(m=1e10, lam=l, a=0., deta=0.) for l in (.001, .01))]; u = -G.velocity(3., 0., 0., 6., 0., 0., 0.)[1]
        self.assertLess(abs(t[0] / (2 * .001 / D.efficiency(0.) / (3 * u)) - 1), .01); self.assertLess(abs(t[1] / t[0] / 10 - 1), .01)

    def test_photon_ring_is_where_it_should_be(self):
        """Through the clear falling gas two bright lines stand: the disc seen by light bent half way round, and, inside it and far
        thinner, by light that went once more past the hole, at the critical impact parameter sqrt(27) of a still hole
        (times sqrt(1 - 2/r) for an eye at rest at r)."""
        d = smooth(a=0., lam=.001, h=.03, limb=0., deta=0., rout=22.); s = X.Scene(d, band='total', nr=64, npn=4, nq=64); q = 1000.; cam, (im, tr, dr, rec, cn) = s.shoot(X.orbit_eye(q, 80.), look=np.array([0., 0., 5.2 / math.sin(math.radians(80.))]) - X.orbit_eye(q, 80.), fov=5.73e-4, w=4, h=400, ss=2, step=.2, dtau=.2)
        up = 5.2 + (199.5 - np.arange(400)) * cam[2] * q; l = im[..., 0].mean(1); bright = up[l > .05 * l.max()]; gap = np.where(np.diff(bright) < -.01)[0]
        print('rings', [(q[-1].round(3), q[0].round(3)) for q in np.split(bright, gap + 1)], 'critical', 27**.5); self.assertEqual(len(gap), 1); self.assertLess(abs(bright[gap[0] + 1:] - (27 * (1 - 2 / q))**.5).max(), .01); self.assertGreater(bright[gap[0]], 27**.5 + .03)

    def test_rim_does_not_depend_on_where_the_knots_fall(self):
        """Along a row under the near rim, faint light changes smoothly. Overshooting the rim gave saw teeth: jumps of a factor of 90 between neighbours."""
        d = smooth(a=0., lam=.001, h=.05, rout=22., loss=.5, gap=.1, soft=3.); s = X.Scene(d, nr=96, npn=4, nq=72, light=False); e = X.orbit_eye(60., 84.); q = np.zeros((900, 1600), bool); q[690:740:7, 0:400:2] = 1
        im = s.shoot(e, fov=36., w=1600, h=900, step=.4, dtau=.45, err=.005, leap=True, todo=q)[1][0]; l = im[690:740:7, 0:400:2, 1].astype(float); j = abs(np.diff(np.log(l + 1e-6 * im.max()), axis=1)).max(); print('largest jump along the rim', j); self.assertLess(j, .7)

    def test_moving_camera(self):
        """A fast camera sees the hole pushed forwards and the light ahead raised by the exact factor 1/(gamma (1 - beta cos))."""
        d = smooth(h=.01, limb=0., deta=0.); s = X.Scene(d, band='total', nr=64, npn=4, nq=64); e = X.orbit_eye(400., 40.); n = -e / 400.; b = .3
        m = np.array([0., 25., 0.]) - e; m /= np.linalg.norm(m); g = [s.shoot(e, look=m, fov=.02, w=3, h=3, beta=m * v)[1][3][1, 1, 1] for v in (0., b)]; A = [((s.shoot(e, fov=40., w=160, h=160, beta=n * v)[1][3][..., 0]) > 0).sum() for v in (0., b)]
        q = math.sqrt((1 + b) / (1 - b)); print('shift', g[1] / g[0], q, 'area', A[0] / A[1], q * q)
        self.assertLess(abs(g[1] / g[0] / q - 1), .01)
        self.assertLess(abs(A[0] / A[1] / q**2 - 1), .06)


class Ending(unittest.TestCase):
    def test_bright_light_behind_thick_gas(self):
        """A ray ends by the light that could still come, not at a depth: the lensed arc behind the near half of the disc is there to within the error
        asked for, and nothing in the picture is brighter than what the rule takes for the brightest."""
        import shots as S
        v = S.VIEWS['v5']; e = X.orbit_eye(v['dist'], v['inc']); q = np.zeros((900, 1600), bool); q[500:600, 640:643] = True; s = X.Scene(M.Disc(**{**S.HERO, 'sig': (0., 0.), 'hump': 0., 'tear': 0., 'floor': 0.}), light=False, nr=96, npn=128, nq=48); k = dict(fov=v['fov'], w=1600, h=900, todo=q, step=1.2, dtau=.6, leap=True)
        a, b = (s.shoot(e, err=x, **k)[1][0][500:600, 640:643].sum(-1).astype(float) for x in (.005, 1e-7)); far = s.shoot(e, past=v['dist'], **k)[1][0].sum(-1).max() / s.brightest(e); d = abs(a / b - 1).max(); j = abs(np.diff(np.log(np.median(a, 1)))).max(); print('light missed', d, 'largest jump', j, 'brightest over its bound', far)
        self.assertLess(d, .006); self.assertLess(j, .1); self.assertLess(far, 1); self.assertGreater(far, .02)


class Turbulence(unittest.TestCase):
    F = M.Disc().F

    def sample(self, t, n=6000, seed=0, foot=0.):
        g = np.random.default_rng(seed); W = np.empty((4, 4)); o = np.empty(4); q = []
        for lr, ph, z in zip(np.log(g.uniform(8, 60, n)), g.uniform(0, 2 * np.pi, n), g.uniform(-3, 3, n)): S.fields(lr, ph, z, t, self.F, foot, W, o); q.append(o.copy())
        return np.array(q)

    def test_mean_and_spread_do_not_change_with_time(self):
        """Early, late and very late, eight moments each. One moment has few large eddies, so its own mean wanders by about 0.1."""
        for t0 in (0., 1e5, 1e9):
            q = np.concatenate([self.sample(t0 + 9e3 * k, 1500, k) for k in range(8)]); m, sd, e = q[:, :3].mean(0), q[:, :3].std(0), np.exp(.6 * q[:, 0] - .18).mean()
            print('t', t0, 'mean', m.round(3), 'spread', sd.round(3), 'mean of exp', e.round(3)); self.assertLess(abs(m).max(), .08); self.assertLess(abs(sd - 1).max(), .08); self.assertLess(abs(e - 1), .06)

    def test_never_winds_up(self):
        """Structure across the orbit is as coarse after 1e9 as at the start."""
        def rough(t):
            W = np.empty((4, 4)); o = np.empty(4); v = []
            for lr in np.linspace(math.log(10), math.log(40), 900): S.fields(lr, 1., .1, t, self.F, 0., W, o); v.append(o[0])
            return np.std(np.diff(v))
        a = [rough(t) for t in (0., 3e3, 1e5, 1e7, 1e9)]; self.assertLess(max(a) / min(a), 1.7)

    def test_noise_is_the_plain_definition(self):
        """The fast noise against the textbook sum over eight corners."""
        G = [(1, 1, 0), (-1, 1, 0), (1, -1, 0), (-1, -1, 0), (1, 0, 1), (-1, 0, 1), (1, 0, -1), (-1, 0, -1), (0, 1, 1), (0, -1, 1), (0, 1, -1), (0, -1, -1), (1, 1, 0), (0, -1, 1), (-1, 1, 0), (0, -1, -1)]
        fade = lambda x: x * x * x * (x * (x * 6 - 15) + 10); ny = 7
        for x, y, z in np.random.default_rng(1).uniform(-20, 20, (400, 3)):
            i, j, k = (int(math.floor(q)) for q in (x, y, z)); f = np.array([x - i, y - j, z - k]); o = 0.
            for c in np.ndindex(2, 2, 2): w = np.prod([fade(f[n]) if c[n] else 1 - fade(f[n]) for n in range(3)]); o += w * np.dot(G[S._hash(i + c[0], (j + c[1]) % ny, k + c[2], 5) & 15], f - c)
            self.assertAlmostEqual(S.noise(x, y, z, ny, 5), o * S.SCALE, 9)

    def test_smooth_in_time_and_seamless(self):
        W = np.empty((4, 4)); o = np.empty(4)
        def f(t, p): S.fields(3., p, .1, t, self.F, 0., W, o); return o[0]
        P = 2 * np.pi * (math.exp(4.5) + .7); n = 40000; v = np.array([f(1e5 + k * P / n, .3) for k in range(n)]); d = abs(np.diff(v)); self.assertLess(np.percentile(d, 99), .12)
        for k in np.argsort(-d)[:40]: self.assertLess(abs(np.diff([f(1e5 + (k + q / 8) * P / n, .3) for q in range(9)])).max(), .3 * d[k])      # fine cells pass quickly, but nothing jumps: an eighth of the time, an eighth of the change
        for t in (0., 1e6): self.assertAlmostEqual(f(t, 1e-9), f(t, 2 * np.pi - 1e-9), 4)

    def test_light_steady_over_time(self):
        """Total light of the textured disc at unrelated times: lumps come and go, the sum stays. Twelve moments: three are too few to tell 5% from 9%."""
        L = [X.Scene(M.Disc(m=1e10, lam=.01, rout=60., octaves=6), t=t, nr=96, npn=192, nq=40, light=False).shoot(X.orbit_eye(400., 10.), fov=20, w=96, h=96)[1][0].sum() for t in np.r_[0., 2e4, 5e6, np.arange(1, 10) * 23456.]]
        print('total light by time', np.array(L) / np.mean(L)); self.assertLess(np.std(L) / np.mean(L), .07)


    def test_light_does_not_depend_on_seed(self):
        """Sixteen seeds: four give a spread anywhere from .04 to .10 for the same model."""
        L = [X.Scene(M.Disc(m=1e10, lam=.01, rout=60., octaves=6, seed=k), t=1e4, nr=96, npn=192, nq=48, light=False).shoot(X.orbit_eye(400., 10.), fov=20, w=96, h=96)[1][0].sum() for k in range(16)]
        print('total light by seed', np.array(L) / np.mean(L)); self.assertLess(np.std(L) / np.mean(L), .10)


class Law(unittest.TestCase):
    def test_flat_layer_gives_back_its_heat(self):
        """No shift, no bending, no noise: light leaving one face, over all angles, is the heat made in that half, from thin to deep and for every darkening law."""
        x, w = np.polynomial.legendre.leggauss(12); mu = (x + 1) / 2
        for sk in (.05, .5):
            for t0 in (.03, .17, .6, 1.7, 6., 30.):
                q = np.linspace(-9, 9, 40001); dq = q[1] - q[0]; rho = np.array([math.exp(X.lnprof(abs(p), sk)) for p in q]); C0 = X.column(0., sk); up = np.array([X.column(abs(p), sk) for p in q]) / C0 * t0; rho[rho < 1e-300] = 0; Q0, Q1 = (float(v[0]) for v in M.leaves(np.array([t0])))
                dt = rho / C0 * t0 * dq; self.assertLess(abs(dt.sum() / 2 / t0 - 1), .01); tau = np.cumsum(dt[::-1])[::-1] - .5 * dt
                for u in (0., .3, .6):
                    F = (1 - u / 3) / (1 - .5 * u); S_ = np.array([X.grey(min(t, 6., t0), t0, u) for t in up]) + F / (4 * t0); S_ /= ((1 - u) * Q0 + u * Q1) / (1 - u / 3) + Q0 / (4 * t0)
                    L = sum(m * v * (S_ * np.exp(-tau / m) * -np.expm1(-dt / m)).sum() for m, v in zip(mu, w)) / F; self.assertLess(abs(L - 1), .012, (sk, t0, u, L))

    def test_march_gives_back_the_heat(self):
        """The same through the real march, seen from many heights at one radius: total over angle against sigma T^4, thin, middling and opaque."""
        x, w = np.polynomial.legendre.leggauss(6); mu = (x + 1) / 2
        for t0 in (.17, 1.7, 100.):
            d = smooth(h=.01, a=0., limb=0., deta=0., tau=t0, thin=0., rout=60.); s = X.Scene(d, band='total', nr=64, npn=4, nq=96, light=False); L = 0.
            for m, v in zip(mu, w):
                cam, (im, tr, dr, rec, cn) = s.shoot(X.orbit_eye(4000., math.degrees(math.acos(m))), fov=.9, w=128, h=128, step=.15, dtau=.05, mode=0); p = cam[2] * 4000; b = (64 - np.arange(128) - .5) * p; j = int(np.argmin(abs(b - 0))); r = abs(np.arange(128) + .5 - 64) * p; k = (r > 24) & (r < 31); T = np.interp(r[k] - 1., np.exp(d.lr), d.T); L += m * v * np.mean(im[j, k, 0] * np.pi / (U.SIGMA * T**4))
            print('depth', t0, 'light over heat', round(L, 3)); self.assertLess(abs(L - 1), .05)

    def test_every_record_keeps_its_light(self):
        """Heat pattern moves light about and makes none: each ring outside the last stable orbit of every real record, not of an easy one."""
        import shots as S, rings as Q, swirl as SW
        for name, rec in S.STATES.items():
            d = M.Disc(**rec); v = SW._heats(d.F, d.a, 60000); s = d.R[200, 4]; m = np.mean(np.exp(4 * (s * v - d.R[200, 6]))); L = Q.over_law(d, radii=(6.5, 8, 10, 15, 20)); print(name, 'mean of T^4', m, 'rings over the law', L.round(2))
            self.assertAlmostEqual(m, 1, delta=.05); self.assertGreater(L.min(), .75); self.assertLess(L.max(), 1.25)

    def test_spreading_disc_gives_back_its_heat(self):
        """A disc without a cut edge: heat made falls with the column, and the light of the whole disc is still the heat made in it."""
        import shots as S, rings as Q
        cut = {**S.HERO, 'rout': 38., 'sink': 1e9}; a, d = M.Disc(**cut, balance=False), M.Disc(**cut, spread=17.); r = np.exp(d.lr); k = (r > 10) & (r < 40); left = np.exp((10 / 17)**1.75 - (r / 17)**1.75)
        self.assertLess(abs((d.T / a.T)[k]**4 / left[k] - 1).max(), 1e-6)
        q = np.array([6.5, 8, 10, 13, 17, 22, 28, 34]); L = Q.over_law(d, radii=q); made = np.interp(q, r, d.T**4) * q * q; out = (L * made).sum() / made.sum(); print('rings over the heat made', L.round(2), 'whole disc', round(out, 3), 'heat left of the steady disc', round(float((d.T[k]**4 * r[k]**2).sum() / (a.T[k]**4 * r[k]**2).sum()), 3))
        self.assertLess(abs(out - 1), .1)


if __name__ == '__main__': unittest.main()
