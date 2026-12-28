#!/usr/bin/env python3
"""Every new cut-out beside the old one: compare.py <archive> <out folder>. Writes compare.json, one picture a sheet (OLD left, NEW right) and a list of what got worse."""
import glob, json, os, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFont
from scipy import ndimage as nd
D, O = sys.argv[1:3]; old_dir = os.path.join(D, '2-cut-drawings', 'from-sheets'); os.makedirs(os.path.join(O, 'compare'), exist_ok=True)
try: F = ImageFont.truetype('/System/Library/Fonts/Helvetica.ttc', 15)
except OSError: F = ImageFont.load_default()
rows = []
for f in sorted(glob.glob(os.path.join(O, 'records', 'sheet-*.json'))):
    j = json.load(open(f)); tiles = []
    for m in j['marks']:
        p = os.path.join(old_dir, m['id'] + '.png')
        if not os.path.exists(p): continue
        old = np.asarray(Image.open(p).convert('L'), np.float32) / 255; new = np.asarray(Image.open(os.path.join(O, 'marks', m['id'] + '.png'))).astype(np.float32) / 65535 * 2; px, py, w, h = m['box']; k = m['px_per_pt'] / 3; H, W = old.shape
        # The old frame began 2.5 points inside the box, at 3 pixels a point. The best small shift is looked for: its placing was looser.
        yy, xx = np.mgrid[0:H, 0:W]; at = lambda dx, dy: nd.map_coordinates(new, [(yy + .5 + 7.5 + dy) * k + py - .5, (xx + .5 + 7.5 + dx) * k + px - .5], order=1); o = old > .5; best = (-1, 0, 0)
        for dy in range(-9, 10, 3):
            for dx in range(-9, 10, 3):
                n = at(dx, dy) > .45; s = (n & o).sum() / max(1, (n | o).sum())
                if s > best[0]: best = (s, dx, dy)
        for dy in range(best[2] - 2, best[2] + 3):
            for dx in range(best[1] - 2, best[1] + 3):
                n = at(dx, dy) > .45; s = (n & o).sum() / max(1, (n | o).sum())
                if s > best[0]: best = (s, dx, dy)
        a = at(best[1], best[2]); n = a > .45; lost = o & ~nd.binary_dilation(a > .2, iterations=2); got = n & ~nd.binary_dilation(old > .2, iterations=2); lab, c = nd.label(lost); lost_big = int((nd.sum(lost, lab, range(1, c + 1)) > 20).sum()) if c else 0; whole = new > .45; inside = whole[py + 10:py + h - 10, px + 10:px + w - 10].sum()
        r = dict(id=m['id'], same=round(float(best[0]), 3), shift=[best[1], best[2]], old_ink=int(o.sum()), lost=int(lost.sum()), lost_places=lost_big, new_ink=int(got.sum()), outside_old_frame=round(float(1 - inside / max(1, whole.sum())), 3), runs_over=m['runs_over']); rows.append(r)
        h2 = 150; im = lambda v: Image.fromarray(v.astype(np.uint8)); L = im(255 * (1 - old)).resize((round(W * h2 / H), h2), Image.LANCZOS); N = im(255 * 10 ** -new).resize((round(new.shape[1] * h2 / H / k), round(new.shape[0] * h2 / H / k)), Image.LANCZOS); t = Image.new('L', (L.width + N.width + 14, max(L.height, N.height) + 20), 244); t.paste(L, (2, 20 + (t.height - 20 - L.height) // 2)); t.paste(N, (L.width + 10, 20)); ImageDraw.Draw(t).text((3, 2), 'OLD   %s   NEW' % m['id'] + ('   *' if r['lost_places'] else ''), fill=0, font=F); tiles.append(t)
    if tiles:
        across = max(1, 1500 // max(t.width for t in tiles)); w = max(t.width for t in tiles); hh = max(t.height for t in tiles); s = Image.new('L', (across * w, -(-len(tiles) // across) * hh), 244)
        for i, t in enumerate(tiles): s.paste(t, (i % across * w, i // across * hh))
        s.save(os.path.join(O, 'compare', os.path.basename(f)[:-5] + '.png'))
json.dump(rows, open(os.path.join(O, 'compare.json'), 'w'), indent=0); s = np.array([r['same'] for r in rows]); print(len(rows), 'compared; same share of ink, 10/50/90 %:', np.round(np.percentile(s, [10, 50, 90]), 2)); bad = sorted((r for r in rows if r['lost_places'] or r['same'] < .6), key=lambda r: -r['lost'] / max(1, r['old_ink'])); print('to look at', len(bad)); [print(r) for r in bad[:40]]; print('marks that the old frame cut:', sum(r['outside_old_frame'] > .01 for r in rows))
