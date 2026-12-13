"""Measure PHANGS-HST and renderer colour residuals. See ISM7.md for inputs."""

from pathlib import Path
import sys

import numpy as np
from scipy.ndimage import gaussian_filter, map_coordinates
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


def report(name, bvi, pc, inc=0, av=None):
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
    if av is not None:
        residual = gaussian_filter(av, 30 / pc) - gaussian_filter(av, 300 / pc)
        print("  Av", widths(gaussian_filter(av, .85), pc, inc, True),
              "slope, Q", np.round(spectrum(residual, pc), 3))


if __name__ == "__main__":
    root = Path(sys.argv[1])
    for field, distance in [("628c", 9.84), ("1365", 19.57), ("3627mosaic", 11.32), ("4535", 15.77), ("1566", 17.7)]:
        files = sorted(root.glob(field + "_f*.npy"))
        if len(files) == 3:
            report(field, np.stack([np.load(f) for f in files]), .16 * distance * 1e6 / 206265)
    for prefix in sys.argv[2:]:
        for preset, inclination in [("spiral", 44.7), ("barred", 24)]:
            name = prefix + preset
            ibands = np.fromfile(root / (name + ".scene"), "<f4").reshape(3, 900, 900)
            tau = np.fromfile(root / (name + ".tauV"), "<f4").reshape(900, 900)
            pc = .2 * 15.77e6 / 206265
            report(name, ibands[::-1], pc, inclination, 1.086 * tau)
            print("  median coherence, fraction above .6", np.round(alignment(tau, pc), 3))
