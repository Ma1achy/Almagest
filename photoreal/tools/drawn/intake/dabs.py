#!/usr/bin/env python3
"""
How dabs of paint are sized, laid and coloured, from photographs of paintings: dabs.py <folder with LIST.csv and pictures>. Numbers only; no picture is written.
Size: the colour of the paint is compared with itself, moved along and across the local grain; where the likeness has fallen to half is half a stroke. Tested on strokes of known size.
"""
import csv, os, re, sys
import numpy as np
from PIL import Image
from scipy import ndimage as nd
def lab(rgb):
    c = np.where(rgb <= .04045, rgb / 12.92, ((rgb + .055) / 1.055) ** 2.4); m = c @ np.array([[.4124, .2126, .0193], [.3576, .7152, .1192], [.1805, .0722, .9505]]); m = m / np.array([.9505, 1, 1.089]); f = np.where(m > .008856, np.cbrt(m), 7.787 * m + 16 / 116); return np.stack([116 * f[..., 1] - 16, 500 * (f[..., 0] - f[..., 1]), 200 * (f[..., 1] - f[..., 2])], -1)
def measure(rgb, mm):
    """mm: pixels a millimetre."""
    L = lab(rgb); broad = np.stack([nd.gaussian_filter(L[..., k], 14 * mm) for k in range(3)], -1); d = L - broad; l = nd.gaussian_filter(L[..., 0], .5 * mm); gy, gx = np.gradient(l); s = 7 * mm
    a, b, c = (nd.gaussian_filter(v, s) for v in (gx * gx, gy * gy, gx * gy)); th = .5 * np.arctan2(2 * c, a - b) + np.pi / 2; coh = np.hypot(a - b, 2 * c) / (a + b + 1e-9); H, W = l.shape; rng = np.random.default_rng(1); n = 60000; m = int(45 * mm); y = rng.integers(m, H - m, n); x = rng.integers(m, W - m, n); t = th[y, x]; ok = coh[y, x] > .3
    half = {}
    for name, da in (('along', 0), ('across', np.pi / 2)):
        curve = []
        for r in np.arange(0, 42, .5):
            u, v = np.cos(t + da) * r * mm, np.sin(t + da) * r * mm; q = np.stack([nd.map_coordinates(d[..., k], [y + v, x + u], order=1) for k in range(3)], -1); p = d[y, x]; num = (p * q).sum(-1)[ok].mean(); curve.append(num / np.sqrt((p * p).sum(-1)[ok].mean() * (q * q).sum(-1)[ok].mean()))
        c0 = np.array(curve); i = int(np.argmax(c0 < .5)) or len(c0) - 1; half[name] = (i - (0.5 - c0[i]) / (c0[i - 1] - c0[i] + 1e-9)) * .5
    turn = np.degrees(th) % 180; turn = np.minimum(turn, 180 - turn); w = coh.ravel()
    level, upright = (w * (turn.ravel() < 25)).sum() / w.sum(), (w * (turn.ravel() > 65)).sum() / w.sum(); inside = d[4:-4, 4:-4]; dark = L[..., 0] < np.percentile(L[..., 0], 12); C = np.cov(inside.reshape(-1, 3)[::17].T); tone = np.sqrt(C[0, 0]); warm = np.sqrt(C[2, 2]); rose = np.sqrt(C[1, 1])
    return dict(wide=2 * half['across'], long=2 * half['along'], level=level, upright=upright, coh=np.median(coh), tone=tone, rose=rose, warm=warm, darkL=L[..., 0][dark].mean(), darka=L[..., 1][dark].mean(), darkb=L[..., 2][dark].mean(), blackest=np.percentile(L[..., 0], .5), midb=np.median(L[..., 2]), chroma=np.median(np.hypot(L[..., 1], L[..., 2])))
def known(wide, long, mm=2.):
    rng = np.random.default_rng(2); a = np.full((900, 1200, 3), .5); yy, xx = np.mgrid[0:900, 0:1200]
    for _ in range(int(2.6 * 900 * 1200 / (wide * long * mm * mm))):
        x, y, t = rng.uniform(0, 1200), rng.uniform(0, 900), rng.normal(0, .25); R = int(long * mm); s = np.s_[max(0, int(y) - R):int(y) + R, max(0, int(x) - R):int(x) + R]; u, v = (xx[s] - x) * np.cos(t) + (yy[s] - y) * np.sin(t), -(xx[s] - x) * np.sin(t) + (yy[s] - y) * np.cos(t); a[s][(abs(u) < long * mm / 2) & (abs(v) < wide * mm / 2)] = np.clip(.5 + rng.normal(0, .1, 3), 0, 1)
    return measure(a, mm)
print('known strokes, mm (wide, long) -> read'); K = []
for w, l in ((3, 10), (5, 15), (5, 30), (8, 24), (12, 40)): r = known(w, l); K.append((w / r['wide'], l / r['long'])); print('  %g x %g -> %.1f x %.1f, level %.2f' % (w, l, r['wide'], r['long'], r['level']))
fw, fl = np.median([k[0] for k in K]), np.median([k[1] for k in K]); print('corrections: wide x %.2f, long x %.2f' % (fw, fl))
print('%-34s %5s %5s %5s | %5s %5s %5s | %5s %5s %5s | %s' % ('picture', 'wide', 'long', 'long/', 'level', 'uprgt', 'coher', 'dL', 'da', 'db', 'darks L a b; blackest; middle b, chroma'))
D = sys.argv[1]
for r in csv.DictReader(open(os.path.join(D, 'LIST.csv'))):
    h, w = (float(v) for v in re.search(r'([\d.]+) [x×] ([\d.]+) cm', r['size']).groups()); im = Image.open(os.path.join(D, r['file'])).convert('RGB'); im = im.resize((round(w * 20), round(h * 20)), Image.LANCZOS); a = np.asarray(im)[30:-30, 30:-30] / 255.; m = measure(a, 2.)
    print('%-34s %5.1f %5.1f %5.1f | %5.2f %5.2f %5.2f | %5.1f %5.1f %5.1f | %.0f %.0f %.0f; %.0f; %.0f, %.0f   width/height of picture %.4f' % (r['title'][:34], m['wide'] * fw, m['long'] * fl, m['long'] * fl / m['wide'] / fw, m['level'], m['upright'], m['coh'], m['tone'], m['rose'], m['warm'], m['darkL'], m['darka'], m['darkb'], m['blackest'], m['midb'], m['chroma'], m['wide'] * fw / 10 / h))
