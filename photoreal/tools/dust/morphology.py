"""Measure PHANGS-HST and renderer colour residuals. See ISM9.md for inputs."""

import json
from pathlib import Path
import sys

import numpy as np
from scipy.ndimage import binary_erosion, center_of_mass, gaussian_filter, label, map_coordinates, maximum
from scipy.signal import find_peaks


def spectrum(image, pc):
    # Suppress edges and gaps before taking the angular moment of the power.
    # Same central 4 kpc aperture, in the sky plane, for every galaxy.
    mid = len(image) // 2
    half = round(2000 / pc)
    image = image[mid-half:mid+half, mid-half:mid+half]
    n = len(image)
    w = np.hanning(n)
    taper = np.outer(w, w) * np.isfinite(image)
    data = np.nan_to_num(image)
    power = abs(np.fft.fft2(taper * (data - np.average(data, weights=taper)))) ** 2
    k = np.fft.fftfreq(n, pc)
    z = k + 1j * k[:, None]
    edges = np.geomspace(1 / 600, 1 / 120, 9)
    selected = (abs(z) >= edges[0]) & (abs(z) < edges[-1])
    q = abs(np.average(np.exp(2j * np.angle(z[selected])), weights=power[selected]))
    power_sum = np.histogram(abs(z), edges, weights=power)[0]
    mean_power = power_sum / np.histogram(abs(z), edges)[0]
    return np.polyfit(np.log(edges[:-1]), np.log(mean_power), 1)[0], q


def widths(image, pc, inc, tau=False):
    theta = np.radians(np.arange(360))[:, None]
    mid = len(image) / 2
    r = np.arange(1200 if inc else 300, min(4200, .96 * mid * pc), 10) / pc
    coords = [mid + r * np.cos(theta) * np.cos(np.radians(inc)), mid + r * np.sin(theta)]
    cuts = map_coordinates(image, coords, order=1)
    h, p, w = (.3, .4, 2) if tau else (.05, .07, 4)
    peaks = np.concatenate([
        find_peaks(x, height=h, prominence=p, width=w, distance=12)[1]["widths"]
        for x in cuts
    ])
    if not len(peaks):
        return []
    return np.percentile(10 * peaks, [16, 50, 84]).round().astype(int)


def alignment(tau, pc):
    # Structure tensor coherence in the sky plane. Squaring the complex
    # gradient doubles the angle, identifying opposite gradient directions.
    x, y = np.gradient(gaussian_filter(np.log1p(tau), 1))
    energy = gaussian_filter(x*x + y*y, 8)
    q = abs(gaussian_filter((x + 1j*y)**2, 8)) / np.maximum(1e-9, energy)
    r = np.hypot(*(np.indices(tau.shape) - len(tau) / 2)) * pc
    mask = (r > 1200) & (r < 4200) & (gaussian_filter(tau, 8) > .1)
    return np.median(q[mask]), np.mean(q[mask] > .6)


def quantiles(x):
    return np.round(np.percentile(x, [16, 50, 84]), 3) if len(x) else []


def features(flux, valid, pc):
    """Compare connected red B-band depressions on a common 16 pc grid."""
    # Sample a 4 kpc square after smoothing. Correct for each input's
    # box pixel variance. Instrument PSFs are small relative to 30 pc.
    grid = np.indices((250, 250)) - 124.5
    coords = (len(valid) - 1) / 2 + grid * (16 / pc)

    def sample(scale):
        sigma = np.sqrt((scale / pc)**2 - 1 / 12)
        return np.stack([map_coordinates(gaussian_filter(x, sigma), coords, order=1)
                         for x in [*flux, valid.astype(float)]])

    b, v, i, coverage = sample(30)
    b0, v0, i0, background = sample(300)
    inside = (coverage > .99) & (background > .95)
    inside &= np.minimum.reduce([b, v, i, b0, v0, i0]) > 0
    with np.errstate(divide="ignore", invalid="ignore"):
        dim = -2.5 * np.log10((b / coverage) / (b0 / background))
        bi = dim + 2.5 * np.log10((i / coverage) / (i0 / background))
        bv = dim + 2.5 * np.log10((v / coverage) / (v0 / background))

    regions, n = label(inside & (bi > .05) & (dim > .05), np.ones((3, 3)))
    counts = np.bincount(regions.ravel(), minlength=n + 1)
    # Drop edge-truncated objects and areas below one 64 pc disc.
    keep = counts >= 13
    keep[0] = False
    keep[np.unique(regions[~binary_erosion(inside)])] = False
    diameter = 32 * np.sqrt(counts[keep] / np.pi)
    contrast = maximum(dim, regions, np.flatnonzero(keep)) if keep.any() else []

    print("  common sky B-I", widths(np.where(inside, bi, np.nan), 16, 0),
          "B-V", widths(np.where(inside, bv, np.nan), 16, 0))
    print("  area kpc²", round(inside.sum() * .016**2, 2),
          "N 64–128, 128–256, ≥256 pc", np.histogram(diameter, [0, 128, 256, np.inf])[0],
          "diameter pc", quantiles(diameter), "peak B mag", quantiles(contrast),
          "local E(B-V)", quantiles(bv[inside]))


def interarm(mask, pc, inc, blue, bi, tau):
    """Classify whole objects by centroid, avoiding cuts at the mask boundary."""
    y, x = (np.indices(tau.shape) - (len(tau) - 1) / 2) * pc / 1000
    y /= np.cos(np.radians(inc))
    r = np.hypot(x, y)
    annulus = (r > mask["lo"]) & (r < mask["hi"])
    angles = np.array(mask["angles"])[np.rint(100 * r[annulus]).astype(int)]
    delta = angles - np.arctan2(y[annulus], x[annulus])[:, None]
    separation = np.min(abs((delta + np.pi) % (2 * np.pi) - np.pi), axis=1, initial=np.inf)
    ia = annulus.copy()
    ia[annulus] = separation * r[annulus] * mask["sinPitch"] >= .5
    if not ia.any():
        return

    with np.errstate(invalid="ignore", divide="ignore"):
        dim = -2.5 * np.log10(gaussian_filter(blue, 30 / pc) / gaussian_filter(blue, 300 / pc))
    dark = (dim > .05) & (bi > .05)
    regions, n = label(dark, np.ones((3, 3)))
    ids = np.arange(1, n + 1)
    diameter = 2 * pc * np.sqrt(np.bincount(regions.ravel())[1:] / np.pi)
    centres = np.rint(center_of_mass(dark, regions, ids)).astype(int).reshape(-1, 2).T
    keep = ia[tuple(centres)] & (diameter >= 64)
    contrast = maximum(dim, regions, ids[keep]) if keep.any() else []
    print("  interarm kpc²", round(ia.sum() * (pc / 1000)**2, 2),
          "N 64–128, 128–256, 256–512, ≥512 pc",
          np.histogram(diameter[keep], [64, 128, 256, 512, np.inf])[0],
          "peak B mag", quantiles(contrast),
          "N ≥0.5 mag", np.count_nonzero(np.asarray(contrast) >= .5),
          "fraction above unit tau", round(np.mean(gaussian_filter(tau, 30 / pc)[ia] > 1), 3))


def report(name, bvi, pc, inc=0, av=None, mask=None):
    valid = np.all(np.isfinite(bvi) & (bvi != 0), axis=0)
    flux = np.where(valid, bvi, 0.).astype(float)

    def colour(scale):
        b, v, i = gaussian_filter(flux, (0, scale / pc, scale / pc))
        with np.errstate(invalid="ignore", divide="ignore"):
            return -2.5 * np.log10(b / np.array([v, i]))

    with np.errstate(invalid="ignore"):
        bv, bi = colour(30) - colour(300)
    bv[~np.isfinite(bv)] = np.nan
    bi[~np.isfinite(bi)] = np.nan
    gaps = gaussian_filter(valid.astype(float), 30 / pc) < .95
    bv[gaps] = bi[gaps] = np.nan
    print(name, "B-I", widths(bi, pc, inc), "B-V", widths(bv, pc, inc),
          "B-V slope, Q", np.round(spectrum(bv, pc), 3))
    features(flux, valid, pc)
    if av is not None:
        if mask is not None:
            interarm(mask, pc, inc, flux[0], bi, av / 1.086)
        residual = gaussian_filter(av, 30 / pc) - gaussian_filter(av, 300 / pc)
        print("  Av", widths(gaussian_filter(av, .85), pc, inc, True),
              "slope, Q", np.round(spectrum(residual, pc), 3))


if __name__ == "__main__":
    root = Path(sys.argv[1])
    # NGC 628 is held out for evaluation and is not a comparison field.
    for field, distance in [("1365", 19.57), ("3627mosaic", 11.32), ("4535", 15.77), ("1566", 17.7)]:
        files = sorted(root.glob(field + "_f*.npy"))
        if len(files) == 3:
            report(field, np.stack([np.load(f) for f in files]), .16 * distance * 1e6 / 206265)
    path = root / "arm-mask.json"
    masks = json.loads(path.read_text()) if path.exists() else {}
    for prefix in sys.argv[2:]:
        for preset, inclination in [("spiral", 44.7), ("barred", 24)]:
            name = prefix + preset
            ibands = np.fromfile(root / (name + ".scene"), "<f4").reshape(3, 900, 900)
            tau = np.fromfile(root / (name + ".tauV"), "<f4").reshape(900, 900)
            pc = .2 * 15.77e6 / 206265
            report(name, ibands[::-1], pc, inclination, 1.086 * tau, masks.get(preset))
            print("  median coherence, fraction above .6", np.round(alignment(tau, pc), 3))
