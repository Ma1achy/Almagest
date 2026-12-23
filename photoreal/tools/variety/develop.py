"""Linear frames to pictures as a camera would take them: exposure, telescope glare from the true brightness, film curve.

    python3 tools/variety/develop.py OUTDIR FRAME.f32 ... [--sheet NAME COLS CELL] [--stops S] [--no-stars] [--no-dust]
        [--narrow | --both]      narrowband palette, or both side by side

Frames: gallery.mjs's 4 floats a pixel (H-alpha, [O III] pair, red low ions, synchrotron) or pn.cpp's 5.
No asinh and no survey stretch. (cloud/glow's shared tool was not pushed when this was written.)
True colour: every line through the CIE 1931 observer into linear sRGB, white added until it fits the gamut; strength by
photons, as an even-response sensor counts them; dimmed line by line by the scene's own dust in front (<frame>.json).
Narrowband: the usual filters, [N II] with [S II] red, H-alpha green, [O III] blue, each filter's exposure set by its own light.
"""
import json, os, sys
import numpy as np
from PIL import Image, ImageDraw
from scipy.ndimage import gaussian_filter, map_coordinates

# nm: CIE 1931 X, Y, Z (read off the standard table, interpolated)
CIE = {434: (.330, .0170, 1.625), 469: (.205, .0880, 1.310), 486: (.0555, .172, .580), 501: (.0045, .333, .262), 588: (.990, .780, .0017),
       630: (.6424, .2650, 0), 656: (.205, .0770, 0), 672: (.077, .0285, 0)}
M = np.array([[3.2406, -1.5372, -.4986], [-.9689, 1.8758, .0415], [.0557, -.2040, 1.0570]])
LMS = np.array([[.4122214708, .5363325363, .0514459929], [.2119034982, .6806995451, .1073969566], [.0883024619, .2817188376, .6299787005]])
LAB = np.array([[.2104542553, .7936177850, -.0040720468], [1.9779984951, -2.4285922050, .4505937099], [.0259040371, .7827717662, -.8086757660]])
_made = {}
def line(nm):
    """A spectral line lies outside what a screen can show: keep its hue and lightness (Oklab), take off colour until it fits."""
    if nm not in _made:
        lab = LAB @ np.cbrt(LMS @ (M @ np.array(CIE[nm]))); back = np.linalg.inv(LMS), np.linalg.inv(LAB); k = 1.
        while (c := back[0] @ (back[1] @ (lab * [1, k, k])) ** 3).min() < -1e-4 * c.max() and k > 0: k -= .002
        _made[nm] = np.maximum(c, 0) / c.max() * nm / 500          # photons per erg
    return _made[nm]
# A_line / A_V, Milky Way curve of R_V 3.1 (Cardelli 1989 [P])
K = {434: 1.33, 469: 1.21, 486: 1.16, 501: 1.12, 588: .91, 630: .85, 656: .82, 672: .79}
# What each channel is made of: line, energy over the channel's own. Low ions: half [N II], 0.4 [S II], 0.1 [O I].
HYDROGEN = [(656, 1.), (486, 1 / 2.95), (434, .47 / 2.95)]
SHELL = [HYDROGEN, [(501, 1.)], [(656, .5), (672, .4), (630, .1)], None]
PN = [[(469, 1.)], [(501, 1.)], [(656, 2.85), (486, 1.), (434, .47), (588, .15)], [(656, 1.)], [(672, 1.)]]
SYNC = np.array([.75, .85, 1.0]) * .45       # a power law of the Crab's slope, reddened little
NARROW_SHELL = np.array([[0, 1, 0], [0, 0, 1], [1, 0, 0], [.2, .2, .2]], float)
# The filters' colours as such pictures are usually finished: gold, green held back, blue.
TINT = np.array([[1, .34, .02], [.42, .62, .06], [.02, .42, 1]])
NARROW_PN = np.array([[.35, 0, 1.2], [0, 0, 1], [0, 2.85, 0], [1, 0, 0], [1, 0, 0]], float)
LUMA = np.array([.2126, .7152, .0722])

def glare(a):
    """Share of the light a telescope and lens throw wide, over 0.3 to 8 % of the frame."""
    n = a.shape[0]; o = .88 * a
    for w, s in ((.06, .003), (.03, .012), (.02, .035), (.01, .08)):
        k = max(1, int(s * n / 4)); b = a
        if k > 1:                           # wide ones on a coarser grid
            m = n // k * k; b = a[:m, :m].reshape(m // k, k, m // k, k, 3).mean((1, 3))
        g = np.stack([gaussian_filter(b[..., c], s * n / k, mode='constant') for c in range(3)], -1)
        if k > 1:
            g = np.stack([np.asarray(Image.fromarray(g[..., c].astype('f4')).resize((n, n), Image.BICUBIC)) for c in range(3)], -1)
        o = o + w * g
    return o
def film(x):
    """Dye layers leak a little into each other, and each saturates on its own: bright light rolls off towards white."""
    x = np.maximum(x, 0) @ (np.eye(3) * .955 + .015)
    y = 1 - np.exp(-1.25 * x ** 1.08)
    return np.where(y < .0031308, 12.92 * y, 1.055 * np.maximum(y, 1e-9) ** (1 / 2.4) - .055)
def stars(n, seed, white):
    rng = np.random.default_rng(seed); o = np.zeros((n, n, 3)); s = n / 1000
    for _ in range(rng.poisson(200)):
        t = rng.random(); f = white * 7 * s * s * 10 ** (min(2.2, 1.5 * rng.exponential(.42)) - .8)
        x, y = rng.random(2) * (n - 1); i, j = int(x), int(y); a, b = x - i, y - j
        c = np.array([1.45 - .85 * t, 1, .5 + .95 * t]) * f
        for p, q, w in ((i, j, (1 - a) * (1 - b)), (i + 1, j, a * (1 - b)), (i, j + 1, (1 - a) * b), (i + 1, j + 1, a * b)): o[q, p] += w * c
    return np.stack([gaussian_filter(o[..., c], .75 * max(s, .6)) for c in range(3)], -1)
def load(f):
    a = np.fromfile(f, 'f4')
    for c in (4, 5):
        n = round((a.size / c) ** .5)
        if n * n * c == a.size and (c == 5) == ('pn' in f): return a.reshape(n, n, c)
    raise ValueError(f)
def facts(f):
    for g in (f.replace('.f32', '.json'), f + '.json'):
        if os.path.exists(g): return json.load(open(g))
    return {}
def dust_map(meta, n):
    """A_V over the frame."""
    d = meta.get('dust')
    if not isinstance(d, dict): return float(meta.get('av', 0.))
    p, (x0, y0) = meta['pcPerPixel'], meta['at']; g = np.array(d['av'], 'f8').reshape(d['n'], d['n'])
    at = lambda c: ((c / d['half']) * .5 + .5) * (d['n'] - 1)
    x = at((np.arange(n) + .5 - n / 2) * p + x0); y = at((np.arange(n) + .5 - n / 2) * p + y0)
    return np.maximum(0, map_coordinates(g, np.meshgrid(y, x, indexing='ij'), order=3, mode='nearest'))
def colour(a, av):
    """Linear sRGB of a frame seen through A_V of dust."""
    out = np.zeros((*a.shape[:2], 3)); av = np.asarray(av, 'f8')
    for c, made in enumerate(SHELL if a.shape[-1] == 4 else PN):
        if made is None: out += (a[..., c] * 10 ** (-.4 * av))[..., None] * SYNC if np.ndim(av) else a[..., c, None] * SYNC * 10 ** (-.4 * av); continue
        for nm, w in made: out += (a[..., c] * w * 10 ** (-.4 * K[nm] * av))[..., None] * line(nm)
    return out
def narrow(a, av):
    """Each filter over its own bright level, as such pictures are balanced, but by at most a factor 4 against the others."""
    b = a.astype('f8') @ (NARROW_SHELL if a.shape[-1] == 4 else NARROW_PN) * 10 ** (-.4 * .9 * np.asarray(av, 'f8'))[..., None] if np.ndim(av) else a.astype('f8') @ (NARROW_SHELL if a.shape[-1] == 4 else NARROW_PN)
    t = np.array([level(b[..., c]) for c in range(3)]); t = np.maximum(t, t.max() / 4)
    return b / t @ TINT
def level(y):
    """Where bright gas starts: between the levels a fifth and three fifths of the light lie above, seen a little out of focus,
    so that neither one bright knot nor a wide faint sheet sets it alone."""
    s = np.sort(gaussian_filter(y, y.shape[0] / 200).ravel())[::-1]; c = np.cumsum(s)
    at = lambda q: max(s[min(len(s) - 1, np.searchsorted(c, q * c[-1]))], 1e-300)
    return at(.2) ** .5 * (1.7 * at(.6)) ** .5
def develop(a, seed, stops=0, field=True, star=None, meta={}, palette='true', dust=True):
    n = a.shape[0]; av = dust_map(meta, n) if dust else 0.
    lin = (colour if palette == 'true' else narrow)(a, av)
    # Expose for the bright gas: a little over middle white.
    lin = lin / level(lin @ LUMA + .15 * lin.sum(-1)) * .8 * 2 ** stops
    if field: lin = lin + stars(n, seed, 1)
    if star is not None: lin[n // 2 - 1:n // 2 + 1, n // 2 - 1:n // 2 + 1] += star * np.array([.6, .85, 1.5]) * 160 * (n / 1000) ** 2
    lin = lin + np.random.default_rng(seed + 1).normal(0, .0025, lin.shape) + np.array([.0022, .0024, .003])
    return np.uint8(255 * np.clip(film(glare(lin)), 0, 1) + .5)
def one(job):
    f, stops, field, palettes, dust = job; a = load(f); seed = int(''.join(c for c in os.path.basename(f).split('.')[0] if c.isdigit()) or 0)
    return np.concatenate([develop(a, seed, stops, field, 1.0 if a.shape[-1] == 5 else None, facts(f), p, dust) for p in palettes], 1)

if __name__ == '__main__' and len(sys.argv) > 2:
    av = sys.argv[1:]; out = av.pop(0); sheet = None; stops = 0; field = True; dust = True; palettes = ['true']; files = []
    while av:
        x = av.pop(0)
        if x == '--sheet': sheet = (av.pop(0), int(av.pop(0)), int(av.pop(0)))
        elif x == '--stops': stops = float(av.pop(0))
        elif x == '--no-stars': field = False
        elif x == '--no-dust': dust = False
        elif x == '--narrow': palettes = ['narrow']
        elif x == '--both': palettes = ['true', 'narrow']
        else: files.append(x)
    os.makedirs(out, exist_ok=True)
    from concurrent.futures import ProcessPoolExecutor
    with ProcessPoolExecutor(4) as ex: pics = list(ex.map(one, [(f, stops, field, palettes, dust) for f in files]))
    if not sheet:
        for f, p in zip(files, pics): Image.fromarray(p).save(os.path.join(out, os.path.basename(f).replace('.f32', '.png')))
    else:
        name, cols, cell = sheet; wide = cell * len(palettes); rows = -(-len(pics) // cols); S = Image.new('RGB', (cols * wide, rows * cell))
        for i, (f, p) in enumerate(zip(files, pics)):
            im = Image.fromarray(p).resize((wide - 2, cell - 2), Image.LANCZOS)
            ImageDraw.Draw(im).text((4, 3), os.path.basename(f).split('.')[0], fill=(120, 120, 120)); S.paste(im, (i % cols * wide, i // cols * cell))
        S.save(os.path.join(out, name + '.png'))
