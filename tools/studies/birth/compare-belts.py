#!/usr/bin/env python3
"""As compare.py, for debris belts; run in discs-systems: PYTHONPATH=. python3 .../compare-belts.py ENGINE.f32 [OUT.png]. The old rays go through the middles of its pixels: here through 4 x 4 places of each."""
import json, sys
args = sys.argv[1:]; sys.argv = sys.argv[:1]                                # sheets.py reads its own
from sheets import *
from PIL import Image
q = json.load(open(args[0] + '.json')); w, h = q['w'], q['h']; a = np.fromfile(args[0], '<f4').reshape(q['high'], q['wide'], 6)[..., :3].astype(float); k = q['kind']; um = q['um']
def row(**k):
    r = np.zeros(belts.NB); r[[belts.R0, belts.WIDTH, belts.HR, belts.TAU, belts.HALO, belts.LUMP, belts.INNER, belts.SEED]] = 100, 30, .04, 1e-3, .12, .3, 5, 3
    for a, b in k.items(): r[getattr(belts, a)] = b
    return r
z = np.zeros(belts.NB); z[belts.R0], z[belts.TAU], z[belts.KINDB], z[belts.INNER], z[belts.WIDTH] = 1.0, 2.0e-7, 1, .03, 1
B, L, Te, n = {'needle': ([row(R0=105, WIDTH=70, TAU=2.2e-3, HR=.035, HALO=.35), row(R0=62, WIDTH=50, TAU=1.6e-3, HR=.03, INC=math.radians(6), NODE=0.0)], 8.7, 8000, 64), 'off-centre': ([row(R0=135, WIDTH=16, TAU=2e-3, HR=.02, ECC=.12, PERI=2.4, HALO=.10, LUMP=.35)], 16, 8600, 64),
    'clumps': ([row(R0=90, WIDTH=22, TAU=1.5e-3, CLUMP=.7, CLN=2, CLPHI=.8, HR=.03), row(R0=14, WIDTH=6, TAU=2e-3, HALO=0, INNER=2)], 6, 7500, 64), 'zodiacal': ([z], 1.0, 5772, 96)}.get(k, (None,) * 4)
if B is None: s = sy.generate(1.0, .12, float(k[4:]), 79); B, L, Te, n = belts.rows(s, zodi=0.0), s.lum, s.teff, 64
c = Camera(q['eye'], q['look'], (0, 0, 1), q['fov'], w, h, 4); b = belts.image(np.array(B), c, L, Te, um, n)[0] / white(um)
f = lambda x: x[:h // 4 * 4, :w // 4 * 4].reshape(h // 4, 4, w // 4, 4, 3).mean((1, 3)); x, y = f(a), f(b); lit = y[..., 1] > .01 * np.percentile(y[..., 1], 95)
for i in range(3): r = x[lit][:, i] / y[lit][:, i]; print(f'{k} {um[i]} um: all {a[..., i].sum() / b[..., i].sum():.4f}; blocks of 4 x 4, median {np.median(r):.4f}, 1 to 99 % {np.percentile(r, 1):.3f} to {np.percentile(r, 99):.3f}')
if len(args) > 1: m = level(b, 86); g = lambda v: develop(glare(v, share=.004), m, 40); Image.fromarray((np.concatenate([g(b), g(a)], 1) * 255).clip(0, 255).astype('u1')).resize((4 * w, 2 * h), 3).save(args[1])
