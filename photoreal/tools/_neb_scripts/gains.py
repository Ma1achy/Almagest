"""gains.py H1DIR H5DIR OUT.png TILE: one row per region, columns = hydrogen exposure 5, 2.5, 1 (image is linear in it)."""
import sys, colorsys
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'nebular/craft'))
from tone import load, show, stars
a, b, out, z = Path(sys.argv[1]), Path(sys.argv[2]), sys.argv[3], int(sys.argv[4])
names = sorted(p.name for p in a.glob('*.f32')); G = [5, 2.5, 1]
s = Image.new('RGB', (len(G) * z * 2, -(-len(names) // 2) * z))
for i, n in enumerate(names):
    i1, m = load(a / n); i5, _ = load(b / n)
    for j, g in enumerate(G):
        p = show(stars(i1 + (g - 1) / 4 * (i5 - i1), m)); t = Image.fromarray(p).resize((z, z), Image.LANCZOS)
        v = p.reshape(-1, 3) / 255.; l = v.max(1); k = v[(l > .25) & (l < .98)]
        h = np.array([colorsys.rgb_to_hsv(*x) for x in k[::max(1, len(k) // 4000)]]) if len(k) else np.zeros((1, 3))
        hue = (h[:, 0] * 360 + 180) % 360 - 180
        q = np.quantile(hue, [.1, .5, .9]); clip = (v.min(1) > .8).mean()
        print(n[:-4], 'gain', g, 'hue 10/50/90 %d %d %d' % tuple(q), 'sat %.2f' % np.median(h[:, 1]), 'near white %.3f' % clip)
        ImageDraw.Draw(t).text((8, 6), f"{n[:-4]}  H x{g}  {m['half'] * 2:.0f} pc", fill=(230, 230, 230))
        s.paste(t, ((i % 2 * len(G) + j) * z, i // 2 * z))
s.save(out, optimize=True)
