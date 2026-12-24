"""One full ray for every 4 or 8 pixels, the rest filled in along edges. python fill.py OUT view[,view] [width]
Guide: every pixel gets a cheap march through the baked grid only (no noise, long steps). Its picture is wrong in detail but its edges are nearly in the
right places. Fill: a missing pixel takes the ratio (full light)/(guide light) from nearby full rays, weighted by distance and by likeness of the guide, and
multiplies its own guide by it. Error as in cost.py: rms of ln(brightness) after a 3x3 mean on lit gas, against every pixel marched. The same rays throughout.
Cost counts texture reads: a full sample 12, a leap 1, a guide sample 3 (density, depth, heat in one place)."""
import json, sys
import numpy as np
from numba import njit, prange
from scipy.ndimage import uniform_filter
import link, shots as S, model as M, march as X, develop as V

FULL = dict(step=.4, dtau=.45, err=.005, leap=True)


def mask(h, w, n, k=0):
    """One pixel in n, spread evenly (n = 2, 4, 8); k picks another set of pixels for the next frame."""
    y, x = np.mgrid[0:h, 0:w]
    if n == 1: return np.ones((h, w), bool)
    if n == 2: return (x + y + k) % 2 == 0
    if n == 4: return (x + 2 * (y % 2) + 0 * y + k) % 4 == 0
    return (x + 3 * y + k) % 8 == 0


@njit(parallel=True, cache=True)
def fill(L, m, G, rad, sd, sg):
    """L: ln light of the three channels where m; G: ln guide, 3 channels. rad pixels are searched."""
    h, w = m.shape; o = np.empty_like(L)
    for y in prange(h):
        for x in range(w):
            if m[y, x]: o[y, x] = L[y, x]; continue
            s = 0.0; a = np.zeros(3)
            for v in range(max(y - rad, 0), min(y + rad + 1, h)):
                for u in range(max(x - rad, 0), min(x + rad + 1, w)):
                    if not m[v, u]: continue
                    e = np.exp(-((u - x)**2 + (v - y)**2) / (2 * sd * sd) - (G[v, u, 1] - G[y, x, 1])**2 / (2 * sg * sg)) + 1e-9 / (1 + (u - x)**2 + (v - y)**2); s += e
                    for c in range(3): a[c] += e * (L[v, u, c] - G[v, u, c])
            for c in range(3): o[y, x, c] = G[y, x, c] + a[c] / s
    return o


def main(out, views, w=640):
    w = int(w); h = w * 9 // 16; sc = X.Scene(M.Disc(**S.HERO), nr=160, npn=768, nq=64); rows = []
    for view in views.split(','):
        v = dict(S.VIEWS[view]); eye = X.orbit_eye(v.pop('dist'), v.pop('inc')); sh = lambda **k: (lambda q: (q[0], q[4].sum(0) / (w * h)))(sc.shoot(eye, w=w, h=h, **{**FULL, **v, **k})[1]); ref, nf = sh(); full, nc = sh(step=.7, dtau=.6, skin=.2, err=.02); g, ng = sh(baked=True, step=1.2, dtau=.8, skin=.4, err=.02)
        y = ref @ V.LUMA; top = np.percentile(y, 99); lit = y > 1e-2 * top; eps = 1e-3 * top; L = np.log(full + eps); G = np.log(g + eps); one = np.zeros_like(G); T = lambda i: np.log(uniform_filter(i @ V.LUMA, 3) + eps); R = T(ref); exp = V.meter(ref, {'near': 1.8}.get(view, 3.)); P = [V.develop(ref, exposure=exp)[0], V.develop(g, exposure=exp)[0]]
        cf = 12 * (nc[0] - 0) + nc[2]; cg = 3 * ng[0] + ng[2]; print(view, 'samples and leaps a ray: reference', nf.round(), 'full', nc.round(), 'guide', ng.round(), flush=True)
        def note(name, im, reads):
            d = (T(im) - R)[lit]; rows.append(dict(view=view, name=name, rms=round(float(d.std()), 3), mean=round(float(np.log(im[lit].mean() / ref[lit].mean())), 3), reads=round(float(reads)))); print(rows[-1], flush=True)
        note('every pixel, coarser steps', full, cf); note('guide alone', g, cg)
        for n in (2, 4, 8):
            m = mask(h, w, n); r = {2: 2, 4: 3, 8: 4}[n]; sd = {2: .8, 4: 1.1, 8: 1.5}[n]
            for name, gg, c in (('no guide', one, 0), ('guided', G, cg)):
                im = np.exp(fill(L, m, gg, r, sd, .5)) - eps; note(f'1 in {n}, {name}', im, cf / n + c); P.append(V.develop(np.maximum(im, 0).astype(np.float32), exposure=exp)[0])
        S.grid(out, 'fill-' + view, P, 2)
    json.dump(rows, open(f'{out}/fill.json', 'w'), indent=1)


if __name__ == '__main__': main(*sys.argv[1:])
