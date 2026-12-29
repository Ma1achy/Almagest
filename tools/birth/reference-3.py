#!/usr/bin/env python3
"""Numbers for tests/unit/birth-second.test.ts. In two runs, each with flow/*.npz of the picture branches in cache/:
in planet-discs-2 of cloud/planet-discs-2, its flows widened to 32 bits:  PYTHONPATH=. python3 .../reference-3.py second OUT.json     the second pass's heavy and young discs, its close views, ten seeds, lumps finer than the grid
in planet-discs-3 of cloud/planet-discs-3:  PYTHONPATH=. python3 .../reference-3.py wedge OUT.json      the finer piece of the grid about a near eye"""
import json, math, os, sys
import numpy as np
from light import *
import scenes
r = lambda a: [float('%.9g' % x) for x in np.asarray(a, float).ravel()]; g = np.random.default_rng(8); out = json.load(open(sys.argv[2])) if os.path.exists(sys.argv[2]) else {}; SHAPE = (72, 48, 64)
if sys.argv[1] == 'second':
    from volume import lumps
    out.update(shape=SHAPE, octaves=3, um=EAGLE, kinds={}); k = dict(shape=SHAPE, octaves=3, verbose=False); near = lambda s: s
    make = {'heavy-2': lambda: scenes.heavy(**k), 'young-2': lambda: scenes.young(**k), 'gap-2': lambda: scenes.broken(params=dict(tiltin=0.06, cloud=3e-11, turb=0.42, corr=0.4), **k), 'surface-2': lambda: scenes.main(params=dict(cloud=2e-11, wind=6e-4), **k)}
    for n in range(1, 11): make[f'seed-{n}'] = lambda n=n: scenes.seeded(0x9E3779B97F4A7C15 * n & 0xFFFFFFFFFFFFFFFF, **k)
    for name, f in make.items():
        s = f(); ok = np.argwhere(s.G[..., 0] + s.G[..., 1] > 1e-9); c = ok[np.sort(g.choice(len(ok), 120, replace=False))]
        out['kinds'][name] = dict(cells=c.ravel().tolist(), values=r(s.G[tuple(c.T)]), star=r(s.star_spec(EAGLE + MIR)), planets=[r(p['pos']) + [p['disc']] for p in s.planets], lum=s.lum, teff=s.teff, glow=[[q[0], r([q[1].get(u, q[1]['*']) for u in EAGLE]), r(q[2])] for q in s.glow], **(dict(mass=s.mass, incl=s.incl, flow=s.kind) if name.startswith('seed') else {})); print(name, len(ok), out['kinds'][name].get('flow'), flush=True)
    A = np.stack([g.uniform(1, 5, 40), g.uniform(0, 6.28, 40), g.uniform(-4, 4, 40), g.uniform(.05, .1, 40), g.uniform(0, 30, 40)], 1); out['lumps'] = [r([*a, lumps(*a, 5, 8, 33)]) for a in A]
else:
    s = scenes.make('giants', shape=SHAPE, octaves=3, verbose=False); W = dict(phi=4.8, half=.62, lat=.36, shape=(40, 32, 48), octaves=5); s.zoom(20.7, 119.8, W['phi'], W['half'], lat=W['lat'], shape=W['shape'], octaves=W['octaves'])
    ok = np.argwhere(s.W[..., 0] + s.W[..., 1] > 1e-9); c = ok[np.sort(g.choice(len(ok), 300, replace=False))]; out['wedge'] = dict(r1=20.7, r2=119.8, **W, grid=dict(shape=SHAPE, octaves=3), cells=c.ravel().tolist(), values=r(s.W[tuple(c.T)]))
    pts = []; b = np.empty(4)
    for _ in range(80):
        a = [math.exp(g.uniform(math.log(19), math.log(128))), g.uniform(-.4, .4), g.uniform(4.1, 5.5)]; b[:] = 0; q = read_wedge(s.W, s.w0, *a, b); pts.append(r([*a, q, *(b / q if q > 0 else b)]))
    out['wedge']['read'] = pts; print('wedge', len(ok))
json.dump(out, open(sys.argv[2], 'w'), separators=(',', ':'))
