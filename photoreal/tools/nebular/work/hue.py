"""hue.py DIR IDX: line groups, reddening and clipping of one CPU picture made with PARTS=1"""
import json, sys, numpy as np
sys.path.insert(0, __import__('os').environ['LAB']+'/tmp/bakeoff/nebulae/next/photoreal/tools/nebular/craft')
from tone import show, LUM, stars
d, i = sys.argv[1], sys.argv[2]; m = json.load(open(f'{d}/{i}a.json')); n = m['size']
P = np.fromfile(f'{d}/{i}a.parts', np.float32).reshape(n, n, 21); I = np.fromfile(f'{d}/{i}a.f32', np.float32).reshape(n, n, 3)
y, x = np.mgrid[:n, :n]; r = np.hypot(x + .5 - n / 2, y + .5 - n / 2) * 2 * m['half'] / n / m['meanR']
g = lambda a: P[..., a:a + 3].sum(-1)
hi, hy, lo, st, sc, su = g(0), g(3), g(6), g(9), g(12), g(18)
v = show(I); full = v.max(-1) >= 250; white = v.min(-1) >= 235
print(m['id'], 'mean front', round(m['meanR'], 1), 'pc')
print(' r/R   high/H  NII+OII/H  SII+OI/H  scattered star share  dust in front (V)  at top of range  white  R/G  B/G')
for a, b in [(0, .15), (.15, .3), (.3, .5), (.5, .7), (.7, .9), (.9, 1.1), (1.1, 1.4), (1.4, 1.65)]:
    q = (r >= a) & (r < b); s = lambda z: z[q].sum(); t = s(hi) + s(hy) + s(lo) + s(su) + s(st) + s(sc); c = I[q].sum(0)
    print(f'{a:.2f}-{b:.2f} {s(hi)/s(hy):6.3f} {s(lo)/s(hy):6.3f} {s(su)/s(hy):6.3f} {s(st)/t:8.2f} {P[...,17][q].mean():14.2f} {full[q].mean():16.3f} {white[q].mean():8.3f} {c[0]/c[1]:6.2f} {c[2]/c[1]:5.2f}')
