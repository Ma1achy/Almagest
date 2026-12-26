#!/usr/bin/env python3
"""The shader's text for a giant's aurora (body/living/giant.wgsl) against bands.py of cloud/planet-giants, place by place, both on the processor.
giant-night.py OUT OLD WEATHER     OLD: folder of planet-giants, WEATHER: folder of planet-atmospheres. Needs clang++, numpy, numba."""
import sys
import numpy as np
from shader_points import build, cut, root
sys.path[:0] = [sys.argv[2], sys.argv[3]]
import bands as B
run = build(sys.argv[1], cut((root / 'src/shaders/photometric/body/living/giant.wgsl').read_text(), 'giant_hash', 'giant_fbm', 'giant_aurora') + '''
var<private> got: vec4f;
fn probe(a: vec4f, b: vec4f) { got = vec4f(giant_aurora(a.xyz, a.w), giant_fbm(b.xyz, 5), 0.0, 0.0); }
''')
g = np.random.default_rng(3); n = 40000; north = np.arange(n) % 2 == 0; c = np.where(north[:, None], B.unit(180, 74), B.unit(20, -83)); P = c + .33 * g.normal(size=(n, 3)); P /= np.linalg.norm(P, axis=1)[:, None]; mu = g.uniform(.05, 1, n); Q = g.uniform(-40, 40, (n, 3))
new, a = run(np.column_stack([P, mu, Q])); old = B.aurora(a[:, :3], a[:, 3]); noise = B._n(np.ascontiguousarray(a[:, 4:7]), 5)
for name, x, y in (('aurora', new[:, 0], old), ('noise', new[:, 1], noise)): d = np.abs(x - y); print(f'{name}: mean difference {d.mean():.6f}, greatest {d.max():.5f}, of a mean of {np.abs(y).mean():.4f} and a greatest of {y.max():.3f}')
