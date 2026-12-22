"""Step B: frame cost of rolling renewal from measured lifetimes (life-*.json) and costs (bench-*.json).
Each lifetime comes from the arm built with the number of points it is charged for: 1 (`point`, with tent), 16 (`k8n16`)
or 64 (`k8`). Read cost is the median timing of a reader that was never scored as an image, so a lower bound.
Projection. Still free: the staleness test, scheduling, wasted lanes and the 17 ns a dispatch over all rays costs."""
import json, sys
root = sys.argv[1]; RAYS = 1512 * 945; BUDGET = 8e6 / RAYS
SP = {'slow': .125, 'normal': 1., 'fast': 4.}
def cross(xs, ys, lim):
    """First age at which ys passes lim; at most the length of the test."""
    if ys[0] > lim: return 0.
    for i in range(1, len(xs)):
        if ys[i] > lim: return xs[i-1] + (lim - ys[i-1]) / (ys[i] - ys[i-1]) * (xs[i] - xs[i-1])
    return float(xs[-1])
for view in sys.argv[2:]:
    B = json.load(open(f'{root}/raw/bench-{view}.json'))['med']; full = B['production']
    print(f'\n### {view}: march {full:.0f} ns a ray, {full*RAYS/1e6:.0f} ms a frame')
    print('| track | points | % over 2 fresh | production | frames at +1% | frames no worse than production | entering rays, % a frame | ns a ray slow / normal / fast at +1% | same, no worse than production | x over 8 ms, normal |\n|---|---|---|---|---|---|---|---|---|---|')
    for track in ('move', 'rot'):
        try: L = json.load(open(f'{root}/raw/life-{view}-{track}.json'))['d']
        except FileNotFoundError: continue
        n = [r['n'] for r in L]; o = lambda k: [r[k]['over2'] for r in L]; base = o('base')
        steps = json.load(open(f'{root}/raw/life-{view}-{track}.json'))['steps']; steps = [steps[2*i] + steps[2*i+1] for i in range(8)]
        seg = [s / sum(steps) for s in steps]
        i = next((i for i in range(len(n)) if n[i] >= 4), len(n) - 1); miss = max(r['k8']['miss'][7] / r['n'] for r in L[i:])
        for P, arm in ((1, 'point'), (16, 'k8n16'), (64, 'k8')):
            y = o(arm); own = cross(n, y, y[0] + .01); eq = cross(n, [a - b for a, b in zip(y, base)], 0)
            # Segments renewed on their own clocks where the whole frame's gate is met by each segment's own +1%.
            each = [cross(n, o(f'seg{k}'), o(f'seg{k}')[0] + .01) for k in range(8)]
            def cost(life, v, split):
                m = max(life / v, 1) if life else 1
                r = sum(s / max(l * (own / max(cross(n, o('k8'), o('k8')[0] + .01), 1e-9)) / v, 1) for s, l in zip(seg, each)) if split else 1 / m
                return P * full * (r + miss * v) + B['read_k8_1in1_tent']
            a = [min(cost(own, v, False), cost(own, v, True)) for v in SP.values()]; b = [cost(eq, v, False) for v in SP.values()]
            f = lambda c: ' / '.join(f'{x:.3g}' for x in c)
            print(f"| {track} | {P} | {100*y[0]:.2f} | {100*base[0]:.2f} | {own:.3g} | {eq:.3g} | {100*miss:.2f} | {f(a)} | {f(b) if eq else 'never'} | {a[1]/BUDGET:.1f} / {'-' if not eq else format(b[1]/BUDGET, '.1f')} |")
