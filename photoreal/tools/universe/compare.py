"""Compare two sets of saved views (reference.mjs).

    compare.py REF NEW [--sheets DIR] [--only REGEX] [--json FILE]
    compare.py REF --seeds [...]        seed 1 against seed 2 of the same set: the noise floor

Linear images are put on 8 bits with one curve a channel, fixed by the REFERENCE image (black at its 1 % level, white at its
99.7 % level, asinh between, sRGB), so a change of light cannot be metered away. The finished PNG is compared as it is.
A pixel counts by its worst channel. `detail` is the typical contrast of the new image over the reference's at two sizes, 1 to 4 and 4 to
16 pixels, on the same curve: below 1 means softer. Noise of another seed leaves it at 1. Sheets: reference, new, and grey + 30 x (new - reference).
"""
import argparse, json, re, sys
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw


def curve(ref):
    lo, hi = np.percentile(ref, 1), np.percentile(ref, 99.7)
    if not hi > lo: lo, hi = min(lo, 0), max(float(ref.max()), lo + 1e-30)
    def to8(x):
        y = np.arcsinh(20 * np.clip((x.astype(np.float64) - lo) / (hi - lo), 0, 1)) / np.arcsinh(20)
        return 255 * np.where(y <= .0031308, 12.92 * y, 1.055 * np.maximum(y, 1e-9) ** (1 / 2.4) - .055)
    return to8


def compare(a, b):
    """a, b: (h, w, 3) on a 0-255 scale. Steps are counted on whole levels, as a screen shows them."""
    d = np.abs(np.rint(b) - np.rint(a)).max(2)
    y, x = np.unravel_index(int(np.argmax(d)), d.shape)
    return {'over1': float((d > 1).mean()), 'over2': float((d > 2).mean()), 'worst': int(d[y, x]), 'at': [int(x), int(y)]}


def blur(x, s):
    k = np.exp(-.5 * (np.arange(-3 * s, 3 * s + 1) / s) ** 2); k /= k.sum()
    for axis in (0, 1):
        pad = [(0, 0)] * x.ndim; pad[axis] = (3 * s, 3 * s); y = np.pad(x, pad, mode='reflect')
        x = sum(w * np.take(y, range(i, i + x.shape[axis]), axis) for i, w in enumerate(k))
    return x


def detail(a, b):
    """Typical size of the detail, new over reference. The median over the picture's parts, each part by its own median: bright stars
    and clipped pixels, which grow when blurred, are few in any part and do not count."""
    def typical(x):
        x4 = blur(x, 4); out = []
        for band in (x - x4, x4 - blur(x, 16)):
            h, w = (n // 27 * 27 for n in band.shape); t = np.abs(band[:h, :w]).reshape(h // 27, 27, w // 27, 27).swapaxes(1, 2).reshape(-1, 27 * 27)
            out.append(np.median(t, 1))
        return out
    ratios = []
    for x, y in zip(typical(a.mean(2)), typical(b.mean(2))):
        lit = x > .05   # levels; darker parts hold no detail to judge
        ratios.append(float(np.median(y[lit] / x[lit])) if lit.sum() >= 20 else None)
    return ratios


def linear(folder, meta, band):
    im = meta['images'][band]
    c, h, w = im['shape']
    return np.fromfile(folder / f"{meta['id']}.{band}.f32", '<f4').reshape(c, h, w)


def main():
    p = argparse.ArgumentParser(); p.add_argument('ref', type=Path); p.add_argument('new', type=Path, nargs='?')
    p.add_argument('--seeds', action='store_true'); p.add_argument('--sheets', type=Path); p.add_argument('--only', default='.'); p.add_argument('--json', type=Path)
    o = p.parse_args(); rows = []; missing = []
    if o.seeds == bool(o.new): p.error('give NEW, or --seeds')
    metas = [json.loads(f.read_text()) for f in sorted(o.ref.glob('*.s[12].json'))]
    print(f"{'view':34}{'band':13}{'>1 level':>9}{'>2':>9}{'worst':>6}  at           detail 1-4, 4-16 px; light new/ref, by channel")
    for m in metas:
        if not re.search(o.only, m['id']) or (o.seeds and m['seed'] != 1): continue
        folder = o.ref if o.seeds else o.new
        other = folder / ((m['id'][:-1] + '2' if o.seeds else m['id']) + '.json')
        if not other.exists(): missing.append(m['id']); continue
        n = json.loads(other.read_text())
        for band in [*m['images'], 'picture']:
            if not re.search(o.only, m['id'] + '.' + band) and not re.search(o.only, m['id']): continue
            row = {'view': m['id'], 'band': band}
            if band == 'picture':
                a, b = (np.asarray(Image.open(d / f"{k['id']}.png").convert('RGB'), float) for d, k in ((o.ref, m), (folder, n)))
            else:
                if band not in n['images']: missing.append(f"{m['id']}.{band}"); continue
                ra, rb = linear(o.ref, m, band), linear(folder, n, band)
                if ra.shape != rb.shape: sys.exit(f"{m['id']}.{band}: {ra.shape} against {rb.shape}")
                row['bad'] = [int((~np.isfinite(x)).sum()) for x in (ra, rb)]; row['blank'] = [bool(not x.any()) for x in (ra, rb)]
                row['same'] = bool(np.array_equal(ra, rb))
                ra, rb = np.nan_to_num(ra), np.nan_to_num(rb)
                row['light'] = [float(y.sum(dtype=float) / s) if (s := x.sum(dtype=float)) else None for x, y in zip(ra, rb)]
                f = [curve(x) for x in ra]
                a, b = (np.stack([g(x) for g, x in zip(f, im)], 2) for im in (ra, rb))
            if a.shape != b.shape: sys.exit(f"{m['id']}.{band}: {a.shape} against {b.shape}")
            row |= compare(a, b); row['detail'] = detail(a, b); rows.append(row)
            note = ''.join(f'  {k.upper()} {row[k]}' for k in ('bad', 'blank') if any(row.get(k, ()))) + ('  identical' if row.get('same') else '')
            print(f"{row['view']:34}{band:13}{100*row['over1']:8.3f}%{100*row['over2']:8.3f}%{row['worst']:6d}  {str(tuple(row['at'])):13}"
                  + ' '.join('-' if v is None else f'{v:.4f}' for v in row['detail']) + ' ; ' + ' '.join('-' if v is None else f'{v:.5f}' for v in row.get('light', [])) + note)
            if o.sheets:
                o.sheets.mkdir(parents=True, exist_ok=True)
                h, w = a.shape[:2]; sheet = Image.new('RGB', (3 * w, h))
                for i, x in enumerate((a, b, 127.5 + 30 * (b - a))): sheet.paste(Image.fromarray(np.rint(np.clip(x, 0, 255)).astype('u1')), (i * w, 0))
                x, y = row['at']; draw = ImageDraw.Draw(sheet)
                for i in range(3): draw.ellipse([i * w + x - 14, y - 14, i * w + x + 14, y + 14], outline='yellow')
                for i, t in enumerate(('reference', 'new', '30 x difference')): draw.text((i * w + 8, 6), f"{m['id']} {band}: {t}", fill='yellow')
                sheet.save(o.sheets / f"{m['id']}.{band}.png")
    if rows:
        print(f"{len(rows)} images. Over one level: worst {100*max(r['over1'] for r in rows):.3f} %, at or under 0.1 % in {sum(r['over1'] <= .001 for r in rows)}.")
    if missing: print('MISSING:', ', '.join(missing))
    if o.json: o.json.write_text(json.dumps(rows, indent=1))
    sys.exit(1 if missing or not rows else 0)


if __name__ == '__main__': main()
