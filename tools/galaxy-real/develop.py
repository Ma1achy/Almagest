"""Take the picture as a real one is taken: telescope, pixel, filters, exposure, sky, noise, then the observatories' stretch.

    python3 tools/galaxy-real/develop.py IMAGE.npy OUT.png --pixel PC [--telescope hst|vlt] [--distance MPC] [--minutes 30] [--stretch colour|glow]
"""
import argparse, math
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter

# Collecting area (m2), throughput with detector, core FWHM (arcsec), share of light in the wide wings; sky in mag/arcsec2 for I V B.
TELESCOPES = {'hst': dict(area=4.0, through=.32, fwhm=.085, wings=.06, sky=(22.1, 22.5, 23.1, 22.4), read=5.),
              'vlt': dict(area=52., through=.40, fwhm=.75, wings=.08, sky=(19.8, 21.6, 22.6, 20.9), read=4.)}
WIDTH = (.25e-6 / .806e-6, .12e-6 / .536e-6, .08e-6 / .433e-6, .0078e-6 / .658e-6)   # fractional band width


def expose(nmgy, pixel_arcsec, telescope='hst', minutes=30., seed=1):
    """nMgy per pixel above the air to nMgy per pixel as measured, sky taken off."""
    t = TELESCOPES[telescope]; rng = np.random.default_rng(seed); out = np.empty_like(nmgy, dtype=np.float64)
    for c in range(len(nmgy)):
        s = t['fwhm'] / 2.3548 / pixel_arcsec; a = nmgy[c].astype(np.float64)
        core = gaussian_filter(a, s) if s > .25 else a
        wide = .7 * gaussian_filter(a, max(6 * s, 1.5)) + .3 * gaussian_filter(a, max(40 * s, 8.))
        a = (1 - t['wings']) * core + t['wings'] * wide
        # 1 nMgy is 3.631e-32 W/m2/Hz; photons a second a m2 over a band of fractional width w: f_nu w / h.
        rate = 3.631e-32 * WIDTH[c] / 6.62607e-34 * t['area'] * t['through']
        sky = 10 ** (.4 * (22.5 - t['sky'][c])) * pixel_arcsec**2
        n = rate * minutes * 60
        electrons = rng.normal(0, 1, a.shape) * np.sqrt(np.maximum((a + sky) * n, 0) + t['read'] ** 2 * max(1, minutes / 10)) + a * n
        out[c] = electrons / n
    return out


# Absolute magnitude (AB) of the "star" that gives a population its pixel to pixel scatter, sum L^2 / sum L, in I V B.
# Old: blue discs have -3.17 + 2.15 (g - i) in i (search extract), near -1.7; V and B are PRIOR. Under 100 Myr: supergiants, PRIOR.
FLUCTUATION = {'old': (-1.7, -.4, .7), 'young': (-4.6, -4.4, -4.4)}


def grain(nmgy, distance_mpc, seed=1):
    """(9, h, w) of preview.py to four bands, with the light of finitely many stars: each pixel is a gamma draw of its mean and L^2 sum."""
    rng = np.random.default_rng(seed); out = np.empty((4,) + nmgy.shape[1:])
    shared = {k: rng.random(nmgy.shape[1:]) for k in FLUCTUATION}
    from scipy.special import gammaincinv
    for c in range(3):
        out[c] = 0
        for k, at in (('old', 0), ('young', 3)):
            one = 10 ** (.4 * (22.5 - FLUCTUATION[k][c] - 25 - 5 * math.log10(distance_mpc))); mean = np.maximum(nmgy[at + c], 0); n = mean / one
            # The same stars shine in all three bands: one rank for the three.
            z = shared[k]; g = np.where(n > 60, 1 + _normal(z) / np.sqrt(np.maximum(n, 1e-9)), 0); few = n <= 60
            g[few] = gammaincinv(np.maximum(n[few], 1e-4), z[few]) / np.maximum(n[few], 1e-4)
            out[c] += mean * np.clip(g, 0, 1e4)
    out[3] = nmgy[6]
    return out


def field(shape, pixel_arcsec, seed=1, stars_per_arcmin2=2.5):
    """(4, h, w) nMgy: foreground stars and far galaxies as the sky has them at high latitude, to 26 mag. Galaxies: 10^(.35 (I - 24.3)) per
    arcmin^2 per mag, .35 dex a magnitude [PRIOR], mostly a few tenths of an arcsecond wide and of ordinary colours."""
    h, w = shape; rng = np.random.default_rng(seed + 77); out = np.zeros((4, h, w)); area = h * w * (pixel_arcsec / 60) ** 2
    def lay(x, y, s, q, a, f):
        n = int(min(5 * s + 3, 90)); i0, i1, j0, j1 = max(0, int(x) - n), min(w, int(x) + n + 1), max(0, int(y) - n), min(h, int(y) + n + 1)
        if i1 <= i0 or j1 <= j0: return
        X, Y = np.meshgrid(np.arange(i0, i1) + .5 - x, np.arange(j0, j1) + .5 - y); u, v = X * math.cos(a) + Y * math.sin(a), (Y * math.cos(a) - X * math.sin(a)) / q
        p = np.exp(-np.hypot(u, v) / s) if s > .5 else np.exp(-(X * X + Y * Y) / .5)
        for c in range(4): out[c, j0:j1, i0:i1] += f[c] * p / p.sum()
    N = lambda m: 10 ** (.35 * (m - 24.3)) / (.35 * math.log(10))
    for _ in range(rng.poisson(area * N(26))):
        m = 26 + math.log10(rng.random()) / .35; r = .28 * 10 ** (-.12 * (m - 24)) * math.exp(.35 * rng.normal()) / 1.678 / pixel_arcsec
        vi, bv = np.clip(rng.normal(.9, .35), .1, 2), np.clip(rng.normal(.7, .4), 0, 1.8); I = 10 ** (.4 * (22.5 - m))
        lay(rng.random() * w, rng.random() * h, r, .3 + .7 * rng.random(), math.pi * rng.random(), (I, I * 10 ** (-.4 * vi), I * 10 ** (-.4 * (vi + bv)), I))
    for _ in range(rng.poisson(area * stars_per_arcmin2)):
        # Fields with a star under 17 mag are not chosen for a portrait.
        m = max(17., 25.5 + math.log10(rng.random()) / .16); t = rng.random(); vi, bv = (.3 + 1.1 * t ** 2, .3 + .8 * t); I = 10 ** (.4 * (22.5 - m))
        x, y, f = rng.random() * w, rng.random() * h, (I, I * 10 ** (-.4 * vi), I * 10 ** (-.4 * (vi + bv)), I)
        lay(x, y, 0, 1, 0, f)
        # Four spikes of the mirror's supports, a few per cent of the light, falling as one over distance.
        for a in (.6, .6 + math.pi / 2, .6 + math.pi, .6 + 1.5 * math.pi) if m < 18.5 else ():
            for d in np.arange(1.5, min(w / 8, 60), .5):
                i, j = int(x + d * math.cos(a)), int(y + d * math.sin(a))
                if 0 <= i < w and 0 <= j < h:
                    for c in range(4): out[c, j, i] += .003 * f[c] / d
    return out


def _normal(u):
    from scipy.special import ndtri
    return ndtri(np.clip(u, 1e-7, 1 - 1e-7))


def srgb(x):
    x = np.clip(x, 0, 1)
    return np.where(x <= .0031308, 12.92 * x, 1.055 * x ** (1 / 2.4) - .055)


# White: an average spiral's light comes out neutral in I, V, B, the usual choice for galaxy pictures.
WHITE = np.array([.52, .90, 1.58])


def with_line(img, share=.3):
    """Three bands from four: H-alpha goes into red, a little into blue, so that ionised gas is pink."""
    out = img[:3].copy(); out[0] += share * img[3]; out[2] += .12 * share * img[3]
    return out


def colour(img, white=WHITE, level=None, soft=250., sat=2.2, black=.001):
    """Each filter through its own asinh curve, then red, green, blue, and a little saturation: how observatories make their
    colour pictures (stretch the filters one by one, then colour them). One curve for all three (Lupton+ 2004) keeps every hue at full strength instead."""
    x = img * white[:, None, None]; level = level or np.percentile(x.mean(0), 99.9)
    y = np.arcsinh(soft * np.maximum(x / level - black, 0)) / math.asinh(soft)
    # A shoulder from .75 up: a core grades into white instead of ending in a flat disc.
    m = y.mean(0); d = y - m; f = np.where(m > .75, .75 + .25 * (1 - np.exp(-(m - .75) / .25)), m)
    # Weak hues are raised most; a reddened lane is already strong in colour and is held. White has no hue.
    y = f + sat * d / (1 + (sat - 1) * np.minimum(np.abs(d).max(0) / np.maximum(m, 1e-9) / .5, 1.5)) * np.clip((1.05 - f) / .4, 0, 1)
    return np.clip(y, 0, 1)


def glow(img, white=WHITE, level=None):
    """Linear light and a film shoulder: what LOOK.md asks of the main picture."""
    x = np.maximum(img * white[:, None, None], 0); level = level or np.percentile(x.mean(0), 98.5)
    x = x / level * .55; i = x.max(0); f = np.where(i > .5, .5 + .5 * (1 - np.exp(-(i - .5) / .5)), i)
    y = x * (f / np.maximum(i, 1e-30)); over = np.clip((i - 1) / 6, 0, 1)
    return y + (f - y) * over


def save(rgb, path, linear_out=False):
    a = rgb if linear_out else srgb(rgb)
    Image.fromarray((np.moveaxis(np.clip(a, 0, 1), 0, -1) * 255 + .5).astype(np.uint8)).save(path)


if __name__ == '__main__':
    q = argparse.ArgumentParser(); q.add_argument('image'); q.add_argument('out'); q.add_argument('--pixel', type=float, required=True)
    q.add_argument('--telescope', default='hst'); q.add_argument('--distance', type=float, default=20.); q.add_argument('--made', type=float, default=None)
    q.add_argument('--minutes', type=float, default=40.); q.add_argument('--stretch', default='colour'); o = q.parse_args()
    img = np.load(o.image) if o.image.endswith('.npy') else None
    if o.made: img = img * (o.made / o.distance) ** 2
    if len(img) == 9: img = grain(img, o.distance)
    arcsec = o.pixel / (o.distance * 1e6) * 206264.8
    seen = expose(img, arcsec, o.telescope, o.minutes)
    if len(seen) == 4: seen = with_line(seen)
    save(colour(seen) if o.stretch == 'colour' else glow(seen), o.out, o.stretch == 'colour'); print(o.out, 'pixel', round(arcsec, 3), 'arcsec')
