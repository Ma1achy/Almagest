#!/usr/bin/env python3
"""The shader's text for Saturn's rings at middle distance (body/ring-form.wgsl) against structure.py of cloud/rings-ice-2, place by place, both on the processor.
ring-form.py OUT OLD     OLD: folder with structure.py and scene_noise.py. Needs clang++, numpy, numba. Prints the mean and the greatest difference by feature and width of a pixel."""
import sys
import numpy as np
from shader_points import build, cut, root
sys.path.insert(0, sys.argv[2])
import structure as ST
body = root / 'src'; run = build(sys.argv[1], cut((body / 'kinds/ring/shaders/ring.wgsl').read_text(), 'sq', 'ring_hash', 'ring_noise') + (body / 'kinds/ring/shaders/ring-form.wgsl').read_text() + '''
var<private> got: vec4f;
fn probe(a: vec4f, b: vec4f) {
  let f = ring_form(RingAt(a.x, 0.0, a.y, 0.0), a.z);
  got = vec4f(f.shift, f.deep, f.high, f.dust);
  if (a.w > 0.5) { got = vec4f(ring_relief(a.x, a.y, a.z, b.xyz, f.high), 0.0, 0.0, 0.0); }
}
''')
def new(r, phi, w, s=None):
    a = np.zeros((len(r), 8)); a[:, 0], a[:, 1], a[:, 2] = r, phi, w
    if s is not None: a[:, 3] = 1; a[:, 4:7] = s
    return run(a)
G = np.random.default_rng(5); N = 4000
for name, r, f, ws in [('Pan', (133584, 900), (1.02, .02), (1, 30)), ('Daphnis', (136505, 90), (.90, .004), (.3, 3)), ('bending wave', (131640, 260), (1.1, 1), (.3, 3)), ('propeller', (134912, 5), (.93, .003), (.05, .3)), ('small propellers', (129500, 2000), (1, 2), (.03, .2)),
                       ('edge of B', (117480, 60), (.752, .3), (.3, 3)), ('straw', (125420, 400), (1, 2), (.15, 1)), ('spokes', (106000, 7000), (0, 3), (10, 100))]:
    r, f = r[0] + r[1] * G.uniform(-1, 1, N), f[0] + f[1] * G.uniform(-1, 1, N)
    for w in ws:
        b, a = new(r, f, np.full(N, w)); o = np.array([ST.form(x[0], x[1], x[2], 0.) for x in a]); o[:, 0] -= a[:, 0]; d = np.abs(b - o); print(f'{name:17s} pixel {w:6.2f} km ', '  '.join(f'{k} {d[:, i].mean():.5f} / {d[:, i].max():.4f} of {np.ptp(o[:, i]):.3f}' for i, k in enumerate(('shift', 'depth', 'height', 'dust')) if np.ptp(o[:, i]) > 0), flush=True)
        if ST.tall(np.median(r)):
            s = np.array([np.cos(1.1), np.sin(1.1), .07]); s /= np.linalg.norm(s); M = 800; b, a = new(r[:M], f[:M], np.full(M, w), np.tile(s, (M, 1))); s = a[0, 4:7]; o = np.array([ST.relief(x[0], x[1], x[2], s, ST.form(x[0], x[1], x[2], 0.)[2], 0.) for x in a]); d = np.abs(b[:, 0] - o); print(f'{"":17s} light on it {d.mean():.5f} / {d.max():.4f} of {np.ptp(o):.3f}; more than .05 off at {np.mean(d > .05) * 100:.2f} %', flush=True)
