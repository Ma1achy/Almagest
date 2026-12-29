"""cpu.py <profile-*.json> [frames=300] [root=render]: ms per frame below <root>, by function: own time and time with what it calls."""
import json, sys
p = json.load(open(sys.argv[1])); n = int(sys.argv[2]) if len(sys.argv) > 2 else 300; root = sys.argv[3] if len(sys.argv) > 3 else 'render'
N = {x['id']: x for x in p['nodes']}; up = {c: x['id'] for x in p['nodes'] for c in x.get('children', [])}; own, all_ = {}, {}; total = 0
for i, dt in zip(p['samples'], p['timeDeltas']):
    names, k = [], i
    while k in N: names.append(N[k]['callFrame']['functionName'] or '?'); k = up.get(k)
    if root not in names: continue
    names = names[:names.index(root) + 1]; total += dt; own[names[0]] = own.get(names[0], 0) + dt
    for f in set(names): all_[f] = all_.get(f, 0) + dt
print(f'{root}: {total / 1e3 / n:.2f} ms a frame')
for t, d in (('with calls', all_), ('own', own)): print(t, '  '.join(f'{k} {v / 1e3 / n:.2f}' for k, v in sorted(d.items(), key=lambda x: -x[1])[:28]))
