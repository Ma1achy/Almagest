#!/usr/bin/env python3
"""Numbers of the old program for tests/unit/kinds/cosmos/planet-forming-disc/index.test.ts. Run in photoreal/tools/objects/planet-discs-3 of cloud/planet-discs-3, with flow/*.npz of the picture branches in cache/:
PYTHONPATH=. python3 .../reference.py OUT.json"""
import json, sys
from light import *
import scenes
SHAPE, OCT, UM, PACKETS = (72, 48, 64), 3, EYE, 40000
r = lambda a: [float('%.9g' % x) for x in np.asarray(a, float).ravel()]; g = np.random.default_rng(5); out = dict(shape=SHAPE, octaves=OCT, um=UM, packets=PACKETS, kinds={})
out['optics'] = {str(u): r(optics(u)) for u in (.45, .55, .66, 1.22, 1.65, 2.2, 3., 4.44, 7.7, 12.8, 21.)}; s1 = dust.sizes(1250., 2000.); out['sand'] = r(s1)
for k in ('heavy', 'young', 'giants', 'main', 'vortex', 'snow', 'companion', 'infall', 'broken'):
    s = scenes.make(k, shape=SHAPE, octaves=OCT, verbose=False); full = s.G[..., 0] + s.G[..., 1] > 1e-9; ok = np.argwhere(full); c = ok[np.sort(g.choice(len(ok), 300, replace=False))]
    q = dict(cells=c.ravel().tolist(), values=r(s.G[tuple(c.T)]), filled=int(full.sum()), sum=r(s.G.astype(float).sum((0, 1, 2))), star=r(s.star_spec(UM + MIR)), planets=[r(p['pos']) + [p['disc']] for p in s.planets])
    if s.M.shape[0] > 2: i = np.stack([g.integers(0, s.M.shape[0], 60), g.integers(0, s.M.shape[1], 60)]); q.update(at=i.T.ravel().tolist(), gas=r(s.M[tuple(i)]), sand=r(s.D[tuple(i)]))
    J = s.many(UM, PACKETS); i = np.stack([g.integers(0, n, 200) for n in J.shape[:3]]); q.update(jshape=J.shape[:3], jat=i.T.ravel().tolist(), j=r(J[tuple(i)][:, [0, 4, 8, 5, 6, 7]])); out['kinds'][k] = q; print(k, len(ok), flush=True)
out['planet'] = r(s.planet_light({}, UM + MIR)); json.dump(out, open(sys.argv[1], 'w'), separators=(',', ':'))
