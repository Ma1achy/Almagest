"""From linear light to a picture. Everything optical is in nMgy per square arcsec, the unit of the engine. Order: linear
scene, telescope glare (a named PSF with its true wings), exposure, film curve. Nothing here adds light."""
import numpy as np
from PIL import Image, ImageDraw, ImageFont
JY = 1 / 3.631e-6  # nMgy per Jy
STAR = lambda t: _bb(np.asarray(t, float))


def _bb(t):
    """Colour of a blackbody in the three broad bands (630, 540, 450 nm), relative to a flat I_nu = white, G = 1."""
    x = 14387.8 / (np.array([.630, .540, .450]) * t[..., None]); b = 1 / (np.array([.630, .540, .450])**3 * np.expm1(x)); return b / b[..., 1:2]


def moffat(n, fwhm, beta=2.6, halo=.03):
    y, x = np.indices((n, n)) - n // 2; r2 = x * x + y * y; a = fwhm / 2 / np.sqrt(2**(1 / beta) - 1); k = (1 + r2 / a**2)**-beta; h = 1 / (1 + r2 / (6 * fwhm)**2)**1.5; return (1 - halo) * k / k.sum() + halo * h / h.sum()


def glare(im, fwhm=1.6, halo=.03, spikes=0.):
    """Convolve with a telescope PSF in linear light; borders are padded by reflection. Unit integral: no light is made."""
    h, w = im.shape[:2]; m = min(192, h // 2, w // 2); q = np.pad(im, ((m, m), (m, m), (0, 0)), 'reflect'); H, W = q.shape[:2]; n = 2 * m + 1; k = moffat(n, fwhm, halo=halo)
    if spikes:
        y, x = np.indices((n, n)) - n // 2; s = (np.exp(-np.abs(x) / .7) / (1 + np.abs(y) / 3)**1.6 + np.exp(-np.abs(y) / .7) / (1 + np.abs(x) / 3)**1.6); k = (1 - spikes) * k + spikes * s / s.sum()
    y, x = np.indices((n, n)) - m; k = k * np.clip(1 - np.hypot(x, y) / m, 0, 1)**.5; k /= k.sum()  # fades to nothing at the edge of the kernel
    K = np.zeros((H, W)); K[:n, :n] = k; K = np.roll(K, (-m, -m), (0, 1)); F = np.fft.rfft2(K); return np.stack([np.fft.irfft2(np.fft.rfft2(q[..., c]) * F, (H, W))[m:m + h, m:m + w] for c in range(im.shape[2])], -1).clip(0)


def sky(w, h, px, seed=1, stars=1500., faint=25., bright=11., gal=2.5e4, glimit=24.5, fwhm=1.5):
    """Foreground stars and faint background galaxies for a field with px arcsec per pixel; nMgy/arcsec2.
    Counts: stars per square degree brighter than 20 = `stars`, slope 0.22 dex/mag; galaxies brighter than 24.5 per deg2 = gal, slope 0.35. PRIOR."""
    g = np.random.default_rng(seed); im = np.zeros((h, w, 3)); deg2 = w * h * px * px / 3600.**2
    n = g.poisson(min(stars * 10**(.22 * (faint - 20)) * deg2, 4e5)); m = faint + np.log10(np.maximum(g.random(n), 1e-9)) / .22; m = np.maximum(m, bright); x, y = g.random(n) * w, g.random(n) * h; col = _bb(np.clip(g.lognormal(np.log(4700), .27, n), 3000, 14000)) * (10**(-.4 * (m - 22.5)) / px**2)[:, None]
    ix, iy = np.floor(x - .5).astype(int), np.floor(y - .5).astype(int); fx, fy = x - .5 - ix, y - .5 - iy
    for a, b, wt in ((0, 0, (1 - fx) * (1 - fy)), (1, 0, fx * (1 - fy)), (0, 1, (1 - fx) * fy), (1, 1, fx * fy)): ok = (ix + a >= 0) & (ix + a < w) & (iy + b >= 0) & (iy + b < h); np.add.at(im, (iy[ok] + b, ix[ok] + a), col[ok] * wt[ok][:, None])
    n = g.poisson(min(gal * deg2, 30000)); m = np.maximum(glimit + np.log10(np.maximum(g.random(n), 1e-9)) / .35, 15.5); yy, xx = np.mgrid[0:h, 0:w]
    for i in range(n):
        re = max(.35 * 10**(.14 * (24.5 - m[i])) * g.lognormal(0, .35), .1) / px; q = g.uniform(.25, 1); pa = g.random() * np.pi; cx, cy = g.random() * w, g.random() * h; r = int(np.ceil(min(7 * max(re, .7), 200))); x0, x1, y0, y1 = max(0, int(cx) - r), min(w, int(cx) + r + 1), max(0, int(cy) - r), min(h, int(cy) + r + 1)
        if x1 <= x0 or y1 <= y0: continue
        X, Y = xx[y0:y1, x0:x1] + .5 - cx, yy[y0:y1, x0:x1] + .5 - cy; c, s = np.cos(pa), np.sin(pa); rr = np.sqrt((X * c + Y * s)**2 + ((-X * s + Y * c) / q)**2 + .25) / re; late = g.random() < .65
        p = np.exp(-1.68 * rr) if late else np.exp(-7.67 * (rr**.25 - 1)); 
        if late and re > 2.5: th = np.arctan2((-X * s + Y * c) / q, X * c + Y * s); p = p * (1 + .6 * np.cos(2 * th - 4.5 * np.log(rr + .15) + pa)) 
        p = p * np.clip(1.4 * (1 - rr * re / r), 0, 1); im[y0:y1, x0:x1] += (p / max(p.sum(), 1e-9) * 10**(-.4 * (m[i] - 22.5)) / px**2)[..., None] * _bb(np.array(g.normal(6300, 700) if late else g.normal(4300, 250)))
    return im


D65 = np.array([.87, 1., 1.326])  # daylight as the eye's white; the engine's nMgy white is a flat I_nu


def film(x, sat=1.):
    """Film curve on linear RGB where 1.0 is mid-highlight. The curve acts on the brightest channel, so hue holds; very bright light bleaches."""
    x = np.maximum(x, 0); m = np.maximum(x.max(-1, keepdims=True), 1e-9); y = 1 - np.exp(-1.25 * m**1.08); c = x / m; l = np.clip((np.log10(m) - .15) / 1.5, 0, 1)**1.2; c = c + (1 - c) * l
    if sat != 1: g = c.mean(-1, keepdims=True); c = np.clip(g + (c - g) * sat, 0, 1)
    o = y * c; o = np.where(o < .0031308, 12.92 * o, 1.055 * o**(1 / 2.4) - .055); return o


def to8(v, seed=0): return Image.fromarray(np.clip(v * 255 + np.random.default_rng(seed).random(v.shape[:2])[..., None], 0, 255).astype(np.uint8))


def stretch(x, soft): return np.arcsinh(x / soft) / np.arcsinh(1 / soft)  # named use only: survey-style asinh for wide-range radio maps


def rgb_stretch(x, soft):
    m = np.maximum(x.max(-1, keepdims=True), 1e-12); return x / m * stretch(m, soft)


def font(px, bold=False):
    for f in ('/usr/share/fonts/truetype/liberation/LiberationSans-%s.ttf' % ('Bold' if bold else 'Regular'), '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf'):
        try: return ImageFont.truetype(f, px)
        except OSError: pass
    return ImageFont.load_default()


def label(im, title, sub='', bar=None):
    """Two lines in a strip under the picture, never over it, and an optional scale bar (pixels, text) in the picture."""
    w, h = im.size; o = Image.new('RGB', (w, h + 64), '#101010'); o.paste(im, (0, 0)); d = ImageDraw.Draw(o); d.text((18, h + 8), title, fill='#f0f0f0', font=font(21, True)); d.text((18, h + 36), sub, fill='#a0a0a0', font=font(15))
    if bar: n, t = bar; d.line([w - 30 - n, h - 28, w - 30, h - 28], fill='#e8e8e8', width=3); d.text((w - 30 - n / 2 - d.textlength(t, font(16)) / 2, h - 54), t, fill='#e8e8e8', font=font(16))
    return o


def grid(ims, cols, gap=10):
    rows = [ims[i:i + cols] for i in range(0, len(ims), cols)]; W = max(sum(i.width for i in r) + gap * (len(r) - 1) for r in rows); H = sum(max(i.height for i in r) for r in rows) + gap * (len(rows) - 1); o = Image.new('RGB', (W, H), '#101010'); y = 0
    for r in rows:
        x = 0
        for i in r: o.paste(i, (x, y)); x += i.width + gap
        y += max(i.height for i in r) + gap
    return o
