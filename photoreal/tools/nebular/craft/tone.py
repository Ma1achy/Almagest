"""Pictures and a sheet from sheet.ts output: tone.py DIR SHEET.png [columns] [tile]
Display is the renderer's own (display.wgsl survey_output, tone.ts): black at the 2% level, white at twice the 99.5% level,
asinh with Q 9.2, colour ratios kept."""
import json, os, sys
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw

LUM = np.array([.212639, .715169, .072192])

def show(img, q=9.2, white=None):
    y = img @ LUM
    lo = np.quantile(y, .02); hi = 2 * np.quantile(y, .995) if white is None else white
    black = lo * (img.mean((0, 1)) / max(y.mean(), 1e-30))
    c = np.maximum(0, img - black) / max(hi - lo, 1e-30)
    y = c @ LUM
    m = np.arcsinh(q * y) / np.arcsinh(q)
    d = (c - y[..., None]) * (m / np.maximum(y, 1e-12))[..., None]
    high, low = d.max(-1), -d.min(-1)
    k = np.ones_like(y)
    k = np.where(high > .98 - m, np.maximum(.98 - m, 0) / np.maximum(high, 1e-12), k)
    k = np.where(low > m, np.minimum(k, m / np.maximum(low, 1e-12)), k)
    v = np.clip(m[..., None] + d * k[..., None], 0, 1)
    v = np.where(m[..., None] >= 1, 1, v)
    return (255 * np.where(v <= .0031308, 12.92 * v, 1.055 * v ** (1 / 2.4) - .055) + .5).astype(np.uint8)

def stars(img, meta):
    n = img.shape[0]; top = max(np.quantile(img, .995), 1e-30)
    for s in meta['stars']:
        x, y, f = s['x'], s['y'], np.array(s['rgb'])
        r = int(min(220, 8 + 40 * (f.max() / top) ** .25))
        x0, x1, y0, y1 = max(0, int(x) - r), min(n, int(x) + r + 1), max(0, int(y) - r), min(n, int(y) + r + 1)
        if x0 >= x1 or y0 >= y1: continue
        yy, xx = np.mgrid[y0:y1, x0:x1]
        a = 1.4  # Moffat, beta 2.5, unit sum
        p = 1.5 / (np.pi * a * a) * (1 + ((xx + .5 - x) ** 2 + (yy + .5 - y) ** 2) / (a * a)) ** -2.5
        img[y0:y1, x0:x1] += p[..., None] * f
    return img

def load(p):
    m = json.loads(p.with_suffix('.json').read_text())
    return np.fromfile(p, np.float32).reshape(m['size'], m['size'], 3).astype(float), m

if __name__ == '__main__':
    d = Path(sys.argv[1]); cols = int(sys.argv[3]) if len(sys.argv) > 3 else 4; tile = int(sys.argv[4]) if len(sys.argv) > 4 else 1000
    for m in d.glob('*.json'):  # join a picture cut into rows (sheet.ts ROWS)
        rows = sorted(d.glob(m.stem + '.r??'))
        if rows and sum(r.stat().st_size for r in rows) == 12 * json.loads(m.read_text())['size'] ** 2:
            m.with_suffix('.f32').write_bytes(b''.join(r.read_bytes() for r in rows))
    names = sorted(d.glob('*.f32')); out = []
    for p in names:
        img, m = load(p)
        if os.environ.get('NARROW'): img /= np.maximum(np.quantile(img, .99, axis=(0, 1)), 1e-30)  # each filter to its own white, as Hubble's palette is made
        pic = Image.fromarray(show(stars(img, m))); pic.save(p.with_suffix('.png'), optimize=True)
        t = pic.resize((tile, tile), Image.LANCZOS) if tile != pic.width else pic
        ImageDraw.Draw(t).text((8, 6), f"{p.stem}  {m['half'] * 2:.0f} pc  {m['ageMyr']:.1f} Myr", fill=(230, 230, 230))
        out.append(t)
    rows = -(-len(out) // cols); s = Image.new('RGB', (cols * tile, rows * tile))
    for i, t in enumerate(out): s.paste(t, (i % cols * tile, i // cols * tile))
    s.save(sys.argv[2], optimize=True)
