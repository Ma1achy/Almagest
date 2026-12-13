"""Sky, PSF and source recovery diagnostics. Never count pixels as hosts."""

import numpy as np
from scipy import ndimage as nd
from scipy.signal import fftconvolve

from match import mad


def statistics(a, mask=None):
    a = a.astype(float)
    if mask is None:
        mask = np.ones_like(a, dtype=bool)
    h = a - nd.gaussian_filter(a, 2)
    h -= np.median(h[mask])
    sigma = mad(h[mask])
    lags = []
    for x, m in ((h, mask), (h.T, mask.T)):
        valid = m[:, 1:] & m[:, :-1]
        lags.append(np.corrcoef(x[:, 1:][valid], x[:, :-1][valid])[0, 1])
    # Taper the footprint and use identical masks for paired power.
    win = np.outer(np.hanning(len(h)), np.hanning(len(h))) * mask
    p = abs(np.fft.fft2(h * win)) ** 2 / (win**2).sum()
    f = np.fft.fftfreq(len(h))
    k = np.hypot(f[:, None], f)
    return dict(
        sigma=sigma,
        lag=lags,
        tail=np.mean(abs(h[mask]) > 5 * sigma),
        power=[p[(k >= lo) & (k < lo + 0.15)].mean() for lo in (0.05, 0.20, 0.35)],
    )


def source_mask(a):
    smooth = nd.gaussian_filter(a, 1.5)
    return ~nd.maximum_filter(smooth > np.median(smooth) + 5 * mad(smooth), size=11)


def compare(a, b, mask=None):
    x = statistics(a, mask)
    y = statistics(b, mask)
    return dict(
        reference=x,
        model=y,
        lag=max(abs(np.subtract(x["lag"], y["lag"]))),
        tail=abs(x["tail"] - y["tail"]),
        power=max(abs(np.divide(y["power"], x["power"]) - 1)),
    )


def ee(psf):
    y, x = np.indices(psf.shape)
    total = psf.sum()
    r = np.hypot(x - (x * psf).sum() / total, y - (y * psf).sum() / total)
    return np.array([psf[r <= rad].sum() / total for rad in (2, 4, 8, 12, 20)])


def recover(a, b, psf, local=False):
    """Blind 5 sigma filtered peak within 2 px. Count every injection."""
    psf = psf / psf.sum()
    weights = psf.copy()
    if local:
        # Fit a constant background alongside flux. Orthogonal projection
        # against a flat patch suppresses sensitivity to broad structure.
        weights -= weights.mean()
    filt = weights[::-1, ::-1] / (weights * psf).sum()
    noise = mad(fftconvolve(a, filt, mode="same"))
    hit = []
    kernel = fftconvolve(psf, filt, mode="full")
    cy, cx = np.array(kernel.shape) // 2
    patch = kernel[cy - 3 : cy + 4, cx - 3 : cx + 4]
    inside = np.hypot(*np.mgrid[-3:4, -3:4]) <= 2
    for image in (a, b):
        image = image - np.median(image)
        filtered = fftconvolve(image, filt, mode="same")
        threshold = 5 * mad(filtered)
        # Independent one-at-a-time injections via linearity. Include
        # existing sources in the detection statistic and score false
        # positives with the same positions at zero injected flux.
        windows = np.lib.stride_tricks.sliding_window_view(filtered, (7, 7))
        samples = windows[7:-7:3, 7:-7:3].reshape(-1, 7, 7)
        trials = []
        for sn in (0, 3, 5, 7, 100):
            tiles = samples + sn * noise * patch
            maxima = nd.maximum_filter(tiles, (1, 3, 3))
            trials.append(
                np.mean(
                    np.any(
                        (tiles > threshold) & (tiles == maxima) & inside, axis=(1, 2)
                    )
                )
            )
        hit.append(trials)
    return dict(
        noise_nmgy=noise,
        positions=len(samples),
        reference=hit[0],
        model=hit[1],
        completeness=max(abs(np.subtract(*hit))),
    )
