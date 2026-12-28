"""Scene-independent statistics of instant prints (real or rendered).

python3 -I tools/studies/film/instant/measure.py ROOT [--types a,b] [--out summary.json] [--rows rows.jsonl]

ROOT holds one folder per type (as $LAB/refs/film/instant/)
with images and an optional sources.tsv (file, kind, scene, condition).
Images stay outside the repository; only the summary is committed.

Per image:
  window   image area inside the border (or the whole image if none)
  border   border colour (linear sRGB, CIELAB) and its texture (sd of L*)
  white    image highlight (p99.5 luminance) relative to the border
  black    image shadow (p0.5) relative to the border; range = log10 ratio
  tone     L* percentiles 1..99 of the image window
  neutral  mean a*, b* of low-chroma pixels in shadows, mids, highlights
  sky      mean L*, a*, b* of blue pixels in the top third
  hue      chroma-weighted 12-bin hue histogram; chroma p50, p90
  edge     mean L* and b* in bands 0-3 %, 3-8 % from each window edge
           minus the centre (pod-spread and trap gradients)
Phone photos are normalised to their own border white when it is white.
"""
import argparse
import csv
import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image

EXT = {'.jpg', '.jpeg', '.png', '.webp', '.tif', '.tiff'}


def linear(srgb):
    return np.where(srgb <= 0.04045, srgb / 12.92, ((srgb + 0.055) / 1.055) ** 2.4)


def lab(rgb):
    m = np.array([[0.4124, 0.3576, 0.1805], [0.2126, 0.7152, 0.0722], [0.0193, 0.1192, 0.9505]])
    xyz = rgb @ m.T / np.array([0.95047, 1.0, 1.08883])
    f = np.where(xyz > 216 / 24389, np.cbrt(np.maximum(xyz, 0)), (24389 / 27 * xyz + 16) / 116)
    return np.stack([116 * f[..., 1] - 16, 500 * (f[..., 0] - f[..., 1]), 200 * (f[..., 1] - f[..., 2])], -1)


def runs(flags):
    """Longest run of False containing the middle index (else longest)."""
    best, start, n = None, None, len(flags)
    spans = []
    for i, f in enumerate(list(flags) + [True]):
        if not f and start is None:
            start = i
        if f and start is not None:
            spans.append((start, i))
            start = None
    if not spans:
        return 0, n
    mid = [s for s in spans if s[0] <= n // 2 < s[1]]
    return max(mid or spans, key=lambda s: s[1] - s[0])


def window(L, C):
    """Find the image window inside a uniform white or black border."""
    h, w = L.shape
    out = {}
    for name, cand in (('white', (L > 55) & (C < 10)), ('black', (L < 18) & (C < 8))):
        rows = cand.mean(1) > 0.8
        cols = cand.mean(0) > 0.8
        r0, r1 = runs(rows)
        c0, c1 = runs(cols)
        frac = (r1 - r0) * (c1 - c0) / (h * w)
        bordered = rows[:max(1, r0)].any() or rows[r1:].any() or cols[:max(1, c0)].any() or cols[c1:].any()
        if 0.25 < frac < 0.97 and bordered:
            out[name] = (frac, (r0, r1, c0, c1))
    if not out:
        return None, (0, h, 0, w)
    name = min(out, key=lambda k: out[k][0])
    return name, out[name][1]


def measure(path):
    im = Image.open(path).convert('RGB')
    im.thumbnail((900, 900))
    srgb = np.asarray(im, dtype=np.float64) / 255
    rgb = linear(srgb)
    L3 = lab(rgb)
    L, C = L3[..., 0], np.hypot(L3[..., 1], L3[..., 2])
    kind, (r0, r1, c0, c1) = window(L, C)
    h, w = r1 - r0, c1 - c0
    res = {'file': path.name, 'border_kind': kind, 'window_frac': h * w / L.size,
           'window_aspect': w / max(h, 1)}
    if kind:
        ring = np.zeros(L.shape, bool)
        pad = max(3, int(0.03 * min(L.shape)))
        ring[max(0, r0 - pad):r1 + pad, max(0, c0 - pad):c1 + pad] = True
        ring[max(0, r0 - 2):r1 + 2, max(0, c0 - 2):c1 + 2] = False
        sel = ring & ((L > 55) & (C < 10) if kind == 'white' else (L < 18) & (C < 8))
        if sel.sum() > 50:
            res['border_rgb'] = np.median(rgb[sel], 0).tolist()
            res['border_lab'] = np.median(L3[sel], 0).tolist()
            res['border_texture'] = float(np.std(L[sel]))
    inset = 0.03
    a0, a1 = r0 + int(inset * h), r1 - int(inset * h)
    b0, b1 = c0 + int(inset * w), c1 - int(inset * w)
    img, lab_img = rgb[a0:a1, b0:b1], L3[a0:a1, b0:b1]
    if kind == 'white' and 'border_rgb' in res:
        ref = np.array(res['border_rgb'])
        img = img / ref * ref.mean()
        lab_img = lab(img / ref.mean())
    Y = img @ np.array([0.2126, 0.7152, 0.0722])
    ref_y = float(np.dot(res.get('border_rgb', [1, 1, 1]), [0.2126, 0.7152, 0.0722])) if kind == 'white' else float(np.percentile(Y, 99.5))
    hi, lo = np.percentile(Y, 99.5), np.percentile(Y, 0.5)
    res['white'] = float(hi / ref_y)
    res['black'] = float(lo / ref_y)
    res['range'] = float(np.log10(hi / max(lo, 1e-5)))
    Li, ai, bi = lab_img[..., 0], lab_img[..., 1], lab_img[..., 2]
    Ci = np.hypot(ai, bi)
    res['tone'] = np.percentile(Li, [1, 5, 25, 50, 75, 95, 99]).tolist()
    neutral = {}
    for name, (lo_, hi_) in (('shadow', (5, 30)), ('mid', (30, 65)), ('high', (65, 95))):
        sel = (Ci < 12) & (Li >= lo_) & (Li < hi_)
        if sel.sum() > 200:
            neutral[name] = [float(ai[sel].mean()), float(bi[sel].mean()), float(sel.mean())]
    res['neutral'] = neutral
    # Whole-image casts per lightness band (every pixel, not only near-neutral
    # ones, which would cap a strong film cast) and the overall mean.
    cast = {}
    for name, (lo_, hi_) in (('shadow', (5, 30)), ('mid', (30, 65)), ('high', (65, 95))):
        sel = (Li >= lo_) & (Li < hi_)
        if sel.sum() > 200:
            cast[name] = [float(np.median(ai[sel])), float(np.median(bi[sel]))]
    res['cast'] = cast
    res['mean_ab'] = [float(np.median(ai)), float(np.median(bi))]
    top = lab_img[: max(1, lab_img.shape[0] // 3)]
    sky = (top[..., 2] < -6) & (top[..., 0] > 35) & (np.abs(top[..., 1]) < 25)
    if sky.mean() > 0.08:
        res['sky'] = top[sky].mean(0).tolist() + [float(sky.mean())]
    hue = np.degrees(np.arctan2(bi, ai)) % 360
    res['hue'] = (np.histogram(hue, 12, (0, 360), weights=Ci)[0] / max(Ci.sum(), 1e-9)).tolist()
    res['chroma'] = [float(np.percentile(Ci, 50)), float(np.percentile(Ci, 90))]
    hh, ww = Li.shape
    centre = Li[hh // 4: 3 * hh // 4, ww // 4: 3 * ww // 4]
    cb = bi[hh // 4: 3 * hh // 4, ww // 4: 3 * ww // 4]
    edge = {}
    for side in ('top', 'bottom', 'left', 'right'):
        for name, (u, v) in (('0-3', (0.0, 0.03)), ('3-8', (0.03, 0.08))):
            n = hh if side in ('top', 'bottom') else ww
            i0, i1 = int(u * n), max(int(v * n), int(u * n) + 1)
            sl = {'top': np.s_[i0:i1], 'bottom': np.s_[n - i1:n - i0]}.get(side)
            band = (Li[sl], bi[sl]) if sl is not None else (
                (Li[:, i0:i1], bi[:, i0:i1]) if side == 'left' else (Li[:, n - i1:n - i0], bi[:, n - i1:n - i0]))
            edge[f'{side}{name}'] = [float(band[0].mean() - centre.mean()), float(band[1].mean() - cb.mean())]
    res['edge'] = edge
    return res


def summarise(rows):
    def stat(values):
        v = np.array([x for x in values if x is not None], dtype=float)
        if not len(v):
            return None
        q = np.percentile(v, [25, 50, 75], axis=0)
        return {'n': int(len(v)), 'p25': np.round(q[0], 4).tolist(), 'median': np.round(q[1], 4).tolist(),
                'p75': np.round(q[2], 4).tolist()}
    out = {'n': len(rows)}
    out['bordered'] = sum(1 for r in rows if r['border_kind'])
    for key in ('white', 'black', 'range', 'tone', 'hue', 'chroma', 'window_aspect', 'border_texture'):
        out[key] = stat([r.get(key) for r in rows])
    for kind in ('white', 'black'):
        out[f'border_{kind}_lab'] = stat([r['border_lab'] for r in rows if r['border_kind'] == kind and 'border_lab' in r])
    for name in ('shadow', 'mid', 'high'):
        out[f'neutral_{name}'] = stat([r['neutral'][name][:2] for r in rows if name in r['neutral']])
    for name in ('shadow', 'mid', 'high'):
        out[f'cast_{name}'] = stat([r['cast'][name] for r in rows if name in r.get('cast', {})])
    out['mean_ab'] = stat([r.get('mean_ab') for r in rows])
    out['sky'] = stat([r['sky'][:3] for r in rows if 'sky' in r])
    keys = rows[0]['edge'].keys() if rows else []
    out['edge'] = {k: stat([r['edge'][k] for r in rows]) for k in keys}
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('root')
    ap.add_argument('--types')
    ap.add_argument('--out')
    ap.add_argument('--rows')
    ap.add_argument('--condition', help='only rows whose sources.tsv condition matches (e.g. fresh)')
    args = ap.parse_args()
    root = Path(args.root)
    types = args.types.split(',') if args.types else sorted(p.name for p in root.iterdir() if p.is_dir())
    summary, all_rows = {}, []
    for t in types:
        folder = root / t
        meta = {}
        if (folder / 'sources.tsv').exists():
            with open(folder / 'sources.tsv', newline='') as f:
                for row in csv.DictReader(f, delimiter='\t'):
                    meta[row.get('file', '')] = row
        rows = []
        for p in sorted(folder.iterdir()):
            if p.suffix.lower() not in EXT:
                continue
            m = meta.get(p.name, {})
            if args.condition and m.get('condition', 'unknown') not in args.condition.split(','):
                continue
            try:
                r = measure(p)
            except Exception as e:  # unreadable or degenerate image
                print(f'skip {p}: {e}', file=sys.stderr)
                continue
            r.update(type=t, kind=m.get('kind', 'unknown'), scene=m.get('scene', ''), condition=m.get('condition', ''))
            rows.append(r)
        all_rows += rows
        summary[t] = summarise(rows)
        summary[t]['conditions'] = {c: sum(1 for r in rows if r['condition'] == c) for c in {r['condition'] for r in rows}}
    text = json.dumps(summary, indent=1)
    if args.out:
        Path(args.out).write_text(text)
    else:
        print(text)
    if args.rows:
        with open(args.rows, 'w') as f:
            for r in all_rows:
                f.write(json.dumps(r) + '\n')


if __name__ == '__main__':
    main()
