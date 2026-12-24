#!/usr/bin/env python3
"""How long does a stroke take to come and go? coming.py <trace-000.json> <trace-001.json> ...
Weight is a stroke's painted area against its own full area. Counted: frames from the last one without it (under 0.05) to the first at 0.9 or more, and the same way out."""
import json, sys
import numpy as np
W, H, B = 640, 448, 24
S = {}
for f, p in enumerate(sys.argv[1:]):
    for id_, kind, w, x, y in json.load(open(p)): S.setdefault((id_, kind), {})[f] = (w, x, y)
n = len(sys.argv) - 1; groups = {}
for (id_, kind), a in S.items():
    w = np.array([a[f][0] if f in a else 0. for f in range(n)]); g = 'outline %d' % kind if kind > 8 else ('thing' if kind > 3 else 'page or disc') + ', coat %d' % (kind % 4); r = groups.setdefault(g, dict(n=0, t=[], jump=[], cut=0)); r['n'] += 1
    near = any(x < B or y < B or x > W - B or y > H - B for _, x, y in a.values())
    if near: r['cut'] += 1; continue
    r['jump'].append(np.abs(np.diff(w)).max() if n > 1 else 0)
    for q in (w, w[::-1]):
        i = 0
        while i < n - 1:
            if q[i] < .05 and q[i + 1] >= .05:
                j = i + 1
                while j < n and q[j] < .9 and q[j] >= .05: j += 1
                if j < n and q[j] >= .9: r['t'].append(j - i)
                i = j
            else: i += 1
print('%-22s %7s %9s %6s %6s %6s %18s' % ('strokes', 'seen', 'came+went', 'median', 'least', 'most', 'change a frame>.5'))
for g in sorted(groups): r = groups[g]; t = r['t']; print('%-22s %7d %9d %6s %6s %6s %17.1f %%' % (g, r['n'], len(t), *((int(np.median(t)), min(t), max(t)) if t else ('-',) * 3), 100 * np.mean(np.array(r['jump']) > .5) if r['jump'] else 0))
