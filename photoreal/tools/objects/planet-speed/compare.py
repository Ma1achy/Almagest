"""compare.py REF.lin GPU.lin OUT [--ev 0] [--px .0194]: both pictures developed by the camera of planet-clouds, their difference times 30, and numbers."""
import sys, numpy as np
from PIL import Image
A = sys.argv; opt = lambda k, d: float(A[A.index(k) + 1]) if k in A else d
def load(p): b = open(p, 'rb').read(); w, h = np.frombuffer(b[:8], '<u4'); return np.frombuffer(b[8:], '<f4').reshape(h, w, 4).astype(np.float64)
def psf(n, px, s): y, x = np.indices((n, n)) - n // 2; t = np.hypot(x, y) * px + .35 * px; a = 1 / (t**2 + (1.2 * px)**2); b = 1 / (t + .5)**3; k = s * (.55 * a / a.sum() + .45 * b / b.sum()); k[n // 2, n // 2] += 1 - s; return np.fft.ifftshift(k)
def film(L, ev, px, key=1.30 / 28000.):   # the same constants as planet-clouds/develop.py, no stars, no dither
    h, w = L.shape[:2]; n = int(2**np.ceil(np.log2(max(h, w) * 1.5))); F = np.fft.rfft2(psf(n, px, .035)); G = np.stack([np.fft.irfft2(np.fft.rfft2(L[..., c], (n, n)) * F, (n, n))[:h, :w] for c in range(3)], -1)
    x = np.maximum(G, 0) * key * 2**ev @ np.array([[.90, .08, .02], [.04, .92, .04], [.02, .08, .90]]).T; y = 1 - np.exp(-np.maximum(x, 0)**1.38); return np.clip(np.where(y < .0031308, 12.92 * y, 1.055 * np.maximum(y, 1e-9)**(1 / 2.4) - .055), 0, 1)
def box(a, k): h, w = (a.shape[0] // k) * k, (a.shape[1] // k) * k; return a[:h, :w].reshape(h // k, k, w // k, k, -1).mean((1, 3))
r, g = load(A[1]), load(A[2]); ev, px = opt('--ev', 0), opt('--px', .0194)
if r.shape != g.shape: k = r.shape[0] // g.shape[0]; r = box(r, k)[:g.shape[0], :g.shape[1]]; px *= k
R, G = film(r, ev, px), film(g, ev, px); m = r[..., 3] < .5; Y = [.2126, .7152, .0722]; q = lambda a: a[..., :3][m].mean(0) if m.any() else a[..., :3].mean((0, 1))
print(A[3].split('/')[-1], 'mean light gpu/ref', np.round(q(g) / q(r), 3), '| picture rms', *[f'{k}px {np.sqrt(((box(R, k) - box(G, k))**2).mean()):.4f}' for k in (1, 4, 16, 64)], '| bad', int((~np.isfinite(g)).sum()))
o = lambda a: Image.fromarray((np.clip(a, 0, 1) * 255 + .5).astype('u1'))
o(G).save(A[3] + '.png'); o(R).save(A[3] + '-ref.png'); o(.5 + 30 * (G - R)).save(A[3] + '-x30.png')
s = np.concatenate([R, G], 1); im = o(s); im.thumbnail((1800, 1800)); im.save(A[3] + '-side.png')
