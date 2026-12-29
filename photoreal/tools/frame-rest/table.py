"""table.py <raw dir>: per-pass medians, CPU, and what each slow frame held. Reads rest-*.json, trace-*.json, system.jsonl."""
import json, glob, os, sys
from statistics import median
R = sys.argv[1]; sysl = [json.loads(l) for l in open(f'{R}/system.jsonl')]
q3 = lambda a: '/'.join(str(round(x)) for x in (median(a), sorted(a)[int(.95 * len(a))], max(a)))
def others(a, b):
    g, v, top = {}, {}, []
    for s in sysl:
        o = min(b, s['b']) - max(a, s['a'])
        if o > 0:
            for k, x in s['gpu'].items(): g[k] = g.get(k, 0) + x * o / (b - a)
            for k, x in s['vm'].items(): v[k] = v.get(k, 0) + x * o / (s['b'] - s['a'])
            top = [t for t in s['top'] if t[1] > 60]; load = s['load']
    return g, v, top
def trace(f):
    if not os.path.exists(f): return {}, []
    ev = json.load(open(f))['traceEvents']; names = {(e['pid'], e['tid']): e['args'].get('name') for e in ev if e.get('name') == 'thread_name'}
    m = {e['name']: e['ts'] / 1e3 for e in ev if 'blink.user_timing' in e.get('cat', '') and e['name'][:1] == 'f' and e['name'][1:].isdigit()}
    return m, [(e['ts'] / 1e3, e.get('dur', 0) / 1e3, e['name'], names.get((e['pid'], e['tid']), '?')) for e in ev if e.get('ph') == 'X' and e.get('dur', 0) > 2000]
for v in ('face', 'edge', 'close', 'triple', 'sun'):
    F = sorted(glob.glob(f'{R}/rest-{v}-[12].json')); J = [json.load(open(f)) for f in F]
    if not J: continue
    print(f'\n=== {v}')
    for a in ('plain', 'timed', 'rest'):
        A = [j['arms'][a] for j in J if a in j['arms']]
        if not A: continue
        r = sum(A, []); print(f'{a:6}', 'ms', q3([x['ms'] for x in r]), 'runs', [q3([x['ms'] for x in y]) for y in A], 'cpu', q3([x['cpu'] for x in r]), 'paged', sum(x['paged'] for x in r), '/', len(r))
        st = [x['stages'] for x in r if x['stages']]; print('       cpu stages', {k: round(median(s[k] for s in st), 2) for k in st[0]})
        if 'gpu' in r[0]:
            by = {}
            for x in r:
                f = {}
                for l, b, e in x['gpu']: f[l] = f.get(l, 0) + e - b
                for l, t in f.items(): by.setdefault(l, []).append(t)
            sp = [max(e for _, _, e in x['gpu']) - min(b for _, b, _ in x['gpu']) for x in r]; su = [sum(e - b for _, b, e in x['gpu']) for x in r]
            print('       gpu span', q3(sp), 'sum of passes', q3(su), 'outside gpu span', q3([x['ms'] - s for x, s in zip(r, sp)]))
            for l, t in sorted(by.items(), key=lambda z: -median(z[1]) * len(z[1])):
                if median(t) * len(t) / len(r) > .15 or max(t) > 20: print(f'       {median(t):7.2f} {sorted(t)[int(.95*len(t))]:7.2f} {max(t):7.1f}  x{len(t)/len(r):.2f}  {l[:110]}')
    for f, j in zip(F, J):
        for a in ('plain', 'timed', 'rest'):
            r = j['arms'].get(a) or []; 
            if not r: continue
            m = median(x['ms'] for x in r); med = {}
            if a != 'plain':
                for x in r:
                    for l, b, e in x['gpu']: med.setdefault(l, []).append(e - b)
                med = {l: median(t) for l, t in med.items()}
            marks, ev = trace(f'{R}/trace-{v}-{f[-6]}-{a}.json') if a != 'plain' else ({}, [])
            for i, x in enumerate(r):
                if x['ms'] < m + max(35, .6 * m): continue
                g, s, top = others(x['at'], x['at'] + x['ms']); n = [f"slow {v}{f[-6]} {a} f{i+1} {x['ms']:.0f} (med {m:.0f}) at {x['at']:.0f}", f"cpu {x['cpu']:.0f}"]
                if x['page']: n.append('PAGE START' if x['page'][2] == 1 else f"page {x['page'][2]}/{x['page'][3]}")
                if x['made']: n.append('made ' + ','.join(sorted(set(x['made']))))
                if x['heap'] < -5e5: n.append(f"heap {x['heap']/1e6:.0f} MB")
                n.append(f"wrote {x['bytes']/1e6:.1f} MB")
                if 'gpu' in x:
                    b0, e1 = min(b for _, b, _ in x['gpu']), max(e for _, _, e in x['gpu']); su = sum(e - b for _, b, e in x['gpu'])
                    big = sorted(((e - b - med[l], l) for l, b, e in x['gpu']), reverse=True)[:2]
                    n.append(f"gpu span {e1-b0:.0f} busy {su:.0f} waiting outside {x['ms']-x['cpu']-(e1-b0):.0f}; grew: " + ', '.join(f'{l[:34]} +{d:.0f}' for d, l in big if d > 5))
                n.append('gpu by others ' + (', '.join(f'{k.split(" ",1)[1][:22]} {y:.2f}' for k, y in sorted(g.items(), key=lambda z: -z[1]) if y > .05) or 'none') + f"; swap in {s.get('Swapins',0):.0f} out {s.get('Swapouts',0):.0f} decompress {s.get('Decompressions',0):.0f}")
                if top: n.append('cpu ' + ', '.join(f'{t[2]} {t[1]:.0f}%' for t in top[:3]))
                k = f'f{i+1}'
                if k in marks:
                    t0 = marks[k]; hit = sorted(((min(t + d, t0 + x['ms']) - max(t, t0), nm, th) for t, d, nm, th in ev if t < t0 + x['ms'] and t + d > t0), reverse=True)
                    seen, out = set(), []
                    for d, nm, th in hit:
                        if d > 5 and nm not in seen: seen.add(nm); out.append(f'{th}:{nm} {d:.0f}')
                    n.append('trace ' + '; '.join(out[:6]))
                print(' | '.join(n))
    c = [j['cells'] for j in J if 'cells' in j]
    for x in c: print('light grid fill ms', {k: (round(median(y['ms']), 2), round(min(y['ms']), 2), y['size']) for k, y in x.items()})
