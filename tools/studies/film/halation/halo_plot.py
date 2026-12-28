"""Radial halation profiles, real vs renders, from tools/studies/film/halation/halo.py outputs.

python3 -I tools/studies/film/halation/halo_plot.py <out.png> <label>=<halo.json>[@minCoreMm] [...]
Panels: red and luminance linear excess over the local background (the
clipped core is 1), and R-G code values, against mm from the core edge,
medians over sources. @minCoreMm keeps only sources whose clipped core radius
is at least that, to compare real and rendered sources of matched size.
Points below three times the median per-ring noise are drawn hollow.
"""
import json
import sys

import matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt  # noqa: E402
import numpy as np  # noqa: E402


def series(path, core):
    src = [s for s in json.load(open(path))['sources'] if s['core_mm'] >= core]
    r, red, lum, rg, noise = [], [], [], [], []
    for i in range(13):
        rows = [s['profile'][i] for s in src if s['profile'][i]]
        if not rows:
            continue
        r.append(rows[0]['r'])
        red.append(np.median([a['excess'][0] for a in rows]))
        lum.append(np.median([a['Y'] for a in rows]))
        rg.append(np.median([a['code'][0]-a['code'][1] for a in rows]))
        noise.append(3*np.median([a['noise'] for a in rows]))
    return [np.array(v) for v in (r, red, lum, rg, noise)], len(src)


fig, ax = plt.subplots(1, 3, figsize=(13, 4))
for arg in sys.argv[2:]:
    label, path = arg.split('=', 1)
    path, _, core = path.partition('@')
    (r, red, lum, rg, noise), n = series(path, float(core or 0))
    style = dict(lw=2.5, color='k') if label.startswith('real') else dict(lw=1.5)
    for a, v in ((ax[0], red), (ax[1], lum)):
        line, = a.semilogy(r, np.maximum(v, 1e-4), label=f'{label} (n={n})', **style)
        weak = v < noise
        a.plot(r[weak], np.maximum(v[weak], 1e-4), 'o', mfc='none', color=line.get_color())
    ax[2].plot(r, rg, label=label, **style)
ax[0].set_title('red linear excess (clipped core = 1)')
ax[1].set_title('luminance linear excess')
for a in ax[:2]:
    a.set_ylim(1e-3, 1.2)
ax[2].set_title('R-G (8-bit code values)')
for a in ax:
    a.set_xlabel('mm on film from the clipped core edge')
    a.set_xlim(0, 1.5)
    a.grid(alpha=.3)
ax[0].legend(fontsize=8)
fig.tight_layout()
fig.savefig(sys.argv[1], dpi=110)
