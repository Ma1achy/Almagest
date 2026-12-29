"""Print lifetime tables from raw/life-*.json. usage: tables.py <results dir> [view ...]"""
import json, sys, glob, os
root = sys.argv[1]; want = sys.argv[2:]
SPEED = {'slow': .125, 'normal': 1, 'fast': 4}
def cross(xs, ys, lim):
    """First x (log-interpolated) at which y passes lim; None if it never does."""
    for i in range(1, len(xs)):
        if ys[i] > lim:
            if ys[i-1] >= lim: return xs[i-1]
            a = (lim - ys[i-1]) / (ys[i] - ys[i-1]); return xs[i-1] + a * (xs[i] - xs[i-1])
    return None
for f in sorted(glob.glob(root + '/raw/life-*.json')):
    d = json.load(open(f)); tag = os.path.basename(f)[5:-5]
    if want and not any(w in tag for w in want): continue
    n = [r['n'] for r in d['d']]; c = lambda k, m='over2': [r[k][m] for r in d['d']]
    print(f"\n### {tag}\n\nsteps/segment pair " + ' '.join(f'{d["steps"][2*i]+d["steps"][2*i+1]:.1f}' for i in range(8)) + f"  total {sum(d['steps']):.0f}\n")
    print('| arm (median/p99/% over 2) | ' + ' | '.join(f'{x:g}' for x in n) + ' |\n|---' * 1 + '|---' * len(n) + '|')
    arms = ['base', 'point', 'pointself', 'k4', 'k8', 'k16', 'k8mid', 'k8cubic', 'k8freshknots', 'k8n16'] + [f'live{i}' for i in range(1, 8)] + [f'seg{i}' for i in range(8)]
    for a in arms:
        print(f'| {a} | ' + ' | '.join(f"{r[a]['med']}/{r[a]['p99']}/{100*r[a]['over2']:.1f}" for r in d['d']) + ' |')
    print('| alive k8 % | ' + ' | '.join(f"{100*r['k8']['alive']:.1f}" for r in d['d']) + ' |')
    print('| off screen % | ' + ' | '.join(f"{100*r['k8']['miss'][4]:.1f}" for r in d['d']) + ' |')
    print('\n| life in normal frames | +1% pixels over 2 | +5% | as bad as production |\n|---|---|---|---|')
    fmt = lambda x: '>' + f'{n[-1]:g}' if x is None else f'{x:.2g}'
    for a in arms[2:]:
        if a in ('k8mid', 'k8cubic'): continue
        y = c(a); fl = y[0]
        worse = cross(n, [p - q for p, q in zip(y, c('base'))], 0)
        print(f'| {a} | {fmt(cross(n, y, fl + .01))} | {fmt(cross(n, y, fl + .05))} | {fmt(worse)} |')
