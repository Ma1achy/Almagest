"""Pictures from linear light: glare of a round telescope, exposure, a film-like curve that rolls off to white."""
import numpy as np
from PIL import Image, ImageDraw, ImageFont
def glare(I, share=.12, core=.7):
    """Wide wings (a sum of soft discs falling as 1/r^3) holding `share` of the light, applied to everything alike."""
    H, W = I.shape[:2]; P = np.pad(I, ((H // 2,) * 2, (W // 2,) * 2, (0, 0)), mode="edge"); h, w = P.shape[:2]; y = np.minimum(np.arange(h), h - np.arange(h))[:, None]; x = np.minimum(np.arange(w), w - np.arange(w))[None]; r2 = (x * x + y * y).astype(float); k = np.zeros((h, w))
    for s_, a in ((2, .45), (6, .25), (18, .15), (60, .1), (180, .05)): q = 1 / (1 + r2 / (s_ * s_)) ** 1.5; k += a * q / q.sum()
    c = np.exp(-r2 / (2 * core * core)); k = (1 - share) * c / c.sum() + share * k; f = np.fft.rfft2(k); out = np.stack([np.fft.irfft2(np.fft.rfft2(P[..., b]) * f, s=(h, w)) for b in range(I.shape[2])], -1); return np.maximum(out[H // 2:H // 2 + H, W // 2:W // 2 + W], 0)
def film(x):
    """Linear in the middle, shoulder to white; bright colours lose colour as they saturate."""
    l = x.max(-1, keepdims=True); m_ = 1 - np.exp(-1.15 * l); w = 1 - np.exp(-(l / 5.) ** 1.6)       # no kink: colour leaves slowly, then fast
    return np.clip(x / np.maximum(l, 1e-12) * m_ * (1 - w) + w * m_, 0, 1)
def srgb(x): return np.where(x < .0031308, 12.92 * x, 1.055 * np.maximum(x, 1e-9) ** (1 / 2.4) - .055)
def save(x, path, label=None):
    im = Image.fromarray((np.clip(srgb(x), 0, 1) * 255 + .5).astype(np.uint8))
    if label: d = ImageDraw.Draw(im); f = ImageFont.load_default(size=max(14, im.width // 66)); d.text((im.width // 80 + 1, im.height // 60 + 1), label, fill=(0, 0, 0), font=f); d.text((im.width // 80, im.height // 60), label, fill=(235, 235, 235), font=f)
    im.save(path)
def stars(shape, Av, kext, n=1400, seed=4):
    """Background stars: a steep brightness law, black-body colours, dimmed by all the dust in front."""
    r = np.random.default_rng(seed); H, W = shape; o = np.zeros((H, W, len(kext))); x, y = r.uniform(1, W - 2, n), r.uniform(1, H - 2, n); f = np.minimum((r.uniform(0, 1, n) + 3e-4) ** -1.05, 900); T = 10 ** r.normal(3.72, .13, n)
    for a, b, q, t in zip(x, y, f, T):
        i, j = int(a), int(b); u, v = a - i, b - j; col = np.array([1., (t / 5500) ** .55, (t / 5500) ** 1.3]); col = col / col.mean() * q * np.exp(-.921 * np.asarray(kext) * Av[j, i])
        for p, s_, w in ((i, j, (1 - u) * (1 - v)), (i + 1, j, u * (1 - v)), (i, j + 1, (1 - u) * v), (i + 1, j + 1, u * v)): o[s_, p] += w * col
    return o
