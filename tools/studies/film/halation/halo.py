"""Halation profiles around clipped highlights, for real scans and renders alike.

python3 -I tools/studies/film/halation/halo.py <out.json> <frameWidthMm> <image> [<image> ...]

For every isolated clipped core (all channels >= 245) the script measures,
from the core's edge outwards in mm on film, the mean sRGB code values and
the linear excess over the local background (median of an outer annulus).
Summary per source:
  core_mm      equivalent core radius
  reach_mm     distance from the core edge at which R-G (code values) falls
               below 12, i.e. where the red/orange fringe stops being visible
  half_mm      distance at which the red linear excess halves from its value
               just outside the core
  gr_ratio     G/R of the linear excess at 0.1, 0.2, 0.4 mm from the edge
  ring         True if the red excess has a local maximum beyond 0.1 mm
The comparison is forward: render the same kind of scene through the model and
run this script on the render, never invert the clipped references.
"""
import json
import sys

import numpy as np
from PIL import Image
from scipy import ndimage as ndi

Image.MAX_IMAGE_PIXELS = 400_000_000
LUT = np.arange(256)/255.0
LUT = np.where(LUT <= .04045, LUT/12.92, ((LUT+.055)/1.055)**2.4)
STEPS = np.array([.025, .05, .075, .1, .15, .2, .3, .4, .6, .8, 1.0, 1.25, 1.5])
BG = (2.0, 2.4)   # background annulus (mm from the core edge)
ISO = 2.0         # no other clipped pixel within this distance


def measure(path, frame_mm, maxside=3000):
    im = Image.open(path).convert('RGB')
    if max(im.size) > maxside:
        im.thumbnail((maxside, maxside))
    a = np.asarray(im).astype(np.int16)
    h, w, _ = a.shape
    mm = frame_mm/max(w, h)
    sat = (a >= 245).all(-1)
    lab, n = ndi.label(sat)
    if n == 0:
        return []
    sizes = ndi.sum(sat, lab, range(1, n+1))
    dist_all = ndi.distance_transform_edt(~sat)*mm
    boxes = ndi.find_objects(lab)
    out = []
    for k in np.argsort(-sizes)[:60]:
        if sizes[k] < 4:
            continue
        sl = boxes[k]
        cy, cx = (sl[0].start+sl[0].stop)//2, (sl[1].start+sl[1].stop)//2
        rad = int(2.5/mm)+(sl[0].stop-sl[0].start)
        y0, y1, x0, x1 = max(0, cy-rad), min(h, cy+rad), max(0, cx-rad), min(w, cx+rad)
        core = lab[y0:y1, x0:x1] == k+1
        others = sat[y0:y1, x0:x1] & ~core
        d = ndi.distance_transform_edt(~core)*mm
        # Isolated: no other clipped pixel within ISO mm of this core.
        if (others & (d < ISO)).any():
            continue
        if min(cy, cx, h-cy, w-cx) < rad//2:
            continue
        patch = a[y0:y1, x0:x1]
        lin = LUT[patch]
        bgmask = (d > BG[0]) & (d < BG[1]) & ~others
        if bgmask.sum() < 20:
            continue
        bg = np.median(lin[bgmask], 0)
        bg8 = np.median(patch[bgmask], 0)
        if bg.mean() > .08:  # night scenes only
            continue
        rows = []
        for lo, hi in zip(np.r_[0, STEPS[:-1]], STEPS):
            m = (d > lo) & (d <= hi) & (dist_all[y0:y1, x0:x1] >= d-1e-6)
            if m.sum() < 3:
                rows.append(None)
                continue
            ex = lin[m].mean(0)-bg
            Y = float(ex @ np.array([.2126, .7152, .0722]))
            # Hue of the mean colour (sRGB code values, CIELAB-free proxy):
            # angle in the R-G / (R+G)/2-B opponent plane, degrees.
            c = patch[m].mean(0)
            hue = float(np.degrees(np.arctan2(np.sqrt(3)*(c[1]-c[2]), 2*c[0]-c[1]-c[2])) % 360)
            rows.append({'r': float((lo+hi)/2), 'code': c.round(1).tolist(),
                         'excess': ex.round(5).tolist(), 'Y': round(Y, 5), 'hue': round(hue, 1),
                         'noise': round(float(lin[m].std(0).mean()/np.sqrt(m.sum())), 5)})
        if any(r is None for r in rows[:6]):
            continue
        rg = np.array([r['code'][0]-r['code'][1] if r else 0 for r in rows])
        red = np.array([r['excess'][0] if r else 0 for r in rows])
        reach = float(STEPS[np.max(np.where(rg >= 12)[0])]) if (rg >= 12).any() else 0.0
        half = next((float(STEPS[i]) for i in range(len(red)) if red[i] < .5*red[0]), None)
        def ratio(i):
            r = rows[i]['excess']
            return round(r[1]/r[0], 3) if r[0] > 1e-4 else None
        out.append({'file': path.split('/')[-1], 'centre': [int(cx), int(cy)], 'core_mm': round(float(np.sqrt(sizes[k]/np.pi))*mm, 4),
                    'bg_code': bg8.round(1).tolist(), 'reach_mm': reach, 'half_mm': half,
                    'gr_ratio': [ratio(3), ratio(5), ratio(7)],
                    'ring': bool(any(red[i] > red[i-1]*1.05 for i in range(4, len(red)) if red[i-1] > 0)),
                    'profile': rows})
    return out


def summary(sources):
    def med(key, f=lambda x: x):
        v = [f(s[key]) for s in sources if s[key] is not None and f(s[key]) is not None]
        return round(float(np.median(v)), 4) if v else None
    small = [s for s in sources if s['core_mm'] < .15]
    large = [s for s in sources if s['core_mm'] >= .15]
    res = {'n': len(sources), 'reach_mm': med('reach_mm'), 'half_mm': med('half_mm'),
           'gr_0.1': med('gr_ratio', lambda g: g[0]), 'gr_0.2': med('gr_ratio', lambda g: g[1]),
           'gr_0.4': med('gr_ratio', lambda g: g[2]),
           'ring_frac': round(float(np.mean([s['ring'] for s in sources])), 3) if sources else None}
    for tag, group in (('small', small), ('large', large)):
        res[tag] = {'n': len(group), 'reach_mm': round(float(np.median([s['reach_mm'] for s in group])), 4) if group else None,
                    'core_mm': round(float(np.median([s['core_mm'] for s in group])), 4) if group else None}
    # Median R-G code-value fringe by distance.
    def prof(key, f):
        return [[float(STEPS[i]), round(float(np.median([f(s['profile'][i]) for s in sources if s['profile'][i]])), 4)]
                for i in range(len(STEPS)) if any(s['profile'][i] for s in sources)]
    # Excess luminance relative to the first ring outside the core, so
    # sources of unknown brightness can be compared by shape.
    res['Yrel_by_r'] = prof('Y', lambda r: r['Y'])
    res['hue_by_r'] = prof('hue', lambda r: r['hue'])
    res['rg_by_r'] = [[float(STEPS[i]), round(float(np.median([s['profile'][i]['code'][0]-s['profile'][i]['code'][1]
                       for s in sources if s['profile'][i]])), 1)] for i in range(len(STEPS))
                      if any(s['profile'][i] for s in sources)]
    return res


if __name__ == '__main__':
    out, frame = sys.argv[1], float(sys.argv[2])
    sources = []
    for p in sys.argv[3:]:
        try:
            sources += measure(p, frame)
        except Exception as e:  # noqa: BLE001 - skip unreadable files
            print('skip', p, e, file=sys.stderr)
    s = summary(sources)
    json.dump({'summary': s, 'sources': sources}, open(out, 'w'))
    print(json.dumps(s))
