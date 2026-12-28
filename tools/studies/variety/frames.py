"""Linear frames of views.mjs (3 planes) to pictures: one exposure for a whole flight, glare and film curve of develop.py.

    python3 tools/studies/variety/frames.py OUTDIR VIEWS.json FRAMEDIR [--film NAME.gif MS] [--scale K] [--each]
Prints each frame's light and the largest and mean change to the next one, over the brighter of the two. --each: every frame its own exposure.
"""
import json, os, sys
import numpy as np
from PIL import Image
import develop as D
av = sys.argv[1:]; out, views, frames = av[:3]; views = json.load(open(views)); os.makedirs(out, exist_ok=True)
film = av[av.index('--film') + 1:][:2] if '--film' in av else None; k = int(av[av.index('--scale') + 1]) if '--scale' in av else 1
a = [np.fromfile(os.path.join(frames, v['name'] + '.f32'), 'f4').reshape(3, v['height'], v['width']).transpose(1, 2, 0).astype('f8') for v in views]
white = np.median([D.level(x @ D.LUMA) for x in a]); pics = []
def show(x, w):
    h, n = x.shape[:2]; s = max(h, n); y = np.zeros((s, s, 3)); y[:h, :n] = np.maximum(x, 0) / w * .8
    p = np.uint8(255 * np.clip(D.film(D.glare(y)), 0, 1) + .5)[:h, :n]; return Image.fromarray(p).resize((n * k, h * k), Image.LANCZOS)
for v, x, y in zip(views, a, a[1:] + [None]):
    p = show(x, D.level(x @ D.LUMA) if '--each' in av else white); pics.append(p); p.save(os.path.join(out, v['name'] + '.png'))
    d = '' if y is None or y.shape != x.shape else f"change: largest {np.max(np.abs(x - y).sum(-1)) / max(x.sum(-1).max(), y.sum(-1).max()):.3f}, mean {np.abs(x - y).sum() / max(x.sum(), y.sum()):.3f}"
    print(v['name'], v.get('id', ''), f"{v.get('far', 0):.2f} radii", f"light {x.sum():.4g}", d)
if film: pics[0].save(os.path.join(out, film[0]), save_all=True, append_images=pics[1:], duration=int(film[1]), loop=0)
