"""passes.py <raw dir>: per-pass GPU table by graph position. Own time = end of a pass minus the latest end before it, so overlap counts once."""
import json, sys
from statistics import median as M
D = sys.argv[1]
HEAD = ['clear tiles', 'cull', 'star hierarchy prepare', 'light groups']
TAIL = ['prefix', 'scatter', 'sort', 'raster', 'scene tiles', 'telescope + bloom', 'auto exposure', 'compose']
q = lambda v, p: sorted(v)[int(len(v) * p)]
for v in ('face', 'edge', 'triple', 'sun'):
    for a in ('rest', 'timed'):
        r = sum((json.load(open(f'{D}/rest-{v}-{k}.json'))['arms'][a] for k in (1, 2)), [])
        out, outside = {}, []
        for x in r:
            g, seen = x['gpu'], 0
            mid = len(g) - len(HEAD) - len(TAIL)
            names = HEAD + ['dust'] * mid + TAIL
            t0, last, own = min(p[1] for p in g), 0, {}
            for n, (_, b, e) in zip(names, g):
                b, e = b - t0, e - t0
                own[n] = own.get(n, 0) + max(0, e - max(b, last)); last = max(last, e)
            for n, t in own.items(): out.setdefault(n, []).append(t)
            out.setdefault('GPU span', []).append(last); outside.append(x['ms'] - last)
        print(f"{v:6} {a:5} frame {M(x['ms'] for x in r):5.1f} (quiet {q([x['ms'] for x in r], .1):5.1f})  cpu {M(x['cpu'] for x in r):.1f}  outside GPU {M(outside):.1f}  | " + '  '.join(f'{n} {M(t):.2f} ({q(t, .1):.2f})' for n, t in out.items() if M(t) >= .05))
