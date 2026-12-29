"""Stars behind the hole, as points. Each star is found where the bent picture puts it (inside a small triangle of ray
directions), with the brightness gain area(seen)/area(real), and is never smeared by the pixel grid. Also a soft glow of
unresolved stars. Units are arbitrary: the sky is always scaled for display and every sheet says by how much."""
import math
import numpy as np
from numba import njit, prange
import link, units as U

NCELL = 96


@njit(cache=True)
def cell(d):
    a = np.abs(d); k = int(np.argmax(a)); s = 1.0 if d[k] > 0 else -1.0; u, v = d[(k + 1) % 3] / a[k], d[(k + 2) % 3] / a[k]
    return (2 * k + (1 if s > 0 else 0)), min(int((math.atan(u) * 4 / math.pi + 1) * .5 * NCELL), NCELL - 1), min(int((math.atan(v) * 4 / math.pi + 1) * .5 * NCELL), NCELL - 1)


class Stars:
    def __init__(s, n=16000, seed=4, axis=(.35, .5, .79), flat=.55):
        g = np.random.default_rng(seed); d = g.normal(size=(n, 3)); ax = np.array(axis) / np.linalg.norm(axis); m = g.random(n) < flat
        d[m] -= (d[m] @ ax)[:, None] * ax * g.uniform(.55, .97, m.sum())[:, None]; s.d = d / np.linalg.norm(d, axis=1)[:, None]
        f = (1 - g.random(n) * .999999)**(-1 / 1.15); t = np.where(g.random(n) < .22, g.uniform(8000, 22000, n), g.normal(4900, 900, n).clip(3000, 7500)); c = U.rgb_of(U.blackbody_xyz(t)); c /= (c @ [.2126, .7152, .0722])[:, None]
        s.c = c * np.minimum(f, 1200)[:, None] / n * 4 * np.pi; s.ax = ax
        k = np.array([(lambda q: (q[0] * NCELL + q[1]) * NCELL + q[2])(cell(x)) for x in s.d]); o = np.argsort(k, kind='stable'); s.d, s.c = s.d[o], s.c[o]; s.i = np.searchsorted(k[o], np.arange(6 * NCELL * NCELL + 1))


@njit(cache=True)
def _tri(a, b, c, x, y, A, B, C, px2, sd, sc, si, T, out, gain):
    m = (a + b + c) / 3; m = m / math.sqrt((m * m).sum()); rad = math.sqrt(max(((a - m)**2).sum(), ((b - m)**2).sum(), ((c - m)**2).sum()))
    if rad > .12: return
    n = np.cross(b - a, c - a); area = .5 * math.sqrt((n * n).sum())
    if area < 1e-16: return
    mu = min(px2 * .5 / area, 300.0); det = a @ np.cross(b, c)
    if abs(det) < 1e-18: return
    bc, ca, ab = np.cross(b, c) / det, np.cross(c, a) / det, np.cross(a, b) / det; H, W = out.shape[0], out.shape[1]; seen = [-1]
    g = max(int(math.ceil(rad * 2.2 * NCELL)), 1); st = rad / g
    t1 = np.cross(m, np.array([0., 0, 1.]) if abs(m[2]) < .9 else np.array([1., 0, 0])); t1 = t1 / math.sqrt((t1 * t1).sum()); t2 = np.cross(m, t1)
    for i in range(-g, g + 1):
        for j in range(-g, g + 1):
            f, u, v = cell(m + t1 * i * st + t2 * j * st); q = (f * NCELL + u) * NCELL + v
            if q in seen: continue
            seen.append(q)
            for s in range(si[q], si[q + 1]):
                d = sd[s]; wa, wb, wc = d @ bc, d @ ca, d @ ab
                if wa < 0 or wb < 0 or wc < 0: continue
                k = wa + wb + wc; X = (wa * A[0] + wb * B[0] + wc * C[0]) / k; Y = (wa * A[1] + wb * B[1] + wc * C[1]) / k; f = mu * T / px2 * gain
                for yy in range(max(int(Y) - 2, 0), min(int(Y) + 4, H)):
                    for xx in range(max(int(X) - 2, 0), min(int(X) + 4, W)):
                        w = math.exp(-((xx - X)**2 + (yy - Y)**2) / (2 * .55**2)) / (2 * math.pi * .55**2)
                        for h in range(3): out[yy, xx, h] += f * w * sc[s, h]


@njit(cache=True)
def deposit(D, tr, px2, sd, sc, si, gain):
    H, W = tr.shape; out = np.zeros((H, W, 3))
    for j in range(H - 1):
        for i in range(W - 1):
            t = .25 * (tr[j, i] + tr[j, i + 1] + tr[j + 1, i] + tr[j + 1, i + 1])
            if t < 2e-3: continue
            a, b, c, d = D[j, i], D[j, i + 1], D[j + 1, i], D[j + 1, i + 1]
            if (a * a).sum() < .5 or (b * b).sum() < .5 or (c * c).sum() < .5 or (d * d).sum() < .5: continue
            A, B, C, E = (float(i), float(j)), (i + 1., float(j)), (float(i), j + 1.), (i + 1., j + 1.)
            _tri(a, b, c, i, j, A, B, C, px2, sd, sc, si, t, out, gain); _tri(b, d, c, i, j, B, E, C, px2, sd, sc, si, t, out, gain)
    return out


def sky(D, tr, p, stars, glow=.25):
    """Sky as seen: mean brightness of the whole star field is about 1."""
    o = deposit(D, tr.astype(float), p * p, stars.d, stars.c, stars.i, 1.); b = np.exp(-(D @ stars.ax)**2 / .12) + .25; l = (D * D).sum(-1) > .5
    x = D * 3.1; n = np.sin(x[..., 0] * 2 + 1.7 * np.sin(x[..., 1] * 3)) * np.sin(x[..., 1] * 2.3 + 1.3 * np.sin(x[..., 2] * 2.9)) * np.sin(x[..., 2] * 2.6 + 1.1 * np.sin(x[..., 0] * 3.7))
    return (o + glow * (b * (1 + .5 * n) * l * tr)[..., None] * np.array([1.12, .98, .82])).astype(np.float32)
