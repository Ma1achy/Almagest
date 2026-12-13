"""Source-only Poisson process through measured DECam dither phases.

Background pixels already contain their sky, read noise, source populations,
artifacts and reduction residuals. Never expose that charge a second time.
"""

import numpy as np
from scipy import ndimage as nd


def lanczos(d):
    w = np.sinc(d) * np.sinc(d / 3) * (abs(d) < 3)
    return w / w.sum(axis=0)


def sample(a, xy):
    x, y = xy
    ix, iy = np.floor(x).astype(int), np.floor(y).astype(int)
    offsets = np.arange(-2, 4)[:, None, None]
    xs, ys = ix + offsets, iy + offsets
    if xs.min() < 0 or ys.min() < 0 or xs.max() >= a.shape[1] or ys.max() >= a.shape[0]:
        raise ValueError("Insufficient visit footprint")
    wx, wy = lanczos(x - xs), lanczos(y - ys)
    return sum(w * (wx * a[row, xs]).sum(0) for w, row in zip(wy, ys))


def stack(visits, planes):
    num, den = 0.0, 0.0
    for a, iv, xy in zip(planes, visits["weight"], visits["xy"], strict=True):
        # Interpolate only valid support, reject missing cores.
        mask = iv > 0
        norm = sample(mask.astype(float), xy)
        w = np.where(norm > 0.95, nd.map_coordinates(iv, xy[::-1], order=0), 0)
        # Solid angle ratio d(input pixel)/d(output pixel) from the
        # measured WCS, propagated to both integrated flux and its weight.
        dy, dx = np.gradient(xy[0])
        ey, ex = np.gradient(xy[1])
        area = abs(dx * ey - ex * dy)
        w = w / area**2
        num += w * area * sample(a * mask, xy) / np.maximum(norm, 0.95)
        den += w
    if np.any(den <= 0):
        raise ValueError("Uncovered coadd pixels")
    return num / den


def shift(a, delta):
    # Spatially constant phase within a small field. Symmetric extension
    # avoids wrapping to the far side of the detector.
    for axis, d in enumerate(delta):
        a = nd.correlate1d(a, lanczos(np.arange(-3, 4) - d), axis=axis)
    return a


def observe(source, visit, seconds, count, seed, scale):
    """Linear source expectation in nMgy/px. Return with source shot noise."""
    rng = np.random.default_rng(seed)
    idx = rng.choice(len(visit["adu"]), count, replace=False)
    eper = (
        visit["gain"][idx] * visit["adu"][idx] / visit["seconds"][idx] * seconds / count
    )
    noise = np.zeros_like(source)
    for k, conv in zip(idx, eper):
        centre = visit["xy"][k, ::-1, 30, 30]
        delta = (centre - np.rint(centre)) * 0.262 / scale
        mean = shift(source, -delta).clip(min=0) * conv
        noise += shift(rng.poisson(mean) - mean, delta)
    return source + noise / eper.sum()
