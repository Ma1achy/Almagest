"""Display tone statistics of rendered frames and reference images.

The display-referred statistics match tools/refs/stats.py (tone_curves.json
on arch/ref-library): sRGB-encoded Rec.709 luma percentiles at <=1024 px,
clipped and crushed fractions, saturation by luma. Added here:

  floor      median / peak of linear luma after star removal (a 2 px open
             then 9 px median at 640 px wide). Fog lifts it; references:
             owner target 0.095, ESO Fitzsimmons 0.117, potw1835a 0.161.
  clip_rgb   fraction of pixels with each channel >= 254/255.
  dr_stops   log2(linear p99.5 / linear p1), the displayed range in stops
             between the sky floor and the highlights (8-bit floor 1/255).
  chroma_hi  mean saturation in the top luma decile over that in the
             middle (deciles 4-6). Below ~0.5 highlights wash to white.

usage: python metrics.py [--crop x0,y0,x1,y1 (fractions)] img... -> JSON lines
"""
import json
import sys

import numpy as np
from PIL import Image
from scipy import ndimage

Image.MAX_IMAGE_PIXELS = None
LIN = np.array([0.2126, 0.7152, 0.0722])


def linear(a):
    return np.where(a <= 0.04045, a / 12.92, ((a + 0.055) / 1.055) ** 2.4)


def load(path, crop=None, side=1024):
    im = Image.open(path).convert('RGB')
    if crop:
        w, h = im.size
        im = im.crop((int(crop[0] * w), int(crop[1] * h), int(crop[2] * w), int(crop[3] * h)))
    if max(im.size) > side:
        im.thumbnail((side, side), Image.LANCZOS)
    return np.asarray(im, dtype=np.float32) / 255.0


def stats(a):
    L = a @ LIN
    mx, mn = a.max(-1), a.min(-1)
    sat = np.where(mx > 0.02, (mx - mn) / np.maximum(mx, 1e-6), 0)
    Y = linear(a) @ LIN
    # Floor: remove point sources, then median / peak in linear light.
    s = Image.fromarray((np.clip(a, 0, 1) * 255).astype(np.uint8))
    s.thumbnail((640, 640), Image.LANCZOS)
    y = linear(np.asarray(s, np.float32) / 255.0) @ LIN
    y = ndimage.median_filter(ndimage.grey_opening(y, size=2), size=9)
    peak = max(float(np.percentile(y, 99.9)), 1e-6)
    dec = np.percentile(L, [40, 60, 90])
    mid = sat[(L >= dec[0]) & (L <= dec[1])]
    hi = sat[L >= dec[2]]
    p1, p995 = np.percentile(Y, [1, 99.5])
    return {
        'black_p0.5': float(np.percentile(L, 0.5)), 'p5': float(np.percentile(L, 5)),
        'median': float(np.median(L)), 'p95': float(np.percentile(L, 95)), 'p99.5': float(np.percentile(L, 99.5)),
        'floor': float(np.median(y) / peak),
        'clip_rgb': [float((a[..., i] >= 254 / 255).mean()) for i in range(3)],
        'clipped_white': float((mx >= 0.995).mean()), 'crushed_black': float((mx <= 0.005).mean()),
        'mean_saturation': float(sat[L > 0.05].mean()) if (L > 0.05).any() else 0.0,
        'chroma_hi': float(hi.mean() / max(mid.mean(), 1e-6)) if mid.size and hi.size else None,
        'dr_stops': float(np.log2(max(p995, 1 / 255) / max(p1, 1 / 255 / 12.92))),
        'sat_vs_luma': [round(float(sat[(np.clip((L * 8).astype(int), 0, 7) == b)].mean()), 3)
                        if (np.clip((L * 8).astype(int), 0, 7) == b).sum() > 50 else None for b in range(8)],
    }


if __name__ == '__main__':
    args = sys.argv[1:]
    crop = None
    if args and args[0] == '--crop':
        crop = [float(x) for x in args[1].split(',')]
        args = args[2:]
    for p in args:
        r = stats(load(p, crop))
        print(json.dumps({'path': p, **{k: (round(v, 4) if isinstance(v, float) else v) for k, v in r.items()}}))
