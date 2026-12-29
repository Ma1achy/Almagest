"""Light of the old ocean world and of the sky beyond a wormhole, for tests/unit/lens/ocean.test.ts: python3 tools/lens/truth_ocean.py OLD DRAW OUT, where OLD is photoreal/tools/objects of the branch cloud/relativity-2 and DRAW is
photoreal/tools/objects/metrics/draw.py of cloud/metrics. Writes ocean.json: for seven of its pictures the eye, the way it looks, 30 x 18 rays of it, their shift, and the light at .63, .532 and .465 um as the ship sees it; 60 directions of the haze."""
import json, math, os, sys
import numpy as np
from numba import njit, prange
OLD, DRAW, OUT = sys.argv[1:4]; [sys.path.insert(0, os.path.join(OLD, d)) for d in ('compact-objects', 'relativity-2', 'moving-observer')]
import planet as P, observer as O, camera as C
s = open(DRAW).read(); ns = dict(math=math, np=np, njit=njit, prange=prange); exec(s[s.index('@njit(cache=False)\ndef _hash'):s.index('def star_catalogue')], ns)
lam = np.array([.63, .532, .465]); fl = np.array([0, 1., 0]); v = np.array([3.1, -1.2, .7]); u = O.unit(-v); A = O.unit([.35, -1., .3]); B = O.unit([.55, -.95, .35]); out = dict(um=lam.tolist(), cases=[]); miss = 3.4
cases = [(f'ahead-{b:g}', v, u * b, A) for b in (0., .4, .96, .9999)] + [(f'abeam-{b:g}', np.array([miss, 0, .5 * miss / 3]) + fl * np.hypot(miss, miss / 6) * b * O.gamma(np.array([b, 0, 0])), fl * b, B) for b in (0., .6, .9)]
for name, e, b, sun in cases:
    d, g = O.to_ship(O.unit(-e)[None], b); th = 2 * np.degrees(np.arcsin(1 / np.linalg.norm(e))) / g[0]; full = min(2.05 * th, 100); cam = C.Camera(d[0], fov=min(1.7 * th, 80), w=30, h=18); D, _ = cam.grid(1); D = D.reshape(-1, 3); q, g = O.to_stars(D, b); px = 2 * math.tan(math.radians(full / 2)) / 1920 * .6
    I, T = P.render(np.asarray(e, float), np.ascontiguousarray(q), sun, lam[None] * g[:, None], 11, px, 0., P.TAB)
    out['cases'].append(dict(name=name, beta=b.tolist(), eye=e.tolist(), sun=sun.tolist(), look=d[0].tolist(), across=full, pixel=px, ways=[[float('%.9g' % x) for x in r] for r in np.c_[q, g]], seen=[[float('%.6g' % x) for x in r] for r in np.c_[I, T]])); print(name, 'across', round(full, 2), 'rays that meet it', int((T < .5).sum()))
D = np.random.default_rng(3).normal(size=(60, 3)); pole = np.array([.9, .1, .42]); pole /= np.linalg.norm(pole); D[:40] -= .93 * (D[:40] @ pole)[:, None] * pole; D /= np.linalg.norm(D, axis=1)[:, None]; H = ns['haze'](D, 1, pole); out['haze'] = [[float('%.9g' % x) for x in r] for r in np.c_[D, H]]
json.dump(out, open(f'{OUT}/ocean.json', 'w'), separators=(',', ':'))
