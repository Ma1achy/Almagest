"""Do bright knots read as ovals? primitives.py with the contrast inverted.

Splat clusters and H II regions show as smooth bright ellipses a few tens of
pixels across. Real young clusters are clumps of stars over diffuse light,
and H II regions are irregular, so at the same size they match their moment
ellipse poorly. Points (stars, compact clusters, globulars) are round at any
distance, so components smaller than an oval diameter are not scored.

  brightness = ln((luminance + f) / (local background + f)), background a
               wide median, f a floor at 2% of the galaxy's bright light so
               puffs on dark sky count but sky noise does not,
  knots      = connected regions brighter than the threshold inside the
               galaxy (the dilated region where the background is lit),
  per knot:  IoU with its equal-moment ellipse, equivalent diameter and
             smoothness (1 - std/mean of luminance inside, after the
             knot's own radial profile is removed).

Outputs (shares of knot area, knots >= MIN_DIAM px across at 1280 wide):
  oval_area        IoU > 0.7, the primitive share (as primitives.py)
  smooth_oval_area IoU > 0.7 and smooth inside: the splat look
  ovals_per_mpx    number of such smooth ovals per megapixel of galaxy

usage: python bright_ovals.py image.png [more...]  (one JSON line each)
"""
import json
import sys

import numpy as np
from scipy import ndimage

import primitives as P

THRESHOLD = 0.35  # ln units: about 40% brighter than the local background
MIN_DIAM = 10.0   # px at 1280 wide: the ovals are 12 to 56 px
SMOOTH = 0.20     # references: median scatter 0.26-0.50 inside knots; splats 0.12-0.15


def smoothness_residual(lum: np.ndarray, comp: np.ndarray) -> float:
    """Scatter of luminance about the knot's own mean radial profile."""
    ys, xs = np.nonzero(comp)
    v = lum[ys, xs]
    r = np.hypot(ys - ys.mean(), xs - xs.mean())
    bins = np.minimum((r / max(r.max(), 1e-6) * 6).astype(int), 5)
    prof = np.array([v[bins == b].mean() if np.any(bins == b) else 0 for b in range(6)])
    resid = v - prof[bins]
    return float(resid.std() / max(v.mean(), 1e-9))


def score(path: str) -> dict:
    lum = P.luminance(path)
    small = ndimage.median_filter(lum[::4, ::4], size=13)
    bg = ndimage.zoom(small, (lum.shape[0] / small.shape[0], lum.shape[1] / small.shape[1]), order=1)
    top = np.percentile(bg, 99.5)
    galaxy = ndimage.binary_dilation(bg > 0.05 * top, iterations=48)
    f = 0.02 * top
    bright = np.log((lum + f) / (bg + f))
    mask = galaxy & (bright > THRESHOLD)
    labels, _ = ndimage.label(mask, structure=np.ones((3, 3)))
    total = oval = smooth = 0.0
    n_smooth = 0
    for i, sl in enumerate(ndimage.find_objects(labels), start=1):
        comp = labels[sl] == i
        area = float(comp.sum())
        if area < P.MIN_AREA:
            continue
        total += area
        if 2 * np.sqrt(area / np.pi) < MIN_DIAM:
            continue
        iou, _ = P.ellipse_iou(comp)
        if iou <= 0.7:
            continue
        oval += area
        if smoothness_residual(lum[sl], comp) < SMOOTH:
            smooth += area
            n_smooth += 1
    t = max(total, 1.0)
    return {'image': path, 'knot_fraction': float(total / max(galaxy.sum(), 1)),
            'oval_area': oval / t, 'smooth_oval_area': smooth / t,
            'ovals_per_mpx': n_smooth / max(galaxy.sum() / 1e6, 1e-6)}


if __name__ == '__main__':
    for p in sys.argv[1:]:
        print(json.dumps(score(p)))
