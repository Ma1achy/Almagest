"""Camera: linear light -> glare -> exposure -> film curve -> PNG.

Glare is a wide-winged kernel laid over everything bright enough to show it:
2 per cent of the light in a halo falling as r^-2.2, as optics and eyes do.
No survey stretch. `survey` keeps the asinh version for second pictures."""
from __future__ import annotations
import pathlib
import numpy as np
import scipy.fft as sf
from PIL import Image, ImageDraw, ImageFont

WHITE_T = 5800.0


def rgb_weights(lam):
    """Eye-like response, micron: three overlapping bells."""
    g = lambda c, a, b: np.exp(-0.5 * ((lam - c) / np.where(lam < c, a, b)) ** 2)
    return np.stack([g(0.605, 0.033, 0.034) + 0.04 * g(0.445, 0.02, 0.025), g(0.550, 0.038, 0.038), g(0.452, 0.020, 0.026)])


_L = np.linspace(0.38, 0.75, 400)
_W = rgb_weights(_L)
_PW = 1 / _L**5 / np.expm1(14387.8 / (_L * WHITE_T))
_PW = _PW / np.interp(0.55, _L, _PW)


def to_rgb(lam, Lnu, shift=0.0):
    """Linear RGB of a spectrum L_nu(lam), seen redshifted by `shift`.
    A 5800 K surface is white. Units of the input at 0.55 micron."""
    fl = np.interp(_L / (1 + shift), lam, Lnu, left=0, right=0) * (0.55 / _L) ** 2
    m = np.array([[1.75, -0.70, -0.05], [-0.22, 1.32, -0.10], [0.02, -0.17, 1.15]])      # unmix the bells
    c = (_W * fl).sum(1) / (_W * _PW).sum(1)
    return np.maximum(m @ c, 0)


def glare(img, share=0.02, core=1.2, slope=2.2, reach=None):
    h, w = img.shape[:2]
    H, W = sf.next_fast_len(2 * h, real=True), sf.next_fast_len(2 * w, real=True)
    y = np.minimum(np.arange(H), H - np.arange(H))[:, None]
    x = np.minimum(np.arange(W), W - np.arange(W))[None, :]
    r2 = x * x + y * y
    k = (1 + r2 / core**2) ** (-slope / 2) * np.exp(-r2 / (reach or w) ** 2)
    k[0, 0] = 0
    k *= share / k.sum()
    k[0, 0] = 1 - share
    c = np.exp(-r2 / (2 * 0.55**2))
    fk = sf.rfft2(k, workers=4) * sf.rfft2(c / c.sum(), workers=4)
    out = np.stack([sf.irfft2(sf.rfft2(img[..., c], (H, W), workers=4) * fk, (H, W), workers=4)[:h, :w] for c in range(3)], -1)
    return np.maximum(out, 0)


def curve(x):
    """Film: straight in the shadows, a long shoulder towards white: ten times
    middle grey is still not white, so a core keeps its shape. Channels roll
    off alone, so highlights whiten while the fall-off keeps its colour."""
    n = 1.15
    return 1 - (1 + 1.25 * x / n) ** -n


def srgb(v):
    v = np.clip(v, 0, 1)
    return np.where(v <= 0.0031308, 12.92 * v, 1.055 * v ** (1 / 2.4) - 0.055)


def latitude(img, knee=0.8, slope=0.5):
    """Negative film with a long straight line: above the knee, light prints as its
    square root, colour kept. A core a thousand times brighter than a disc still has a shape."""
    y = (img @ np.array([0.21, 0.72, 0.07]))[..., None]
    return img * np.where(y > knee, (np.maximum(y, knee) / knee) ** (slope - 1), 1)


def vivid(img, s):
    """Colour profile of a camera: saturation raised at fixed luminance."""
    y = (img @ np.array([0.21, 0.72, 0.07]))[..., None]
    return np.maximum(y + (img - y) * s, 0)


def develop(img, exposure=None, share=0.02, key=0.18, pct=99.0, sat=1.35, **kw):
    """key: linear value given to the `pct` percentile of luminance."""
    g = glare(img, share, **kw)
    if exposure is None:
        y = g @ np.array([0.21, 0.72, 0.07])
        exposure = key / np.percentile(y, pct)
    n = np.random.default_rng(0).random(g.shape) - 0.5
    g = vivid(g, sat)
    # film layers leak a little into each other, so a pure colour can whiten
    g = g * 0.93 + 0.07 * g.max(-1, keepdims=True)
    return (srgb(curve(latitude(g * exposure))) * 255 + 0.5 + n * 0.9).clip(0, 255).astype(np.uint8), exposure


def survey(img, soft=0.02, scale=1.0):
    i = img.mean(-1, keepdims=True) + 1e-30
    f = np.arcsinh(i * scale / soft) / np.arcsinh(1 / soft) / i
    return (np.clip(img * f, 0, 1) * 255).astype(np.uint8)


def font(size):
    for p in ("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf", "/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf"):
        if pathlib.Path(p).exists():
            return ImageFont.truetype(p, size)
    return ImageFont.load_default(size)


def label(u8, lines, bar=None, size=22, at=(28, 24)):
    """Text top left; bar = (pixels, text) drawn bottom left."""
    im = Image.fromarray(u8)
    d = ImageDraw.Draw(im)
    y = at[1]
    for i, t in enumerate(lines):
        d.text((at[0], y), t, font=font(size if i == 0 else int(size * 0.78)), fill=(235, 235, 235) if i == 0 else (175, 178, 185),
               stroke_width=2, stroke_fill=(0, 0, 0))
        y += int(size * 1.35)
    if bar:
        h = im.height - 34
        d.line([(at[0], h), (at[0] + bar[0], h)], fill=(235, 235, 235), width=3)
        d.text((at[0], h - int(size * 1.25)), bar[1], font=font(int(size * 0.78)), fill=(235, 235, 235), stroke_width=2, stroke_fill=(0, 0, 0))
    return np.asarray(im)


def save(path, u8, linear=None):
    pathlib.Path(path).parent.mkdir(parents=True, exist_ok=True)
    Image.fromarray(u8).save(path)
    if linear is not None:
        h, w = (s // 2 * 2 for s in linear.shape[:2])
        half = linear[:h, :w].reshape(h // 2, 2, w // 2, 2, -1).mean((1, 3))
        s = float(half.max()) / 6e4
        np.savez_compressed(str(path)[:-4] + "_linear.npz", rgb=(half / s).astype(np.float16), scale=s)
