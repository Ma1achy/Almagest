"""Error of the lens-combining rules against the exact two-hole space-time. Prints the table in the document."""
import sys
import numpy as np
import lenses as L


def single_table():
    b = np.geomspace(3.9, 3000, 500); x = np.stack([np.full(b.size, -1e6), b, 0 * b], -1); v = np.tile([1., 0, 0], (b.size, 1))
    _, d, c = L.mp_trace(x, v, [(np.zeros(3), 1.)], 1e6, .04); a = -np.unwrap(np.where(c, 0, np.arctan2(d[:, 1], d[:, 0]))[::-1])[::-1]; return b[~c], a[~c]


def deflector():
    tb, ta = single_table(); return lambda b: (np.where(b > tb[-1], ta[-1] * tb[-1] / b, np.interp(np.log(b), np.log(tb), ta)), b < tb[0])


def compare(d, defl, n=300, seed=1, eps=.04):
    g = np.random.default_rng(seed); k = g.normal(size=(n, 3)); k /= np.linalg.norm(k, axis=1)[:, None]; e = np.cross(k, g.normal(size=(n, 3))); e /= np.linalg.norm(e, axis=1)[:, None]
    H = [(np.array([-d / 2, 0, 0]), 1.), (np.array([d / 2, 0, 0]), 1.)]; b = g.uniform(4, 40, n); far = 20 * d + 1e6; x = H[0][0] + e * b[:, None] - k * far
    X, V, C = L.mp_trace(x, k, H, far, eps); a, v2, c2, st = L.add_rule(x, k, H, far, eps); _, v4, c4 = L.index_rule(x, k, H, far, eps); _, v3, c3 = L.thin_rule(x, k, H, defl)
    ang = lambda p, q: 2 * np.arcsin(np.minimum(np.linalg.norm(p - q, axis=1) / 2, 1)); f = lambda v, o: np.percentile(ang(V, v)[o], [50, 90])
    return np.median(ang(k, V)[~C]), f(v2, ~C & ~c2), f(v3, ~C & ~c3), f(v4, ~C & ~c4), (C != c2).mean(), (C != c3).mean(), (C != c4).mean(), st.mean()


if __name__ == '__main__':
    q = deflector()
    for d in map(float, sys.argv[1:] or ['20']): r = compare(d, q); print(d, 'median bend %.4f' % r[0], 'add', r[1], 'thin', r[2], 'index', r[3], 'capture mismatch %.3f %.3f %.3f' % r[4:7])
