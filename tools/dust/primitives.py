"""Does dust read as primitives? Score dark structure by how well ellipses explain it.

Source dust shows as ovals and straight strokes: each dark component is close to
its own second-moment ellipse. Real dust is curved, branched and filamentary,
so ellipses explain it poorly. The same pipeline runs on renders and on
reference photographs, so no tau map is needed:

  darkness = ln(local background / luminance), background a wide median,
  dark components = connected regions with darkness above a threshold,
  per component: IoU with its equal-moment ellipse, and its aspect ratio.

Outputs (area weighted over dark components):
  ellipse_iou    mean IoU with the moment ellipse (high = primitive-like)
  primitive_area share of dark area in components with IoU > 0.7
  stroke_area    share of dark area in straight strokes (aspect > 3, IoU > 0.6)

usage: python primitives.py image.png [more images...]  (prints one JSON line each)
"""
import json
import sys

import numpy as np
from PIL import Image
from scipy import ndimage

Image.MAX_IMAGE_PIXELS = None
WIDTH = 1280
THRESHOLD = 0.35  # ln units: about 30% darker than the local background
MIN_AREA = 30


def luminance(path: str) -> np.ndarray:
    im = Image.open(path).convert('RGB')
    im = im.resize((WIDTH, round(im.size[1] * WIDTH / im.size[0])), Image.LANCZOS)
    rgb = (np.asarray(im, dtype=np.float64) / 255.0) ** 2.2
    return rgb @ np.array([0.2126, 0.7152, 0.0722])


def ellipse_iou(comp: np.ndarray) -> tuple[float, float]:
    """IoU of a component (its own bounding-box crop) with its moment ellipse."""
    ys, xs = np.nonzero(comp)
    cy, cx = ys.mean(), xs.mean()
    cov = np.cov(np.vstack([xs - cx, ys - cy])) + np.eye(2) * 1e-3
    vals = np.linalg.eigvalsh(cov)
    aspect = float(np.sqrt(vals[1] / vals[0]))
    # A uniform ellipse with semi-axes a, b has variance a^2/4, b^2/4.
    inv = np.linalg.inv(4.0 * cov)
    pad = int(2 * np.sqrt(vals[1]) + 2)
    h, w = comp.shape
    yy, xx = np.mgrid[-pad:h + pad, -pad:w + pad]
    d = np.stack([xx - cx, yy - cy], -1)
    ell = np.einsum('...i,ij,...j->...', d, inv, d) <= 1.0
    big = np.zeros_like(ell)
    big[pad:pad + h, pad:pad + w] = comp
    return float(np.logical_and(ell, big).sum() / max(np.logical_or(ell, big).sum(), 1)), aspect


def score(path: str) -> dict:
    lum = luminance(path)
    # A wide median on a 4x-reduced image, upsampled: same scale, far cheaper.
    small = ndimage.median_filter(lum[::4, ::4], size=13)
    bg = ndimage.zoom(small, (lum.shape[0] / small.shape[0], lum.shape[1] / small.shape[1]), order=1)
    # Only where there is light to block: the galaxy, not empty sky.
    lit = bg > 0.08 * np.percentile(bg, 99.5)
    dark = np.log(np.maximum(bg, 1e-6) / np.maximum(lum, 1e-6))
    mask = lit & (dark > THRESHOLD)
    labels, n = ndimage.label(mask, structure=np.ones((3, 3)))
    total = iou_sum = prim = stroke = 0.0
    for i, sl in enumerate(ndimage.find_objects(labels), start=1):
        comp = labels[sl] == i
        area = comp.sum()
        if area < MIN_AREA:
            continue
        iou, aspect = ellipse_iou(comp)
        total += area
        iou_sum += iou * area
        prim += area * (iou > 0.7)
        stroke += area * (aspect > 3 and iou > 0.6)
    t = max(total, 1.0)
    return {'image': path, 'dark_fraction': float(total / max(lit.sum(), 1)),
            'ellipse_iou': iou_sum / t, 'primitive_area': prim / t, 'stroke_area': stroke / t}


if __name__ == '__main__':
    for p in sys.argv[1:]:
        print(json.dumps(score(p)))
