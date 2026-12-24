"""Pictures of pn.cpp's line maps in the renderer's own colours.

    python3 tools/planetary/sheet.py BIN OUTDIR FIRST COUNT [size dirs radii]

Two palettes. "scene": the renderer's true-colour filters, line weights from physics/gas/lines.ts. "narrow": [N II] red,
H-alpha green, [O III] with He II blue, as most press pictures of these objects are made. Tone: survey_output of
display.wgsl (asinh, Q 9.2, white at twice the 99.5 % level).
"""
import json, os, subprocess, sys
from concurrent.futures import ThreadPoolExecutor
import numpy as np
from PIL import Image, ImageDraw
from scipy.ndimage import gaussian_filter

LUMA = np.array([0.212639, 0.715169, 0.072192])
# Weight of each line in red, green, blue: lineFilterWeight(band, um) x um / 0.5 for F625W, F555W, F435W, the
# renderer's true-colour set (alexa65_rgb). Lines that share a zone ride along: [Ne III] with [O III], [O II] with
# [N II], H-gamma with H-beta. (The default Hubble preset adds a narrow H-alpha filter at 1.95 to red, 25 times any
# broad band, so there every nebula with hydrogen is red.)
HA, HG, NE3, O2 = 2.85, 0.47, 0.075, 0.35
SCENE = np.array([
    [0, 0.721, 4.31],
    [0, 4.49, NE3 * 1.84],
    [HA * 6.15, 3.61, 0.183 + HG * 3.91],
    [6.17, 0, O2 * 0.633],
    [6.24, 0, 0.0]])
NARROW = np.array([[0.02, 0.05, 6.0], [0.0, 0.30, 1.0], [0.35, 2.4, 0.25], [2.2, 0.25, 0.0], [2.2, 0.1, 0.0]])

def tone(lin, white, q=9.2):
    c = lin / white
    y = c @ LUMA
    mapped = np.arcsinh(q * y) / np.arcsinh(q)
    d = (c - y[..., None]) * (mapped / np.maximum(y, 1e-12))[..., None]
    hi, lo = d.max(-1), -d.min(-1)
    k = np.minimum(1, np.minimum(np.maximum(0.98 - mapped, 0) / np.maximum(hi, 1e-9), mapped / np.maximum(lo, 1e-9)))
    out = np.clip(mapped[..., None] + d * k[..., None], 0, 1)
    out[mapped >= 1] = 1
    s = np.where(out <= .0031308, 12.92 * out, 1.055 * np.maximum(out, 1e-9) ** (1 / 2.4) - .055)
    return np.uint8(255 * s + .5)

def psf_points(shape, pts, fwhm):
    """Point sources: a Gaussian core with a 2.5-power halo, flux conserved. pts: x, y, rgb."""
    out = np.zeros(shape); h, w = shape[:2]
    for x, y, rgb in pts:
        r = int(60 * fwhm); x0, x1, y0, y1 = max(0, int(x) - r), min(w, int(x) + r + 1), max(0, int(y) - r), min(h, int(y) + r + 1)
        if x0 >= x1 or y0 >= y1: continue
        yy, xx = np.mgrid[y0:y1, x0:x1]; d2 = ((xx - x) ** 2 + (yy - y) ** 2) / fwhm ** 2
        k = .9 * np.exp(-2.77 * d2) * .8825 / fwhm ** 2 + .1 * .239 / fwhm ** 2 / (1 + d2) ** 1.75
        out[y0:y1, x0:x1] += k[..., None] * rgb
    return out

def picture(maps, meta, palette, field=True, deep=1.0):
    n = maps.shape[0]; s = n / 1000
    lin = np.stack([gaussian_filter(maps[..., i], .7 * s) for i in range(5)], -1) @ (SCENE if palette == 'scene' else NARROW)
    y = lin @ LUMA
    lit = y[y > .02 * np.quantile(y, .995)]
    white = 1.6 * np.quantile(lit, .985) / deep
    rng = np.random.default_rng(meta['seed'])
    pts = [(n / 2 - .5, n / 2 - .5, white * 160 * meta['star'] * np.array([.55, .9, 1.7]) * s * s)]
    if field:  # field stars: counts rise 0.3 dex per magnitude
        for _ in range(rng.poisson(90)):
            t = rng.random(); f = white * 60 * s * s * 10 ** (-2.6 * rng.random() ** .5 - .4)
            pts.append((rng.random() * n, rng.random() * n, f * np.array([1.5 - .9 * t, 1, .45 + 1.1 * t])))
    lin = lin + psf_points(lin.shape, pts, 1.9 * s)
    lin = lin + rng.normal(0, .0035 * white, lin.shape)  # sky noise
    return tone(np.maximum(lin, 0), white)

def make(job):
    exe, out, seed, args = job; f = f'{out}/{seed}.f32'
    subprocess.run([exe, str(seed), f, *args], check=True, env={**os.environ, 'OMP_NUM_THREADS': '1'})
    n = int(args[0]) if args else 1000
    m = np.fromfile(f, np.float32).reshape(n, n, 5); meta = json.load(open(f + '.json')); os.remove(f)
    for p in ('scene', 'narrow'): Image.fromarray(picture(m, meta, p)).save(f'{out}/{seed}-{p}.png')
    return meta

if __name__ == '__main__':
    exe, out, first, count = sys.argv[1], sys.argv[2], int(sys.argv[3]), int(sys.argv[4]); os.makedirs(out, exist_ok=True)
    with ThreadPoolExecutor(4) as ex: metas = list(ex.map(make, [(exe, out, first + i, sys.argv[5:]) for i in range(count)]))
    json.dump(metas, open(f'{out}/list.json', 'w'), indent=0)
    for p in ('scene', 'narrow'):
        cols = 6 if count > 12 else 4 if count > 4 else count; cell = 330; rows = -(-count // cols)
        sheet = Image.new('RGB', (cols * cell, rows * cell))
        for i, m in enumerate(metas):
            im = Image.open(f'{out}/{m["seed"]}-{p}.png').resize((cell - 4, cell - 4), Image.LANCZOS)
            ImageDraw.Draw(im).text((5, 4), f'{m["seed"]} {m["kind"]} {m["radiusPc"]:.2f} pc', fill=(150, 150, 150))
            sheet.paste(im, (i % cols * cell + 2, i // cols * cell + 2))
        sheet.save(f'{out}/sheet-{p}.png')
