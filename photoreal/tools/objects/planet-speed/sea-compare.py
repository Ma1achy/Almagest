"""sea-compare.py REF.f32 GPU.lin OUT: linear light of a planet-ocean picture against ours at one exposure; difference times 30."""
import sys, numpy as np
from PIL import Image
b = open(sys.argv[2], 'rb').read(); w, h = np.frombuffer(b[:8], '<u4'); g = np.frombuffer(b[8:], '<f4').reshape(h, w, 4).astype(float); r = np.fromfile(sys.argv[1], '<f4').reshape(h, w, 3).astype(float); m = g[..., 3] > .99
Y = r @ [.2126, .7152, .0722]; e = .18 / max(np.median(Y) / 1.0, .12 * np.percentile(Y, 98)); cv = lambda v: np.clip(v * .9 * (2.51 * v * .9 + .03) / (v * .9 * (2.43 * v * .9 + .59) + .14), 0, 1); f = lambda x: cv(np.maximum(x, 0) * e)**(1 / 2.2); R, G = f(r), f(g[..., :3])
box = lambda a, k: a[:h // k * k, :w // k * k].reshape(h // k, k, w // k, k, -1).mean((1, 3)); s = lambda x: (x @ [.2126, .7152, .0722])[m].std() / (x @ [.2126, .7152, .0722])[m].mean()
print(sys.argv[3].split('/')[-1], 'sea light gpu/ref', np.round(g[..., :3][m].mean(0) / r[m].mean(0), 3), 'contrast %.3f / %.3f' % (s(g[..., :3]), s(r)), '| picture rms', *[f'{k}px {np.sqrt(((box(R, k) - box(G, k))**2).mean()):.4f}' for k in (1, 4, 16)], '| bad', int((~np.isfinite(g)).sum()))
o = lambda a: Image.fromarray((np.clip(a, 0, 1) * 255 + .5).astype('u1')); o(np.concatenate([R, G], 1)).save(sys.argv[3] + '-side.png'); o(.5 + 30 * (G - R)).save(sys.argv[3] + '-x30.png'); o(G).save(sys.argv[3] + '.png')
