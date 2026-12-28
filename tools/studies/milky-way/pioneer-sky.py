"""Our whole sky at the Sun against Pioneer 10's, in absolute units (pioneer-sky.json).

    python tools/studies/milky-way/pioneer-sky.py --job CHECKOUT/photoreal > sky.json
    node tools/spectrum/parts.mjs OUT sky.json          (one GPU, about 5 minutes)
    python tools/studies/milky-way/pioneer-sky.py OUT

Like for like: stars brighter than V = 6.5 are drawn as points (`faintest`) and left out, as Pioneer's are. A check, never a fit.
"""
import json, os, sys
import numpy as np

here = os.path.dirname(os.path.abspath(__file__)); W, ID = 256, 'pioneer'
# r of the limit: V - r of .15 for sunlike stars, and half the light of a star is a point at 1.5 times the limit's.
FAINTEST = 6.5 - .15 + .44


def mul(a, b):
    x1, y1, z1, w1 = a; x2, y2, z2, w2 = b
    return np.array([w1*x2 + x1*w2 + y1*z2 - z1*y2, w1*y2 - x1*z2 + y1*w2 + z1*x2, w1*z2 + x1*y2 - y1*x2 + z1*w2, w1*w2 - x1*x2 - y1*y2 - z1*z2])


def turn(axis, a): return np.array([*(np.sin(a / 2) * np.array(axis)), np.cos(a / 2)])
base, h = np.array([.5, -.5, .5, .5]), np.pi / 2
cams = {f'h{i}': mul(base, turn((0, 0, -1), i * h)) for i in range(4)}
cams['n'], cams['s'] = mul(base, turn((0, -1, 0), h)), mul(base, turn((0, 1, 0), h))

if sys.argv[1] == '--job':
    print(json.dumps([dict(id=ID, root=sys.argv[2], preset='milky_way', width=W, height=W, settle=6000, faintest=FAINTEST,
        bands=[dict(um=.64, width=.12), dict(um=.55, width=.09), dict(um=.44, width=.08)], parts=['all', 'points', 'scattered', 'young'],
        cameras={k: dict(mode='fly', flyPos=[8.2 / 4.727272, 0, .0044], flyQuat=[float(x) for x in q], flyBankRad=0, fovYDeg=90, flyVel=[0, 0, 0]) for k, q in cams.items()})]))
    sys.exit()

out = sys.argv[1]; ID = sys.argv[2] if len(sys.argv) > 2 else ID
sky = json.load(open(os.path.join(here, 'pioneer-sky.json'))); B, L = np.array(sky['b']), np.array(sky['l'])
g = (np.arange(W) + .5) / W * 2 - 1; gx, gy = np.meshgrid(g, -g); omega = (2 / W) ** 2 / (1 + gx ** 2 + gy ** 2) ** 1.5
lon, lat = [], []
for q in cams.values():
    # Picture axes in the galaxy's frame: right, up, and ahead = -z.
    M = np.array([mul(mul(np.array([*-q[:3], q[3]]), np.array([*e, 0])), q)[:3] for e in np.eye(3)])
    d = gx[..., None] * M[0] + gy[..., None] * M[1] - M[2]; d /= np.linalg.norm(d, axis=-1, keepdims=True)
    lon.append(np.degrees(np.arctan2(d[..., 1], -d[..., 0])).ravel() % 360); lat.append(np.degrees(np.arcsin(d[..., 2])).ravel())
lon, lat, w = np.concatenate(lon), np.concatenate(lat), np.tile(omega.ravel(), len(cams))


def light(part, c, per_sr):
    return np.concatenate([np.fromfile(f'{out}/{ID}-{k}-{part}.f32', 'f4').reshape(3, W, W)[c].ravel() for k in cams]) * 3.631e-6 / w / per_sr   # nMgy a pixel to S10


cells = []
for b in B:
    near = abs(lat - b) < (1.5 if abs(b) < 25 else 3); wide = min(2.5 / np.cos(np.radians(b)), 20)
    cells.append([np.flatnonzero(near & (abs((lon - l + 180) % 360 - 180) < wide)) for l in L])
def grid(v): return np.array([[np.average(v[i], weights=w[i]) for i in row] for row in cells]).T


for name, c, key, nm in (('blue 440 nm', 2, 'blue440', '440'), ('red 640 nm', 0, 'red640', '640')):
    T = np.array([[np.nan if x is None else x for x in r] for r in sky[key]]); unit = sky['jyPerSr'][nm]
    points = light('points', c, unit); part = {p: grid(light(p, c, unit) - points) for p in ('all', 'scattered', 'young')}; ok = np.isfinite(T)
    print(f"\n{name}: our mean sky {np.average(light('all', c, unit), weights=w):.0f} S10, stars over V 6.5 {np.average(points, weights=w):.0f} of it (left out below)")
    print('correlation of ln over the sky %.3f' % np.corrcoef(np.log(part['all'][ok]), np.log(T[ok]))[0, 1])
    print('   b  Pioneer  ours  ratio | scattered  young | scattered: Toller')
    D = sky['diffuse440']
    for j, b in enumerate(B):
        m = ok[:, j]; a = [part[p][m, j].mean() for p in ('all', 'scattered', 'young')]
        print('%4d %7.0f %6.0f %6.2f | %7.1f %7.1f |' % (b, T[m, j].mean(), a[0], a[0] / T[m, j].mean(), a[1], a[2]), '%7.1f' % np.interp(b, D['b'], D['mean']) if c == 2 else '')
    for lo, hi in ((0, 8), (12, 24), (30, 50), (60, 80)):
        j = (abs(B) >= lo) & (abs(B) <= hi); rows = []
        for l0 in (0, 90, 180, 270):
            i = abs((L - l0 + 180) % 360 - 180) <= 40; m = ok & i[:, None] & j[None, :]
            rows.append('l %d %.2f' % (l0, part['all'][m].sum() / T[m].sum()))
        m = ok & j[None, :]; print('|b| %d-%d ours/Pioneer: all %.2f;' % (lo, hi, part['all'][m].sum() / T[m].sum()), ', '.join(rows))
