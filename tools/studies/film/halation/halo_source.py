"""Source-aware halation measurement for real scans and bench renders alike.

python3 -I tools/studies/film/halation/halo_source.py <out.json> <image>[:frameMm] [...] [--tiles <dir>]

Differences from halo.py (kept for the 800T fit history):
  * Cores are clipped on ANY channel (max >= 245), so red neon, tail lights,
    signals and sodium lamps that clip in one or two channels are found.
    The core colour (mean code of the core and of its 0-0.03 mm rim) is kept.
  * Extended sources (tubes, windows, backlit edges) are measured by distance
    from the core edge, so the profile is perpendicular to a line or edge.
    Each ring pixel belongs to its nearest core (Voronoi); a core is skipped
    only if another core lies within NEAR mm.
  * Daylight scenes are kept (scene='day' when the background is bright).
  * Hue and chroma are CIELAB (D65 sRGB) at 0.1, 0.25 and 0.5 mm, both of the
    raw ring colour and of the background-subtracted linear excess, the
    latter rescaled to Y = 0.18 so its chroma measures the halo's own
    saturation regardless of brightness.
With --tiles, writes a context tile (8 mm square, 192 px) per source for
classification by source type.
"""
import json
import sys

import numpy as np
from PIL import Image
from scipy import ndimage as ndi

Image.MAX_IMAGE_PIXELS = 400_000_000
LUT = np.arange(256)/255.0
LUT = np.where(LUT <= .04045, LUT/12.92, ((LUT+.055)/1.055)**2.4)
RINGS = {'0.1': (.075, .125), '0.25': (.2, .3), '0.5': (.42, .58)}
STEPS = np.array([.025, .05, .075, .1, .15, .2, .25, .3, .4, .5, .6, .8, 1.0])
BG = (1.2, 1.6)   # background annulus, mm from the core edge
NEAR = 1.0        # another core within this distance spoils the rings
M = np.array([[.4124, .3576, .1805], [.2126, .7152, .0722], [.0193, .1192, .9505]])
WHITE = M.sum(1)


def lab(rgb_lin):
    xyz = M @ np.asarray(rgb_lin, float)/WHITE
    f = np.where(xyz > (6/29)**3, np.cbrt(np.maximum(xyz, 0)), xyz/(3*(6/29)**2)+4/29)
    L, a, b = 116*f[1]-16, 500*(f[0]-f[1]), 200*(f[1]-f[2])
    return float(L), float(np.hypot(a, b)), float(np.degrees(np.arctan2(b, a)) % 360)


def excess_lab(ex):
    Y = float(M[1] @ ex)
    if Y <= 1e-5:
        return None
    return lab(np.maximum(ex*.18/Y, 0))


def measure(path, frame_mm, maxside=3000, tiles=None, emitter=None):
    im = Image.open(path).convert('RGB')
    if max(im.size) > maxside:
        im.thumbnail((maxside, maxside))
    a = np.asarray(im).astype(np.int16)
    h, w, _ = a.shape
    mm = frame_mm/max(w, h)
    sat = a.max(-1) >= 245
    lab_, n = ndi.label(sat)
    if n == 0:
        return []
    # On the synthetic bench the emitter position is known. Avoid counting
    # grain islands, clipped rings or the inactive traffic lights as sources.
    if emitter is not None:
        component = lab_[emitter]
        if not component:
            return []
        sat = lab_ == component
        lab_, n = ndi.label(sat)
    sizes = ndi.sum(sat, lab_, range(1, n+1))
    dist_all = ndi.distance_transform_edt(~sat)*mm
    boxes = ndi.find_objects(lab_)
    out = []
    lin_all = None
    for k in np.argsort(-sizes)[:80]:
        if sizes[k] < 4:
            continue
        sl = boxes[k]
        ext = max(sl[0].stop-sl[0].start, sl[1].stop-sl[1].start)
        if ext*mm > 6:  # sky, large windows: no meaningful ring statistics
            continue
        pad = int(1.8/mm)
        y0, y1 = max(0, sl[0].start-pad), min(h, sl[0].stop+pad)
        x0, x1 = max(0, sl[1].start-pad), min(w, sl[1].stop+pad)
        if y0 == 0 or x0 == 0 or y1 == h or x1 == w:
            continue
        core = lab_[y0:y1, x0:x1] == k+1
        others = sat[y0:y1, x0:x1] & ~core
        d = ndi.distance_transform_edt(~core)*mm
        if (others & (d < NEAR)).any():
            continue
        patch = a[y0:y1, x0:x1]
        lin = LUT[patch]
        mine = dist_all[y0:y1, x0:x1] >= d-1e-6
        bgmask = (d > BG[0]) & (d < BG[1]) & mine
        if bgmask.sum() < 20:
            continue
        bg = np.median(lin[bgmask], 0)
        scene = 'night' if M[1] @ bg < .05 else 'day'
        rim = (d > 0) & (d <= .03) & mine
        core_code = patch[core].mean(0)
        rim_code = patch[rim].mean(0) if rim.any() else core_code
        rec = {'file': path.split('/')[-1], 'centre': [int((sl[1].start+sl[1].stop)//2), int((sl[0].start+sl[0].stop)//2)],
               'core_mm': round(float(np.sqrt(sizes[k]/np.pi))*mm, 4), 'px_mm': round(mm, 5), 'long_px': int(max(w, h)),
               'elong': round(float(ext/max(1, 2*np.sqrt(sizes[k]/np.pi))), 2),
               'core_code': core_code.round(1).tolist(), 'rim_code': rim_code.round(1).tolist(),
               'bg_code': np.median(patch[bgmask], 0).round(1).tolist(), 'bg_Y': round(float(M[1] @ bg), 5),
               'scene': scene, 'rings': {}, 'profile': []}
        ok = True
        for name, (lo, hi) in RINGS.items():
            m = (d > lo) & (d <= hi) & mine
            if m.sum() < 6:
                ok = False
                break
            mean = lin[m].mean(0)
            ex = mean-bg
            rec['rings'][name] = {'raw': [round(v, 2) for v in lab(mean)], 'excess': ex.round(5).tolist(),
                                  'ex_lab': [round(v, 2) for v in excess_lab(ex)] if excess_lab(ex) else None,
                                  'Yex': round(float(M[1] @ ex), 5)}
        if not ok:
            continue
        for lo, hi in zip(np.r_[0, STEPS[:-1]], STEPS):
            m = (d > lo) & (d <= hi) & mine
            rec['profile'].append([round(float((lo+hi)/2), 4)] + ((lin[m].mean(0)-bg).round(5).tolist() if m.sum() >= 3 else [None]*3))
        if tiles is not None:
            half = int(4/mm)
            cy, cx = rec['centre'][1], rec['centre'][0]
            t = im.crop((cx-half, cy-half, cx+half, cy+half)).resize((192, 192))
            rec['tile'] = f"{tiles}/{len(tiles_index)}.png"
            t.save(rec['tile'])
            tiles_index.append(rec['tile'])
        out.append(rec)
    return out


tiles_index = []

if __name__ == '__main__':
    args = sys.argv[1:]
    tiles = None
    if '--tiles' in args:
        i = args.index('--tiles')
        tiles = args[i+1]
        del args[i:i+2]
    out = args[0]
    sources = []
    for spec in args[1:]:
        p, _, f = spec.rpartition(':') if spec.rsplit(':', 1)[-1].replace('.', '').isdigit() else (spec, '', '36')
        try:
            sources += measure(p, float(f), tiles=tiles)
        except Exception as e:  # noqa: BLE001 - skip unreadable files
            print('skip', p, e, file=sys.stderr)
    json.dump(sources, open(out, 'w'))
    print(len(sources), 'sources')
