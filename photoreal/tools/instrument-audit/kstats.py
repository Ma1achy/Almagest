"""FWHM and encircled energy of kernels written by kernels.ts."""
import json, sys
import numpy as np
from scipy.ndimage import label, map_coordinates

def fwhm(k):
    c = k.shape[0] // 2
    h = 12
    cut = k[c - h:c + h + 1, c - h:c + h + 1]
    g = np.linspace(0, 2 * h, 8 * h + 1)
    up = map_coordinates(cut, np.meshgrid(g, g, indexing='ij'), order=1)
    lab, _ = label(up >= .5 * up.max())
    return 2 * np.sqrt((lab == lab[np.unravel_index(up.argmax(), up.shape)]).sum() / 16 / np.pi)

d = sys.argv[1]
idx = json.load(open(d + '/kernels.json'))
out = {}
for job, ks in idx.items():
    out[job] = []
    for k in ks:
        n = 2 * k['radius'] + 1
        a = np.fromfile(d + '/' + k['file'], '<f8').reshape(n, n)
        y, x = np.mgrid[:n, :n] - k['radius']
        r = np.hypot(x, y) * k['scale']
        ee = {f'{rr}"': float(a[r <= rr].sum()) for rr in (0.1, 0.5, 2.0)}
        out[job].append({'band': k['band'], 'fwhm_arcsec': float(fwhm(a) * k['scale']), **ee})
        print(job, k['band'], round(out[job][-1]['fwhm_arcsec'], 3), {kk: round(v, 3) for kk, v in ee.items()})
json.dump(out, open(d + '/kstats.json', 'w'), indent=1)
