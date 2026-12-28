"""Clouds within 430 pc of the Sun, from the 3D dust map of Edenhofer+2024 (doi:10.5281/zenodo.10658339, CC BY 4.0).

Run in photoreal: python tools/studies/milky-way/near-clouds.py <mean_and_std_healpix.fits> > src/makers/cosmos/galaxy/physics/data/gas/near-clouds.json
The file on disk may be cut off: the shells present are used (69-422 pc in ours).

What is fitted: the map, less the complexes already named (local-ism.json, their Planck masses), less the smooth
floor of the warm layer. That floor is FLOOR times the model's warm layer: the 25th percentile of the map's cells is
.26-.43 of it at every height from 0 to 270 pc. The parts are 3D Gaussians (expectation maximisation on 20 pc cells),
faded out between 320 and 430 pc in the plane, where the model's own layer fades in with the same weight.
The model leaves its gas out over the whole height of that cylinder, but the map ends on a sphere: above it the
target is the model's own layer, so no column loses gas.
"""
import json, sys
import numpy as np

PARTS, FLOOR, FADE = 96, .3, (320., 430.)
# The model's own column at the Sun, tau_V: cold and warm atomic gas, molecular gas; warm layer's rms height and plane, pc.
LAYERS = dict(cold=(.0967, 134.9), warm=(.1111, 225.5), h2=(.0158, 77.))   # column, rms height (pc)
PLANE = -20.8
TAU_V = 2.8 / 1.086   # Zhang+2023 E to A_V (Edenhofer+2024) to optical depth


def nest(ns, x, y, z):
    """HEALPix nested pixel of a unit vector."""
    tt = np.arctan2(y, x) % (2 * np.pi) / (np.pi / 2) % 4
    za, k = abs(z), int(np.log2(ns))
    t1, t2 = ns * (.5 + tt), ns * z * .75
    jp, jm = np.floor(t1 - t2).astype(int), np.floor(t1 + t2).astype(int)
    ip, im = jp // ns, jm // ns
    fe = np.where(ip == im, ip % 4 + 4, np.where(ip < im, ip % 4, im % 4 + 8))
    nt = np.minimum(tt.astype(int), 3)
    tp, tm = tt - nt, ns * np.sqrt(3 * (1 - za))
    a, b = np.minimum((tp * tm).astype(int), ns - 1), np.minimum(((1 - tp) * tm).astype(int), ns - 1)
    eq = za <= 2 / 3
    f = np.where(eq, fe, np.where(z >= 0, nt, nt + 8))
    px = np.where(eq, jm % ns, np.where(z >= 0, ns - 1 - b, a))
    py = np.where(eq, ns - 1 - jp % ns, np.where(z >= 0, ns - 1 - a, b))
    o = np.zeros_like(f)
    for i in range(k): o |= ((px >> i) & 1) << (2 * i) | ((py >> i) & 1) << (2 * i + 1)
    return f * ns * ns + o


def read_map(path, x, y, z):
    """tau_V per pc of the posterior mean; ok = where the file holds it."""
    with open(path, 'rb') as f:
        for _ in range(2):   # two FITS headers: blocks of 2880 bytes, 80 a card
            while not any(b[80 * i:80 * i + 8] == b'END     ' for b in [f.read(2880)] for i in range(36)): pass
        start = f.tell(); f.seek(0, 2); size = f.tell()
    n = 12 * 256 ** 2
    shells = min(516, (size - start) // (4 * n))
    d = np.memmap(path, '>f4', 'r', start, (shells, n))
    edge = 69 * (1250 / 69) ** (np.arange(517) / 516)
    r = np.sqrt(x * x + y * y + z * z)
    ok = (r > 69) & (r < edge[shells])
    i = np.clip(np.searchsorted(edge, r[ok]) - 1, 0, shells - 1)
    pix, v = nest(256, x[ok], y[ok], z[ok] / r[ok]), np.zeros(ok.sum())
    for s in np.unique(i):
        m = i == s
        v[m] = np.asarray(d[s])[pix[m]]
    out = np.zeros(x.shape); out[ok] = v * TAU_V
    return out, ok


def named(x, y, z):
    clouds = json.load(open('src/makers/cosmos/galaxy/physics/data/gas/local-ism.json'))['clouds']
    parts = json.load(open('src/makers/cosmos/galaxy/physics/data/gas/cloud-mixture.json'))
    out = np.zeros(x.shape)
    for c in clouds:
        l, b, pa = np.radians([c['l'], c['b'], c['paDeg']])
        ray = np.array([np.cos(b) * np.cos(l), np.cos(b) * np.sin(l), np.sin(b)])
        east = np.array([-np.sin(l), np.cos(l), 0]); north = np.cross(ray, east)
        axes = np.array([north * np.cos(pa) + east * np.sin(pa), east * np.cos(pa) - north * np.sin(pa), ray])
        big, small = c['dPc'] * np.tan(np.radians([c['majDeg'], c['minDeg']])) / np.sqrt(8 * np.log(2))
        mass, wide = 2 * np.pi * big * small * c['av'] / 1.086, np.array([big, small, small])
        for q in parts[c['name']]:
            at, s = c['dPc'] * ray + np.array(q[1:4]) * wide @ axes, np.maximum(np.array(q[4:7]) * wide, 4)
            e = sum(((x - at[0]) * a[0] + (y - at[1]) * a[1] + (z - at[2]) * a[2]) ** 2 / t ** 2 for a, t in zip(axes, s))
            out += mass * q[0] * np.exp(-e / 2) / ((2 * np.pi) ** 1.5 * s.prod())
    return out


def fit(points, weight, n, steps=20):
    c = points[np.random.default_rng(0).choice(len(weight), n, replace=False, p=weight / weight.sum())].copy()
    for _ in range(8):
        near = ((points[:, None] - c[None]) ** 2).sum(2).argmin(1)
        m = np.bincount(near, weight, n)
        c = np.stack([np.bincount(near, weight * points[:, a], n) for a in range(3)], 1) / np.maximum(m, 1e-9)[:, None]
    m, S = np.maximum(m, 1e-6), np.array([np.eye(3) * 900.] * n)
    for _ in range(steps):
        L = np.empty((len(weight), n))
        for q in range(n):
            d = points - c[q]
            L[:, q] = np.log(m[q]) - .5 * np.einsum('ij,jk,ik->i', d, np.linalg.inv(S[q]), d) - .5 * np.linalg.slogdet(S[q])[1]
        p = np.exp(L - L.max(1, keepdims=True)); p *= weight[:, None] / p.sum(1, keepdims=True)
        m = p.sum(0) + 1e-9; c = p.T @ points / m[:, None]
        for q in range(n):
            d = points - c[q]
            S[q] = (p[:, q, None] * d).T @ d / m[q] + np.eye(3) * 25.   # no part under 5 pc: a quarter of a cell
    return m, c, S


def layer(name, z, open_):
    column, rms = LAYERS[name]; a = np.pi / (2 * np.sqrt(3) * rms)
    return column * a / 2 / np.cosh(a * (z - PLANE)) ** 2 * open_


def fade(d):
    t = np.clip((FADE[1] - d) / (FADE[1] - FADE[0]), 0, 1)
    return t * t * (3 - 2 * t)


if __name__ == '__main__':
    P = 10.
    g = np.arange(-430, 431, P); h = np.arange(-590, 601, P)
    x, y, z = np.meshgrid(g, g, h, indexing='ij'); r, flat = np.sqrt(x * x + y * y + z * z), np.hypot(x, y)
    dust, ok = read_map(sys.argv[1], x, y, z)
    # The Local Bubble holds no layer (local-ism.json: 110 pc in the plane, open to the poles).
    open_ = 1 - .98 * np.exp(-.7 * ((flat / 110) ** 2 + (z / 400) ** 2) ** 4)
    seen = fade(r)
    want = seen * np.where(ok, dust - named(x, y, z) - FLOOR * layer('warm', z, open_), 0).clip(0, None)
    want += (fade(flat) - seen) * (layer('cold', z, open_) + layer('h2', z, open_) + (1 - FLOOR) * layer('warm', z, open_))
    half = lambda f: (lambda q: q.reshape(q.shape[0] // 2, 2, q.shape[1] // 2, 2, q.shape[2] // 2, 2).mean((1, 3, 5)))(f[tuple(slice(0, s // 2 * 2) for s in f.shape)])
    w, X, Y, Z = map(half, (want, x, y, z)); use = w > 0
    m, c, S = fit(np.stack([X[use], Y[use], Z[use]], 1), w[use] * (2 * P) ** 3, PARTS)
    rows = []
    for q in np.argsort(-m):
        v, e = np.linalg.eigh(S[q]); v, e = v[::-1], e[:, ::-1]
        rows.append([round(float(m[q]), 1), *np.round(c[q], 1).tolist(), *np.round(np.sqrt(v), 1).tolist(), *np.round(e[:, 0], 4).tolist(), *np.round(e[:, 1], 4).tolist()])
    print(json.dumps(dict(
        schema='almagest-physics-v1',
        about='Dust clouds within 430 pc of the Sun that are not named complexes, as 3D Gaussians: tau_V pc^2, centre (pc from the Sun: toward the Galactic centre, toward l = 90, north), three sigmas (pc), unit major and second axis. They stand for the cold gas and most of the warm gas of the model near the Sun, which gas-maps.ts leaves out there with the same weight.',
        source='Edenhofer+2024 3D dust map, posterior mean, 69-422 pc (doi:10.5281/zenodo.10658339, CC BY 4.0), fitted by tools/milky-way/near-clouds.py. The map leaves out what lies within 69 pc.',
        fadePc=list(FADE), warmKept=FLOOR)).rstrip('}') + ',\n "parts": [\n  ' + ',\n  '.join(map(json.dumps, rows)) + '\n]}')
