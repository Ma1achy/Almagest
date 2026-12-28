#!/usr/bin/env python3
"""The engine's march (march.mjs) beside that of the old program on the same grid, camera and chances of light. Run in photoreal/tools/objects/planet-discs-3 of cloud/planet-discs-3 with the flows
in cache/: PYTHONPATH=. python3 .../compare.py ENGINE.f32 [OUT.png]. Prints, for each band: light of the whole picture over the old one's, spread of blocks of 8 x 8 texels, share let through."""
import json, sys
from look import *
import scenes
q = json.load(open(sys.argv[1] + '.json')); w, h = q['w'], q['h']; a = np.fromfile(sys.argv[1], '<f4').reshape(q['high'], q['wide'], 6)
import light as L_; L_.coarsen = lambda G, *_: coarsen(G, *q['by'])
J = jet(**({'lum': 2e-3, 'unit': 36.} if q['kind'] == 'young' else {})) if q['kind'] in ('main', 'infall', 'young') and os.path.exists('cache/jet-1.npz') else None
s = scenes.make(q['kind'], J, shape=tuple(q['shape']), octaves=q['octaves'], verbose=False); c = Camera.orbit(q['far'], q['above'], q['az'], q['width'], w=w, h=h); um = tuple(q['um'])
if min(um) >= 100: import sand; T = sand.view(s, c, um=um[1], ss=48, beam_au=3., dist=q['far']); nu = C * 1e6 / um[1]; I = T * 1.4745e-47 * nu**3 / (4.799243e-11 * nu) / planck(nu, 5772.); b = np.repeat(I[..., None], 3, 2); clear = np.ones_like(b) * np.nan
else: b = s.image(c, um, passes=q['passes'], packets=q['packets']); clear = s.clear
e = a[..., :3]; B = lambda x: x[:h // 8 * 8, :w // 8 * 8].reshape(h // 8, 8, w // 8, 8, 3).mean((1, 3)); x, y = B(e), B(b); yy, xx = np.mgrid[:h, :w]; out = np.hypot(yy + .5 - h / 2, xx + .5 - w / 2) > 4; lit = y[..., 1] > .01 * np.percentile(y[..., 1], 95)
for k in range(3): r = x[lit][:, k] / y[lit][:, k]; print(f'{q["kind"]} {um[k]} um: all but the 4 texels round the star {e[out][:, k].sum() / b[out][:, k].sum():.4f}; blocks median {np.median(r):.4f}, 16 to 84 % {np.percentile(r, 16):.4f} to {np.percentile(r, 84):.4f}, 1 to 99 % {np.percentile(r, 1):.3f} to {np.percentile(r, 99):.3f}; let through, mean difference {np.nanmean(a[..., 3 + k] - clear[..., k]):.5f}, most in a block {np.nanmax(np.abs(B(a[..., 3:] - clear)[..., k])):.4f}')
if len(sys.argv) > 2:
    m = np.percentile(V.lum(b), 84); f = lambda x: V.film(V.glare(x * np.array([.92, 1, 1.12])), m, local=.55, sat=1.25, latitude=.95, radius=.04); Image.fromarray((np.concatenate([f(b), f(e.astype(float))], 1) * 255).clip(0, 255).astype('u1')).resize((4 * w, 2 * h), 3).save(sys.argv[2])
