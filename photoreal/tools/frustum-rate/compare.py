"""compare.py <a.rgba> <b.rgba> <out name> <crop x>:<crop y> <title a> <title b>: every ray, the setting, and their difference (x8 around grey), whole frame above a native crop.
Names are planes without the 'rate-' prefix or ending."""
import sys, numpy as np, study as S
from PIL import Image, ImageDraw
a, b, name, crop, ta, tb = sys.argv[1:]; cx, cy = map(int, crop.split(':'))
rd = lambda n: np.fromfile(f'{S.ROOT}planes/{n}.rgba', 'u1').reshape(S.H, S.W, 4)[..., :3].astype('f4')
X, Y = rd(a), rd(b); D = 128 + 8 * (Y - X)
def lab(x, t):
    i = Image.fromarray(np.clip(x, 0, 255).astype('u1')); d = ImageDraw.Draw(i); box = d.textbbox((12, 8), t, font_size=30); d.rectangle((0, 0, box[2] + 12, box[3] + 10), fill=(0, 0, 0)); d.text((12, 8), t, fill=(255, 255, 255), font_size=30); return i
w, h = 1008, 630; s = Image.new('RGB', (3 * w, 2 * h))
for k, (x, t) in enumerate(((X, ta), (Y, tb), (D, 'difference x8'))):
    whole = np.array(Image.fromarray(np.clip(x, 0, 255).astype('u1')).resize((w, h), 3), 'f4')
    s.paste(lab(whole, t), (k * w, 0)); s.paste(lab(x[cy:cy + h, cx:cx + w], 'native pixels'), (k * w, h))
s.save(f'{S.ROOT}images/{name}.png'); print(name, S.show(S.score(Y, X)))
