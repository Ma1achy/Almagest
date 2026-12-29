"""Polar line spectra on the ISM9 maps. Run with DIR and one or more model prefixes."""
import argparse
from pathlib import Path

import numpy as np
from scipy.ndimage import gaussian_filter, map_coordinates

# NGC 628 is held out for evaluation and is not a comparison field.
FIELDS = {"1365": 19.57, "3627mosaic": 11.32, "4535": 15.77, "1566": 17.7}


# Rounded limits above the PHANGS colour-proxy maxima (see ISM10.md).
# Keep the thresholds fixed even when rescoring additional references.
LIMITS = np.array([1.5, 2., .25])


def line_peak(lines, last, radii=None):
    # Measure excess above a local red continuum. Leave the adjacent bins
    # out of the fit because the radial Hann window spreads a tone into both.
    centred = lines - lines.mean(axis=1, keepdims=True)
    if radii is None:
        centred *= np.hanning(lines.shape[1])
    spectra = abs(np.fft.rfft(centred))**2
    k = np.arange(6, last + 1)
    side = k[:, None] + np.array([-3, -2, 2, 3])
    # Bound each vote so individual bright clouds cannot dominate the
    # spectrum. Equal power in all five bins gives a score of one.
    tone = spectra[:, k]
    total = tone + spectra[:, side].sum(axis=2)
    votes = 5 * tone / np.maximum(total, 1e-30)
    if radii is None:
        return votes.mean(axis=0).max()
    # As for the rays, retain wavelengths of at least 80 pc. A fixed
    # angular harmonic can be resolved outside and blurred at the centre.
    resolved = 2 * np.pi * radii[:, None] >= 80 * k
    count = resolved.sum(axis=0)
    enough = count >= 16
    if not enough.any():
        return np.nan
    return ((votes * resolved).sum(axis=0)[enough] / count[enough]).max()


def scores(image, pc, inclination=0, start=250):
    # Use complete rays and rings only. Mask boundaries are themselves
    # sources of high-frequency power.
    angle = np.arange(512)[:, None] * (2 * np.pi / 512)
    radius = np.linspace(start, start + 1600, 128, endpoint=False)
    mid = (len(image) - 1) / 2
    coords = [mid + radius * np.cos(angle) * np.cos(np.radians(inclination)) / pc,
              mid + radius * np.sin(angle) / pc]
    polar = map_coordinates(image, coords, order=1, cval=np.nan)
    rays = polar[np.isfinite(polar).all(axis=1)]
    complete = np.isfinite(polar).all(axis=0)
    if len(rays) < 64 or not rays.std():
        raise ValueError("Insufficient polar coverage")
    # Broad ripples can lack a narrow peak. Count gradients within 15
    # degrees of radial in the disc plane, suppressing the smooth bulge.
    coverage = gaussian_filter(np.isfinite(image).astype(float), 45 / pc)
    fine = image - gaussian_filter(np.nan_to_num(image), 45 / pc) / np.maximum(coverage, 1e-12)
    gy, gx = np.gradient(fine)
    gx = map_coordinates(gx, coords, order=1)
    gy = map_coordinates(gy, coords, order=1) * np.cos(np.radians(inclination))
    radial = gx * np.sin(angle) + gy * np.cos(angle)
    transverse = gx * np.cos(angle) - gy * np.sin(angle)
    valid = np.isfinite(radial) & (np.hypot(gx, gy) > 0)
    aligned = np.mean(abs(transverse[valid]) < np.tan(np.pi / 12) * abs(radial[valid]))
    # HST chip gaps may intersect every circle. Missing model scores fail the gate.
    angular = line_peak(polar.T[complete], 80, radius[complete])
    return np.array([line_peak(rays, 20), angular, aligned])


def reference(root, field):
    blue, _, red = sorted(root.glob(field + "_f*.npy"))
    b, i = np.load(blue), np.load(red)
    pc = .16 * FIELDS[field] * 1e6 / 206265
    valid = np.isfinite(b + i) & (b != 0) & (i != 0)
    weight, b, i = gaussian_filter(np.stack([valid, np.where(valid, b, 0),
                                            np.where(valid, i, 0)]), (0, 16 / pc, 16 / pc))
    with np.errstate(divide="ignore", invalid="ignore"):
        return scores(np.where((weight > .95) & (b > 0) & (i > 0), -np.log(b/i), np.nan), pc)


def model(path, inc):
    tau = np.fromfile(path, "<f4").reshape(900, 900)
    if not np.isfinite(tau).all():
        raise ValueError(f"Invalid extinction in {path}")
    pc = .2 * 15.77e6 / 206265
    image = gaussian_filter(tau, 16 / pc)
    return np.stack([scores(image, pc, inc, start) for start in (250, 1850)])


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("root", type=Path)
    parser.add_argument("prefix", nargs="+")
    args = parser.parse_args()
    print("radial peak, azimuthal peak, ring alignment")
    for field in FIELDS:
        if len(list(args.root.glob(field + "_f*.npy"))) == 3:
            print(field, reference(args.root, field))
    failures = []
    for prefix in args.prefix:
        for disc, inc in [("spiral", 44.7), ("barred", 24)]:
            name = prefix + disc
            result = model(args.root / (name + ".tauV"), inc)
            print(name, result)
            if not np.isfinite(result).all() or np.any(result > LIMITS):
                failures.append(name)
    if failures:
        raise SystemExit(f"Polar artefact in {', '.join(failures)} (limits {LIMITS})")
