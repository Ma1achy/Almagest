"""Population numbers beside the published ones: python3 tools/studies/variety/score.py POPULATION.json [MEASURED.json]"""
import json, sys
import numpy as np
P = json.load(open(sys.argv[1])); S = P['shells']; q = lambda v, d=3: [float(f'{x:.{d}g}') for x in np.percentile(v, [5, 25, 50, 75, 95])]
print({k: v for k, v in P.items() if k != 'shells'})
main = [s for s in S if s['id'][0] in 'sb']; D = np.array([2 * s['radiusPc'] for s in main]); L = np.log10([max(s['ha'], 1) for s in main])
print('remnants', len(main), 'D pc', q(D), 'log L(Ha)', q(L, 4))
cut = (L > 34.8) & (L < 37.3); d = np.sort(D[cut]); print('above log L 34.8:', cut.sum(), 'median D', np.median(d).round(1), 'peak', np.histogram(d, np.arange(0, 160, 8))[0].argmax() * 8 + 4)
c = np.searchsorted(d, [17, 50]); g = np.geomspace(17, 50, 12); n = np.searchsorted(d, g); print('slope of N(<D), 17-50 pc', np.polyfit(np.log(g), np.log(np.maximum(n, 1)), 1)[0].round(2), c)
kpc2 = [s for s in main if s['n'] < .3]; print('log slope of D with n', np.polyfit(np.log([s['n'] for s in main]), np.log(D), 1)[0].round(2))
o3 = np.array([s['o3'] / max(s['ha'], 1) * 3 for s in main if s['id'][0] == 's']); print('[O III]/Hb whole objects', q(o3))
ia = sum(int(s['id'][1:].split('.')[0]) >= 0x4000000 and int(s['id'][1:].split('.')[0]) < 0x4000000 + 100000 for s in main); print('Type Ia share', round(ia / len(main), 3))
if 'around' in S[0]:
    def hit(s):
        c = s['around'].get('cloud'); return bool(c) and np.linalg.norm(c['at']) - c['radius'] < 1.1 * s['radiusPc']
    def wall(s):
        c = s['around'].get('cavity'); return bool(c) and c['radius'] > .5 * s['radiusPc']
    f = lambda t: round(float(np.mean([t(s) for s in main])), 3)
    print('touch a cloud', f(hit), ' wind cavity matters', f(wall), ' beside an older one', f(lambda s: 'neighbour' in s['around'] and np.linalg.norm(s['around']['neighbour']['at']) - s['around']['neighbour']['radius'] < 1.1 * s['radiusPc']),
        ' jets', f(lambda s: 'jets' in s['around'] and s['ageKyr'] < 5 or False), ' blowout (gas thins by e within R)', f(lambda s: s['around'].get('slope', {}).get('perPc', 0) * s['radiusPc'] > 1))
print('shares of kinds', {k: sum(s['id'][0] == k for s in S) for k in 'sbpckwo'})
w = [s for s in S if s['id'][0] == 'w']; print('wind bubbles', len(w), 'D', q([2 * s['radiusPc'] for s in w if s['kind'] == 4]), 'mean D', np.mean([2 * s['radiusPc'] for s in w if s['kind'] == 4]).round(1), 'bows', round(sum(s['kind'] == 6 for s in w) / len(w), 3))
