"""Rays of the old metrics study's own tracer, for tests/unit/engine/simulate/light/lens/metric/index.test.ts: python3 tools/measure/lens/truth/truth_metrics.py OLD OUT, where OLD is photoreal/tools/objects/metrics of the branch cloud/metrics. Writes metric.json."""
import json, math, sys
import numpy as np
OLD, OUT = sys.argv[1], sys.argv[2]; sys.path.insert(0, OLD)
import sheets as Z, spacetimes as S, trace as T, draw as D
d = T.image_dirs(12, 7, 22., 50.).reshape(-1, 3); wide = np.random.default_rng(5).normal(size=(60, 3)); wide /= np.linalg.norm(wide, axis=1)[:, None]; o = dict(near=d.tolist(), wide=wide.tolist(), cases=[])
send = T.launch


def case(name, m, x, dirs, disc=None, surface=None, t=0., tol=1e-6, **k):
    Y = send(m, x, d if dirs == 'near' else wide, t=t, **k); c = m.P[0] if m.kind < 20 else 0; f = lambda q: (q + math.sqrt(q * q + 4 * c)) / 2
    R = T.trace(m, Y, tol, nh=3, disc=(f(disc.r[0]), f(disc.r[-1])) if disc else (0, 0), surface=surface or (0, 0), steps=3000); hits = []; g = 1 / np.maximum(Y[:, 4], 1e-9) if m.flat else np.ones(len(Y))
    if surface:
        on = R.status == T.SURFACE; g[on] = D.surface_shift(m, R, on, None); y = R.y[on][:, 1:4]; R.dir[on] = y / np.linalg.norm(y, axis=1)[:, None]
    for i in range(len(Y)):
        q = []
        for h in R.hits[i]:
            if disc is None or h[0] <= 0: continue
            r = h[0] - c / h[0]; q += [r, h[1], 1 / (np.interp(r, disc.r, disc.ut) * (h[3] + np.interp(r, disc.r, disc.w) * h[4]))]
        hits.append([float('%.7g' % v) for v in q])
    o['cases'].append(dict(name=name, kind=m.kind, p=m.P.tolist(), flat=bool(m.flat), dirs=dirs, x=list(map(float, x)), status=R.status.tolist(), dir=np.round(R.dir, 9).tolist(), g=[float('%.9g' % v) for v in g], hits=hits, disc=[[float(disc.r[i]), float((disc.T[i] / 38000) ** 4)] for i in (0, 100, 300, 599)] if disc else None))
    print(name, np.bincount(R.status, minlength=5), flush=True)


for n in (Z.CASES if len(sys.argv) < 4 else sys.argv[3:]):
    m = Z.metric(n); disc = D.Disc(m, **Z.CASES[n][4]); case(n, m, T.place(m, 50., math.radians(80.)), 'near', disc)
m = S.pd_record(1., .6, 0., chart=-1.)
for r in (6., 3., 1.2, .6): case('fall %g' % r, m, T.place(m, r, 1.25), 'wide', frame='fall')
m = S.kerr(.95)
case('beside, carried', m, T.place(m, 5., math.pi / 2), 'wide', frame='zamo'); case('beside, in orbit', m, T.place(m, 5., math.pi / 2), 'wide', frame='circular', omega=1 / (5**1.5 + .95)); case('beside, hovering', m, T.place(m, 5., math.pi / 2), 'wide')
m = S.wormhole(1.); c = m.P[0]
for l in (4., 0., -4.): rho = (l + math.sqrt(l * l + 4 * c)) / 2; case('ellis at %g' % l, m, rho * np.array([math.sin(1.35), 0, math.cos(1.35)]), 'wide')
q = [[-6, 0, 0, .5], [6, 0, 0, .5]]; case('two at rest', S.weak(q), T.place(S.weak(q), 50., math.radians(80.), 1.2), 'near'); case('two charged', S.majumdar_papapetrou(q), T.place(S.weak(q), 50., math.radians(80.), 1.2), 'near')
m = S.binary(d=12., phase=-1.2); case('two in orbit', m, T.place(m, 50., math.radians(80.)), 'near'); m = S.vaidya(1., 1.6, 15., 4.); case('growing', m, T.place(m, 50., math.radians(80.)), 'near', t=60.)
m = S.quasi_kerr(.25, .4); m.surface_omega = .025; case('star', m, T.place(m, 60., math.radians(75.)), 'near', surface=(4.5, -.1))
json.dump(o, open(f'{OUT}/metric.json', 'w'), separators=(',', ':'))
