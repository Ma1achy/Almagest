"""moving.py <raw dir> <tag> <views...>: every GPU pass of a moving frame in each build (moving.js), median ms. Own time = end of a pass minus the latest end before it, so overlap counts once."""
import json, sys, os
from statistics import median as M, mean
D, tag, views = sys.argv[1], sys.argv[2], sys.argv[3:]
B = ['looks', 'mine', 'now']
def own(gpu):
    out, last = {}, min(p[2] for p in gpu)
    t0 = last
    for label, name, b, e in gpu:
        k = name or label
        out[k] = out.get(k, 0) + max(0, e - max(b, last)); last = max(last, e)
    return out, last - t0
for v in views:
    R = {b: json.load(open(f))['arms'] for b in B if os.path.exists(f := f'{D}/moving-{v}-{tag}-{b}.json')}
    if not R: continue
    q = lambda a, p: sorted(a)[min(len(a) - 1, int(len(a) * p))]
    print(f'== {v}: ' + ' | '.join(b for b in R))
    for arm in ('plain', 'passes', 'split'):
        print(f'  {arm:7} frame median/p95/worst ' + ' | '.join(f"{M(x['ms'] for x in r[arm]):.1f}/{q([x['ms'] for x in r[arm]], .95):.0f}/{max(x['ms'] for x in r[arm]):.0f} cpu {M(x['cpu'] for x in r[arm]):.1f}" for r in R.values()))
    T = {b: [own(x['gpu']) for x in r['split']] for b, r in R.items()}
    print('  GPU from first to last  ' + ' | '.join(f'{M(t for _, t in r):.1f}' for r in T.values()))
    names = []
    for r in T.values():
        for o, _ in r:
            for n in o:
                if n not in names: names.append(n)
    # Median over all frames, and mean with the share of frames a pass runs in: page work comes in bursts.
    for n in names:
        c = [[o.get(n, 0) for o, _ in r] for r in T.values()]
        if max(mean(x) for x in c) < .03: continue
        print(f'  {n[:52]:52} ' + ' | '.join(f'{M(x):5.2f} mean {mean(x):5.2f} worst {max(x):5.1f} in {100 * sum(y > 0 for y in x) // len(x):3d}%' for x in c))
    for what in ('fill', 'swap', 'whole'):
        print(f'  frames with {what}: ' + ' | '.join(str(sum(x[what] > 0 for x in r['split'])) for r in R.values()), end='')
    print()
