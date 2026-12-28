"""From linear light to a picture: glare from the true brightness, then a film-like curve.

Glare: the measured scatter of the human eye (CIE small-angle disability glare, 10/theta^3 + 5/theta^2 for a young eye, theta in
degrees, light in lux against cd/m2), so the wings follow from the angular size of a pixel and nothing else. About a quarter of
the light leaves the core. Film: three overlapping dye layers, a toe and a long shoulder; overexposed colour bleaches to white
while the fall-off keeps its hue.
"""
import numpy as np

LUM = np.array([.2126, .7152, .0722])


def eye_kernel(H, W, deg, strength=1.):
    y = np.minimum(np.arange(H), H - np.arange(H))[:, None]; x = np.minimum(np.arange(W), W - np.arange(W))[None]; th = np.hypot(x, y) * deg
    core = 0.55 * deg + .035; k = (10 / (th**2 + core**2)**1.5 + 5 / (th**2 + core**2)) * np.radians(deg)**2 * strength     # per steradian -> per pixel; the core softens at two arc-minutes
    k[0, 0] = 0; s = k.sum(); return k, s


def glare(img, deg, strength=1., pad=.5, veil=.012):
    """Core, eye-like wings, and the even veil of light bounced inside the lens (1-2 % is typical of a clean photographic lens)."""
    h, w = img.shape[:2]; P = int(max(h, w) * pad); H, W = h + P, w + P; k, s = eye_kernel(H, W, deg, strength)
    y = np.minimum(np.arange(H), H - np.arange(H))[:, None]; x = np.minimum(np.arange(W), W - np.arange(W))[None]; b = np.exp(-np.hypot(x, y) / (.16 * max(h, w))); k += b * (veil * strength / b.sum()); s += veil * strength; s = min(s, .6); k *= s / k.sum(); k[0, 0] = 1 - s; K = np.fft.rfft2(k)
    return np.stack([np.maximum(np.fft.irfft2(np.fft.rfft2(img[..., c], (H, W)) * K, (H, W))[:h, :w], 0) for c in range(3)], -1).astype(np.float32)


# Dye layers overlap: strong red light also reaches the green layer, then the blue one. Rows sum to 1, so grey stays grey.
MIX = np.array([[.90, .08, .02], [.075, .86, .065], [.030, .095, .875]]); UN = np.linalg.inv(MIX * 1.15 - np.eye(3) * .15)              # the couplers in the film put the colour back, a little more than fully


def film(x, contrast=1.):
    """Linear light, mid grey .18, to display values. Four stops up is nearly white; ten down is black."""
    y = np.maximum(np.nan_to_num(x) @ MIX.T, 1e-9); e = np.log2(y / .18); lo, hi = -8.5, 5.5; t = np.clip((e - lo) / (hi - lo), 0, 1); p = -lo / (hi - lo); s = 8.6 * contrast
    f = lambda v: 1 / (1 + np.exp(-s * (v - p - .035))); a, b = f(0.), f(1.); d = (f(t) - a) / (b - a); m = (f(p) - a) / (b - a); g = d**(np.log(.20) / np.log(m)); g = np.clip(g @ UN.T, 0, 1)
    return np.where(g <= .0031308, 12.92 * g, 1.055 * g**(1 / 2.4) - .055)


def meter(img, share):
    """Spot meter: the light level exceeded by `share` of the picture (0.02 = the brightest fiftieth)."""
    y = np.asarray(img, np.float64) @ LUM; return float(np.quantile(y, 1 - share))


LAST = {}


def develop(img, stops, white, deg, strength=1., contrast=1., wb=None, fill=False):
    """img: linear light. white: the light level called 1. stops: how many stops above mid grey that level is printed.
    fill: the scene goes on past the frame, so glare also arrives from outside. wb: linear RGB of the light that should print neutral (the camera's white balance); None is daylight, 6500 K."""
    if wb is not None: wb = np.asarray(wb, float); img = img / (wb / (wb @ LUM))
    LAST.update(img=np.asarray(img, np.float32), white=white, deg=deg); x = img / white * .18 * 2.0**stops; 
    if fill: p = max(x.shape[:2]) // 5; x = glare(np.pad(x.astype(np.float64), ((p, p), (p, p), (0, 0)), 'reflect'), deg, strength)[p:-p, p:-p]
    elif strength: x = glare(x.astype(np.float64), deg, strength)
    return film(x, contrast)


def save(path, rgb, note=None):
    from PIL import Image, ImageDraw, ImageFont
    g = np.random.default_rng(0); im = Image.fromarray((np.clip(rgb, 0, 1) * 255 + g.random(rgb.shape)).clip(0, 255).astype(np.uint8))
    if note: d = ImageDraw.Draw(im); d.text((24, im.height - 44), note, fill=(205, 205, 205), font=ImageFont.load_default(size=20), stroke_width=2, stroke_fill=(0, 0, 0))
    im.save(path)
