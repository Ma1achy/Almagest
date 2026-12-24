"""From linear light to a picture: glare, exposure, curve. Nothing here changes the light that was computed.

Glare: a fraction `a` of all light is spread by optics into wings falling as r^-2 (King 1971 aureole; 6-8% in good telescopes,
10-15% for an ordinary lens or an eye), on unclipped values. No threshold, no tint, energy kept.
Curve: one film-like S curve on brightness. Hue and chroma are the light's own; only light brighter than the screen's white pales. One rule for every picture."""
import numpy as np
from scipy import fft

LUMA = np.array([.2126, .7152, .0722])


def glare(im, a=.1, core=.0012, slope=2., near=.8):
    """core: radius (of picture width) where the wing flattens. near: part of the glare in a tight halo (r^-3.5) next to the light."""
    h, w = im.shape[:2]; H, W = fft.next_fast_len(2 * h), fft.next_fast_len(2 * w); y = np.minimum(np.arange(H), H - np.arange(H))[:, None]; x = np.minimum(np.arange(W), W - np.arange(W))[None]
    r2 = (x * x + y * y) / w**2; k1 = (1 + r2 / core**2)**(-slope / 2) * np.exp(-r2 / .5); k2 = (1 + r2 / (1.6 * core)**2)**-1.75; k = (1 - near) * k1 / k1.sum() + near * k2 / k2.sum(); K = fft.rfft2(k.astype(np.float32), workers=4); o = np.empty_like(im, np.float32)
    for c in range(3): o[..., c] = (1 - a) * im[..., c] + a * fft.irfft2(fft.rfft2(im[..., c].astype(np.float32), (H, W), workers=4) * K, (H, W), workers=4)[:h, :w]
    return np.maximum(o, 0)


_M1 = np.array([[.4122214708, .5363325363, .0514459929], [.2119034982, .6806995451, .1073969566], [.0883024619, .2817188376, .6299787005]])
_M2 = np.array([[.2104542553, .7936177850, -.0040720468], [1.9779984951, -2.4285922050, .4505937099], [.0259040371, .7827717662, -.8086757660]])


def lift(y, k):
    """Colour strength times k at the same hue and lightness (Oklab, Ottosson 2020). Out-of-range colours are pulled back towards grey, not clipped,
    so an orange stays orange."""
    q = np.cbrt(np.maximum(y, 0) @ _M1.T) @ _M2.T; i2, i1 = np.linalg.inv(_M2).T, np.linalg.inv(_M1).T; back = lambda c: np.concatenate([q[..., :1], q[..., 1:] * c], -1) @ i2
    lo, hi = np.zeros(y.shape[:-1] + (1,)), np.broadcast_to(k, y.shape[:-1] + (1,)).copy(); hi0 = hi.copy(); ok = lambda c: (lambda r: ((r > -1e-3) & (r < 1.001)).all(-1, keepdims=True))((back(c)**3) @ i1); full = ok(hi0)
    for _ in range(9): m = (lo + hi) / 2; g = ok(m); lo = np.where(g, m, lo); hi = np.where(g, hi, m)
    return np.clip((back(np.where(full, hi0, lo))**3) @ i1, 0, 1)


def true(x, contrast=1.2, pale=(1., 12.)):
    """The light's own colour on the screen. The brightest channel goes through a film curve, y = n^c / (n^c + k), middle grey to itself; the ratios between channels are the light's, so hue and
    chroma are those of the light. Only light brighter than pale[0] (1: white) starts to pale, along a straight line to white in Oklab, which keeps its hue, and is white at pale[1]."""
    m = np.maximum(x.max(-1, keepdims=True), 1e-9); p = m**contrast; o = np.maximum(x, 0) / m * p / (p + .18**contrast * (1 / .18 - 1)); s = np.clip(np.log(m / pale[0]) / np.log(pale[1] / pale[0]), 0, 1); s = s * s * (3 - 2 * s)
    q = np.cbrt(o @ _M1.T) @ _M2.T; q = q * (1 - s) + np.array([1., 0, 0]) * s; return np.where(s > 0, lift((q @ np.linalg.inv(_M2).T)**3 @ np.linalg.inv(_M1).T, 1.), o)


def srgb8(y):
    y = np.where(y < .0031308, 12.92 * y, 1.055 * np.maximum(y, 1e-9)**(1 / 2.4) - .055); return (255 * np.clip(y, 0, 1) + np.random.default_rng(0).random(y.shape)).clip(0, 255).astype(np.uint8)


def meter(im, ev=1.7, floor=.02):
    """Exposure that puts the median lit disc pixel `ev` stops over middle grey."""
    l = im @ LUMA; t = l[l > floor * np.percentile(l, 99.5)]; return .18 * 2**ev / np.median(t) if t.size else 1.


def high(im, at=6., pct=99.):
    """Exposure that puts the `pct` percentile of the light `at` times over white: blazing parts are meant to burn out, as in a photograph of a fire."""
    l = im @ LUMA; return at / max(np.percentile(l, pct), 1e-30)


def develop(im, sky=None, sky_ev=-7.6, ev=2.4, a=.01, exposure=None, at=None, soft=.5, core=.0012, near=.8, **k):
    """soft: spread (pixels, sigma) of the sharpest point the lens can make, put on before the film sees the light, so that very bright edges do not show stairs. sky_ev: where the mean sky sits, in stops from middle grey (free choice, always stated). Returns bytes, exposure."""
    e = exposure if exposure is not None else high(im, at) if at else meter(im, ev); x = im * e
    if soft: from scipy.ndimage import gaussian_filter; x = gaussian_filter(x, (soft, soft, 0))
    x = glare(x, a, core, near=near) if a else x
    if sky is not None: x = x + glare(sky * .18 * 2**sky_ev, .02)
    return srgb8(true(x, **k)), e
