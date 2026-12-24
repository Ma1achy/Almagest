#!/usr/bin/env python3
"""Do marks hold still? motion.py <folder> <scene,..> <medium,..> <turn,turn,turn>: three even steps of a turn. Change = first to second picture; jitter = what is left when the even part of
the motion is taken out (a - 2b + c). Both against the plain picture's own, so 1 means as calm as the scene itself. Softened by a pixel, so grain does not count."""
import os, sys
import numpy as np
from PIL import Image
from scipy import ndimage as nd
F, scenes, media, turns = sys.argv[1:5]; name = lambda s, m, t: os.path.join(F, '%s-%s%s.png' % (s, m, '' if float(t) == 0 else '-t' + t))
def read(p): a = np.asarray(Image.open(p).convert('RGB'), np.float32) / 255; return nd.gaussian_filter(a, (1, 1, 0))[40:-40, 40:-40]
print('%-9s %-12s %7s %7s %7s' % ('scene', 'medium', 'change', 'jitter', 'jitter/contrast'))
for s in scenes.split(','):
    base = None
    for m in ['picture'] + media.split(','):
        a, b, c = (read(name(s, m, t)) for t in turns.split(',')); ch = np.sqrt(((b - a) ** 2).mean()); j = np.sqrt(((a - 2 * b + c) ** 2).mean() / 6); base = base or (ch, j); print('%-9s %-12s %7.4f %7.4f %7.3f   against the picture %.1f, %.1f' % (s, m, ch, j, j / b.std(), ch / base[0], j / base[1]))
