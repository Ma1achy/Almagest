"""Numbers of the old films for tests/unit/lens/films.test.ts: python3 tools/lens/truth_films.py OLD OUT, where OLD is photoreal/tools/objects of the branch cloud/relativity-2. Writes films.json: radius, way of looking and width of the picture
at 60 even steps of a fall without spin and with .9, and the speeds of the rocket and the bubble at 60 steps."""
import json, math, os, sys
import numpy as np
OLD, OUT = sys.argv[1], sys.argv[2]; [sys.path.insert(0, os.path.join(OLD, d)) for d in ('compact-objects', 'moving-observer', 'relativity-2')]
import films as M, hole as H
def fall(a, rend, keys, n=60, r0=40.):
    off = H.rminus(a) if a else 0.; K = np.array(keys, float); lk = -np.log(K[:, 0] - off); o = []
    for i in range(n): r = off + math.exp(math.log(r0 - off) + i / (n - 1) * math.log((rend * 1.0001 - off) / (r0 - off))); x = -math.log(r - off); o.append([r, *(float(M.keyed(x, lk, K[:, j])) for j in (1, 2, 3))])
    return o
json.dump(dict(round=fall(0., .016, M.ROUND), spin=fall(.9, H.rminus(.9) + .0025, M.SPIN), trip=[M.ftl_plan(i / 59)[:2] for i in range(60)]), open(f'{OUT}/films.json', 'w'), separators=(',', ':'))
