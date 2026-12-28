"""Light-leak statistics from real photographs (or renders).

python3 -I tools/studies/film/instant/measure_leaks.py ROOT [--out leaks.json]

ROOT has one folder per leak family with a sources.tsv (stock_kind column:
colour_negative, slide, bw, instant). For each image the leak is taken as
the bright, washed-out region that rises toward a frame edge: pixels above
the image's 90th L* percentile and above L* 60. Reported per family and
stock kind (medians): leak colour (a*, b*, chroma), area fraction, the
centroid (u, v in [-1, 1]), the nearest edge, and the L* profile from that
edge inward (0-10, 10-25, 25-50 % of the frame) relative to the far side.
"""
import argparse
import csv
import json
from pathlib import Path

import numpy as np
from PIL import Image

import sys
sys.path.insert(0, str(Path(__file__).parent))
from measure import lab, linear  # noqa: E402  same colour conversions as measure.py


def leak_stats(path):
    im = Image.open(path).convert('RGB')
    im.thumbnail((700, 700))
    L3 = lab(linear(np.asarray(im, dtype=np.float64) / 255))
    L = L3[..., 0]
    h, w = L.shape
    mask = (L > max(60.0, np.percentile(L, 90)))
    if mask.mean() < 0.005:
        return None
    ys, xs = np.nonzero(mask)
    u, v = xs.mean() / w * 2 - 1, ys.mean() / h * 2 - 1
    edge = ('right' if u > 0 else 'left') if abs(u) >= abs(v) else ('bottom' if v > 0 else 'top')
    prof = L.mean(0) if edge in ('left', 'right') else L.mean(1)
    if edge in ('right', 'bottom'):
        prof = prof[::-1]
    n = len(prof)
    far = prof[n // 2:].mean()
    bands = [float(prof[int(a * n):max(int(b * n), int(a * n) + 1)].mean() - far) for a, b in ((0, .1), (.1, .25), (.25, .5))]
    a, b = L3[..., 1][mask], L3[..., 2][mask]
    return {'file': path.name, 'a': float(np.median(a)), 'b': float(np.median(b)), 'chroma': float(np.median(np.hypot(a, b))),
            'area': float(mask.mean()), 'u': float(u), 'v': float(v), 'edge': edge, 'profile': bands}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('root')
    ap.add_argument('--out')
    args = ap.parse_args()
    out = {}
    for folder in sorted(p for p in Path(args.root).iterdir() if p.is_dir()):
        meta = {}
        if (folder / 'sources.tsv').exists():
            with open(folder / 'sources.tsv', newline='') as f:
                meta = {r.get('file', ''): r for r in csv.DictReader(f, delimiter='\t')}
        groups = {}
        for p in sorted(folder.iterdir()):
            if p.suffix.lower() not in ('.jpg', '.jpeg', '.png', '.webp'):
                continue
            try:
                r = leak_stats(p)
            except Exception:
                continue
            if r:
                groups.setdefault(meta.get(p.name, {}).get('stock_kind', 'unknown') or 'unknown', []).append(r)
        fam = {}
        for kind, rows in groups.items():
            med = lambda k: float(np.median([r[k] for r in rows]))
            edges = {e: sum(r['edge'] == e for r in rows) for e in ('left', 'right', 'top', 'bottom')}
            fam[kind] = {'n': len(rows), 'a': round(med('a'), 2), 'b': round(med('b'), 2), 'chroma': round(med('chroma'), 2),
                         'area': round(med('area'), 3), 'edges': edges,
                         'profile': np.round(np.median([r['profile'] for r in rows], 0), 2).tolist()}
        out[folder.name] = fam
    text = json.dumps(out, indent=1)
    Path(args.out).write_text(text) if args.out else print(text)


if __name__ == '__main__':
    main()
