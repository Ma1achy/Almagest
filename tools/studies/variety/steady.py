"""One object through a flight of the whole renderer: its light at every distance, and what a step of 1.5 percent changes.

    python3 tools/studies/variety/steady.py VIEWS.json FRAMEDIR NEAR.json NEARDIR STEP
NEAR: the same flight 1.5 percent nearer, with frames only at every STEP-th place. Light: the first band less the second one's
starlight, inside 1.15 radii less the ring round it, times the distance squared. Change: over the light, after the frame is
scaled to the nearer one's size: what is left is parallax, sharper detail and any jump.
"""
import json, os, sys
import numpy as np
from scipy.ndimage import affine_transform, median_filter
V, F, N, G = (json.load(open(sys.argv[1])), sys.argv[2], json.load(open(sys.argv[3])), sys.argv[4]); step = int(sys.argv[5])
def line(d, v):
    a = np.fromfile(os.path.join(d, v['name'] + '.f32'), 'f4').reshape(3, v['height'], v['width']).astype('f8')
    # Stars are points in both bands: a median over 3 pixels drops most, the ratio of the bands the rest.
    a = np.stack([median_filter(x, 3) for x in a[:2]]); return a[0] - a[1] * np.median(a[0]) / np.median(a[1])
def rings(v):
    h, w = v['height'], v['width']; y, x = np.mgrid[:h, :w]; r = np.hypot(y - (h - 1) / 2, x - (w - 1) / 2)
    R = 0.5 * h / np.tan(np.radians(v['camera']['fovYDeg'] / 2)) / np.sqrt(v['far'] ** 2 - 1); return r, R
first = None
for k, v in enumerate(V):
    x = line(F, v); r, R = rings(v); inside = r < 1.15 * R + 2; ring = (r >= 1.15 * R + 2) & (r < 1.6 * R + 5)
    if 1.15 * R > v['height'] / 2: break
    light = (x[inside] - np.median(x[ring])).sum() * v['far'] ** 2; first = first or light
    out = f"{v['far']:6.2f} radii, {R:5.1f} pixels, light {light / first:.3f}, dust {v['av']} mag"
    if k % step == 0 and k // step < len(N):
        w = N[k // step]; y = line(G, w); z = v['far'] / w['far']; c = (np.array(x.shape) - 1) / 2
        moved = affine_transform(x, [1 / z, 1 / z], offset=c * (1 - 1 / z), order=1); d = np.abs(moved - y)[inside]
        out += f"; 1.5 % nearer: mean change {d.sum() / np.abs(y[inside]).sum():.3f}, largest over the brightest {d.max() / y[inside].max():.3f}"
    print(out)
