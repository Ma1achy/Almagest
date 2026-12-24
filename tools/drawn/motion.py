#!/usr/bin/env python3
"""Do marks hold to their thing? motion.py <folder> <scene,..> <medium,..> <turn,turn>
Each patch of 28 pixels of the first picture is looked for in the second, up to 9 pixels away in half steps. What is left over, against the patch's own contrast: 0 = carried along whole,
1.41 = nothing in common. Flat patches are left out. `lost`: share of patches with more than half left over."""
import os, sys
import numpy as np
from PIL import Image
from scipy import ndimage as nd
F, scenes, media, turns = sys.argv[1:5]; name = lambda s, m, t: os.path.join(F, 'f-%s-%s-%s.png' % (s, m, t)) if len(t) == 3 else os.path.join(F, '%s-%s%s.png' % (s, m, '' if float(t) == 0 else '-t' + t)); P, R = 28, 9
def read(p): a = np.asarray(Image.open(p).convert('L'), np.float32) / 255; return nd.gaussian_filter(a, .6)
def look(a, b):
    left, shift = [], []; B = {(fy, fx): nd.shift(b, (-fy / 2, -fx / 2), order=1) for fy in (0, 1) for fx in (0, 1)}
    for y in range(50, a.shape[0] - P - 50, P):
        for x in range(50, a.shape[1] - P - 50, P):
            q = a[y:y + P, x:x + P]; c = q.std()
            if c < .02: continue
            best = (9, 0, 0)
            for dy in range(-R, R + 1):
                for dx in range(-R, R + 1): e = ((B[0, 0][y + dy:y + dy + P, x + dx:x + dx + P] - q) ** 2).mean(); best = min(best, (e, dy, dx))
            by, bx = best[1:]
            for (fy, fx), z in B.items():
                for dy in (by - 1, by):
                    for dx in (bx - 1, bx): e = ((z[y + dy:y + dy + P, x + dx:x + dx + P] - q) ** 2).mean(); best = min(best, (e, dy + fy / 2, dx + fx / 2))
            left.append(np.sqrt(best[0]) / c); shift.append(np.hypot(best[1], best[2]))
    return np.array(left), np.array(shift)
print('%-8s %-12s %7s %8s %8s %6s' % ('scene', 'medium', 'patches', 'left over', 'moved px', 'lost'))
for s in scenes.split(','):
    for m in ([] if len(turns.split(',')[0]) == 3 else ['picture']) + media.split(','):
        a, b = (read(name(s, m, t)) for t in turns.split(',')[:2]); l, d = look(a, b); print('%-8s %-12s %7d %8.2f %8.1f %5.0f %%' % (s, m, len(l), np.median(l) if len(l) else -1, np.median(d) if len(l) else 0, 100 * (l > .5).mean() if len(l) else 0), flush=True)
