"""Shared film-look statistics for renders and reference photographs.

Usage
  python3 -I tools/film/stats.py bench <benchDir> <out.json>
  python3 -I tools/film/stats.py images <dir> <out.json> [--chart x0,y0,x1,y1,x2,y2,x3,y3]
  python3 -I tools/film/stats.py chart <image> <corners> <out.json>

The same functions measure ColorChecker patches from the bench, chart shots
on real film (four outer patch-centre corners, clockwise from dark skin), and
pixel classes in everyday photos. Everything is CIELAB (D65, sRGB input).
"Balanced" figures remove the grey-patch cast with a diagonal gain in linear
RGB, as a lab scanner's per-frame balance would.
"""
import json
import math
import os
import sys

import numpy as np

SKIN, FOLIAGE, SKY = (0, 1), (3,), (2,)
NEUTRALS = range(18, 24)
GREY = 21  # neutral 5 (.70 D)


def linear(srgb):
    v = np.asarray(srgb, dtype=float)/255.0
    return np.where(v <= .04045, v/12.92, ((v+.055)/1.055)**2.4)


def lab(rgb_linear):
    m = np.array([[.4124564, .3575761, .1804375], [.2126729, .7151522, .0721750], [.0193339, .1191920, .9503041]])
    xyz = rgb_linear @ m.T / np.array([.95047, 1.0, 1.08883])
    f = np.where(xyz > (6/29)**3, np.cbrt(xyz), xyz/(3*(6/29)**2)+4/29)
    return np.stack([116*f[..., 1]-16, 500*(f[..., 0]-f[..., 1]), 200*(f[..., 1]-f[..., 2])], -1)


def hue_chroma(L):
    return float(np.degrees(np.arctan2(L[2], L[1])) % 360), float(math.hypot(L[1], L[2]))


def chart_stats(srgb24):
    lin = linear(srgb24)
    out = {}
    for tag, rgb in (('raw', lin), ('balanced', lin*(lin[GREY].mean()/np.maximum(lin[GREY], 1e-6)))):
        L = lab(rgb)
        s = {
            'neutralAB': [[round(float(L[i, 1]), 2), round(float(L[i, 2]), 2)] for i in NEUTRALS],
            'neutralChroma': round(float(np.mean([math.hypot(L[i, 1], L[i, 2]) for i in NEUTRALS])), 2),
            'greyL': round(float(L[GREY, 0]), 2),
            'chromaMean': round(float(np.mean(np.hypot(L[:18, 1], L[:18, 2]))), 2),
            'lab': [[round(float(x), 2) for x in row] for row in L],
        }
        for name, idx in (('skin', SKIN), ('foliage', FOLIAGE), ('sky', SKY)):
            s[name] = [hue_chroma(L[i]) for i in idx]
        out[tag] = s
    return out


def ramp_stats(srgb24, stops):
    """Display tone curve: log10 Y against stops of scene exposure."""
    Y = linear(srgb24) @ np.array([.2126, .7152, .0722])
    logY = np.log10(np.maximum(Y, 1e-5))
    stops = np.asarray(stops, float)
    slope = np.gradient(logY, stops*math.log10(2))  # display gamma per point
    mid = int(np.argmin(np.abs(stops)))
    peak = float(slope.max())
    # Usable range: where local gamma exceeds 20% of its peak.
    good = np.where(slope > .2*peak)[0]
    return {'Y': [round(float(y), 5) for y in Y], 'gamma': [round(float(g), 3) for g in slope],
            'midGamma': round(float(slope[mid]), 3), 'peakGamma': round(peak, 3),
            'toeStop': float(stops[good[0]]) if len(good) else None,
            'shoulderStop': float(stops[good[-1]]) if len(good) else None,
            'blackY': round(float(Y[0]), 5), 'whiteY': round(float(Y[-1]), 5)}


def bench(directory, dest):
    result = {}
    for name in sorted(os.listdir(directory)):
        if not name.endswith('.json') or name.startswith('summary'):
            continue
        r = json.load(open(os.path.join(directory, name)))
        if 'charts' not in r:
            continue
        s = {'label': r['label'], 'impl': r['impl']}
        s['charts'] = {k: chart_stats(v['srgb']) for k, v in r['charts'].items()}
        s['ramp'] = ramp_stats(r['ramp']['srgb'], r['ramp']['stops'])
        if r.get('grain'):
            g = r['grain']
            s['grain'] = {'rms48': round(g['rms48'], 2), 'datasheet': g['datasheetRms'],
                          'scanSigmaY': round(g['scanY'][1], 5), 'meanY': round(g['scanY'][0], 4),
                          'psd': g['psd']}
        result[r['id']] = s
    json.dump(result, open(dest, 'w'), indent=1)
    return result


def classify(L, h):
    hue = np.degrees(np.arctan2(L[..., 2], L[..., 1])) % 360
    C = np.hypot(L[..., 1], L[..., 2])
    rows = np.arange(L.shape[0])[:, None]*np.ones(L.shape[1])[None, :]
    return {
        'neutral': C < 8,
        'skin': (hue > 25) & (hue < 70) & (L[..., 0] > 30) & (L[..., 0] < 85) & (C > 10) & (C < 45),
        'foliage': (hue > 95) & (hue < 150) & (C > 12),
        'sky': (hue > 220) & (hue < 275) & (C > 8) & (rows < h/3),
    }


def image_stats(path, maxside=1200):
    from PIL import Image
    im = Image.open(path).convert('RGB')
    im.thumbnail((maxside, maxside))
    a = np.asarray(im)
    L = lab(linear(a))
    cls = classify(L, a.shape[0])
    out = {'file': os.path.basename(path), 'size': list(Image.open(path).size)}
    Lm = L[..., 0]
    out['L'] = [round(float(np.percentile(Lm, p)), 2) for p in (1, 5, 50, 95, 99)]
    out['chroma'] = round(float(np.hypot(L[..., 1], L[..., 2]).mean()), 2)
    out['clipped'] = round(float((a.max(-1) > 250).mean()), 4)
    out['crushed'] = round(float((a.max(-1) < 5).mean()), 4)
    for k, m in cls.items():
        n = int(m.sum())
        if n < 200:
            out[k] = None
            continue
        a_, b_ = float(np.median(L[..., 1][m])), float(np.median(L[..., 2][m]))
        out[k] = {'n': n, 'a': round(a_, 2), 'b': round(b_, 2),
                  'hue': round(math.degrees(math.atan2(b_, a_)) % 360, 1),
                  'chroma': round(float(np.median(np.hypot(L[..., 1][m], L[..., 2][m]))), 2)}
    return out


def chart_from_image(path, corners, inset=.28):
    """Patch means from a photographed chart. corners: centres of dark skin,
    bluish green, black and white patches (x,y pairs, clockwise from top left)."""
    from PIL import Image
    a = np.asarray(Image.open(path).convert('RGB')).astype(float)
    (x0, y0), (x1, y1), (x2, y2), (x3, y3) = np.asarray(corners, float).reshape(4, 2)
    means = []
    for i in range(24):
        u, v = (i % 6)/5, (i//6)/3
        cx = (1-u)*(1-v)*x0+u*(1-v)*x1+u*v*x2+(1-u)*v*x3
        cy = (1-u)*(1-v)*y0+u*(1-v)*y1+u*v*y2+(1-u)*v*y3
        r = inset*math.hypot(x1-x0, y1-y0)/5
        patch = a[int(cy-r):int(cy+r), int(cx-r):int(cx+r)].reshape(-1, 3)
        means.append(patch.mean(0))
    return np.array(means)


def summarise(rows):
    def med(key, sub):
        v = [r[key][sub] for r in rows if r.get(key)]
        return round(float(np.median(v)), 2) if v else None
    return {'n': len(rows),
            'neutral_ab': [med('neutral', 'a'), med('neutral', 'b')],
            'skin': [med('skin', 'hue'), med('skin', 'chroma')],
            'foliage': [med('foliage', 'hue'), med('foliage', 'chroma')],
            'sky': [med('sky', 'hue'), med('sky', 'chroma')],
            'chroma': round(float(np.median([r['chroma'] for r in rows])), 2) if rows else None,
            'L': [round(float(np.median([r['L'][i] for r in rows])), 2) for i in range(5)] if rows else None}


if __name__ == '__main__':
    mode = sys.argv[1]
    if mode == 'bench':
        res = bench(sys.argv[2], sys.argv[3])
        for k, v in res.items():
            c = v['charts']['day+0']
            print(k, 'neutralC raw %.1f bal %.1f' % (c['raw']['neutralChroma'], c['balanced']['neutralChroma']),
                  'chroma %.1f' % c['balanced']['chromaMean'], 'midGamma', v['ramp']['midGamma'],
                  'grain', v.get('grain', {}).get('rms48'))
    elif mode == 'images':
        exts = ('.jpg', '.jpeg', '.png', '.tif', '.tiff', '.webp')
        rows = []
        for name in sorted(os.listdir(sys.argv[2])):
            if name.lower().endswith(exts):
                try:
                    rows.append(image_stats(os.path.join(sys.argv[2], name)))
                except Exception as e:  # noqa: BLE001 - skip unreadable files
                    print('skip', name, e)
        json.dump({'summary': summarise(rows), 'images': rows}, open(sys.argv[3], 'w'), indent=1)
        print(json.dumps(summarise(rows)))
    elif mode == 'chart':
        corners = [float(x) for x in sys.argv[3].split(',')]
        s = chart_stats(chart_from_image(sys.argv[2], corners))
        json.dump(s, open(sys.argv[4], 'w'), indent=1)
        print(json.dumps({k: {kk: vv for kk, vv in v.items() if kk != 'lab'} for k, v in s.items()}))
