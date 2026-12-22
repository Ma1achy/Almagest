"""Step B: frame cost of rolling renewal from measured lifetimes (life-*.json) and measured costs (bench-*.json).
Projection. Favourable to the cache throughout: free staleness test, free scheduling, no wasted lanes, each segment
allowed its whole lifetime and its own +1% of bad pixels, no work for pixels entering the frame, no fixed cost for a
dispatch over the rays (17 ns measured), fastest of nine timings for the read."""
import json, sys
root = sys.argv[1]; RAYS = 1512 * 945
SP = {'slow': .125, 'normal': 1., 'fast': 4.}
def cross(xs, ys, lim):
    for i in range(1, len(xs)):
        if ys[i] > lim:
            if ys[i-1] >= lim: return max(xs[i-1], 1e-3)
            return xs[i-1] + (lim - ys[i-1]) / (ys[i] - ys[i-1]) * (xs[i] - xs[i-1])
    return 4 * xs[-1]  # never failed in the test: grant four times its length
for view in sys.argv[2:]:
    L = json.load(open(f'{root}/raw/life-{view}-move.json')); J = json.load(open(f'{root}/raw/bench-{view}.json')); B = {**J['med'], **{k: v for k, v in J['lo'].items() if k[0] == 'r'}}
    n = [r['n'] for r in L['d']]; o = lambda k: [r[k]['over2'] for r in L['d']]
    base = o('base'); steps = [L['steps'][2*i] + L['steps'][2*i+1] for i in range(8)]
    full = B['production']; seg = [(full - B['none']) * s / sum(steps) for s in steps]
    strict = [cross(n, o(f'seg{k}'), o(f'seg{k}')[0] + .01) for k in range(8)]
    comp = {K: cross(n, o(f'k{K}'), o(f'k{K}')[0] + .01) for K in (4, 8, 16)}
    y = {0: o('k8'), **{m: o(f'live{m}') for m in range(1, 8)}}
    loose = {m: cross(n, [a - b for a, b in zip(y[m], base)], 0) for m in y}
    # One frame of today's march costs `full`; a partial march near..m is measured, scaled by today's kernel over the probe's.
    near = {0: 0., **{m: (B[f'near{2*m}'] - B['none']) * min(1, full / B['build']) for m in range(1, 7) if f'near{2*m}' in B}}
    print(f"\n### {view}: march {full:.0f} ns/ray = {full*RAYS/1e6:.0f} ms; life by segment (normal frames, +1%) " + ' '.join(f'{x:.2g}' for x in strict))
    print('near-live cost ns/ray ' + ' '.join(f'm{m}:{v:.1f}' for m, v in near.items()))
    print('\n| speed | gate | points per closure | cheapest configuration (K, near live, stored rays) | ns/ray | ms | x over 8 ms |\n|---|---|---|---|---|---|---|')
    for sp, v in SP.items():
        for gate in ('+1% bad pixels', 'no worse than production'):
            for P in (1, 4):
                best = None
                for K in (4, 8, 16):
                    for f in (1, 2, 4):
                        for m in near:
                            if K == 4 and m % 2: continue
                            c = near[m] + B[f'read_k{K}_1in{4 if f > 1 else 1}_tent']
                            for k in range(m, 8):
                                life = strict[k] * (comp[K] / comp[8]) if gate[0] == '+' else loose[m]
                                c += P / f * seg[k] / max(life / v, 1)
                            if best is None or c < best[0]: best = (c, K, m, f)
                c, K, m, f = best; print(f'| {sp} | {gate} | {P} | K{K}, near {m}/8 live, 1/{f} | {c:.1f} | {c*RAYS/1e6:.0f} | {c/5.6:.1f} |')
