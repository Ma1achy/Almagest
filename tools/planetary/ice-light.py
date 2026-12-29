#!/usr/bin/env python3
"""Light of the rings' single pieces: the shader's text (body/ice.wgsl) against the old maker's own picture (src/ice/core/src/light.rs), with the pieces that the engine lays.
ice-light.py DIR WHOLE     DIR: as ice-dump.ts left it; WHOLE: the built core/examples/whole.rs. Needs clang++, numpy."""
import json, pathlib, subprocess, sys
import numpy as np
from shader_points import build, root
D = pathlib.Path(sys.argv[1]).resolve(); text = (root / 'src/shaders/photometric/body/ice.wgsl').read_text(); text = text[:text.index('const ICE_RAYS')].replace('return air.store[i];', 'return ice[i];') + '\n@group(0) @binding(18) var<storage, read> ice: array<u32>;\n'
K = dict(A=(.38, .035, .5, 1.04), C=(.55, .012, .3, 1.09)); TINT = np.array([.62, .55, .44]); SHEET = np.array([.25, .21, .16]); LIT = np.array([.22, .19, .15]); DARK = np.array([.05, .042, .03]); N = 256
vec = lambda *v: f'vec{len(v)}f(' + ', '.join(f'{float(x):.9g}' if 'e' in f'{float(x):.9g}' or '.' in f'{float(x):.9g}' else f'{float(x):.9g}.0' for x in v) + ')'
one = lambda x: vec(x, 0)[6:-1].split(',')[0]
for v in json.load(open(D / 'views.json')):
    n, w, h = v['name'], v['W'] // 4, v['W'] // 4 * 5 // 8; dirt, ell, trans, gain = K[v['kind']]; a, b = np.radians(v['turn']), np.radians(v['pitch']); F = np.array([np.cos(b) * np.cos(a), np.cos(b) * np.sin(a), np.sin(b)]); R = np.cross(F, [0, 0, 1.]); R /= np.linalg.norm(R); U = np.cross(R, F); tan = np.tan(np.pi / 6)
    s, t = np.radians(24), np.radians(74 - 150); sun = np.array([np.cos(s) * np.cos(t), np.cos(s) * np.sin(t), np.sin(s)]); creep = ell * np.array([1, 1 - 1.3 * (TINT[0] - TINT[1]), 1 - 1.3 * (TINT[0] - TINT[2])]); whole = v['spot']['depth'] * v['spot']['fill']; crowds = v['spot']['crowds']; pix = 2 * tan / v['W']; night = (.012, .0105, .0075)
    # The maker draws a window of the picture's width with its own pixel: w pixels wide over a quarter of the angle.
    small = tan / 4; np.array([*v['spot']['words'], *v['want'], v['alt'], *F, *R, *U, small, 1, 3, v['want'][8], 0, *crowds]).tofile(D / 'n'); np.array([*sun, 4.9e-4, 1, 1, 1, 0, *TINT, dirt, *creep, trans, v['r'], 60268e3, .46, .41, .31, *LIT, *DARK, gain, 0, *[0] * 8, whole, .6, *night], np.float32).tofile(D / 'n.f32')
    np.tile(np.array([*SHEET, whole], np.float32), w * h).tofile(D / 'n.sheet'); subprocess.run([sys.argv[2], str(D / 'n'), str(D / 'old'), str(w), str(h), str(int(N ** .5))], check=True); o = np.fromfile(D / 'old', '<f4').reshape(h, w, 14); old = o[..., :3] + o[..., 3:6] * o[..., 6:9]; at = v['at']
    probe = f'''
var<private> got: vec4f;
fn probe(a: vec4f, b: vec4f) {{
  icy.first = {at['pieces']}u; icy.tree = {at['tree']}u; icy.shapes = {at['shapes']}u; icy.small = {at['small']}u; icy.ropes = {at['ropes']}u; icy.nodes = {v['nodes']}u; icy.ropes_n = {v['side']}u; icy.ropes_wide = {one(v['wide'])}; icy.lamps = 1u;
  icy.eta = {one(v['spot']['words'][15])}; icy.gain = {gain}; icy.far = {one(v['want'][8])}; icy.drawn = {one(v['spot']['words'][0])}; icy.depth = {one(whole)}; icy.fill = {one(v['spot']['fill'])}; icy.rope = {one(v['spot']['words'][7])};
  icy.stuff = {vec(*TINT, dirt)}; icy.creep = {vec(*creep, trans)}; icy.planet = {vec(v['r'], 60268e3, 0, 0)}; icy.cloud = {vec(.46, .41, .31, 0)}; icy.night = {vec(*night, .6)}; icy.lit = {vec(*LIT, 0)}; icy.dark = {vec(*DARK, 0)};
  icy.lamp[0].way = {vec(*sun, 4.9e-4)}; icy.lamp[0].light = vec4f(1.0); icy.lamp[0].bare = vec4f(1.0);
  {' '.join(f'icy.crowds[{i}] = {vec(*(crowds * 24)[4 * i:4 * i + 4])};' for i in range(6))}
  ice_seed = u32(a.x * 7919.0 + a.y * 104729.0) + 1u;
  var sum = vec4f(0.0);
  for (var i = 0u; i < {N}u; i++) {{
    let q = vec2f((a.x + ice_rand()) / {w / 2}.0 - 1.0, ({h / 2} - a.y - ice_rand()) / {w / 2}.0) * {small};
    let d = normalize({vec(*F)} + q.x * {vec(*R)} + q.y * {vec(*U)});
    let g = ice_ray(vec3f(0.0, 0.0, {one(v['alt'])}), d, {2 * small / w}, {vec(*SHEET)}, exp(-{one(v['spot']['depth'])} / max(abs(d.z), 0.008)));
    sum += vec4f(g.light, g.pass_on) / {N}.0;
  }}
  got = sum;
}}
'''.replace('.0.0', '.0')
    run = build(D / 'run', text + probe, {'ice': str(D / f'{n}.words')}); y, x = np.mgrid[0:h, 0:w]; g, _ = run(np.column_stack([x.ravel(), y.ravel()])); new = g.reshape(h, w, 4); np.savez(D / f'{n}.npz', old=old, new=new[..., :3], open=o[..., 13], through=new[..., 3])
    e = np.abs(new[..., :3] - old).mean() / old.mean(); print(f"{n}: mean light {old.mean((0, 1)).round(4)} old, {new[..., :3].mean((0, 1)).round(4)} shader; {100 * e:.1f} % by pixel; open {o[..., 13].mean():.4f} and {new[..., 3].mean():.4f}, by pixel {np.abs(o[..., 13] - new[..., 3]).mean():.4f}", flush=True)
