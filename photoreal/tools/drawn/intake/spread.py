#!/usr/bin/env python3
"""Spread of stroke widths inside one painting: the same half-likeness as dabs.py, but for each 3 cm tile. spread.py <folder with LIST.csv>. First tried on made strokes, all of one width and of mixed widths."""
import csv, os, re, sys
import numpy as np
from PIL import Image
from scipy import ndimage as nd
def widths(L, mm):
    d = np.stack([L[..., k] - nd.gaussian_filter(L[..., k], 14 * mm) for k in range(3)], -1); l = nd.gaussian_filter(L[..., 0], .5 * mm); gy, gx = np.gradient(l); s = 7 * mm; a, b, c = (nd.gaussian_filter(v, s) for v in (gx * gx, gy * gy, gx * gy)); th = .5 * np.arctan2(2 * c, a - b) + np.pi; T = int(30 * mm); m = int(22 * mm); H, W = l.shape; out = []
    rs = np.arange(0, 20, .5)
    for y in range(m, H - m - T, T):
        for x in range(m, W - m - T, T):
            yy, xx = np.mgrid[y:y + T:2, x:x + T:2]; t = th[yy, xx]; p = d[yy, xx]; n0 = (p * p).sum()
            if np.sqrt(n0 / p[..., 0].size) < 2.5: continue
            prev = 1.
            for r in rs[1:]:
                q = np.stack([nd.map_coordinates(d[..., k], [yy + np.sin(t) * r * mm, xx + np.cos(t) * r * mm], order=1) for k in range(3)], -1); v = (p * q).sum() / np.sqrt(n0 * (q * q).sum() + 1e-9)
                if v < .5: out.append(2 * 1.56 * (r - .5 * (.5 - v) / (prev - v + 1e-9))); break
                prev = v
    return np.array(out)
def made(ws, mm=2.):
    rng = np.random.default_rng(3); a = np.full((700, 1000, 3), 50.); yy, xx = np.mgrid[0:700, 0:1000]; per = rng.choice(ws, 60)  # a size for each region, as a painter works
    for _ in range(int(2.6 * 700 * 1000 / np.mean([w * w * 4 * mm * mm for w in ws]))):
        x, y, t = rng.uniform(0, 1000), rng.uniform(0, 700), rng.normal(0, .25); w = per[int(y // 100) * 8 + int(x // 125)] * mm; R = int(4 * w); s = np.s_[max(0, int(y) - R):int(y) + R, max(0, int(x) - R):int(x) + R]; u, v = (xx[s] - x) * np.cos(t) + (yy[s] - y) * np.sin(t), -(xx[s] - x) * np.sin(t) + (yy[s] - y) * np.cos(t); a[s][(abs(u) < 2 * w) & (abs(v) < w / 2)] = 50 + rng.normal(0, 12, 3)
    return widths(a, mm)
from importlib.util import spec_from_file_location, module_from_spec
def lab(rgb):
    c = np.where(rgb <= .04045, rgb / 12.92, ((rgb + .055) / 1.055) ** 2.4); m = c @ np.array([[.4124, .2126, .0193], [.3576, .7152, .1192], [.1805, .0722, .9505]]) / np.array([.9505, 1, 1.089]); f = np.where(m > .008856, np.cbrt(np.maximum(m, 1e-9)), 7.787 * m + 16 / 116); return np.stack([116 * f[..., 1] - 16, 500 * (f[..., 0] - f[..., 1]), 200 * (f[..., 1] - f[..., 2])], -1)
show = lambda n, v: print('%-34s %4d tiles   mm at 10/50/90 %%: %4.1f %4.1f %4.1f   ratio %.1f' % (n, len(v), *np.percentile(v, [10, 50, 90]), np.percentile(v, 90) / np.percentile(v, 10)), flush=True)
show('made, all 6 mm', made([6.])); show('made, 3 to 14 mm', made([3., 5., 8., 14.]))
for r in csv.DictReader(open(os.path.join(sys.argv[1], 'LIST.csv'))):
    h, w = (float(v) for v in re.search(r'([\d.]+) [x×] ([\d.]+) cm', r['size']).groups()); im = Image.open(os.path.join(sys.argv[1], r['file'])).convert('RGB').resize((round(w * 20), round(h * 20)), Image.LANCZOS); show(r['title'][:34], widths(lab(np.asarray(im)[30:-30, 30:-30] / 255.), 2.))
