"""Halation at backlit edges (daylight sky or windows against dark objects).

python3 -I tools/studies/film/halation/halo_edge.py <out.json> <image>[:frameMm] [...]

Bright regions: pixels clipped on any channel (max >= 245) in components
spanning >= 1 mm. For dark-side pixels (scan luminance Y < 0.12) at
0.05-0.15, 0.2-0.3 and 0.42-0.58 mm from the bright edge, the CIELAB
mean is compared with dark-side pixels 1.2-1.6 mm away in the same image.
The shift (da*, db*) is the halo tint independent of the subject's own
colour on average; its hue and length are reported, plus raw L*C*h.
Renders of bench 'sky_edge' scenes are measured identically.
"""
import json
import sys

import numpy as np
from PIL import Image
from scipy import ndimage as ndi

sys.path.insert(0, __file__.rsplit('/', 1)[0])
from halo_source import LUT, M, WHITE  # noqa: E402

Image.MAX_IMAGE_PIXELS = 400_000_000
BANDS = {'0.1': (.05, .15), '0.25': (.2, .3), '0.5': (.42, .58)}


def labarr(lin):
    xyz = lin @ M.T/WHITE
    f = np.where(xyz > (6/29)**3, np.cbrt(np.maximum(xyz, 0)), xyz/(3*(6/29)**2)+4/29)
    return np.stack([116*f[..., 1]-16, 500*(f[..., 0]-f[..., 1]), 200*(f[..., 1]-f[..., 2])], -1)


def measure(path, frame_mm, maxside=2400):
    im = Image.open(path).convert('RGB')
    if max(im.size) > maxside:
        im.thumbnail((maxside, maxside))
    a = np.asarray(im)
    h, w, _ = a.shape
    mm = frame_mm/max(w, h)
    sat = a.max(-1) >= 245
    lab_, n = ndi.label(sat)
    if n == 0:
        return None
    boxes = ndi.find_objects(lab_)
    keep = np.zeros(n+1, bool)
    for i, sl in enumerate(boxes):
        keep[i+1] = max(sl[0].stop-sl[0].start, sl[1].stop-sl[1].start)*mm >= 1.0
    bright = keep[lab_]
    if bright.sum() < 50:
        return None
    d = ndi.distance_transform_edt(~bright)*mm
    lin = LUT[a]
    Y = lin @ M[1]
    dark = (Y < .12) & ~sat
    L = labarr(lin)
    ref = dark & (d > 1.2) & (d < 1.6)
    if ref.sum() < 200:
        return None
    base = L[ref].mean(0)
    rec = {'file': path.split('/')[-1], 'px_mm': round(mm, 5), 'bright_frac': round(float(bright.mean()), 4), 'bands': {}}
    for k, (lo, hi) in BANDS.items():
        m = dark & (d > lo) & (d <= hi)
        if m.sum() < 100:
            return None
        v = L[m].mean(0)
        da, db = v[1]-base[1], v[2]-base[2]
        rec['bands'][k] = {'n': int(m.sum()), 'L': round(float(v[0]), 1), 'dL': round(float(v[0]-base[0]), 2),
                           'da': round(float(da), 2), 'db': round(float(db), 2),
                           'hue': round(float(np.degrees(np.arctan2(db, da)) % 360), 1), 'shift': round(float(np.hypot(da, db)), 2)}
    return rec


if __name__ == '__main__':
    out = []
    for spec in sys.argv[2:]:
        p, _, f = spec.rpartition(':') if spec.rsplit(':', 1)[-1].replace('.', '').isdigit() else (spec, '', '36')
        try:
            r = measure(p, float(f))
        except Exception as e:  # noqa: BLE001
            print('skip', p, e, file=sys.stderr)
            continue
        if r:
            out.append(r)
    json.dump(out, open(sys.argv[1], 'w'))
    for k in BANDS:
        if out:
            da = np.median([r['bands'][k]['da'] for r in out]); db = np.median([r['bands'][k]['db'] for r in out])
            print(k, 'n', len(out), 'median da %.2f db %.2f hue %.0f shift %.2f dL %.2f' % (
                da, db, np.degrees(np.arctan2(db, da)) % 360, np.hypot(da, db), np.median([r['bands'][k]['dL'] for r in out])))
