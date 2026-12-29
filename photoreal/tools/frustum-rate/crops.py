"""crops.py <capture> <frame> <x,y,w,h> [extinction scale]: exact beside far-coarse settings, at the 240x240 display window where the 1/4.8 kpc cuts lose most, 3x; second row is ten times the difference round grey."""
import sys, json, numpy as np, study as S
from scipy import ndimage as ndi
from PIL import Image
v, k = sys.argv[1], int(sys.argv[2]); S.CROP = [int(a) for a in sys.argv[3].split(',')]; so = float(sys.argv[4]) if len(sys.argv) > 4 else 1.
m = S.meta(v); R = m['radii']; at = S.CROP[:2]; kx = np.array(m['camera'][k]['kext'][:3], 'f4'); sc = S.scale(m, k); one, ref = S.load(v, k, 'seg1'), S.load(v, k, 'exact')
if so == 1: disp = S.Display(S.upsample(S.tent(S.compose(one, kx)[0] * sc)), S.rgba(v, k))
kx = kx * so; full = S.compose(ref, kx)[0] * sc; w0 = np.median(full)
if so != 1: disp = lambda U: 255 * np.clip(.4 * U / w0, 0, 1) ** (1 / 2.2)
ARMS = [('1:2 4.8:4', [(1, 2), (4.8, 4)]), ('2.9:2 10.5:4', [(2.9, 2), (10.5, 4)]), ('4.8:2 14:4', [(4.8, 2), (14, 4)])]; st = S.load(v, k, 'steps')
X = disp(S.upsample(full)); P = [X] + [disp(S.upsample(S.graded(ref, kx, R, c, at, order=3)[0] * sc)) for _, c in ARMS]; P.append(disp(S.upsample(S.resample(S.tent(full)[::2, ::2], np.arange(S.CROP[3]) / 2, np.arange(S.CROP[2]) / 2))))
e = ndi.uniform_filter(np.abs(P[1] - X).max(-1), 240); q = e[120:-120, 120:-120]; y, x = np.unravel_index(q.argmax(), q.shape)
for n, a in zip(['exact'] + [n for n, _ in ARMS] + ['plain half drop'], P): print(n, S.show(S.score(a, X)), np.round(S.bands(a, X), 2), 'work', round(S.work(st, R, dict(ARMS)[n]), 3) if n in dict(ARMS) else '')
big = lambda a: np.kron(np.clip(a[y:y + 240, x:x + 240], 0, 255), np.ones((3, 3, 1)))
im = np.concatenate([np.concatenate([big(a) for a in P], 1), np.concatenate([big(128 + 10 * (a - X)) for a in P], 1)], 0).astype('u1')
f = f'{S.ROOT}images/crops-{v}-{k}-{so}.png'; Image.fromarray(im).save(f); print(f, (x, y))
