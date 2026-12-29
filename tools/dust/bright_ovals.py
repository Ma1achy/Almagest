"""Do bright knots read as ovals? primitives.py with the contrast inverted.

Source clusters and H II regions show as bright ellipses 12 to 56 px across.
Real young clusters are clumps of stars over diffuse light and H II regions
are irregular, so above about 16 px they rarely match their moment ellipse.
Smaller knots are round in photographs too (PSF-limited clusters), so they
are counted in the knot area but not scored. Saturated pixels mark
foreground stars, whose halos are round for optical reasons: those knots
are masked, as in any photometry pipeline.

  brightness = ln((luminance + f) / (local background + f)), background a
               wide median, f a floor at 2% of the galaxy's bright light so
               knots on dark sky count but sky noise does not,
  knots      = connected regions brighter than the threshold inside the
               galaxy (the background-lit region, dilated 48 px),
  per knot:  IoU with its equal-moment ellipse, equivalent diameter.

Outputs (shares of unsaturated knot area, at 1280 px wide):
  oval_area      knots >= 16 px with IoU > 0.7: the source look
  small_oval     the same for knots >= 10 px (information only)
  ovals_per_mpx  number of >= 16 px ovals per megapixel of galaxy

Calibration (references M33, M51, NGC 1097, 1232, 2997, 4414, 7479; M81 was
dropped as a held-out galaxy, which leaves the gate unchanged):
oval_area 0.00-0.16 (NGC 1232 highest, the rest <= 0.10); before the fix
the orbit views scored 0.24-0.45.

usage: python bright_ovals.py image.png [more...]  (one JSON line each)
"""
import json
import sys

import numpy as np
from PIL import Image
from scipy import ndimage

import primitives as P

THRESHOLD = 0.35  # ln units: about 40% brighter than the local background
MIN_DIAM = 16.0   # px: at or above this an oval is a primitive, not a PSF
SMALL_DIAM = 10.0
SATURATED = 245   # all channels: a clipped stellar core
GATE = 0.16       # highest reference


def score(path: str) -> dict:
    lum = P.luminance(path)
    rgb = Image.open(path).convert('RGB').resize((lum.shape[1], lum.shape[0]), Image.LANCZOS)
    saturated = np.asarray(rgb).min(-1) >= SATURATED
    small = ndimage.median_filter(lum[::4, ::4], size=13)
    bg = ndimage.zoom(small, (lum.shape[0] / small.shape[0], lum.shape[1] / small.shape[1]), order=1)
    top = np.percentile(bg, 99.5)
    galaxy = ndimage.binary_dilation(bg > 0.05 * top, iterations=48)
    f = 0.02 * top
    mask = galaxy & (np.log((lum + f) / (bg + f)) > THRESHOLD)
    labels, _ = ndimage.label(mask, structure=np.ones((3, 3)))
    total = oval = small_oval = 0.0
    n = 0
    for i, sl in enumerate(ndimage.find_objects(labels), start=1):
        comp = labels[sl] == i
        area = float(comp.sum())
        if area < P.MIN_AREA or saturated[sl][comp].any():
            continue
        total += area
        diam = 2 * np.sqrt(area / np.pi)
        if diam < SMALL_DIAM:
            continue
        iou, _ = P.ellipse_iou(comp)
        if iou <= 0.7:
            continue
        small_oval += area
        if diam >= MIN_DIAM:
            oval += area
            n += 1
    t = max(total, 1.0)
    return {'image': path, 'knot_fraction': float(total / max(galaxy.sum(), 1)),
            'oval_area': oval / t, 'small_oval': small_oval / t,
            'ovals_per_mpx': n / max(galaxy.sum() / 1e6, 1e-6), 'pass': oval / t <= GATE}


if __name__ == '__main__':
    for p in sys.argv[1:]:
        print(json.dumps(score(p)))
