#!/usr/bin/env python3
"""As compare.py, for the discs boiled away by a hot star: the march of proplyd.py with its wall, without stars. ENGINE.f32 [OUT.png]"""
import json, sys
from proplyd import *
q = json.load(open(sys.argv[1] + '.json')); w, h = q['w'], q['h']; a = np.fromfile(sys.argv[1], '<f4').reshape(q['high'], q['wide'], 6); c = Camera((-600, -9000, 2300), (-420, 0, -60), fov=15.5, w=w, h=h); hot = np.array((9000., 1800., 3000.))
O = make(c, hot); hx, hy, _ = c.project(hot); m, cl = march(O, c.pos, c.f, c.r, c.u, c.t, w, h, q['passes'], 3); b = m + nebula(c.f, c.r, c.u, c.t, w, h, 4, 5., (hx / w - .5) * 5, (hy - h / 2) / w * 5) / 12 * cl; e = a[..., :3].astype(float)
B = lambda x: x[:h // 8 * 8, :w // 8 * 8].reshape(h // 8, 8, w // 8, 8, 3).mean((1, 3)); r = B(e) / B(b)
for k in range(3): print(f'channel {k}: all {e[..., k].sum() / b[..., k].sum():.4f}; blocks median {np.median(r[..., k]):.4f}, 1 to 99 % {np.percentile(r[..., k], 1):.3f} to {np.percentile(r[..., k], 99):.3f}; let through, most in a block {np.abs(B(a[..., 3:] - cl)[..., k]).max():.4f}')
if len(sys.argv) > 2: f = lambda x: V.film(V.glare(x), .16, local=.8, sat=1.05, latitude=.95, radius=.04); Image.fromarray((np.concatenate([f(b), f(e)], 1) * 255).clip(0, 255).astype('u1')).resize((4 * w, 2 * h), 3).save(sys.argv[2])
