#!/usr/bin/env python3
"""OLD (cloud/stars-look-3, offline) left, NEW (draw.py) right. compare.py OLD_DIR NEW_DIR OUT.png"""
import sys, pathlib
from PIL import Image, ImageDraw, ImageFont
old, new, out = map(pathlib.Path, sys.argv[1:]); S = 480; f = lambda n: ImageFont.load_default(size=n); rows = [('red dwarf', 'dwarf.png'), ('red giant', 'rgb.png'), ('supergiant', 'giant.png'), ('spot', 'spot.png')]
im = Image.new('RGB', (2 * S + 10, len(rows) * (S + 34) + 40), (14, 14, 16)); d = ImageDraw.Draw(im); d.text((10, 6), 'OLD: offline study', font=f(24), fill='white'); d.text((S + 20, 6), 'NEW: the engine\'s shader text, on the processor', font=f(24), fill='white')
for i, (n, o) in enumerate(rows):
    y = 40 + i * (S + 34)
    if (old / o).exists(): a = Image.open(old / o).convert('RGB'); w = min(a.size); a = a.crop(((a.width - w) // 2, (a.height - w) // 2, (a.width + w) // 2, (a.height + w) // 2)); im.paste(a.resize((S, S), Image.LANCZOS), (0, y))
    else: d.text((20, y + S // 2), 'no offline picture kept', font=f(18), fill=(160, 160, 160))
    im.paste(Image.open(new / (n.replace(' ', '-') + '.png')).resize((S, S)), (S + 10, y)); d.text((10, y + S + 4), n, font=f(20), fill=(220, 220, 220))
im.save(out)
