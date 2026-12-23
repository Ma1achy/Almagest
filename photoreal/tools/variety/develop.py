"""Linear frames to pictures as a camera would take them: exposure, telescope glare from the true brightness, film curve.

    python3 tools/variety/develop.py OUTDIR FRAME.f32 ... [--sheet NAME COLS CELL] [--stops S] [--no-stars]

Frames: gallery.mjs's 4 floats a pixel (H-alpha with low ions, [O III], H-alpha alone, synchrotron) or pn.cpp's 5.
No asinh and no survey stretch. (cloud/glow's shared tool was not pushed when this was written.)
Colour: every line through the CIE 1931 observer into linear sRGB, white added until it fits the gamut; strength by photons,
as an even-response sensor counts them.
"""
import json, os, sys
import numpy as np
from PIL import Image, ImageDraw
from scipy.ndimage import gaussian_filter

# nm: CIE 1931 X, Y, Z (read off the standard table, interpolated)
CIE = {434: (.330, .0170, 1.625), 469: (.205, .0880, 1.310), 486: (.0555, .172, .580), 501: (.0045, .333, .262), 588: (.990, .780, .0017),
       630: (.6424, .2650, 0), 656: (.205, .0770, 0), 672: (.077, .0285, 0)}
M = np.array([[3.2406, -1.5372, -.4986], [-.9689, 1.8758, .0415], [.0557, -.2040, 1.0570]])
def line(nm):
    c = M @ np.array(CIE[nm]); c = c - min(0, c.min())
    return c / c.max() * nm / 500          # photons per erg
HYDROGEN = 3 * line(656) + line(486) + .47 * line(434)       # per 3 of H-alpha
# The disc's own dust in front of a remnant, A_V 1 mag: blue lines lose more.
REDDENED = 3 * line(656) + .70 * line(486) + .47 * .62 * line(434)
SHOCK = (REDDENED + 3 * (1.0 * line(656) + .9 * line(672) + .25 * line(630))) / 3   # per H-alpha, with [N II], [S II], [O I]
SHELL = np.stack([SHOCK, .74 * line(501), REDDENED / 3, np.array([.75, .85, 1.0])])
PN = np.stack([line(469), line(501), HYDROGEN + .15 * line(588), line(656), line(672)])
LUMA = np.array([.2126, .7152, .0722])

def glare(a):
    """Share of the light a telescope and lens throw wide, over 0.3 to 8 % of the frame."""
    n = a.shape[0]; o = .86 * a
    for w, s in ((.07, .003), (.04, .012), (.02, .035), (.01, .08)):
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
    x = np.maximum(x, 0) @ (np.eye(3) * .91 + .03)
    y = 1 - np.exp(-1.25 * x ** 1.08)
    return np.where(y < .0031308, 12.92 * y, 1.055 * np.maximum(y, 1e-9) ** (1 / 2.4) - .055)
def stars(n, seed, white):
    rng = np.random.default_rng(seed); o = np.zeros((n, n, 3)); s = n / 1000
    for _ in range(rng.poisson(260)):
        t = rng.random(); f = white * 9 * s * s * 10 ** (min(2.2, 1.5 * rng.exponential(.42)) - .8)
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
def develop(a, seed, stops=0, field=True, star=None):
    lin = a.astype('f8') @ (PN if a.shape[-1] == 5 else SHELL); y = lin @ LUMA; n = a.shape[0]
    # Expose for the bright gas: the level a twelfth of the lit light lies above goes a stop over middle white.
    s = np.sort(gaussian_filter(y, n / 700).ravel())[::-1]; c = np.cumsum(s); white = s[np.searchsorted(c, .12 * c[-1])]
    lin = lin / max(white, 1e-300) * 1.6 * 2 ** stops
    if field: lin = lin + stars(n, seed, 1)
    if star is not None: lin[n // 2 - 1:n // 2 + 1, n // 2 - 1:n // 2 + 1] += star * np.array([.6, .85, 1.5]) * 40 * (n / 1000) ** 2
    lin = lin + np.random.default_rng(seed + 1).normal(0, .0025, lin.shape) + np.array([.0022, .0024, .003])
    return np.uint8(255 * np.clip(film(glare(lin)), 0, 1) + .5)

if __name__ == '__main__':
    av = sys.argv[1:]; out = av.pop(0); sheet = None; stops = 0; field = True; files = []
    while av:
        x = av.pop(0)
        if x == '--sheet': sheet = (av.pop(0), int(av.pop(0)), int(av.pop(0)))
        elif x == '--stops': stops = float(av.pop(0))
        elif x == '--no-stars': field = False
        else: files.append(x)
    os.makedirs(out, exist_ok=True)
    from concurrent.futures import ProcessPoolExecutor
    ims = []
    with ProcessPoolExecutor(4) as ex:
        a = [load(f) for f in files]
        pics = list(ex.map(develop, a, [abs(hash(os.path.basename(f))) % 1 + int(''.join(c for c in os.path.basename(f).split('.')[0] if c.isdigit()) or 0) for f in files], [stops] * len(a), [field] * len(a), [1.0 if x.shape[-1] == 5 else None for x in a]))
    if not sheet:
        for f, p in zip(files, pics): Image.fromarray(p).save(os.path.join(out, os.path.basename(f).replace('.f32', '.png')))
    else:
        name, cols, cell = sheet; rows = -(-len(pics) // cols); S = Image.new('RGB', (cols * cell, rows * cell))
        for i, (f, p) in enumerate(zip(files, pics)):
            im = Image.fromarray(p).resize((cell - 2, cell - 2), Image.LANCZOS)
            ImageDraw.Draw(im).text((4, 3), os.path.basename(f).split('.')[0], fill=(120, 120, 120)); S.paste(im, (i % cols * cell, i // cols * cell))
        S.save(os.path.join(out, name + '.png'))
