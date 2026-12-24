# Puts pictures side by side for looking at: python3 sheet.py out.png cols width a.png b.png ...
import sys
from PIL import Image, ImageDraw
o, c, w = sys.argv[1], int(sys.argv[2]), int(sys.argv[3]); a = [(p, Image.open(p).convert('RGB')) for p in sys.argv[4:]]
h = max(int(w * i.size[1] / i.size[0]) for _, i in a); r = (len(a) + c - 1) // c; s = Image.new('RGB', (c * w, r * h))
for k, (p, i) in enumerate(a):
    s.paste(i.resize((w, int(w * i.size[1] / i.size[0])), Image.LANCZOS), (k % c * w, k // c * h)); ImageDraw.Draw(s).text((k % c * w + 6, k // c * h + 4), p.split('/')[-1][:-4], fill=(255, 255, 0))
s.save(o)
