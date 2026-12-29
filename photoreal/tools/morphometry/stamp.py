"""Put a drawn (or synthetic) galaxy on a real SDSS sky, and move real galaxies to worse conditions.

Same path for everything that is compared: blur by the seeing, bin to 0.396", photon noise,
then real sky pixels with their own noise, neighbours, stars and band-to-band offsets."""

import numpy as np
from astropy.stats import sigma_clipped_stats
from photutils.segmentation import detect_sources
from scipy.fft import irfft2, rfft2
from scipy.ndimage import binary_dilation, gaussian_filter, zoom

PX = 0.396
ELECTRONS = np.array([780.0, 900.0, 650.0])  # detected per nanomaggy, g r i, 54 s (approximate)
SEEING = np.array([1.06, 1.0, 0.95])  # g, r, i against r


def psf(fwhm, scale, n):
    """SDSS shape: two Gaussians (10 % height, 2.7 times wider) and a faint power-law wing."""
    y, x = np.indices((n, n)) - n // 2
    r2 = (x * x + y * y) * scale**2
    s = fwhm / 2.355 * 0.97
    p = np.exp(-r2 / (2 * s * s)) + 0.1 * np.exp(-r2 / (2 * (2.7 * s) ** 2)) + 0.002 * (1 + r2 / (3 * (4 * s) ** 2)) ** -1.5
    return p / p.sum()


def blur(image, fwhm, scale):
    n = image.shape[-1]
    big = 2 * n
    k = rfft2(np.fft.ifftshift(psf(fwhm, scale, big)))
    return irfft2(rfft2(image, (big, big)) * k, (big, big))[:n, :n]


def observe(scene, fwhm, sky, rng, scale=PX / 2):
    """scene (3, n, n) in g, r, i, nanomaggies a pixel, at `scale`; sky (3, 256, 256)."""
    out = []
    for c, s in enumerate(scene):
        s = blur(np.nan_to_num(s.astype(float)), fwhm * SEEING[c], scale)
        k = round(PX / scale)
        n = s.shape[0] // k
        s = s.reshape(n, k, n, k).sum((1, 3)).clip(0)
        out.append(rng.poisson(s * ELECTRONS[c]) / ELECTRONS[c])
    return (np.array(out) + sky).astype(np.float32)


def blank(stamp, rng, radius=26):
    """The sky of a real stamp: its small central galaxy replaced by a clear patch of the same stamp."""
    r = stamp[1].astype(float)
    _, bg, sd = sigma_clipped_stats(r, mask_value=0)
    seg = detect_sources(gaussian_filter(r - bg, 1.3), 1.5 * sd / 4.6, 8)
    src = np.zeros(r.shape, bool) if seg is None else binary_dilation(seg.data > 0, iterations=3)
    y, x = np.indices(r.shape)
    hole = np.hypot(x - 127.5, y - 127.5) < radius
    best = None
    for _ in range(200):
        a = rng.uniform(0, 2 * np.pi)
        d = rng.uniform(2 * radius + 1, 127 - radius)
        dx, dy = int(d * np.cos(a)), int(d * np.sin(a))
        bad = src[y[hole] + dy, x[hole] + dx].mean()
        if best is None or bad < best[0]:
            best = (bad, dx, dy)
        if bad == 0:
            break
    ring = (np.hypot(x - 127.5, y - 127.5) < radius + 6) & ~hole
    if best[0] > 0.02 or src[ring].mean() > 0.3:
        return None
    out = stamp.copy()
    out[:, y[hole], x[hole]] = stamp[:, y[hole] + best[2], x[hole] + best[1]]
    return out


def farther(stamp, factor, fwhm, sky):
    """A bright real galaxy `factor` times farther: smaller, blurred back to the same seeing, on a new sky."""
    out = []
    for c, a in enumerate(stamp.astype(float)):
        _, bg, _ = sigma_clipped_stats(a, mask_value=0)
        s = np.sqrt(factor**2 - 1) * fwhm * SEEING[c] / 2.355 / PX
        z = zoom(gaussian_filter(a - bg, s), 1 / factor, order=1)
        n = z.shape[0]
        pad = np.zeros((256, 256))
        o = (256 - n) // 2
        pad[o : o + n, o : o + n] = z
        out.append(pad)
    return (np.array(out) + sky).astype(np.float32)
