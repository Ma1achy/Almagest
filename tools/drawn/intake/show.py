#!/usr/bin/env python3
"""The intake on one sheet: show.py <archive> <cut folder> <out.png> ids... For each mark OLD, NEW with its ink as depth, and the line the pen took (thick where wide, start marked)."""
import json, glob, os, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFont
D, O, out = sys.argv[1:4]; ids = sys.argv[4:]; rec = {m['id']: m for f in glob.glob(os.path.join(O, 'records', '*.json')) for m in json.load(open(f))['marks']}
try: F, G = (ImageFont.truetype('/System/Library/Fonts/Helvetica.ttc', s) for s in (17, 26))
except OSError: F = G = ImageFont.load_default()
S = 300; rows = []
def ramp(d):  # depth of ink as a warm map: pale where thin, black where it pooled
    t = np.clip(d / 1.6, 0, 1)[..., None]; a, b, c = np.array([239, 233, 220.]), np.array([184, 78, 30.]), np.array([20, 16, 30.]); return np.where(t < .5, a + (b - a) * t * 2, b + (c - b) * (t * 2 - 1)).astype(np.uint8)
for i in ids:
    m = rec[i]; d = np.asarray(Image.open(os.path.join(O, 'marks', i + '.png'))).astype(np.float32) / 65535 * 2; h, w = d.shape; W = round(S * w / h) if w > h * 1.5 else S; cell = Image.new('RGB', (3 * W + 30, S + 26), '#f4f0e6'); dr = ImageDraw.Draw(cell); p = os.path.join(D, '2-cut-drawings', 'from-sheets', i + '.png')
    if os.path.exists(p):
        a = 255 - np.asarray(Image.open(p).convert('L')); x, y, bw, bh = m['box']; k = W / w; q = Image.fromarray(a).resize((round((bw - 20) * k), round((bh - 20) * k)), Image.LANCZOS); pane = Image.new('L', (W, S), 255); pane.paste(q, (round((x + 10) * k), round((y + 10) * k))); cell.paste(pane, (4, 24)); dr.text((6, 3), 'OLD  ' + i, fill='#1d1b19', font=F)
    else: dr.rectangle((4, 24, 4 + W, 24 + S), fill='#e9e3d6'); dr.text((14, 160), 'never cut before', fill='#6f6a5f', font=F); dr.text((6, 3), i, fill='#1d1b19', font=F)
    im = Image.fromarray(ramp(d)); im.thumbnail((W, S), Image.LANCZOS); cell.paste(im, (14 + W, 24)); dr.text((14 + W, 3), 'NEW  ink depth', fill='#1d1b19', font=F); k = im.width / w; X, Y = 24 + 2 * W, 24; dr.rectangle((X, Y, X + W, Y + S), fill='#ffffff')
    for l in m['lines']:
        pts = [(X + a * k, Y + b * k) for a, b in zip(l['x'], l['y'])]
        for q, r, t in zip(pts, pts[1:], l['width']): dr.line([q, r], fill='#b8bfc9', width=max(1, round(t * k)))
        dr.line(pts, fill='#0a4fa3', width=1)
        if l['start_sure'] > .3 and l['length'] > 5 * np.median(l['width']): a, b = pts[0]; dr.ellipse((a - 3, b - 3, a + 3, b + 3), fill='#cc4514')
    dr.text((X, 3), 'NEW  line of the pen, start marked', fill='#1d1b19', font=F); rows.append(cell)
cols = 2; w = max(c.width for c in rows); lines = [rows[i:i + cols] for i in range(0, len(rows), cols)]; sheet = Image.new('RGB', (cols * w, 50 + sum(max(c.height for c in r) + 6 for r in lines)), '#f4f0e6'); ImageDraw.Draw(sheet).text((8, 10), 'Second reading of the owner\'s sheets', fill='#1d1b19', font=G); y = 50
for r in lines:
    for j, c in enumerate(r): sheet.paste(c, (j * w, y))
    y += max(c.height for c in r) + 6
sheet.save(out)
