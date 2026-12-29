"""A frame of the zoom from its pages: gas from the angular pages, stars live as points, then the target's own pages.

The observer never moves, so a page is keyed by direction and angular scale alone: one page an octave serves every frame of that octave.
Units: one-world's light (1e6 Lsun per scene unit squared and steradian). Everything stays linear until `develop`.
"""
import os, sys
import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFont
ONE = os.environ.get('ONE_WORLD', os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'objects', 'one-world')); sys.path.insert(0, ONE)
from develop import LUMA, MATRIX, film, glare
KN = 20
smooth = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
PC = 3.0856775814913673e16


def resample(img, scale, W, H):
    """Picture W x H about the page's middle; `scale` page texels a pixel. Shrinking takes the exact mean of the page over each pixel, so no light is lost; enlarging is cubic."""
    h, w = img.shape[:2]
    if scale < 1:
        M = np.array([[scale, 0, w / 2 - scale * W / 2 + .5 * scale - .5], [0, scale, h / 2 - scale * H / 2 + .5 * scale - .5]]); return np.maximum(cv2.warpAffine(img, M, (W, H), flags=cv2.INTER_CUBIC | cv2.WARP_INVERSE_MAP, borderMode=cv2.BORDER_REPLICATE), 0)
    def box(a, n, N):                                                             # means along the first axis between edges in texels; past the page its last row goes on
        x = n / 2 + scale * (np.arange(N + 1) - N / 2); s = np.concatenate([np.zeros((1,) + a.shape[1:]), np.cumsum(a, 0, dtype='f8')]); q = np.clip(x, 0, n); i = np.minimum(q.astype(int), n - 1); f = (q - i).reshape((-1,) + (1,) * (a.ndim - 1))
        S = s[i] + f * a[i] + np.minimum(x, 0).reshape(f.shape) * a[0] + np.maximum(x - n, 0).reshape(f.shape) * a[-1]; return np.diff(S, axis=0) / scale
    return box(box(img, h, H).swapaxes(0, 1), w, W).swapaxes(0, 1).astype('f4')


class Page:
    def __init__(self, base, floor=0.):
        q = {}
        for l in open(base + '.txt'):
            k, *v = l.split()
            if k != 'map': q[k] = [float(x) for x in v]
        self.fov = q['fov'][0]; W, H = (int(x) for x in q['size']); sub = int(q['sub'][0]); self.w, self.h = -(-W // sub), -(-H // sub)
        self.gas = np.fromfile(base + '.gas.f32', 'f4').reshape(self.h, self.w, 4);
        # below the gas model's finest grain the light is smooth: what is finer in a page is the scatter of its rays, and is averaged over a third of that grain
        sig = floor / 3 / (2 * np.tan(self.fov / 2) / self.h)
        if sig > .4: self.gas = cv2.GaussianBlur(self.gas, (0, 0), sig, borderType=cv2.BORDER_REPLICATE)
        self.tau = np.memmap(base + '.tau.f32', 'f4', 'r', shape=(self.h, self.w, KN))
        s = np.fromfile(base + ('.wide.f32' if os.path.exists(base + '.wide.f32') else '.stars.f32'), 'f4').reshape(-1, 7); fw, rt, up = (np.array(q[k]) for k in ('fwd', 'right', 'up')); d = s[:, :3].astype('f8'); r = np.linalg.norm(d, axis=1); z = d @ fw; ok = z > 0; s, d, r, z = s[ok], d[ok], r[ok], z[ok]
        self.x, self.y, self.flux, self.r, self.kind = d @ rt / z, d @ up / z, s[:, 3:6].astype('f8'), r, s[:, 6]; self.k = 2 * np.tan(self.fov / 2)          # tangent plane; k = its height
        keep = (np.abs(self.y) < 1.05 * self.k) & (np.abs(self.x) < 1.05 * self.k * W / H); self.x, self.y, self.flux, self.r = self.x[keep], self.y[keep], self.flux[keep], self.r[keep]


class Sky:
    """Pages of one sight line. `pc`: parsecs a scene unit. `own`: angle within which a listed star is the target itself."""
    def __init__(self, stem, n, pc, k_ext, own=3e-7, floor=0.):
        self.floor = floor; self.stem, self.n, self.pc, self.k_ext, self.own, self.held = stem, n, pc, np.array(k_ext), own, {}
    def page(self, k):
        k = min(max(k, 0), self.n - 1)
        if k not in self.held:
            if len(self.held) > 4: self.held.pop(next(q for q in self.held if q))       # page 0 gives the scale to all and stays
            self.held[k] = Page(f'{self.stem}_{k:02d}', self.floor)
        if k: self.held[k] = self.held.pop(k)                                             # last used, last out
        return self.held[k]
    def octave(self, fov): x = np.log2(self.page(0).fov / fov); k = int(np.floor(x + 1e-9)); return (k, max(x - k, 0.)) if k < self.n - 1 else (self.n - 1, 0.)
    def gas(self, fov, W, H):
        """Light without stars, between the page of the octave and the next. A deeper page draws more of the light as stars, and those lists reach over the whole
        picture; so where the next page ends, the first one is dimmed by the share of light that has become stars, measured where both are there."""
        k, f = self.octave(fov); K = 2 * np.tan(fov / 2); a = self.page(k); o = resample(a.gas, K / H / (a.k / a.h), W, H)
        if f > 0:
            b = self.page(k + 1); q = resample(b.gas, K / H / (b.k / b.h), W, H); X = np.abs(np.arange(W) + .5 - W / 2) / (b.k / K * H / 2 * b.w / b.h); Y = np.abs(np.arange(H) + .5 - H / 2) / (b.k / K * H / 2)
            i = np.ix_(Y < 1, X < 1); r = np.clip(np.median((q[i] / np.maximum(o[i], 1e-30)).reshape(-1, 4), 0), .2, 1.); m = (smooth(0, .3, 1 - X)[None] * smooth(0, .3, 1 - Y)[:, None])[..., None]; o = o * (1 - f) + f * (o * r * (1 - m) + q * m)
        return o
    def stars(self, fov, W, H, sigma=.62, scale=1.):
        """Point stars behind the dust in front of each. Between two pages' flux limits their lists are blended as their smooth light is."""
        k, f = self.octave(fov); K = 2 * np.tan(fov / 2); px = K / H; out = np.zeros((H, W, 3)); n = 0
        for j, w in ((k, 1 - f), (k + 1, f)):
            if w <= 0: continue
            p = self.page(j); X, Y = p.x / px + W / 2, H / 2 - p.y / px; own = np.hypot(p.x, p.y) < self.own; ok = (X > -4) & (Y > -4) & (X < W + 4) & (Y < H + 4) & ~own; X, Y, F, r = X[ok], Y[ok], p.flux[ok], p.r[ok]
            if not len(X): continue
            tp = p if j == k or f >= 1 else self.page(k)                      # the wider page knows the dust all over the picture
            i = np.clip(((p.x[ok] / tp.k * tp.h) + tp.w / 2).astype(int), 0, tp.w - 1); l = np.clip((tp.h / 2 - p.y[ok] / tp.k * tp.h).astype(int), 0, tp.h - 1); u = np.clip(np.log(r * self.pc) / np.log(30000) * (KN - 1), 0, KN - 1.001); m = u.astype(int); g = u - m
            t = tp.tau[l, i, m] * (1 - g) + tp.tau[l, i, m + 1] * g; F = F * np.exp(-np.minimum(t[:, None] * self.k_ext, 60)) * (w / px**2 * scale); deposit(out, X, Y, F, sigma); n += len(X)
        return out, n


def deposit(out, X, Y, F, sigma):
    """A small Gaussian of unit sum at each place."""
    H, W = out.shape[:2]; R = 3; bx, by = np.floor(X).astype(int), np.floor(Y).astype(int); o = np.arange(-R, R + 1); gx = np.exp(-.5 * ((bx[:, None] + o + .5 - X[:, None]) / sigma)**2); gy = np.exp(-.5 * ((by[:, None] + o + .5 - Y[:, None]) / sigma)**2); gx /= gx.sum(1, keepdims=True); gy /= gy.sum(1, keepdims=True)
    for j in range(2 * R + 1):
        for i in range(2 * R + 1):
            x, y = bx + o[i], by + o[j]; ok = (x >= 0) & (y >= 0) & (x < W) & (y < H); np.add.at(out, (y[ok], x[ok]), F[ok] * (gx[ok, i] * gy[ok, j])[:, None])


def layers(pages, high, W, H):
    """A target's own pages, (height in its unit, picture), coarse first, for a view `high` units high: each finer page lies over the coarser one."""
    o = None
    for top, img in pages:
        if o is not None and top > 2.2 * high and top != pages[-1][0]: o = None                      # wholly covered by the next one
        q = resample(img, high / H / (top / img.shape[0]), W, H)
        if o is None: o = q; continue
        rx, ry = top * img.shape[1] / img.shape[0] / high * H / 2, top / high * H / 2; X = np.abs(np.arange(W) + .5 - W / 2); Y = np.abs(np.arange(H) + .5 - H / 2)
        m = smooth(0, .1, 1 - np.maximum(X[None] / rx, Y[:, None] / ry))[..., None]; o = o * (1 - m) + q * m
    return o


VEIL = .07


def meter(img, gas, level=.36):
    """The gas at middle tones, unless a bright thing in the field would fog it: scattered light stays under a tenth of white."""
    b = cv2.GaussianBlur(gas @ LUMA, (0, 0), 3); e = min(level / max(np.percentile(b, 93), 1e-300), 1.1 / max(np.percentile(b, 99.5), 1e-300)); l = cv2.GaussianBlur(img @ LUMA, (0, 0), 1.5); fog = VEIL * float(l.mean())
    # what fills a tenth of the picture, or a face that fills a hundredth, is exposed for itself
    return min(e, .10 / max(fog, 1e-300), 1.15 * level / max(np.percentile(l, 90), 1e-300), 1.25 / max(np.percentile(l, 98.7), 1e-300))


def develop(img, e, grain=.0012, seed=1):
    x = glare(np.minimum(img * e, 4e6).astype('f8'), VEIL) @ MATRIX.T; x = x + np.random.default_rng(seed).normal(0, 1, x.shape) * np.sqrt(grain**2 + 2e-5 * np.maximum(x, 0)); return np.uint8(np.clip(film(x), 0, 1) * 255 + .5)


# ---- the same view through a real telescope -------------------------------------------------------------------------------------------
def through(img, fov, D=39.3, lam=5.5e-7, seeing=0., secondary=.28):
    """Blur of a telescope D metres wide with perfect adaptive optics (seeing 0) or through air of `seeing` radians. In light, before exposure.
    The field outside the picture is taken to go on like its edge, so a view smaller than the blur becomes even, not dark."""
    H, W = img.shape[:2]; px = 2 * np.tan(fov / 2) / H; r = max(1.03 * lam / D, seeing) / px
    if r < .6: return img
    from scipy.special import j1
    if r > 2 * W: return np.broadcast_to(img.mean((0, 1)), img.shape).copy()                          # nothing is left but the mean
    n = int(min(max(4 * r, 8), 3 * W)); y, x = np.mgrid[-n:n + 1, -n:n + 1] if n < 400 else (None, None)
    if n >= 400: g = cv2.GaussianBlur(cv2.resize(img, (64, 36), interpolation=cv2.INTER_AREA).astype('f8'), (0, 0), min(r / (W / 64) / 2.355, 60), borderType=cv2.BORDER_REPLICATE); return cv2.resize(g, (W, H), interpolation=cv2.INTER_CUBIC)
    q = np.hypot(x, y)
    if seeing > 1.03 * lam / D: k = (1 + (q / r)**2 * (2**(1 / 2.5) - 1) * 4)**-2.5
    else: u = np.maximum(np.pi * D / lam * q * px, 1e-9); k = ((2 * j1(u) / u - secondary**2 * 2 * j1(secondary * u) / (secondary * u)) / (1 - secondary**2))**2
    k = k / k.sum(); P = cv2.copyMakeBorder(img.astype('f8'), n, n, n, n, cv2.BORDER_REFLECT if n < H else cv2.BORDER_REPLICATE); from scipy.signal import fftconvolve
    return np.maximum(np.stack([fftconvolve(P[..., c], k, 'valid') for c in range(3)], -1), 0)


# ---- words on the picture -------------------------------------------------------------------------------------------------------------
def font(s, bold=False):
    for f in (f'/usr/share/fonts/truetype/dejavu/DejaVuSans{"-Bold" if bold else ""}.ttf',):
        if os.path.exists(f): return ImageFont.truetype(f, s)
    import matplotlib; return ImageFont.truetype(os.path.join(matplotlib.get_data_path(), 'fonts/ttf', f'DejaVuSans{"-Bold" if bold else ""}.ttf'), s)
def angle(a):
    d = np.degrees(a)
    for u, s in (('°', 1), ('′', 60), ('″', 3600), (' mas', 3.6e6), (' µas', 3.6e9), (' nas', 3.6e12), (' pas', 3.6e15)):
        if d * s >= 1: return f'{d * s:.3g}{u}'
    return f'{a:.1e} rad'
def length(m):
    for u, s in ((' kpc', 1e3 * PC), (' pc', PC), (' au', 1.495978707e11), (' million km', 1e9), (' km', 1e3), (' m', 1)):
        if m >= (.5 if u == ' pc' else 1) * s: return f'{float(f"{m / s:.3g}"):,.10g}{u}'
    return f'{m:.2g} m'
def nice(x): e = 10**np.floor(np.log10(x)); return max(q for q in (1, 2, 5) if q * e <= x) * e
def bar(d_m, k, width):
    """A round length that takes about `width` pixels at k metres a pixel, and its pixels."""
    for u in (1e3 * PC, PC, 1.495978707e11, 1e9, 1e3, 1):
        if width * k >= u: n = nice(width * k / u) * u; return n, n / k
    return width * k, width
def hud(im, fov, D_m, title, note='', scale=1., marks=()):
    """What it is, how wide, and the telescope it would take: 1.22 lambda / pixel at 550 nm for two pixels to be told apart."""
    W, H = im.size; d = ImageDraw.Draw(im, 'RGBA'); s = H / 720 * scale; f, g = font(int(19 * s), True), font(int(14 * s)); x, y = int(24 * s), int(20 * s); sh = lambda p, t, ft, c: (d.text((p[0] + 1, p[1] + 1), t, font=ft, fill=(0, 0, 0, 190)), d.text(p, t, font=ft, fill=c))
    sh((x, y), title, f, (255, 255, 255, 235)); px = 2 * np.tan(fov / 2) / H; ap = 1.22 * 5.5e-7 / (2 * px)
    a = ('the naked eye' if ap < .006 else f'{ap * 1000:.0f} mm' if ap < 1 else f'{ap:.3g} m' if ap < 1000 else f'{float(f"{ap / 1e3:.3g}"):,.10g} km' if ap < 1e9 else f'{ap / 1.495978707e11:.2g} au')
    sh((x, y + int(28 * s)), f'field {angle(fov * W / H)} wide   aperture for this detail: {a}', g, (225, 232, 240, 220))
    if note: sh((x, y + int(48 * s)), note, g, (200, 212, 226, 210))
    for X, Y, t in marks:
        r = 9 * s
        if r < X < W - r and r < Y < H - r: d.ellipse((X - r, Y - r, X + r, Y + r), outline=(150, 200, 255, 170), width=max(1, int(1.4 * s))); sh((X + 1.5 * r, Y - r), t, g, (170, 208, 255, 210))
    n, L = bar(D_m, D_m * px, 170 * s)
    if fov < .3: yb = H - int(28 * s); d.line((x, yb, x + L, yb), fill=(255, 255, 255, 220), width=max(1, int(2 * s))); sh((x, yb - int(22 * s)), length(n), g, (240, 240, 240, 230))
    return im
