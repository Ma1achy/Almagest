"""What the old studies' own programs give for falling, fast flight and the warp bubble, for tests/unit/engine/render/light/lens/view/motion.test.ts. python3 tools/measure/lens/truth/truth_motion.py OLD OUT, where OLD is photoreal/tools/studies/objects of the
branch cloud/relativity-2. Writes motion.json."""
import json, math, os, sys
import numpy as np
OLD, OUT = sys.argv[1], sys.argv[2]; [sys.path.insert(0, os.path.join(OLD, d)) for d in ('compact-objects', 'moving-observer', 'relativity-2')]
import hole as H, observer as O, warp as W
d = np.random.default_rng(3).normal(size=(60, 3)); d /= np.linalg.norm(d, axis=1)[:, None]; o = dict(ways=d.tolist(), flight=[], fall=[], warp=[])
for b in (.1, .7, .9, .9999): v = O.unit([1., .4, -.3]) * b; q, g = O.to_stars(d, v); o['flight'].append(dict(beta=v.tolist(), seen=np.c_[q, g].tolist()))
for a, th, end, rs in ((0., math.radians(80), .02, (8., 2., 1., .3)), (.9, math.radians(77), H.rminus(.9) + .002, (30., 2.2, 1.25, .62)), (.6, 1.25, .21, (6., 3., 1.8, .6))):
    P = H.Path(H.start(60., th, a), a, end)
    for r in rs:
        s = P.at(P.time_of(r)); q, g, k, _ = H.look(s, d, a, 40); h = H.still(s, a); q2, g2, k2, _ = H.look(h, d, a, 40)
        o['fall'].append(dict(a=a, th=th, end=end, r=r, state=s.tolist(), seen=np.c_[np.where(k[:, None], 0, q), g].tolist(), hover=np.c_[np.where(k2[:, None], 0, q2), g2].tolist()))
for v in (.5, .7, 2.): q, g, k = W.view(d, W.steady(v)); o['warp'].append(dict(v=v, seen=np.c_[np.where(k[:, None], 0, q), np.where(k, 0, g)].tolist()))
json.dump(o, open(f'{OUT}/motion.json', 'w'))
