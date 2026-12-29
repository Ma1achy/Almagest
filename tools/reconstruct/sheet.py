"""Pictures of a study side by side. sheet.py <dir> <case> <out.png> <width> <name=label> ..."""
import sys
import numpy as np
from PIL import Image, ImageDraw
folder, case, out, width = sys.argv[1], sys.argv[2], sys.argv[3], int(sys.argv[4])
k, tiles = 5 if width < 120 else 3, []
for a in sys.argv[5:]:
    name, label = a.split('=')
    p = np.fromfile(f'{folder}/{case}-{name}.f32', np.float32).reshape(-1, width, 3)
    v = np.clip(np.arcsinh(12 * p) / np.arcsinh(12), 0, 1)
    im = Image.fromarray((255 * v).astype(np.uint8)).resize((width * k, p.shape[0] * k), Image.NEAREST)
    ImageDraw.Draw(im).text((6, 4), label, fill=(255, 255, 255)); tiles.append(im)
n = 3; w, h = tiles[0].size; sheet = Image.new('RGB', (n * w, -(-len(tiles) // n) * h))
for i, t in enumerate(tiles): sheet.paste(t, (i % n * w, i // n * h))
sheet.save(out)
