"""Clouds 430-1250 pc from the Sun, from the 3D dust map Bayestar19 (Green+2019, doi:10.7910/DVN/2EJ9TX, CC0).

Run in photoreal: python tools/studies/milky-way/far-clouds.py <bayestar2019.h5> > src/makers/cosmos/galaxy/physics/data/gas/far-clouds.json
A file that was cut off reads too: pieces that are missing count as not covered.

The map covers declinations over -30 degrees: here l = SECTOR, faded over 10 degrees at both ends. Beyond the
near clouds (near-clouds.py) and by the same rule: the map less the named complexes and the smooth floor of the warm
layer, as 3D Gaussians, faded out between 1000 and 1250 pc in the plane while the model's own gas fades in.
Distances in such a map are good to a fifth, so clouds are drawn out toward us. The depth on the sky is kept,
but no cloud may be longer along the line of sight than LONG times its mean width across it.
"""
import importlib.util, json, os, sys
import numpy as np

PARTS, FADE, SECTOR, LONG, CELL = int(os.environ.get('PARTS', 160)), (1000., 1250.), (0., 240.), 1.5, 25.
TAU_V = 2.742 / 1.086   # Bayestar19 unit to A_V (Schlafly & Finkbeiner 2011, R_V 3.1) to optical depth
spec = importlib.util.spec_from_file_location('near', os.path.join(os.path.dirname(os.path.abspath(__file__)), 'near-clouds.py'))
near = importlib.util.module_from_spec(spec); spec.loader.exec_module(near)

if sys.argv[1].endswith('.npy'):   # the table already read out, beside its pixels (scratch only)
    f = np.load(sys.argv[1], mmap_mode='r'); q = np.load(sys.argv[2]); ns, ip = q['ns'].astype(np.int64), q['ip'].astype(np.int64)
else:
    import h5py
    h = h5py.File(sys.argv[1], 'r'); q = h['pixel_info'][:]; ns, ip = q['nside'].astype(np.int64), q['healpix_index'].astype(np.int64)
    d = h['best_fit']; f = np.full(d.shape, np.nan, 'f4'); a, b = d.chunks
    for i in range(0, d.shape[0], a):
        for k in range(0, d.shape[1], b):
            try: f[i:i + a, k:k + b] = d[i:i + a, k:k + b]
            except OSError: pass

step = .5
L, B = np.meshgrid(np.arange(-15, 255, step) + step / 2, np.arange(-60, 60, step) + step / 2, indexing='ij')
L, B = L.ravel(), B.ravel(); l, b = np.radians(L), np.radians(B)
ray = np.stack([np.cos(b) * np.cos(l), np.cos(b) * np.sin(l), np.sin(b)], 1)
key = ns * 10 ** 9 + ip; order = np.argsort(key); key = key[order]; at = np.full(len(L), -1)
for n in np.unique(ns):
    k = n * 10 ** 9 + near.nest(int(n), *ray.T); i = np.clip(np.searchsorted(key, k), 0, len(key) - 1)
    hit = key[i] == k; at[hit] = order[i[hit]]
rows = np.unique(at[at >= 0]); depth = np.zeros((len(L), 120)); depth[at >= 0] = np.asarray(f[rows])[np.searchsorted(rows, at[at >= 0])]
depth = np.nan_to_num(depth) * TAU_V
dist = 10 ** ((4 + .125 * np.arange(120)) / 5 + 1)   # depth out to here

smooth = lambda t: (lambda c: c * c * (3 - 2 * c))(np.clip(t, 0, 1))
def share(flat, l):
    """Weight of the clouds of this map: with the near clouds' share it makes measuredShare in local-ism.ts."""
    side = smooth((l - SECTOR[0]) / 10) * smooth((SECTOR[1] - l) / 10)
    return np.maximum(smooth((FADE[1] - flat) / (FADE[1] - FADE[0])) * side - near.fade(flat), 0)

# Every step of every line of sight puts its depth times its area into a cell.
size = [int(2 * 1300 // CELL)] * 2 + [int(1200 // CELL)]; box = np.zeros(size); low = np.array([-1300, -1300, -600.])
area = np.radians(step) ** 2 * np.cos(b)
for k in range(1, 120):
    if not 300 < dist[k] < 1700: continue
    rise = (depth[:, k] - depth[:, k - 1]).clip(0)
    for u in (.125, .375, .625, .875):   # a step is up to 6 % of the distance: spread it over its length
        d = dist[k - 1] + u * (dist[k] - dist[k - 1]); c = np.floor((ray * d - low) / CELL).astype(int)
        ok = ((c >= 0) & (c < size)).all(1)
        np.add.at(box, tuple(c[ok].T), (rise * area)[ok] * d * d / 4)
g = [low[a] + CELL * (np.arange(size[a]) + .5) for a in range(3)]
x, y, z = np.meshgrid(*g, indexing='ij'); flat = np.hypot(x, y); lon = (np.degrees(np.arctan2(y, x)) + 60) % 360 - 60
keep = share(flat, lon)
want = keep * (box - CELL ** 3 * (near.named(x, y, z) + near.FLOOR * near.layer('warm', z, 1.))).clip(0)
model = keep * CELL ** 3 * (near.layer('cold', z, 1.) + near.layer('h2', z, 1.) + (1 - near.FLOOR) * near.layer('warm', z, 1.))
print('depth times area, pc^2: map %.3g, over floor and complexes %.3g, the layers they stand for %.3g' % ((keep * box).sum(), want.sum(), model.sum()), file=sys.stderr)
use = want > 0; w = want[use]; pts = np.stack([x[use], y[use], z[use]], 1)
cut = np.sort(w)[::-1]; cut = cut[np.searchsorted(np.cumsum(cut), .98 * w.sum())]; big = w >= cut
print('cells', len(w), 'fitted', big.sum(), file=sys.stderr)
m, c, S = near.fit(pts[big], w[big], PARTS); m *= w.sum() / m.sum()
out = []; squeezed = 0
for q in np.argsort(-m):
    u = c[q] / np.linalg.norm(c[q]); cross = np.eye(3) - np.outer(u, u); s2 = u @ S[q] @ u
    wide = np.linalg.det(cross @ S[q] @ cross + np.outer(u, u)) ** .25   # geometric mean of the two widths across
    t = min(1., LONG * wide / np.sqrt(s2)); squeezed += t < 1
    M = np.eye(3) + (t - 1) * np.outer(u, u); v, e = np.linalg.eigh(M @ S[q] @ M); v, e = v[::-1], e[:, ::-1]
    out.append([round(float(m[q]), 1), *np.round(c[q], 1).tolist(), *np.round(np.sqrt(v), 1).tolist(), *np.round(e[:, 0], 4).tolist(), *np.round(e[:, 1], 4).tolist()])
print('shortened along the line of sight:', squeezed, 'of', PARTS, file=sys.stderr)
print(json.dumps(dict(
    schema='almagest-physics-v1',
    about='Dust clouds 430-1250 pc from the Sun that are not named complexes; rows as in near-clouds.json. They stand for the cold gas and most of the warm gas of the model there.',
    source='Bayestar19 3D dust map, best fit (Green+2019, doi:10.7910/DVN/2EJ9TX, CC0), fitted by tools/milky-way/far-clouds.py.',
    fadePc=list(FADE), sectorDeg=list(SECTOR))).rstrip('}') + ',\n "parts": [\n  ' + ',\n  '.join(map(json.dumps, out)) + '\n]}')
