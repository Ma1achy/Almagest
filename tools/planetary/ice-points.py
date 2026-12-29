#!/usr/bin/env python3
"""The shader's text for single pieces of the rings (body/ice.wgsl) against the maker in Rust (src/ice/core): shapes at places, first pieces on rays.
ice-points.py OUT EXAMPLE NUMBERS     EXAMPLE: the built core/examples/points.rs; NUMBERS: json with K (22 numbers of a ring), W (11 of what is wanted), t. Needs clang++, numpy."""
import json, pathlib, subprocess, sys
import numpy as np
from shader_points import build, root
out = pathlib.Path(sys.argv[1]).resolve(); out.mkdir(parents=True, exist_ok=True); n = json.load(open(sys.argv[3])); n = n[int(sys.argv[4])] if isinstance(n, list) else n
np.array([*n['K'], *n['W'], n['t'], 112.]).tofile(out / 'numbers'); subprocess.run([sys.argv[2], str(out / 'numbers'), str(out)], check=True); P, N, S = (np.fromfile(out / f, '<u4') for f in ('pieces', 'nodes', 'shapes')); np.concatenate([P, N, S]).tofile(out / 'ice')
text = (root / 'src/shaders/photometric/body/ice.wgsl').read_text(); text = text[:text.index('// ---- light')].replace('return air.store[i];', 'return ice[i];') + '\n@group(0) @binding(18) var<storage, read> ice: array<u32>;\n'
text = text.replace('var at: array<u32, 48>;', 'var at: array<u32, 48>;') + f'''
var<private> got: vec4f;
fn probe(a: vec4f, b: vec4f) {{
  icy.first = 0u; icy.tree = {len(P)}u; icy.shapes = {len(P) + len(N)}u; icy.nodes = {len(N) // 8}u; icy.eta = {n['K'][15]};
  if (a.w > 0.5) {{ let h = ice_trace(vec3f(0.0, 0.0, {n['W'][2]}), a.xyz, {n['W'][8]}, 0.0, {n['W'][7]}, 9, ICE_NONE, false); got = vec4f(h.t, select(f32(h.b), -1.0, h.b == ICE_NONE), 0.0, 0.0); }}
  else {{ let q = ice_at(icy.shapes + ICE_SHAPE * u32(b.x), a.xyz, i32(b.y)); got = vec4f(q.x, q.y, 0.0, 0.0); }}
}}
'''
run = build(out / 'run', text, {'ice': str(out / 'ice')}); A = np.fromfile(out / 'at', '<f4').reshape(-1, 8); R = np.fromfile(out / 'rays', '<f4').reshape(-1, 8); shape = P.reshape(-1, 12)[A[:, 0].astype(int), 10]; ok = shape != 0xffffffff
g, _ = run(np.column_stack([A[:, 2:5], np.zeros(len(A)), np.where(ok, shape, 0), A[:, 1]])[ok]); d = np.abs(g[:, :2] - A[ok, 5:7]); print(f'{ok.sum()} places in {len(set(shape[ok]))} shapes: distance to the skin off by {d[:, 0].mean():.6f}, at most {d[:, 0].max():.5f}; how fresh it is, {d[:, 1].mean():.6f}, at most {d[:, 1].max():.4f}')
g, _ = run(np.column_stack([R[:, :3], np.ones(len(R))])); hit = R[:, 4] >= 0; same = (g[:, 1] == R[:, 4]); print(f'{len(R)} rays, {hit.sum()} meet ice: the same piece in {same.mean() * 100:.2f} %; there the way is off by {np.abs(g[same & hit, 0] - R[same & hit, 3]).mean():.5f} m, 99 of 100 under {np.percentile(np.abs(g[same & hit, 0] - R[same & hit, 3]), 99):.4f}')
