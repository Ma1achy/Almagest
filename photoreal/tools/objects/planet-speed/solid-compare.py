"""solid-compare.py REF.f32 GPU.lin OUT [--flip]: linear light of a planet-surfaces picture against ours, at one exposure; difference times 30."""
import sys, numpy as np
from PIL import Image
b = open(sys.argv[2], 'rb').read(); w, h = np.frombuffer(b[:8], '<u4'); g = np.frombuffer(b[8:], '<f4').reshape(h, w, 4).astype(float); r = np.fromfile(sys.argv[1], '<f4').reshape(-1, 3).astype(float); k = int(round((r.shape[0] / (w * h))**.5)); r = r.reshape(h * k, w * k, 3).reshape(h, k, w, k, 3).mean((1, 3))
e = .6 / np.percentile((r @ [.2126, .7152, .0722])[g[..., 3] > .5], 90); f = lambda x: np.clip(1 - np.exp(-np.maximum(x, 0) * e * 1.5), 0, 1)**(1 / 2.2); R, G = f(r), f(g[..., :3]); m = g[..., 3] > .99
box = lambda a, k: a[:h // k * k, :w // k * k].reshape(h // k, k, w // k, k, -1).mean((1, 3)); q = lambda x: x[m].mean(0)
print(sys.argv[3].split('/')[-1], 'mean light gpu/ref', np.round(q(g[..., :3]) / q(r), 3), '| picture rms', *[f'{k}px {np.sqrt(((box(R, k) - box(G, k))**2).mean()):.4f}' for k in (1, 4, 16)])
o = lambda a: Image.fromarray((np.clip(a, 0, 1) * 255 + .5).astype('u1')); o(np.concatenate([R, G], 1)).save(sys.argv[3] + '-side.png'); o(.5 + 30 * (G - R)).save(sys.argv[3] + '-x30.png'); o(G).save(sys.argv[3] + '.png')
