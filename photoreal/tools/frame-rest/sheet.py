"""sheet.py <a.png> <b.png> <out.png> [x y size]...: before, after and the difference raised 30 times round mid grey; a row for the whole frame, then one per crop at 100 %."""
import sys
import numpy as np
from PIL import Image
a, b = (np.asarray(Image.open(p).convert('RGB')).astype(float) for p in sys.argv[1:3]); n = [int(x) for x in sys.argv[4:]]
rows = [(0, 0, a.shape[1], a.shape[0])] + [(n[i], n[i + 1], int(n[i + 2] * 1.6), n[i + 2]) for i in range(0, len(n), 3)]; W = 960; out = []
for x, y, w, h in rows:
    A, B = a[y:y + h, x:x + w], b[y:y + h, x:x + w]; t = [A, B, np.clip(128 + 30 * (B - A), 0, 255)]
    out.append(np.hstack([np.asarray(Image.fromarray(np.uint8(i)).resize((W, W * h // w), Image.LANCZOS if w > W else Image.NEAREST)) for i in t]))
Image.fromarray(np.vstack(out)).save(sys.argv[3]); d = np.abs(b - a).max(2); print('max', d.max(), 'over 2: %.4f %%' % (100 * (d > 2).mean()), 'changed: %.3f %%' % (100 * (d > 0).mean()))
