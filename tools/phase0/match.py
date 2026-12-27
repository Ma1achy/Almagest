"""Match the atmospheric transfer function and blank-sky depth before measurement."""

import numpy as np
from scipy import ndimage as nd

# DECam z,r,g effective wavelengths and nominal seeing, makers/galaxy/survey-presets.gen.ts.
BANDS = np.array([0.915488, 0.637044, 0.47699])
PRIOR = np.array([0.83, 0.95, 1.11])


def mad(a):
    return 1.4826 * np.median(abs(a - np.median(a)))


def point_width(band, sky, scale, prior):
    """Median half-height diameter of isolated high-S/N round field sources."""
    bg = np.median(band[sky])
    noise = mad(band[sky])
    peaks = (band == nd.maximum_filter(band, 11)) & sky & (band > bg + 30 * noise)
    sizes = []
    radius = max(5, int(np.ceil(2 * prior / scale)))
    if prior / scale < 2:
        return prior, 0
    for y, x in zip(*np.nonzero(peaks)):
        a = band[y - radius : y + radius + 1, x - radius : x + radius + 1]
        if a.shape != (2 * radius + 1,) * 2:
            continue
        p = a - np.median(a)
        if p.max() <= 0 or (p > p.max() * 0.98).sum() > 2:
            continue
        iy, ix = np.nonzero(p > p.max() * 0.5)
        if len(ix) < 5:
            continue
        minor, major = np.linalg.eigvalsh(np.cov([ix, iy]))
        width = scale * 2 * np.sqrt(len(ix) / np.pi)
        if minor > 0.5 * major and 0.6 * prior < width < 1.6 * prior:
            sizes.append(width)
    return (float(np.median(sizes)), len(sizes)) if sizes else (prior, 0)


def atmosphere(a, fwhm):
    # Match the renderer's Kolmogorov OTF by adding seeing in 5/3 power.
    if fwhm < 0.01:
        return a.copy()
    pad = int(np.ceil(6 * fwhm))
    b = np.pad(a, pad, mode="reflect")
    freq = np.hypot(np.fft.fftfreq(len(b))[:, None], np.fft.rfftfreq(len(b)))
    otf = np.exp(-3.44 * (freq * fwhm / 0.976) ** (5 / 3))
    return np.fft.irfft2(np.fft.rfft2(b) * otf, s=b.shape)[pad:-pad, pad:-pad]


def depth(a, sky):
    # Estimate background fluctuations after removal of large scale gradients.
    return mad((a - nd.gaussian_filter(a, 8))[sky])


def sky_power(band, sky):
    """Median periodogram of overlapping peripheral tiles. Avoid bright neighbours."""
    side = 16

    def tiles(a):
        return np.lib.stride_tricks.sliding_window_view(a, (side, side))[::8, ::8]

    samples = tiles(band)[tiles(sky).mean(axis=(-1, -2)) > 0.9]
    samples = samples - np.median(samples, axis=(-1, -2), keepdims=True)
    taper = np.outer(np.hanning(side), np.hanning(side))
    power = np.median(abs(np.fft.fft2(samples * taper)) ** 2, axis=0)
    power = nd.gaussian_filter(power, 0.6, mode="wrap")
    freq = np.meshgrid(np.fft.rfftfreq(len(band)), np.fft.fftfreq(len(band)))
    grid = nd.map_coordinates(
        power, np.array(freq[::-1]) * side, order=1, mode="grid-wrap"
    )
    return grid / (grid.mean() + 1.0e-20)


def match(frames, j, background=None):
    n = j["size"]
    scale = j["scale"]
    y, x = np.indices((n, n)) - (n - 1) / 2
    sky = np.hypot(x, y) > 0.46 * n
    bands, priors = (
        (np.array([0.750303, 0.615547, 0.481016]), [1.19, 1.31, 1.47])
        if j["survey"] == "ps1_gri"
        else (BANDS, PRIOR)
    )
    widths = [point_width(a, sky, scale, p) for a, p in zip(frames[0], priors)]
    psf = np.array(
        [[w for w, _ in widths]]
        + [c["seeing"] * (bands / 0.55) ** (-0.2) for c in j["captures"]]
    )
    # Common slight margin to avoid leaving a single frame with an unfiltered detector floor.
    target = psf.max(axis=0) * 1.05
    kernels = np.maximum(0, target ** (5 / 3) - psf ** (5 / 3)) ** 0.6 / scale
    a = np.array(
        [[atmosphere(b, w) for b, w in zip(f, k)] for f, k in zip(frames, kernels)]
    )
    if background is not None:
        # The observed field already contains a survey PSF. Propagate it
        # through the same transfer as the survey arm, separately from
        # the model PSF. Paired interventions share the same observation.
        for k, b in enumerate(background):
            a[1:, k] += atmosphere(b, kernels[0, k])
    a -= np.median(a[:, :, sky], axis=-1)[:, :, None, None]
    before = np.array([[depth(b, sky) for b in f] for f in a])
    # White noise added to only one class would itself predict the label.
    # Fit a common power envelope and add the missing correlated residual.
    powers = (
        np.array([[sky_power(b, sky) for b in f] for f in a])
        * before[:, :, None, None] ** 2
    )
    envelope = powers.max(axis=0)
    goal = np.sqrt(envelope.mean(axis=(1, 2)))
    rng = np.random.default_rng(int(j["target"]))
    for i, f in enumerate(a):
        for k, b in enumerate(f):
            sigma = np.sqrt(max(0, goal[k] ** 2 - before[i, k] ** 2))
            if sigma:
                noise = np.fft.irfft2(
                    np.fft.rfft2(rng.normal(size=b.shape))
                    * np.sqrt(envelope[k] - powers[i, k]),
                    s=b.shape,
                )
                b += noise * sigma / max(depth(noise, sky), 1e-15)
    after = np.array([[depth(b, sky) for b in f] for f in a])
    j["matching"] = dict(
        psf_arcsec=psf.tolist(),
        stars=[c for _, c in widths],
        target_arcsec=target.tolist(),
        sky_mad_before=before.tolist(),
        sky_mad_after=after.tolist(),
    )
    return a
