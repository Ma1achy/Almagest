#!/usr/bin/env python3
"""The few sheets the app loads: public.py <sheets folder> <paper.png> <public/drawn>. An even choice of the owner's dots over size (a texture array holds 256 layers), stars, hand and paper."""
import json, os, shutil, sys
import numpy as np
from PIL import Image
S, paper, O = sys.argv[1:4]; os.makedirs(O, exist_ok=True)
def choose(name, most, limit):
    m = json.load(open(os.path.join(S, name + '.json'))); a = np.asarray(Image.open(os.path.join(S, name + '.png'))); w, h, c = m['w'], m['h'], m['cols']
    ok = [i for i in range(m['n']) if m['extent'][i] <= limit]; pick = [ok[i] for i in np.unique(np.linspace(0, len(ok) - 1, min(most, len(ok))).astype(int))]
    out = np.zeros((-(-len(pick) // c) * h, c * w), np.uint8)
    for k, i in enumerate(pick): out[k // c * h:(k // c + 1) * h, k % c * w:(k % c + 1) * w] = a[i // c * h:(i // c + 1) * h, i % c * w:(i % c + 1) * w]
    for k in ('src', 'size', 'extent', 'scale'): m[k] = [m[k][i] for i in pick]
    m['n'] = len(pick); Image.fromarray(out).save(os.path.join(O, name + '.png'), optimize=True); json.dump(m, open(os.path.join(O, name + '.json'), 'w'), separators=(',', ':')); print(name, m['n'], os.path.getsize(os.path.join(O, name + '.png')) // 1024, 'KB')
choose('dots', 256, 15); choose('stars', 160, 99)
for a, b in ((os.path.join(S, 'hand.json'), 'hand.json'), (paper, 'paper.png')): shutil.copyfile(a, os.path.join(O, b)); print(b, os.path.getsize(a) // 1024, 'KB')
