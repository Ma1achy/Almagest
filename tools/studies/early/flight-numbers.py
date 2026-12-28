"""What the flight outward takes from the old program (cloud/early-universe flight.py), for src/kinds/cosmos/early-universe/web/flight.json and its test:
the galaxy it starts from and its exposure, the neighbours round it, hydrogen at 21 cm along the dark ages; speed, melt, a few
streaks and dark frames to hold the port against. Beside the old files: python flight-numbers.py flight.json test.json"""
import json, sys, numpy as np
import cosmology as co, film, flight as F, galaxies as ga, galaxy_view as gv, gas, scenes, web_view as wv
f = lambda v, n=6: [f(x, n) for x in v] if isinstance(v, (list, tuple)) else f(v.tolist(), n) if isinstance(v, np.ndarray) else float(f'%.{n}g' % v) if isinstance(v, (float, np.floating)) else v
W, H = 1280, 720
X, lit = F.path(); V = np.gradient(X); melt = F.veil_share(V[:lit]); N = len(X)
z = [float(co.z_at_comoving(x)) for x in X[lit:]]
out = dict(cold=f([gas.brightness21(min(q, 290.)) for q in z], 5))
test = dict(lit=lit, z=f(z[::19]), x=f(X[::31], 8), v=f(V[::31], 8), melt=f(melt[::7], 6))
# the opening
H_, ks = scenes.life(); q, r = scenes.life_records(H_, ks[0])[-1]; g = gv.pick(r, 0)
img, tr, s = gv.render(g, 2 * W, 2 * H, incl=52, az=30, ss=1, steps=150, width_kpc=100.)
ey, ex_ = np.linspace(-1, 1, 2 * H)[:, None], np.linspace(-1, 1, 2 * W)[None, :]
img = img * (np.clip((1 - abs(ey)) / .25, 0, 1) * np.clip((1 - abs(ex_)) / .25, 0, 1))[..., None]
_, ex = film.develop(img, key=.9, pct=99.4)
rng = np.random.default_rng(8); m = 260; M = 10 ** rng.uniform(10.6, 12.6, m)
n = ga.record(rng.integers(1, 2**62, m).astype(np.uint64), M, ga.mean_growth(M, 0.), 0.); c = wv.galaxy_rgb(n, 0.); pos = rng.random((m, 2)); dist = 8 + 60 * rng.random(m) ** (1 / 3)
out['home'] = dict(g={a: (str(int(v)) if a == 'id' else float(v)) for a, v in g.items()}, exposure=float(ex))
light, size = c / c.mean() / (dist / 40)[:, None] ** 2 * .8, np.clip(9 * n['re'] / dist * .12, .55, 5)
# place as shares of the picture; half-light radius in pixels of a picture 1280 wide; flatness; roll; light in such pixels
out['near'] = [f(list(p) + [a, b, k], 4) + f(l, 4) for p, a, b, k, l in zip(pos, size, np.maximum(abs(n['face']), .25), n['roll'], light)]
# a few streaks by themselves
rng = np.random.default_rng(3); a = np.stack([rng.uniform(-9, 9, 6), rng.uniform(-5, 5, 6), rng.uniform(14, 40, 6)], 1); b = a - [0, 0, 11.]; line = []
for i in range(6):
    im = np.zeros((360, 640, 3)); wv._lines(im, a[i:i + 1], b[i:i + 1], np.ones((1, 3)), 320 / F.TAN, 1.2, 34.)
    y, x = np.mgrid[0:360, 0:640]; t = im[..., 0]; line.append(f([t.sum(), (t * x).sum() / t.sum(), (t * y).sum() / t.sum()], 6))
test['near'] = out['near']
test['streaks'] = dict(a=f(a), b=f(b), line=line)
# dark frames, by the mean of the picture and its spread
test['dark'] = []
for i in (0, 60, 120, 150, 189):
    p, zz, t21 = F.dark_frame(i, N - lit, X[lit + i], 320, 180); test['dark'].append(f([i, zz, t21] + list(p.mean((0, 1))) + list(p.std((0, 1))) + list(p[90, 160])))
import web
d = F._dark; test['field'] = dict(rms=f(d.std()), some=[f(d[x, y, w]) for x in range(45, 350, 60) for y in (30, 80, 130) for w in (55, 100)])
json.dump(out, open(sys.argv[1], 'w'), separators=(',', ':')); json.dump(test, open(sys.argv[2], 'w'), separators=(',', ':')); print(ex, g['id'], lit, N, V.max())
