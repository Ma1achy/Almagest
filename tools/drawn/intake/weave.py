#!/usr/bin/env python3
"""From details at the museum's full scale: how colours lie beside each other, and how much of the layer below shows through the weave. weave.py <folder of details> <cm across>"""
import glob, os, sys
import numpy as np
from PIL import Image
from scipy import ndimage as nd
def lab(rgb):
    c = np.where(rgb <= .04045, rgb / 12.92, ((rgb + .055) / 1.055) ** 2.4); m = c @ np.array([[.4124, .2126, .0193], [.3576, .7152, .1192], [.1805, .0722, .9505]]) / np.array([.9505, 1, 1.089]); f = np.where(m > .008856, np.cbrt(np.maximum(m, 1e-9)), 7.787 * m + 16 / 116); return np.stack([116 * f[..., 1] - 16, 500 * (f[..., 0] - f[..., 1]), 200 * (f[..., 1] - f[..., 2])], -1)
print('%-10s %6s | %-22s | %-28s | %s' % ('picture', 'thread', 'a stroke width apart', 'opposed in hue, of coloured', 'below shows through'))
for f in sorted(glob.glob(os.path.join(sys.argv[1], '*-a.jpg'))):
    im = Image.open(f).convert('RGB'); mm = 14.; n = round(float(sys.argv[2]) * 10 * mm); L = lab(np.asarray(im.resize((n, n), Image.LANCZOS)) / 255.); g = L[..., 0] - nd.gaussian_filter(L[..., 0], 1.2 * mm)
    # Period of the cloth: strongest line of the spectrum between 0.4 and 1.2 mm, along either axis.
    P = np.abs(np.fft.fft2(g * np.outer(np.hanning(n), np.hanning(n)))) ** 2; fr = np.fft.fftfreq(n) * mm; best = (0, 0)
    for A in (P[:, :4].sum(1), P[:4, :].sum(0)):
        s = nd.gaussian_filter1d(A, 1.5); ok = (fr > .8) & (fr < 2.5); r = s / nd.median_filter(s, 41); i = np.argmax(np.where(ok, r, 0)); best = max(best, (r[i], 1 / fr[i]))
    # A smooth colour at the size of a stroke, then pairs one stroke width (6 mm) apart.
    q = np.stack([nd.gaussian_filter(L[..., k], 1. * mm) for k in range(3)], -1); w = int(6 * mm); d = [q[:-w] - q[w:], (q[:, :-w] - q[:, w:])]; dE = np.concatenate([np.sqrt((v ** 2).sum(-1)).ravel()[::97] for v in d]); dL = np.concatenate([np.abs(v[..., 0]).ravel()[::97] for v in d]); m = q.reshape(-1, 3).mean(0); a, b = (q[:-w] - m)[..., 1:].reshape(-1, 2)[::97], (q[w:] - m)[..., 1:].reshape(-1, 2)[::97]; na, nb = np.hypot(*a.T), np.hypot(*b.T); c = (na > 3) & (nb > 3); opp = ((a * b).sum(1)[c] / (na * nb)[c] < 0).mean() if c.sum() > 200 else np.nan
    # Under a stroke: places thread-small (0.3 to 0.9 mm) whose colour leaves the stroke's own by more than 6 while the rest agrees.
    s1 = np.stack([nd.gaussian_filter(L[..., k], .12 * mm) for k in range(3)], -1); mid = np.stack([nd.median_filter(s1[::2, ::2, k], int(1.6 * mm / 2) | 1) for k in range(3)], -1); e = np.sqrt(((s1[::2, ::2] - mid) ** 2 * [.5, 1, 1]).sum(-1)); show = e > 6
    print('%-10s %.2f mm | dE %4.1f, dL %4.1f       | %5.2f                        | %4.1f %% of the area (tenth of tiles most broken: %.0f %%)' % (os.path.basename(f)[:5], best[1], np.median(dE), np.median(dL), opp, 100 * show.mean(), 100 * np.percentile(nd.uniform_filter(show.astype(float), int(10 * mm / 2)), 90)))
