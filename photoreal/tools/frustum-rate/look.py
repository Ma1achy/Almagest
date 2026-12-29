"""look.py <id>:<crop x>:<crop y> ...: whole frames, their 30x high-pass and a native crop of the chosen setting beside the truth."""
import sys, numpy as np, study as S, curve as C, os
from PIL import Image, ImageDraw
from scipy import ndimage as ndi
O = S.ROOT + 'images'; P = S.ROOT + 'planes/rate-'; f = 'c1_4.8_s0.2_x2'
rd = lambda n: np.fromfile(P + n + '.rgba', 'u1').reshape(S.H, S.W, 4)[..., :3].astype('f4')
def lab(a, t):
    i = Image.fromarray(np.clip(a, 0, 255).astype('u1')); d = ImageDraw.Draw(i); d.rectangle((0, 0, 900, 46), fill=(0, 0, 0)); d.text((10, 6), t, fill=(255, 255, 255), font_size=32); return i
def high(x): l = x.mean(-1); return np.repeat((128 + 30 * (l - ndi.gaussian_filter(l, 8)))[..., None], 3, -1)
def sheet(im, w, h):
    s = Image.new('RGB', (2 * w, 2 * h))
    for k, i in enumerate(im): s.paste(i, (k % 2 * w, k // 2 * h))
    return s
for a in sys.argv[1:]:
    id, cx, cy = a.split(':'); cx, cy = int(cx), int(cy)
    T = rd(id + '-fine-mean') if os.path.exists(P + id + '-fine-mean.rgba') else C.borrow(id, 'whole_x2-mean', rd(id + '-expo-mean'))
    A = {'truth, 1/16 step': T, 'placed, cuts 1/4.8, half step: one frame': rd(f'{id}-{f}-one'), 'same, 8 frames': rd(f'{id}-{f}-mean'), 'even, cuts 1/4.8, quarter step: 8 frames': rd(f'{id}-c1_4.8_plain_x4-mean')}
    sheet([lab(x, k) for k, x in A.items()], S.W, S.H).resize((2016, 1260), 3).save(f'{O}/{id}-frames.jpg', quality=93)
    sheet([lab(high(x), k) for k, x in A.items()], S.W, S.H).resize((2016, 1260), 3).save(f'{O}/{id}-high.jpg', quality=90)
    sheet([lab(x[cy:cy + 620, cx:cx + 900], k) for k, x in A.items()], 900, 620).save(f'{O}/{id}-crop.png')
