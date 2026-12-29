"""Background diagnostics shared by the survey probe and multi-field audit."""
import numpy as np
from scipy.ndimage import gaussian_filter, maximum_filter


def rms(a):
    x = a[::5, ::5]
    return np.median(abs(x - np.median(x))) * 1.4826


def blank_sky(img):
    # Same source veto in all colours, independent of the display clip.
    blank = np.ones(img.shape[:2], bool)
    for c in range(img.shape[2]):
        smooth = gaussian_filter(img[:, :, c], 4)
        blank &= maximum_filter(smooth, 21) < np.median(smooth) + 3 * rms(smooth)
    return blank


def stretch(img):
    a = gaussian_filter(img, (1, 1, 0))
    y = np.maximum(1e-10, a.mean(axis=2, keepdims=True))
    rgb = a / y * np.arcsinh(y / 0.000032) / 4.8
    return a, (np.clip(rgb, 0, 1) * 255).astype("uint8")


def spectrum(img, blank):
    """Mean radial power in 1/16 cycle/pixel bins from source-free subtiles."""
    n = 32
    win = np.outer(np.hanning(n), np.hanning(n))
    r = np.hypot(np.fft.fftfreq(n)[:, None], np.fft.rfftfreq(n))

    def blocks(a):
        return a.reshape(len(a) // n, n, -1, n).transpose(0, 2, 1, 3).reshape(-1, n, n)

    ok = blocks(blank).all((1, 2))
    if ok.sum() < 3:
        return None
    result = []
    for a in img.transpose(2, 0, 1):
        t = blocks(a)[ok]
        t = t - t.mean((1, 2), keepdims=True)
        ps = np.mean(abs(np.fft.rfft2(win * t)) ** 2, axis=0) / (win**2).sum()
        result.append([ps[(r >= i / 16) & (r < (i + 1) / 16)].mean() for i in range(8)])
    return np.array(result)


def correlated(shape, power, rng):
    """Draw independent phases with the fitted radial drizzle spectrum."""
    y, x = shape
    r = np.hypot(np.fft.fftfreq(y)[:, None], np.fft.rfftfreq(x))
    w = np.interp(r, (np.arange(8) + 0.5) / 16, np.sqrt(power))
    noise = np.fft.irfft2(w * np.fft.rfft2(rng.standard_normal(shape)), s=shape)
    return noise / noise.std()


def subtract_sky(image, mask, residual):
    """Place the source-free mean on the calibrated median-sky system.

    Median subtraction includes the wings of unresolved sources. Their
    contribution depends on survey depth and the catalogue faint cutoff.
    Only shift the origin of signed flux, preserving all colour gains.
    """
    image += np.asarray(residual) * 1e-6 - image[mask].mean(0, dtype=float)


def synthesis_power(target):
    """Compensate for the finite FFT window in the fitted power spectrum.

    The same Hann window is applied to both fit and validation tiles.
    Directly drawing the observed spectrum would therefore smooth it twice.
    Correct the transfer with a deterministic, independent noise probe.
    """
    result = target.copy()
    shape = (384, 384)
    mask = np.ones(shape, bool)
    for _ in range(2):
        probe = correlated(shape, result, np.random.default_rng(314))
        observed = spectrum(probe[:, :, None], mask)[0]
        result *= target / observed
    return result
