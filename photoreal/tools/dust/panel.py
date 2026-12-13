"""Round 12 display diagnostics. See ISM12.md for inputs and limits."""

from pathlib import Path
import sys

import numpy as np
from PIL import Image
from scipy.ndimage import (
    binary_dilation,
    convolve,
    gaussian_filter as blur,
    label,
    map_coordinates,
    maximum_filter,
)
from scipy.spatial import cKDTree
from skimage.morphology import skeletonize


def rgb(path, size):
    im = Image.open(path).convert("RGB").resize(size, Image.Resampling.LANCZOS)
    return np.asarray(im, float).transpose(2, 0, 1)


def maxima(field, cut):
    return (field == maximum_filter(field, 5)) & (field > cut)


def webb(root):
    r, g, b = rgb(root / "nir.png", (800, 640))
    # Colour scatter within a seeing-smoothed neighbourhood of a blue peak.
    y = blur((r + g + b) / 3, 1.2)
    c = blur(b - r, 1.2)
    peaks = maxima(y - blur(y, 6), 4) & (c > 5)
    scatter = np.sqrt(np.maximum(0, blur(c * c, 6) - blur(c, 6) ** 2))
    print(
        "blue peaks, cyan %, local colour rms",
        peaks.sum(),
        round(100 * ((c > 30) & (y > 155)).mean(), 2),
        round(scatter[peaks].mean(), 2),
    )
    r, g, b = rgb(root / "mir.png", (800, 640))
    warm = blur((r + g) / 2 - b, 1.2)
    detail = warm - blur(warm, 8)
    mask = warm > np.percentile(warm, 90)
    print(
        "warm peaks, rms, largest connected fraction",
        (maxima(detail, 6) & mask).sum(),
        round(detail[mask].std(), 2),
        round(np.bincount(label(mask)[0].ravel())[1:].max() / mask.sum(), 3),
    )


def optical(root):
    # At 14 kpc across this is 17.5 pc per pixel. Use the identical
    # Gaussian PSF for both inputs. Unknown native transfer functions remain.
    r, g, b = rgb(root / "acs.png", (800, 800))
    y, x = np.indices(g.shape) - 399.5
    radius = np.hypot(x, y)
    disc = (radius > 75) & (radius < 365)
    grey = (r + g + b) / 3
    dark = np.log((1 + blur(grey, 12)) / (1 + blur(grey, 1.4)))
    colour = blur(r - b, 1.4) - blur(r - b, 12)
    lane = skeletonize(disc & (dark > 0.05) & (colour > 0))
    neighbours = convolve(lane.astype(int), np.ones((3, 3))) - lane
    nodes = lane & (neighbours >= 3)
    # End segments of the network, excluding disconnected dimples.
    segments, _ = label(lane & ~nodes, np.ones((3, 3)))
    ends = np.unique(segments[neighbours == 1])
    joins = np.unique(segments[binary_dilation(nodes, np.ones((3, 3)))])
    spurs = np.intersect1d(joins, ends)
    lengths = np.bincount(segments.ravel())[spurs[spurs > 0]]
    print(
        "junctions, terminal paths, p90 pc",
        label(nodes, np.ones((3, 3)))[1],
        len(lengths),
        round(17.5 * np.percentile(lengths, 90)) if len(lengths) else None,
    )
    # Normal of the locally strongest negative curvature, pointing outward.
    yy, xx, xy = [blur(dark, 3, order=o) for o in [(2, 0), (0, 2), (1, 1)]]
    delta = np.hypot(xx - yy, 2 * xy)
    ridge = lane & (abs(xx + yy + delta) < (delta - xx - yy) / 3)
    angle = 0.5 * np.arctan2(-2 * xy[ridge], yy[ridge] - xx[ridge])
    normal = np.stack([np.sin(angle), np.cos(angle)], axis=1)
    coords = np.argwhere(ridge)
    normal *= np.sign(((coords - 399.5) * normal).sum(1))[:, None]
    cuts = coords[:, :, None] + normal[:, :, None] * np.arange(-10, 11)
    profile = map_coordinates(colour, cuts.transpose(1, 0, 2), order=1).mean(0)
    symmetric = (profile + profile[::-1]) / 2
    print("R-B excess at 0, 52, 105, 175 pc", np.round(symmetric[[10, 13, 16, 20]], 2))
    for name, tracer in [("pink", np.minimum(r - g, (r + b) / 2 - g)), ("blue", b - r)]:
        field = blur(tracer, 1.4)
        excess = field - blur(field, 9)
        peak = maxima(excess, 8) & disc
        if name == "pink":
            peak &= field > 10
            # First half-height crossings of each peak on eight rays.
            theta = np.arange(8) * np.pi / 4
            ray = np.stack([np.sin(theta), np.cos(theta)])[:, :, None] * np.arange(21)
            points = np.argwhere(peak).T[:, :, None, None] + ray[:, None]
            profile = (
                map_coordinates(excess, points, order=1) / excess[peak, None, None]
            )
            half = np.argmax(
                np.concatenate([profile < 0.5, np.ones_like(profile[..., :1])], axis=2),
                axis=2,
            )
            print(
                "pink median half-height diameter pc",
                round(35 * (np.median(half) - 0.5)),
            )
            print(
                "pink peaks, median contrast, area > 10 %",
                peak.sum(),
                round(np.median(excess[peak]), 2),
                round(100 * (field[disc] > 10).mean(), 3),
            )
        points = np.argwhere(peak)
        distance, ix = cKDTree(coords).query(points)
        offset = ((points - coords[ix]) * normal[ix]).sum(1) * 17.5
        for ring in [radius < 220, radius >= 220]:
            values = offset[ring[peak] & (distance < 35)]
            print(
                name,
                len(values),
                np.round(np.percentile(values, [16, 50, 84])) if len(values) else None,
            )


def edge(root):
    channels = rgb(root / "edge.png", (600, 600))
    grey = channels.mean(0)
    dim = np.log((blur(grey, 22) + 1) / (blur(grey, 2) + 1))
    # Fraction of high-latitude dark pixels connected to the lower layer.
    height = abs(np.arange(600)[:, None] - 299.5)
    for field, cut in [(dim, 0.065), (blur(channels[0] - channels[2], 2), 8)]:
        labels = label(field > cut, np.ones((3, 3)))[0]
        bases = np.unique(labels[height[:, 0] < 42])
        high = (labels > 0) & (height >= 60) & (height < 150)
        connected = np.isin(labels[high], bases).mean()
        print("high pixels, connected %", high.sum(), round(100 * connected, 2))
    sky = rgb(root / "fly.png", (560, 560)).mean(0)
    centre = blur(sky, 5)[252:308, 70:490].argmin(0)
    print(
        "lane height rms px, brightness ratio",
        round(centre.std(), 2),
        round(sky[273:287, 70:490].mean() / sky[231:329, 70:490].mean(), 3),
    )


if __name__ == "__main__":
    for arg in sys.argv[1:]:
        print(arg)
        for measure in (webb, optical, edge):
            measure(Path(arg))
