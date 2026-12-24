#!/usr/bin/env python3
"""Pictures on one sheet, a name on each: board.py out.png width 'path|name' ... ('/' starts a new row, '# text' a heading)"""
import sys
from PIL import Image, ImageDraw, ImageFont
out, w = sys.argv[1], int(sys.argv[2]); rows, row = [], []
def font(s):
    for f in ('/System/Library/Fonts/Helvetica.ttc', 'DejaVuSans.ttf'):
        try: return ImageFont.truetype(f, s)
        except OSError: pass
    return ImageFont.load_default()
for a in sys.argv[3:]:
    if a == '/': rows.append(row); row = []
    elif a.startswith('# '):
        if row: rows.append(row)
        rows.append(a[2:]); row = []
    else: row.append(a.rsplit('|', 1))
if row: rows.append(row)
made = []
for r in rows:
    if isinstance(r, str): im = Image.new('RGB', (10, 46), '#f4f0e6'); ImageDraw.Draw(im); made.append((r, None)); continue
    cells = []
    for p, n in r:
        i = Image.open(p).convert('RGB'); i = i.resize((w, round(i.height * w / i.width)), Image.LANCZOS); c = Image.new('RGB', (w + 8, i.height + 30), '#f4f0e6'); c.paste(i, (4, 26)); ImageDraw.Draw(c).text((6, 5), n, fill='#1d1b19', font=font(16)); cells.append(c)
    made.append((None, cells))
W = max(sum(c.width for c in cs) for _, cs in made if cs); H = sum(46 if t else max(c.height for c in cs) for t, cs in made); sheet = Image.new('RGB', (W, H), '#f4f0e6'); y = 0
for t, cs in made:
    if t: ImageDraw.Draw(sheet).text((8, y + 12), t, fill='#1d1b19', font=font(24)); y += 46; continue
    x = 0
    for c in cs: sheet.paste(c, (x, y)); x += c.width
    y += max(c.height for c in cs)
sheet.save(out)
