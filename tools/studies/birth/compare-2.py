#!/usr/bin/env python3
"""As compare.py, for discs of the second pass (main-2, broken-2); run in planet-discs-2: PYTHONPATH=. python3 .../compare-2.py ENGINE.f32 [OUT.png]"""
import json, sys
from sheets import *
import scenes, light as L_
q = json.load(open(sys.argv[1] + '.json')); w, h = q['w'], q['h']; a = np.fromfile(sys.argv[1], '<f4').reshape(q['high'], q['wide'], 6); um = tuple(q['um']); k = {'glow': [scenes.JET, scenes.WIND]} if q['kind'] == 'main-2' else {}
s = getattr(scenes, q['kind'][:-2])(shape=tuple(q['shape']), octaves=q['octaves'], verbose=False, **k); c = Camera.orbit(q['far'], q['above'], q['az'], q['width'], w=w, h=h); b = s.image(c, um, passes=q['passes'], packets=q['packets'], stars=False); e = a[..., :3].astype(float)
B = lambda x: x[:h // 8 * 8, :w // 8 * 8].reshape(h // 8, 8, w // 8, 8, 3).mean((1, 3)); x, y = B(e), B(b); yy, xx = np.mgrid[:h, :w]; out = np.hypot(yy + .5 - h / 2, xx + .5 - w / 2) > 4; lit = y[..., 1] > .01 * np.percentile(y[..., 1], 95)
for k in range(3): r = x[lit][:, k] / y[lit][:, k]; print(f'{q["kind"]} {um[k]} um: all but the 4 texels round the star {e[out][:, k].sum() / b[out][:, k].sum():.4f}; blocks median {np.median(r):.4f}, 16 to 84 % {np.percentile(r, 16):.4f} to {np.percentile(r, 84):.4f}, 1 to 99 % {np.percentile(r, 1):.3f} to {np.percentile(r, 99):.3f}')
if len(sys.argv) > 2: m = np.percentile(V.lum(b), 84); f = lambda x: V.film(V.glare(x), m, local=.55, latitude=.95, radius=.04); Image.fromarray((np.concatenate([f(b), f(e)], 1) * 255).clip(0, 255).astype('u1')).resize((4 * w, 2 * h), 3).save(sys.argv[2])
