"""quality.py <id>: the real renderer's thinned march against every ray, whole native frames. Mean of 16 single frames, then one moving frame, against the fine march where there is one."""
import sys, json, numpy as np, study as S
from PIL import Image
from scipy import ndimage as ndi
id = sys.argv[1]; P = S.ROOT + 'planes/rate-' + id; arms = list(json.load(open(P + '.json'))['arms'])
rgb = lambda n: np.fromfile(f'{P}-{n}.rgba', 'u1').reshape(S.H, S.W, 4)[..., :3].astype('f4'); lite = lambda n: np.fromfile(f'{P}-{n}.f32', 'f4').reshape(S.h, S.w, 4)[..., 1:]
T = 'fine' if 'fine' in arms else 'whole'; X, L = rgb(T + '-mean'), lite(T + '-mean'); one = rgb(next(a for a in arms if a.startswith('whole')) + '-one')
def blk(a, n): h, w = a.shape[0] // n * n, a.shape[1] // n * n; return a[:h, :w].reshape(h // n, n, w // n, n, -1).mean((1, 3, 4))
def high(a): m = a.mean(-1); return np.clip(128 + 30 * (m - ndi.gaussian_filter(m, 24)), 0, 255).astype('u1')
print(id, 'against', T, '| today, one moving frame', S.show(S.score(one, X)), np.round(S.bands(one, X), 2)); Image.fromarray(high(X)[::2, ::2]).save(f'{S.ROOT}images/high-{id}-truth.png'); Image.fromarray(X.astype('u1')).save(f'{S.ROOT}images/frame-{id}-truth.png')
for a in arms:
    if a == T: continue
    A, M = rgb(a + '-mean'), lite(a + '-mean'); O = rgb(a + '-one'); e = {n: 100 * (blk(M, n // 2) / np.maximum(blk(L, n // 2), 1e-30) - 1) for n in (8, 32, 128)}
    print(f"  {a:14s} mean {S.show(S.score(A, X))} texture {np.round(S.bands(A, X), 2)} | light {100*(M.mean()/L.mean()-1):+.3f}% block RMS % " + ' / '.join(f'{np.sqrt((x**2).mean()):.2f}' for x in e.values()) + f" worst 1% at 32 px {np.percentile(abs(e[32]), 99):.1f} | one frame {S.show(S.score(O, X))} grid {S.blocks(A, X, 4):.2f} {S.blocks(A, X, 8):.2f}", flush=True)
    Image.fromarray(high(A)[::2, ::2]).save(f'{S.ROOT}images/high-{id}-{a}.png'); Image.fromarray(A.astype('u1')).save(f'{S.ROOT}images/frame-{id}-{a}.png'); d = ndi.uniform_filter(np.abs(A - X).max(-1), 240)[120:-120, 120:-120]; y, x = np.unravel_index(d.argmax(), d.shape); c = lambda q: np.kron(q[y:y + 240, x:x + 240], np.ones((3, 3, 1)))
    Image.fromarray(np.clip(np.concatenate([c(X), c(A), c(128 + 10 * (A - X)), c(one), c(O)], 1), 0, 255).astype('u1')).save(f'{S.ROOT}images/worst-{id}-{a}.png'); print('     worst window', (int(x), int(y)))
