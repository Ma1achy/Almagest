#!/usr/bin/env python3
"""As reference.py, for the discs of the second pass; run in planet-discs-2 after it: PYTHONPATH=. python3 .../reference-2.py THE_SAME.json"""
import json, sys
from light import *
import scenes
out = json.load(open(sys.argv[1])); SHAPE, UM = tuple(out['shape']), EAGLE; r = lambda a: [float('%.9g' % x) for x in np.asarray(a, float).ravel()]; g = np.random.default_rng(6)
for k in ('main', 'broken'):
    s = getattr(scenes, k)(shape=SHAPE, octaves=out['octaves'], verbose=False); full = s.G[..., 0] + s.G[..., 1] > 1e-9; ok = np.argwhere(full); c = ok[np.sort(g.choice(len(ok), 300, replace=False))]
    q = dict(cells=c.ravel().tolist(), values=r(s.G[tuple(c.T)]), filled=int(full.sum()), sum=r(s.G.astype(float).sum((0, 1, 2))), star=r(s.star_spec(UM + MIR)), planets=[r(p['pos']) + [p['disc']] for p in s.planets])
    i = np.stack([g.integers(0, s.M.shape[0], 60), g.integers(0, s.M.shape[1], 60)]); q.update(at=i.T.ravel().tolist(), gas=r(s.M[tuple(i)]), sand=r(s.D[tuple(i)]))
    J = s.many(UM, out['packets']); i = np.stack([g.integers(0, n, 200) for n in J.shape[:3]]); q.update(jshape=J.shape[:3], jat=i.T.ravel().tolist(), j=r(J[tuple(i)][:, [0, 4, 8, 5, 6, 7]])); out['kinds'][k + '-2'] = q
out['planet2'] = r(s.planet_light({}, UM + MIR)); json.dump(out, open(sys.argv[1], 'w'), separators=(',', ':'))
