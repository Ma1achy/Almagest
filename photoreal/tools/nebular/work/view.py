"""view.py OUT DIR IDX [DIR IDX..]: each region plain, a third of the exposure, and dust in front, side by side"""
import json, sys, numpy as np
sys.path.insert(0, __import__('os').environ['LAB']+'/tmp/bakeoff/nebulae/next/photoreal/tools/nebular/craft')
from tone import show
from PIL import Image
rows = []
for d, i in zip(sys.argv[2::2], sys.argv[3::2]):
    m = json.load(open(f'{d}/{i}a.json')); n = m['size']
    I = np.fromfile(f'{d}/{i}a.f32', np.float32).reshape(n, n, 3); P = np.fromfile(f'{d}/{i}a.parts', np.float32).reshape(n, n, 21)
    v = show(I); lo = np.clip(I / np.percentile(I, 99.7), 0, 1) ** (1 / 2.2) * 255
    du = np.clip(P[..., 17:18] / 6, 0, 1) * 255 * np.ones(3)
    rows.append(np.concatenate([v, lo, du], 1).astype(np.uint8))
im = Image.fromarray(np.concatenate(rows)); im.resize((im.width * 2, im.height * 2) if im.width < 1100 else im.size, Image.LANCZOS).save(sys.argv[1])
