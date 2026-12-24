#!/usr/bin/env python3
"""
Packs the owner's cut drawings into sheets for the drawn modes: pack.py <out folder of sheets.py> <folder for the sheets>
Every cell is the owner's own mark (made: false), whole, at the size it was cut. Ink stays graded: the edge is taken at half the mark's own depth, the inside keeps
its lighter places.
"""
import glob, json, os, sys
import numpy as np
from PIL import Image
from scipy import ndimage as nd
O, T = sys.argv[1:3]; os.makedirs(T, exist_ok=True); E8 = np.ones((3, 3), int); marks = []
for f in sorted(glob.glob(os.path.join(O, 'records', 'sheet-*.json'))): marks += json.load(open(f))['marks']
def ink(m): return np.asarray(Image.open(os.path.join(O, 'marks', m['id'] + '.png'))).astype(np.float32) / 65535 * 2
def graded(d):
    deep = np.percentile(d[d > .2], 85) if (d > .2).any() else 1; t = d / deep; return np.clip((t - .24) / .42, 0, 1) * (.7 + .3 * np.clip(t, 0, 1))
def fit(a, w, h):
    s = min(1, (w - 2) / a.shape[1], (h - 2) / a.shape[0])
    if s < 1: a = np.asarray(Image.fromarray(a).resize((max(1, round(a.shape[1] * s)), max(1, round(a.shape[0] * s))), Image.LANCZOS))
    c = np.zeros((h, w), np.float32); y, x = (h - a.shape[0]) // 2, (w - a.shape[1]) // 2; c[y:y + a.shape[0], x:x + a.shape[1]] = np.clip(a, 0, 1); return c, s
def write(name, w, h, cols, cells, meta):
    if not cells: return
    rows = -(-len(cells) // cols); s = np.zeros((rows * h, cols * w), np.uint8)
    for i, c in enumerate(cells): s[i // cols * h:(i // cols + 1) * h, i % cols * w:(i % cols + 1) * w] = np.round(255 * c)
    Image.fromarray(s).save(os.path.join(T, name + '.png'), optimize=True); json.dump(dict(w=w, h=h, cols=cols, n=len(cells), made=False, by="the owner's hand", **meta), open(os.path.join(T, name + '.json'), 'w'), separators=(',', ':')); print(name, len(cells), 'cells of', w, h)
def trimmed(m):
    d = ink(m); y, x = np.nonzero(d > .15)
    return graded(d[y.min():y.max() + 1, x.min():x.max() + 1]) if len(y) else None
SCRIBBLES = {'CR-2', 'CR-3'}  # drawn beside the stars, but no stars
dots, knots, stars = [], [], []
for m in marks:
    k = m.get('px_per_pt') or 2.9; code = m['id'].split('-')[0]
    if code[0] == 'D' and code[1:].isdigit() or code in ('LN', 'LC', 'RG'): continue
    d = ink(m); lab, n = nd.label(d > .3, E8); sky = code in ('ST', 'FS', 'SX', 'CR')
    for i, o in enumerate(nd.find_objects(lab), 1):
        q = lab[o] == i; a = q.sum(); s = max(q.shape) / k
        if a < 14 or d[o][q].max() < .6: continue
        c = graded(np.where(nd.binary_dilation(q, E8, 1), d[o], 0)); yy, xx = np.nonzero(q); e = np.sqrt(np.linalg.eigvalsh(np.cov(np.vstack([xx, yy])) + np.eye(2) / 12)); full = a / (4 * np.pi * e[0] * e[1]); lines = [l for l in m['lines'] if l['length'] > 2.2 * np.median(l['width'])]
        rec = (c, m['id'], round(float(2 * np.sqrt(a / np.pi) / k), 2), round(s, 2))
        if m['id'] in SCRIBBLES: continue
        if sky and 6 < s < 40 and full < .8: stars.append(rec)
        elif s < 15.5 and full > .84 and e[1] / e[0] < 2.6: dots.append(rec)
        elif 3.5 < s < 24 and not sky and full > .6:  # an open curl or hook alone on the page reads as a letter
            knots.append(rec)
rng = np.random.default_rng(3)
def some(v, n):  # an even choice over size, no page favoured
    v = sorted(v, key=lambda r: r[3]); return v if len(v) <= n else [v[i] for i in np.unique(np.linspace(0, len(v) - 1, n).astype(int))]
for name, v, n, side, cols in (('dots', dots, 768, 64, 32), ('knots', knots, 384, 96, 24), ('stars', stars, 160, 128, 16)):
    v = some(v, n); c = [fit(r[0], side, side) for r in v]; write(name, side, side, cols, [x[0] for x in c], dict(px_per_pt=4, src=[r[1] for r in v], size=[r[2] for r in v], extent=[r[3] for r in v], scale=[round(x[1], 3) for x in c]))
def group(name, pick, w, h, cols):
    v = [(m, trimmed(m)) for m in marks if pick(m)]; v = [(m, a) for m, a in v if a is not None and a.size > 400]; c = [fit(a, w, h) for _, a in v]
    write(name, w, h, cols, [x[0] for x in c], dict(px_per_pt=4, src=[m['id'] for m, _ in v], role=[m['role'] for m, _ in v], tags=[m['tags'] for m, _ in v], extent=[round(max(a.shape) / (m.get('px_per_pt') or 2.9), 1) for m, a in v], scale=[round(x[1], 3) for x in c]))
code = lambda m: m['id'].split('-')[0]
group('cores', lambda m: code(m) in ('K1', 'K2', 'K3'), 256, 256, 6)
group('whole', lambda m: (m['role'] or '').startswith(('galaxy', 'smooth')) or 'whole-galaxy' in m['tags'] or code(m)[0] == 'D' and code(m)[1:].isdigit(), 256, 256, 16)
def long_row(m):
    d = ink(m); p = m['box']; return graded(d[p[1]:p[1] + p[3], p[0]:p[0] + p[2]])
v = [m for m in marks if m.get('box') and m['box'][2] > 2 * m['box'][3]]; c = [fit(long_row(m), 1024, 176) for m in v]; write('strokes', 1024, 176, 1, [x[0] for x in c], dict(px_per_pt=4, src=[m['id'] for m in v], role=[m['role'] for m in v], kind=[code(m) for m in v]))
