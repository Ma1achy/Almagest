import { expect, it } from 'vitest';
import { WgslExec, WgslParser, WgslReflect } from 'wgsl_reflect/wgsl_reflect.module.js';
import { markedShader, resolveShaderImports } from '../../src/engine/shader-imports';
import { VT_MARCH_WGSL } from '../../src/engine/volume/fill';
import { marchWith } from '../../src/engine/volume/march-wgsl';
import { closureMarch } from '../../src/engine/volume/closure-wgsl';
import { plainWgsl, withWgslPart } from '../../src/engine/gpu/wgsl-modules';
import { heatCode } from '../../src/engine/volume/heat-shaders';
import { EVENT_WORDS, HEADER_WORDS, RAY_WORDS, rayAt, type MarchRows } from '../../src/engine/volume/ray-record';
import {
  HiiRows, PnRows, ShellRows, VT_EYE_ROWS, VT_FRAME_ROWS, VT_GAS_BLOCK_ROWS, VT_HII_ROWS,
  VT_NO_SLOT, VT_PN_ROWS, VT_PRIM_FLOATS, VT_SHELL_ROWS, VT_SYSTEM_ROWS, VtFrameRows,
  VtNodeWord, VtPrimKind, VtSysRow, packSlotWord,
} from '../../src/engine/volume/layout';
import { floatBits, packPrim } from '../../src/engine/volume/tree';
import { VtTwin, type V3 } from '../../src/engine/volume/sample-twin';
import { f32ToF16Bits } from '../../src/makers/galaxy/types';
import { buildFixture, f16, GAS_TEXEL_WGSL } from './vt-fixture';
import page from '../../src/engine/volume/shaders/dust-closure-march.wgsl?raw';

const pack2x16 = (a: number, b: number) => ((f32ToF16Bits(a) & 0xffff) | ((f32ToF16Bits(b) & 0xffff) << 16)) >>> 0;
const VT_BOUNDED = 1 << 26;

function halton(index: number, base: number): number {
  let r = 0, f = 1 / base;
  for (let i = index; i > 0; i = Math.floor(i / base), f /= base) r += f * (i % base);
  return r;
}

function prepareForExec(src: string, dims: readonly (readonly [number, number, number])[], withHeat: boolean, heatWords: number): string {
  let code = src
    .replace('heat: array<u32>,', `heat: array<u32, ${heatWords}>,`)
    .replace('arrayLength(&vt_stats.heat)', `${heatWords}u`)
    .replace('const VT_NONE: u32 = 0xFFFFFFFFu;', 'const VT_NONE: u32 = 0x7FFFFFFFu;')
    .replace('u32(n.cell.w) >> 8u;', '(u32(n.cell.w) >> 8u) & 0xFFFFFFu;')
    .replace('const VT_GLOW_HII: u32 = 0x80000000u;', 'const VT_GLOW_HII: u32 = 0x10000000u;')
    .replace('const VT_GLOW_SUM: u32 = 0xC0000000u;', 'const VT_GLOW_SUM: u32 = 0x20000000u;')
    .replace('const VT_GLOW_YOUNG: u32 = 0xFFFFFFFDu;', 'const VT_GLOW_YOUNG: u32 = 0x7FFFFFFDu;');
  code = code.replace(/override DV_SEGMENTED: bool = false;/, 'const DV_SEGMENTED: bool = true;');
  code = code.replace(/atomic<u32>/g, 'u32')
    .replace(/atomicAdd\(&vt_stats\.(\w+), ([^;]+)\);/g, 'vt_stats.$1 += $2;')
    .replace(/atomicMax\(&vt_stats\.(\w+), ([^;]+)\);/g, 'vt_stats.$1 = max(vt_stats.$1, $2);');
  code = code.replace(/^@group\(\d+\) @binding\(\d+\) var (?:t_\w+|s_\w+|out_\w+|last_frame|cl_out_\w+): [^;]+;$/gm, '');
  code = code.replace(/fn dust_tile\(uvw: vec3f, lod: f32\) -> vec4f \{[\s\S]*?\n\}/, 'fn dust_tile(uvw: vec3f, lod: f32) -> vec4f { return vec4f(0.0); }');
  const dimsFn = `fn vt_atlas_dims(i: u32) -> vec3u {\n  switch i {\n${dims.map((d, i) => `    case ${i}u: { return vec3u(${d.join('u, ')}u); }`).join('\n')}\n    default: { return vec3u(1u); }\n  }\n}`;
  code = code.replace(/fn vt_atlas_dims\(i: u32\) -> vec3u \{[\s\S]*?\n\}/, dimsFn);
  code = code.replace(/fn vt_atlas\(i: u32, uvw: vec3f\) -> vec4f \{[\s\S]*?\n\}\n/, `
@group(3) @binding(0) var<storage, read> a_c1: array<vec4f>;
fn vt_atlas(i: u32, uvw: vec3f) -> vec4f {
  let d = vec3i(vt_atlas_dims(1u));
  let c = uvw * vec3f(d) - 0.5;
  let i0 = vec3i(floor(c));
  let f = c - floor(c);
  var r = vec4f(0.0);
  for (var k = 0u; k < 8u; k++) {
    let o = vec3i(i32(k & 1u), i32((k >> 1u) & 1u), i32((k >> 2u) & 1u));
    let w = select(1.0 - f.x, f.x, o.x == 1) * select(1.0 - f.y, f.y, o.y == 1) * select(1.0 - f.z, f.z, o.z == 1);
    let q = clamp(i0 + o, vec3i(0), d - 1);
    r += w * a_c1[u32(q.x + d.x * (q.y + d.y * q.z))];
  }
  return r;
}
`);
  code = code.replace(/fn vt_gas_sample\(layer: u32, u: f32, v: f32, lod: f32\) -> vec4f \{[^\n]*\}\nfn vt_gas_levels\(\) -> u32 \{[^\n]*\}/, GAS_TEXEL_WGSL);
  code = code.replace(/fn vt_stir\(u: vec3f, layer: f32\) -> vec4f \{[\s\S]*?\n\}/,
    'fn vt_stir(u: vec3f, layer: f32) -> vec4f { let a = 6.2831853 * fract(u); return vec4f(0.12 * sin(a.x + layer), 0.12 * cos(a.y), 0.12 * sin(a.z), 0.15 * cos(a.x + a.y)); }');
  code = code.replace(/fn pn_light\(m: vec4f, z0: f32, p: vec3f\) -> vec3f \{[\s\S]*?\n\}/,
    'fn pn_light(m: vec4f, z0: f32, p: vec3f) -> vec3f { let r2 = dot(p, p); return select(vec3f(0.0), vec3f(1.1, 0.85, 0.55) * (1.0 - r2) * PN_UNIT, r2 < 1.0); }');
  code = code.replace(/fn rm_shape\(o: vec2f, n: f32, uv: vec2f, l: u32\) -> f32 \{[\s\S]*?\n\}/,
    'fn rm_shape(o: vec2f, n: f32, uv: vec2f, l: u32) -> f32 { return 0.05 * sin(6.2831853 * uv.x) * cos(6.2831853 * uv.y); }');
  code = code.replace(/fn rm_sheet\(o: vec2f, n: f32, uv: vec2f, l: u32\) -> vec4f \{[\s\S]*?\n\}/,
    'fn rm_sheet(o: vec2f, n: f32, uv: vec2f, l: u32) -> vec4f { return vec4f(1.0 + 0.15 * sin(6.2831853 * uv.x), 0.8, 0.6, 0.4); }');
  code = code.replace(/fn hii_level\(cell: vec4f, uv: vec2f, l: u32\) -> HiiTexel \{[\s\S]*?\n\}/,
    'fn hii_level(cell: vec4f, uv: vec2f, l: u32) -> HiiTexel { return HiiTexel(vec4f(0.95 + 0.05 * sin(6.2831853 * uv.x), 0.25, 0.12, 1.05), vec4f(0.85, 0.8, 0.1, 0.0)); }');
  code = code.replace(/fn hii_smooth\(cell: vec4f, uv: vec2f, l: u32\) -> HiiSmooth \{[\s\S]*?\n\}/,
    'fn hii_smooth(cell: vec4f, uv: vec2f, l: u32) -> HiiSmooth { return HiiSmooth(hii_level(cell, uv, l), 1.1); }');
  code = code.replace(/fn crf_map\([^)]*\) -> vec4f \{[\s\S]*?\n\}/,
    'fn crf_map(o: vec2f, n0: u32, l: u32, uv: vec2f) -> vec4f { return vec4f(0.0); }');
  code = code.replace(/fn hs_read\([^)]*\) -> SumKnot \{[\s\S]*?\n\}/,
    'fn hs_read(p: vec3f) -> SumKnot { return SumKnot(vec4f(0.0), vec4f(0.0), vec4f(0.0), vec4f(0.0), vec4f(0.0), false); }');
  code = code.replace(/fn l_table\(uvw: vec3f\) -> Light \{[^\n]*\}/,
    'fn l_table(uvw: vec3f) -> Light { m_deep = 0.08; return vec3f(0.32, 0.26, 0.20) * (1.0 + 0.25 * uvw.z); }');
  code = code.replace(/fn l_froxel\(uvw: vec3f\) -> Light \{[^\n]*\}/,
    'fn l_froxel(uvw: vec3f) -> Light { dv_ion = 1.0; return vec3f(0.04, 0.03, 0.02); }');
  code = code.replace(/fn dv_froxel_aim\(xp: vec2f\) \{[\s\S]*?\n\}/,
    'fn dv_froxel_aim(xp: vec2f) { dv_fr_uv = vec2f(0.5); }');

  // Remove stellar-field.wgsl's 256-row Fourier arm table and functions (march-starlight.test.ts pattern).
  code = code.replace(/arms:\s*array<ArmRow,\s*256>,\s*\n/, '');
  code = code.replace(/fn own_layer\([\s\S]*?fn stellar_emissivity\([\s\S]*?\n\}\n/, '');
  code = code.replace(/fn star_local\(p: vec3f, fp: f32, world: vec3f\) -> Light \{[\s\S]*?\n\}/, '');
  code = code.replace(/fn star_emis\(p: vec3f, fp: f32\) -> Light \{[\s\S]*?\n\}/,
    `fn star_emis(p: vec3f, fp: f32) -> Light {
      let q = view_position(0u, p);
      if (length(q * star_bound(0u)) > clips[0].cfg.w) { return vec3f(0.0); }
      let r = length(q.xy);
      let ez = exp(-2.0 * abs(q.z) / 0.065);
      let disc = (2.0 * ez / (0.065 * (1.0 + ez) * (1.0 + ez))) * exp(-r / 1.8) * 0.04;
      let halo = 0.018 / pow(1.0 + dot(q, q) / 1.4, 1.5);
      return vec3f(1.0, 0.82, 0.64) * (disc + halo);
    }`);

  // wgsl_reflect keeps no bool in a struct (march-starlight.test.ts:18): map the 6 struct bool fields to u32 for WgslExec.
  code = code
    .replace('struct VtWalk { spans: u32, idle: u32, done: bool }', 'struct VtWalk { spans: u32, idle: u32, done: u32 }')
    .replace('if (way.done) { break; }', 'if (way.done != 0u) { break; }')
    .replaceAll('(*w).done = true;', '(*w).done = 1u;')
    .replace('struct VtSubBound { tau_disc: f32, tau_halo: f32, tau_halo_var: f32, halo_len: f32, xy_len: f32, neb_max: f32, d_max: f32, smooth_disc: bool }',
      'struct VtSubBound { tau_disc: f32, tau_halo: f32, tau_halo_var: f32, halo_len: f32, xy_len: f32, neb_max: f32, d_max: f32, smooth_disc: u32 }')
    .replace('VtSubBound(1e30, 1e30, 1e30, 1e30, 1e30, 1e30, 1e30, false)', 'VtSubBound(1e30, 1e30, 1e30, 1e30, 1e30, 1e30, 1e30, 0u)')
    .replace('d_scale, smooth_disc)', 'd_scale, select(0u, 1u, smooth_disc))')
    .replace('!b.smooth_disc', 'b.smooth_disc == 0u')
    .replace('struct HiiActive { row: u32, own: f32, lit: f32, pc: f32, t0: f32, t1: f32, scale: f32, oc: vec3f, dl: vec3f, show: f32, held: bool, knot: HiiKnot }',
      'struct HiiActive { row: u32, own: f32, lit: f32, pc: f32, t0: f32, t1: f32, scale: f32, oc: vec3f, dl: vec3f, show: f32, held: u32, knot: HiiKnot }')
    .replace(', false, HiiKnot(', ', 0u, HiiKnot(')
    .replaceAll('(*h).held = false;', '(*h).held = 0u;')
    .replaceAll('(*h).held = true;', '(*h).held = 1u;')
    .replaceAll('if (!(*h).held)', 'if ((*h).held == 0u)')
    .replaceAll('(*h).held &&', '((*h).held != 0u) &&')
    .replace(', (*h).held);', ', (*h).held != 0u);')
    .replace('struct CrfActive { at: u32, ids: u32, held: bool, knot: CrfKnot, glows: u32, next: u32 }',
      'struct CrfActive { at: u32, ids: u32, held: u32, knot: CrfKnot, glows: u32, next: u32 }')
    .replace('CrfActive(0u, 0u, false,', 'CrfActive(0u, 0u, 0u,')
    .replace('(*c).held = true;', '(*c).held = 1u;')
    .replace('if (!(*c).held)', 'if ((*c).held == 0u)')
    .replace('struct SumKnot { a: vec4f, b: vec4f, c: vec4f, d: vec4f, e: vec4f, ok: bool }',
      'struct SumKnot { a: vec4f, b: vec4f, c: vec4f, d: vec4f, e: vec4f, ok: u32 }')
    .replaceAll(', false); }', ', 0u); }')
    .replace('SumKnot(vec4f(0.0), vec4f(0.0), vec4f(0.0), vec4f(0.0), vec4f(0.0), false)',
      'SumKnot(vec4f(0.0), vec4f(0.0), vec4f(0.0), vec4f(0.0), vec4f(0.0), 0u)')
    .replace('if (!A.ok)', 'if (A.ok == 0u)')
    .replace('if (!B.ok)', 'if (B.ok == 0u)')
    .replace('if (!hs_knot.ok)', 'if (hs_knot.ok == 0u)')
    .replace('stars_on: bool,', 'stars_on: u32,')
    .replace(', true, dv_termination_rate(', ', 1u, dv_termination_rate(')
    .replace('struct GamerBand {\n  fine: vec2f,\n  coarse: vec2f,\n  has_fine: bool,\n  has_coarse: bool,\n  came: f32, // of the band\'s first octave\n}',
      'struct GamerBand { fine: vec2f, coarse: vec2f, has_fine: u32, has_coarse: u32, came: f32 }')
    .replace('resolved.x, resolved.y, first)', 'u32(resolved.x), u32(resolved.y), first)')
    .replace('if (!r.has_fine)', 'if (r.has_fine == 0u)')
    .replace(', r.has_coarse)', ', r.has_coarse != 0u)');

  // Guard wgsl_reflect scalar value-aliasing on loop variables (same pattern as cursor.wgsl:40 `+ 0.0`).
  code = code
    .replace('var ta = span.t0;', 'var ta = span.t0 + 0.0;')
    .replace('ta = tb;', 'ta = tb + 0.0;')
    .replace('var n = n0;\n  for (var i = 0; i < 24 && n != VT_NONE; i++) {', 'var n = n0 + 0u;\n  for (var i = 0; i < 24; i++) { if (n == VT_NONE) { break; }')
    .replace('var cur = n0;\n  var h_lo = 1e30;\n  var h_hi = 0.0;\n  var extra = false;\n  for (var i = 0; i < 8 && cur != VT_NONE; i++) {',
      'var cur = n0 + 0u;\n  var h_lo = 1e30;\n  var h_hi = 0.0;\n  var extra = false;\n  for (var i = 0; i < 8; i++) { if (cur == VT_NONE) { break; }')
    .replace('for (var i = 0u; i < DV_MAX_GAP && t < end; i++) {', 'for (var i = 0u; i < DV_MAX_GAP; i++) { if (!(t < end)) { break; }')
    .replaceAll('for (var i = 0u; i < DV_MAX_GAP && t < end; i++) {', 'for (var i = 0u; i < DV_MAX_GAP; i++) { if (!(t < end)) { break; }')
    .replace('for (var k = 1u; k < RM_KNOTS && t < tb; k++) {', 'for (var k = 1u; k < RM_KNOTS; k++) { if (!(t < tb)) { break; }')
    .replace('for (var i = 0u; i < RM_CLOSE && P.f * Q.f < 0.0 && (tq - tp) * scale > close; i++) {',
      'for (var i = 0u; i < RM_CLOSE; i++) { if (!(P.f * Q.f < 0.0) || !((tq - tp) * scale > close)) { break; }')
    .replace('determinant(m)', 'dot(m[0], cross(m[1], m[2]))')
    .replace('var t = span.t0;', 'var t = span.t0 + 0.0;')
    .replace('var star_end = t;', 'var star_end = t + 0.0;')
    .replace('var t_step = t;', 'var t_step = t + 0.0;')
    .replace('var t = begin;', 'var t = begin + 0.0;')
    .replace('var t = ta;', 'var t = ta + 0.0;')
    .replace('t = u;', 't = u + 0.0;');

  // Feed exact VtSpan lists from VtTwin (as vt-sample-twin.test.ts does) so octree traversal agrees with VtTwin.
  const heatSpanHook = withHeat
    ? 'if (span.n > 0u) { heat_open(span.t0, span.t1); for (var j = 0u; j < span.n; j++) { heat_cell(span.sys[j], span.node[j]); } }'
    : '';
  code = code.replace(/fn vt_begin\(ray: VtRay\) -> VtCursor \{[\s\S]*?\n\}/, `
@group(3) @binding(3) var<storage, read> test_ray_ranges: array<vec2u>;
@group(3) @binding(4) var<storage, read> test_spans: array<vec4f>;
var<private> test_ray_idx: u32 = 0u;
var<private> test_span_i: u32 = 0u;
var<private> test_span_end: u32 = 0u;
fn vt_begin(ray: VtRay) -> VtCursor {
  var c: VtCursor;
  c.ray = ray;
  let rg = test_ray_ranges[test_ray_idx];
  test_ray_idx += 1u;
  test_span_i = rg.x;
  test_span_end = rg.x + rg.y;
  return c;
}`);
  code = code.replace(/fn vt_walk\(c: ptr<function, VtCursor>, w: ptr<function, VtWalk>\) -> VtSpan \{[\s\S]*?\n\}/, `
fn vt_walk(c: ptr<function, VtCursor>, w: ptr<function, VtWalk>) -> VtSpan {
  var span: VtSpan;
  if (test_span_i >= test_span_end) {
    (*w).done = true;
    return span;
  }
  let a = test_spans[2u * test_span_i];
  let b = test_spans[2u * test_span_i + 1u];
  test_span_i += 1u;
  span.t0 = a.x;
  span.t1 = a.y;
  span.n = 1u;
  span.sys[0] = 0u;
  span.node[0] = u32(a.z);
  span.kappa_max = a.w;
  span.kappa_min = b.x;
  span.level = b.y;
  span.prims = vt_prim_range(span.node[0]);
  ${heatSpanHook}
  return span;
}`);

  for (const fn of ['main', 'region_froxel', 'ks_classify', 'ks_tail', 'ks_light', 'ks_dense1', 'ks_denseN', 'ks_prim', 'cl_build', 'cl_fill', 'cl_near']) {
    code = code.replace(new RegExp(`@compute[^\\n]*\\nfn ${fn}\\([\\s\\S]*?\\n\\}\\n?`), '');
  }
  code = code.replace(/alias Light = vec3<f32>;|alias Light = vec3f;/g, '').replace(/\bLight\b/g, 'vec3f');
  return `${code}
@group(3) @binding(1) var<storage, read_write> test_out: array<vec4f>;
@group(3) @binding(2) var<storage, read> test_gids: array<vec2u>;
@compute @workgroup_size(1)
fn test_run(@builtin(global_invocation_id) id: vec3u) {
  test_ray_idx = id.x * cl.grid.w;
  let gid = test_gids[id.x];
  cl_mean(gid, 0u, cl.grid.w, vec3f(0.0), 0u);
  let base = id.x * 9u;
  var total = vec3f(0.0);
  var tr = vec3f(1.0);
  for (var k = 0u; k < 4u; k++) {
    test_out[base + k] = vec4f(cl_E[k], cl_od[k]);
    test_out[base + 4u + k] = vec4f(cl_dist[k], 0.0, 0.0, 0.0);
    total += tr * cl_E[k];
    tr *= exp(-obs.k_ext_flags.xyz * cl_od[k]);
  }
  test_out[base + 8u] = vec4f(total, cl_od[0] + cl_od[1] + cl_od[2] + cl_od[3]);
}
`;
}

it('narrows just the closure march before any of its three per-region calls', () => {
  const march = markedShader(marchWith(VT_MARCH_WGSL), 'engine/volume/shaders/dust-volume-march.wgsl');
  const code = closureMarch(march, resolveShaderImports(page, 'engine/volume/shaders/dust-closure-march.wgsl'));
  expect(new WgslParser().parse(code).length).toBeGreaterThan(0);
  expect(code).toContain('fn cl_build(');
  expect(code).not.toContain('vt_hii_range(s.node[');
  expect(code).toContain('let pr = cl_front[k];');
  expect(code).toContain('let pr = cl_gather;');
  const prims = code.slice(code.indexOf('fn vt_prims_march('));
  expect(prims).toMatch(/cl_gather = vec2u\(0u\)[\s\S]*cl_front\[k\] = vec2u\(0u\)[\s\S]*if \(pr.y == 0u\)/);
  expect(prims).toMatch(/if \(!cl_meets\([\s\S]*continue;[\s\S]*vt_hii_glow\(/);
});

it('matches the ordinary march to 1e-4 relative through regions, shells, nebulae and empty spans, with and without the short way', () => {
  const fx = buildFixture({ rotation: [1, 0, 0, 0, 1, 0, 0, 0, 1], scale: 1, translation: [0, 0, 0] }, 0);
  const { tree } = fx;
  const pc = 1000;
  const gasBlock = VT_FRAME_ROWS + VT_SYSTEM_ROWS + VT_EYE_ROWS;
  const hiiFirst = gasBlock + VT_GAS_BLOCK_ROWS;
  const nHii = 12, nShell = 12, nPn = 12;
  const shellFirst = hiiFirst + nHii * VT_HII_ROWS;
  const pnFirst = shellFirst + nShell * VT_SHELL_ROWS;
  const totalRows = pnFirst + nPn * VT_PN_ROWS + 16;
  const tables = new Float32Array(4 * totalRows);
  tables.set(fx.tables);

  VtFrameRows.writeSome({
    gamer: { all: 1, one: 1, two: 1, three: 1 },
    steps: { least: 0, hydrogen: 0 },
    extLeast: { r: 0.75, g: 0.75, b: 0.75 },
    extMost: { r: 1.3, g: 1.3, b: 1.3 },
    regions: { first: hiiFirst, seats: nHii, list: 0, shares: 0 },
    shells: { least: 3 },
  }, tables, 0);
  const S = VT_FRAME_ROWS;
  tables.set([0.8, 0.5, 0.3, 0.25, 1.0, 0.7, 0.4, 0.3, 0.6, 0.9, 0.5, 0.2, 0.4, 0.5, 0.8, 0], 4 * (S + VtSysRow.colour));
  tables.set([3.0, 0.0, 0.35, 0.75], 4 * (S + VtSysRow.halo));

  const writeHii = (idx: number, c: [number, number, number], mapped: boolean, giantPeak: number, giantR: number, giantOff: [number, number, number] = [18, 0, 0]) => {
    const row = hiiFirst + idx * VT_HII_ROWS;
    HiiRows.writeSome({
      front: { radius: 22, used: 1.5, absorbed: 0.6, widest: 35 },
      map: { x: 0, y: 0, size: mapped ? 64 : 0, core: 0.4 },
      cloud: { x: 2, y: -1, z: 0, sigma: 5 },
      light: { peak: 0.12, tau: 0.002, line: 0.8, stars: 1.2 },
      giant: { x: giantOff[0], y: giantOff[1], z: giantOff[2], sigma: 14 },
      giantGas: { peak: giantPeak, radius: giantR, through: 0.35, within: 45 },
      craft: { block: 0, walls: 0.3, light: 1.0, stars: 1.0 },
      lines: { high: 1.0, low: 1.0, edge: 0.35, mean: 0.5 },
      place: { x: c[0], y: c[1], z: c[2], reach: 60 },
      own: { pc, system: 0, halo: 0.05, wall: 0.2 },
      sum: { held: 0, coming: 0, push: 0, drift: 0 },
      rim: { sulphur: 1.0, nitrogen: 1.0 },
    }, tables, row);
  };
  writeHii(0, [0.2, -0.45, 0.02], true, 0.06, 26, [12, 3, 0]);
  writeHii(1, [0.35, -0.43, 0.02], false, 0.0, 32, [6, -4, 0]);
  writeHii(2, [0.4, -0.15, 0.02], true, 0.08, 28, [-95, 0, 0]);
  for (let i = 3; i < nHii; i++) writeHii(i, [2.3 - 0.15 * i, 2.2 + 0.04 * (i % 3), 0.45], i % 2 === 0, 0.05, 24);

  const writeShell = (idx: number, radiusPc: number, mapN: number) => {
    const row = shellFirst + idx * VT_SHELL_ROWS;
    ShellRows.writeSome({
      radii: { mean: radiusPc, least: 0.55 * radiusPc, most: 1.35 * radiusPc, behind: 0.04 },
      maps: { shapeX: 0, shapeY: 0, lightX: 128, lightY: 0 },
      size: { light: mapN, slope: 0.22, shape: mapN, strands: 0 },
      light: { hydrogen: 1.4, o3: 0.9, n2: 0.7, s2: 0.5 },
      field: { x: 0, y: 0, z: 1, along: 1.3 },
      phase: { x: 0.1, y: 0.2, z: 0.3, smooth: 0.15 },
    }, tables, row);
    return row;
  };
  const shRow0 = writeShell(0, 32, 64);
  const shRow1 = writeShell(1, 28, 0);
  const shOffRows = Array.from({ length: nShell - 2 }, (_, i) => writeShell(i + 2, 20, i % 2 ? 64 : 0));

  const writePn = (idx: number, rPc: number, mapN: number) => {
    const row = pnFirst + idx * VT_PN_ROWS;
    PnRows.writeSome({
      light: { high: 0.9, hydrogen: 1.2, low: 0.6, star: 0.3 },
      map: { x: 0, y: 0, n: mapN, m: mapN ? 20 : 0 },
      size: { grid: 1.25 * rPc, rms: 0.55 * rPc, outer: rPc, globules: 0 },
    }, tables, row);
    return row;
  };
  const pnRow0 = writePn(0, 18, 64);
  const pnRow1 = writePn(1, 22, 0);
  const pnOffRows = Array.from({ length: nPn - 2 }, (_, i) => writePn(i + 2, 14, i % 2 ? 64 : 0));

  const primList: Parameters<typeof packPrim>[2][] = [];
  const addHiiPrim = (idx: number, c: [number, number, number]) => primList.push({
    kind: VtPrimKind.HII, centre: c,
    rows: [[0.8, 1.0, 0.7], [0.25, 0.5, 0], [0, 0, 0]],
    params: [idx, pc, 0.12, 0], params2: [0.0005, 0.0003, 0.12, 0.9],
  });
  addHiiPrim(0, [0.2, -0.45, 0.02]);
  addHiiPrim(1, [0.35, -0.43, 0.02]);
  addHiiPrim(2, [0.4, -0.15, 0.02]);
  for (let i = 3; i < nHii; i++) addHiiPrim(i, [2.3 - 0.15 * i, 2.2 + 0.04 * (i % 3), 0.45]);
  const hiiEnd = primList.length;

  const shAttach = (rPc: number) => (5 / Math.sqrt(3)) * (rPc / pc);
  primList.push({ kind: VtPrimKind.SHELL, centre: [0.1, 0.15, 0.02], rows: [[0, 0, 0], [0, 0, 0], [0, 0, 0]], params: [shRow0, pc, shAttach(32), 0] });
  primList.push({ kind: VtPrimKind.SHELL, centre: [-0.01, 0.15, 0.032], rows: [[0, 0, 0], [0, 0, 0], [0, 0, 0]], params: [shRow1, pc, shAttach(28), 0] });
  shOffRows.forEach((row, i) => primList.push({
    kind: VtPrimKind.SHELL, centre: [-2.0 + 0.25 * i, -2.3, -0.45],
    rows: [[0, 0, 0], [0, 0, 0], [0, 0, 0]], params: [row, pc, shAttach(20), 0],
  }));

  const pnAttach = (rPc: number) => 2.5 * (rPc / pc);
  primList.push({ kind: VtPrimKind.PN, centre: [0.15, 0.45, 0.02], rows: [[0, 0, 0], [0, 0, 0], [0, 0, 0]], params: [pnRow0, pc, pnAttach(18), 0] });
  primList.push({ kind: VtPrimKind.PN, centre: [-0.015, 0.45, 0.026], rows: [[0, 0, 0], [0, 0, 0], [0, 0, 0]], params: [pnRow1, pc, 1.3 * (22 / pc), 0] });
  pnOffRows.forEach((row, i) => primList.push({
    kind: VtPrimKind.PN, centre: [1.9 - 0.2 * i, -2.4, 0.5],
    rows: [[0, 0, 0], [0, 0, 0], [0, 0, 0]], params: [row, pc, pnAttach(14), 0],
  }));
  primList.push({ kind: VtPrimKind.CLOUD, centre: [0.32, 0.45, 0.02], rows: [[24, 0, 0], [0, 28, 0], [0, 0, 36]], params: [1.8, 0.08, 0, 0] });
  primList.push({ kind: VtPrimKind.CLUSTER, centre: [-0.22, 0.45, 0.02], rows: [[80, 0, 0], [0, 18, 0], [0, 0, 22]], params: [2.5, 0, 0, 0], params2: [0, 0, 0, 0] });
  primList.push({ kind: VtPrimKind.SUM, centre: [0.5, 0.45, 0.02], rows: [[0.9, 1.0, 0.8], [0.25, 0.5, 0], [0, 0, 0]], params: [0.0012, 0.0008, 0.2, 1.1] });
  for (let i = 0; i < 6; i++) {
    primList.push({ kind: VtPrimKind.CLOUD, centre: [-1.8 + 0.4 * i, 2.5, -0.5], rows: [[25, 0, 0], [0, 25, 0], [0, 0, 40]], params: [2.0, 0.08, 0, 0] });
    primList.push({ kind: VtPrimKind.CLUSTER, centre: [-1.5 + 0.4 * i, -2.5, 0.5], rows: [[35, 0, 0], [0, 35, 0], [0, 0, 35]], params: [1.5, 0, 0, 0] });
    primList.push({ kind: VtPrimKind.SUM, centre: [1.5 - 0.3 * i, 2.6, 0.5], rows: [[0.9, 1.0, 0.8], [0.2, 0.5, 0], [0, 0, 0]], params: [0.0008, 0.0006, 0.15, 0.8] });
  }

  const prims = new Float32Array(primList.length * VT_PRIM_FLOATS);
  primList.forEach((p, i) => packPrim(prims, i, p));
  const primsU32 = new Uint32Array(prims.buffer);
  primsU32[3] = (primsU32[3]! & 0xff) | (hiiEnd << 20);

  // Small 2x2x1 brick atlas (4 slots) so WgslExec storage deserialization takes <5 ms.
  const c1Dims: V3 = [36, 36, 18];
  const c1Data = new Float32Array(4 * c1Dims[0] * c1Dims[1] * c1Dims[2]);
  for (let z = 0; z < c1Dims[2]; z++) for (let y = 0; y < c1Dims[1]; y++) for (let x = 0; x < c1Dims[0]; x++) {
    const b = 4 * (x + c1Dims[0] * (y + c1Dims[1] * z));
    c1Data[b] = f16(0.3);
  }

  const { first, dims } = tree.roots[0]!;
  for (let i = 0; i < tree.count; i++) tree.setWord(i, VtNodeWord.prims, (0 | (primList.length << 20)) >>> 0);
  for (let iz = 0; iz < dims[2]; iz++) {
    for (let iy = 0; iy < dims[1]; iy++) {
      for (let ix = 0; ix < dims[0]; ix++) {
        const n = first + ix + dims[0] * (iy + dims[1] * iz);
        tree.setWord(n, VtNodeWord.child, 0);
        const box = tree.box(n);
        const zMid = box.lo[2] + 0.5 * box.edge;
        const yMid = box.lo[1] + 0.5 * box.edge;
        if (zMid > 0.25 && yMid < 0) {
          tree.setWord(n, VtNodeWord.dust, packSlotWord(VT_NO_SLOT, { empty: true }));
          tree.setWord(n, VtNodeWord.kappa, 0);
        } else if (zMid > 0.25 && yMid >= 0) {
          tree.setWord(n, VtNodeWord.dust, (packSlotWord((ix + iy) % 4, { resident: true }) | VT_BOUNDED) >>> 0);
          tree.setWord(n, VtNodeWord.kappa, pack2x16(0.0, 2.5));
          tree.setWord(n, VtNodeWord.star, floatBits(0.0));
          tree.setWord(n, VtNodeWord.scaleStar, 0.0);
          tree.setWord(n, VtNodeWord.emis, floatBits(0.0));
          tree.setWord(n, VtNodeWord.stars, pack2x16(-0.02, 0.02));
          tree.setWord(n, VtNodeWord.curv, pack2x16(0.03, 0.12));
          tree.setWord(n, VtNodeWord.scaleDust, floatBits(0.01));
          tree.setWord(n, VtNodeWord.stats, pack2x16(0.3, 0.3));
        } else {
          tree.setWord(n, VtNodeWord.dust, packSlotWord((ix + 3 * iy) % 4, { resident: true }));
          tree.setWord(n, VtNodeWord.kappa, pack2x16(0.05, 3.0));
          tree.setWord(n, VtNodeWord.scaleDust, floatBits(0.25));
        }
      }
    }
  }

  // Compact 32x32 half-res grid (64x64 full-res, focal 60 -> identical angular scale as 256x256 @ 240!).
  const W = 32, H = 32, fullW = 64, fullH = 64, focal = 60;
  const obs = new Float32Array(80);
  obs.set([0, 1, 0, fullW / 2], 0);
  obs.set([0, 0, 1, fullH / 2], 4);
  obs.set([-1, 0, 0, focal], 8);
  obs.set([0, 0, -1, -4.2], 12);
  obs.set([1, 0, 0, 0], 16);
  obs.set([0, 1, 0, 0], 20);
  obs.set([fullW, fullH, 0, 0], 24);
  obs.set([1, 1, 1, 1], 28);
  obs.set([1.3, 1.0, 0.75, -1], 36);
  obs.set([1, 1, 1, 1], 44);
  obs.set([4.2, focal, 0.05, 1], 48);

  const CLIP_FLOATS = 120;
  const clips = new Float32Array(4 * CLIP_FLOATS);
  const e0 = 16 / 128 / 32;
  clips.set([1, 0, 0, 2 * e0], 0);
  clips.set([0, 1, 0, 4 * e0], 4);
  clips.set([0, 0, 1, 8 * e0], 8);
  clips.set([0, 0, 0, 16 * e0], 12);
  clips.set([4.2, 0, 0, 32 * e0], 16);
  clips.set([0, 0, 0, 64 * e0], 20);
  clips.set([6, 1, 1, 4.5], 24);
  clips.set([0, 0, 0, 0], 28);
  clips.set([0.35, 0.65, 2.0, 0.25], 32);
  clips.set([1.0, 0.35, 0.1, 0.045], 36);
  clips.set([0.2, 0.1, 0.01, 0.0], 40);
  clips.set([3.67, 0.0, 1.0, 0.0], 44);
  clips.set([1.6, 0.6, 1.6, 1e-4], 48);
  clips.set([2.9, 0.0, 0.2, 1e-5], 52);
  for (let i = 0; i < 16; i++) clips.set([1, 1, 1, 1], 56 + 4 * i);

  const systems = fx.twin.systems.slice();
  systems[12] = -4.2; systems[13] = 0; systems[14] = 0;
  systems[28] = 4.2; systems[29] = 0; systems[30] = 0;
  tables.set([-4.2, 0, 0, 0, 0, 0, 0, 0], 4 * VtFrameRows.at.places);

  const peak = new Uint32Array(256);
  const peakF32 = new Float32Array(peak.buffer);
  for (let i = 0; i < 256; i++) peakF32[i] = 0.15 + 0.01 * (i % 8);
  const clusterSed = new Float32Array(16 * 4).fill(0.5);

  const acc = new Float32Array(24);
  acc.set([0.5, 0.5, 0.5, 1.0], 0);
  acc.set([0.03, 1.0, 0.08, 4.0], 4);
  acc.set([0, 0, 0, 0], 8);
  acc.set([16, 0.04, 8.0, 0], 20);

  const blue = new Uint32Array(512 * 4);
  for (let i = 0; i < blue.length; i++) blue[i] = ((i * 2654435761) >>> 0) & 0x0fff0fff;

  const points = 4;
  const cl = new Float32Array(188);
  cl.set([0, 1, 0, fullW / 2, 0, 0, 1, fullH / 2, -1, 0, 0, focal, 0, 0, 0, 0], 0);
  cl.set([0, 1, 0, fullW / 2, 0, 0, 1, fullH / 2, -1, 0, 0, focal, 0, 0, 0, 0], 16);
  cl.set([2.5, 4.2, 5.8, 0], 32);
  cl.set([0.05, 20.0, 0, 1.0], 36);
  cl.set([W, H, 8.0, 0], 40);
  cl.set([0, 0, W, H], 44);
  cl.set([1.3, 1.0, 0.75, 1.0], 48);
  new Uint32Array(cl.buffer).set([0, H / 2, 1, points], 52);
  cl.set([1, 0, 0, 0.25], 56);
  for (let p = 0; p < points; p++) cl.set([halton(p + 1, 5), halton(p + 1, 2), halton(p + 1, 3), 0], 60 + 4 * p);

  const texelFor = (yLoc: number, zLoc: number, tAt = 4.2): [number, number] => [
    Math.min(W - 1, Math.max(0, Math.round(((yLoc / tAt) * focal + fullW / 2 - 1) / 2))),
    Math.min(H - 1, Math.max(0, Math.round(((zLoc / tAt) * focal + fullH / 2 - 1) / 2))),
  ];
  const cases: { name: string; gid: [number, number] }[] = [
    { name: 'region_mapped_and_gather', gid: texelFor(-0.45, 0.02, 4.45) },
    { name: 'region_screen_and_chord', gid: texelFor(-0.15, 0.02, 4.6) },
    { name: 'shells_mapped_and_gauss', gid: texelFor(0.15, 0.02, 4.3) },
    { name: 'nebulae_cloud_cluster_sum', gid: texelFor(0.45, 0.02, 4.35) },
    { name: 'empty_spans_with_prims', gid: texelFor(-0.75, 0.58, 4.2) },
    { name: 'bounded_halo_spans', gid: texelFor(0.75, 0.58, 4.2) },
    { name: 'dense_disc_all_prims_culled', gid: texelFor(-0.85, -0.02, 4.2) },
  ];
  const gids = new Uint32Array(cases.length * 2);
  cases.forEach((c, i) => { gids[2 * i] = c.gid[0]; gids[2 * i + 1] = c.gid[1]; });

  // Precompute exact VtSpan sequences with VtTwin for every (texel, jitter point).
  const nodes = tree.nodeBuffer().slice();
  const twin = new VtTwin({
    ...fx.twin, systems, nodes, prims, tables,
    frame: { pix: [2 / focal, 1e-5, 0, 0], systems: 1 },
    atlas: { c0: { dims: [1, 1, 1], data: new Float32Array(4) }, c1: { dims: c1Dims, data: c1Data }, c2: { dims: [1, 1, 1], data: new Float32Array(4) } },
  });
  const shifts = [[0, 0], [23, 41], [47, 13]] as const;
  const clPoint = (gx: number, gy: number, p: number): [number, number, number] => {
    const out: [number, number, number] = [0, 0, 0];
    for (let d = 0; d < 3; d++) {
      const qx = (gx + shifts[d]![0]) % 64, qy = (gy + shifts[d]![1]) % 64, k = qy * 64 + qx;
      const rank = (blue[k >> 1]! >>> (16 * (k & 1))) & 0xffff;
      const v = cl[60 + 4 * p + d]! + (rank + 0.5) / 4096;
      out[d] = v - Math.floor(v);
    }
    return out;
  };
  const rayRanges = new Uint32Array(cases.length * points * 2);
  const spanFloats: number[] = [];
  cases.forEach((c, ci) => {
    for (let p = 0; p < points; p++) {
      const jit = clPoint(c.gid[0], c.gid[1], p);
      const xp = 2 * c.gid[0] + 2 * jit[1], yp = 2 * c.gid[1] + 2 * jit[2];
      const dy = (xp - fullW / 2) / focal, dz = (yp - fullH / 2) / focal;
      const dLen = Math.hypot(1, dy, dz);
      const fpRate = dLen * (2 / focal);
      const cur = twin.vtBegin({ o: [0, 0, 0], d: [1, dy, dz], t0: 0.05, t1: 1e20, fp0: 0, fpRate, jitter: jit[0] });
      const firstSpan = spanFloats.length / 8;
      let count = 0;
      for (let it = 0; it < 64; it++) {
        const sp = twin.vtNext(cur, false);
        if (sp.n === 0) break;
        spanFloats.push(sp.t0, sp.t1, sp.node[0]!, sp.kappaMax, sp.kappaMin, sp.level, 0, 0);
        count++;
      }
      const ri = ci * points + p;
      rayRanges[2 * ri] = firstSpan;
      rayRanges[2 * ri + 1] = count;
    }
  });
  const testSpans = new Float32Array(Math.max(8, spanFloats.length));
  testSpans.set(spanFloats);

  const frame = new Uint32Array(12);
  new Float32Array(frame.buffer).set([2 / focal, 1e-5, 0, 0], 4);
  frame[8] = 1; frame[10] = 1;

  const marked = markedShader(marchWith(VT_MARCH_WGSL), 'engine/volume/shaders/dust-volume-march.wgsl');
  const pageSrc = markedShader(page, 'engine/volume/shaders/dust-closure-march.wgsl');
  const ordinaryMarked = `${marked}\nfn cl_texel_begin(gid: vec2u, rays: u32) {}\nfn cl_texel_end() {}\n${pageSrc}`;
  const closureWithFastMarked = closureMarch(marked, pageSrc, true);
  const origSpanFast = marked.slice(marked.indexOf('// #part span_fast'), marked.indexOf('// #end span_fast'));
  const closureNoFastMarked = withWgslPart(closureWithFastMarked, 'span_fast', () => origSpanFast.replace(/^.*\/\/ #part span_fast\n/, ''));

  const dustIrBuf = new Float32Array(4 * 5 * 64 * 4);
  dustIrBuf.set(fx.twin.dustIr!);

  const runVariant = (variantMarked: string, withHeat = false) => {
    const raw = withHeat ? heatCode(variantMarked) : plainWgsl(variantMarked);
    const heatWords = HEADER_WORDS + W * H * RAY_WORDS + 32 * EVENT_WORDS;
    const wgsl = prepareForExec(raw, [[1, 1, 1], c1Dims, [1, 1, 1]], withHeat, heatWords);
    const out = new Float32Array(cases.length * 9 * 4).fill(NaN);
    const stats = new Uint32Array(withHeat ? 16 + heatWords : 16);
    if (withHeat) {
      stats[12 + 2] = 0;
      stats[12 + 3] = HEADER_WORDS + W * H * RAY_WORDS;
    }
    const band = Uint32Array.of(0, H, 1, W);
    const g0: (ArrayBufferView | undefined)[] = [];
    g0[0] = obs; g0[1] = clips; g0[6] = clusterSed; g0[10] = peak; g0[26] = acc; g0[31] = blue;
    const g1: (ArrayBufferView | undefined)[] = [];
    g1[0] = systems; g1[1] = nodes; g1[2] = prims; g1[3] = tables; g1[4] = new Float32Array(4);
    g1[5] = new Float32Array(4 * 1029); g1[6] = frame; g1[17] = stats;
    g1[19] = new Float32Array(4 * 770); g1[20] = new Float32Array(4); g1[21] = dustIrBuf;
    const g2: (ArrayBufferView | undefined)[] = [];
    g2[0] = band; g2[2] = cl; g2[3] = new Uint32Array(4);
    const g3: (ArrayBufferView | undefined)[] = [c1Data, out, gids, rayRanges, testSpans];
    const groups: Record<number, (ArrayBufferView | undefined)[]> = { 0: g0, 1: g1, 2: g2, 3: g3 };
    const refl = new WgslReflect(wgsl);
    for (const grp of refl.getBindGroups()) {
      grp.forEach((b, bi) => {
        if (!b) return;
        const buf = groups[b.group]?.[bi];
        if (b.size && buf && buf.byteLength < b.size) throw new Error(`Group ${b.group} binding ${bi} (${b.name}) needs ${b.size}B, got ${buf.byteLength}B`);
      });
    }
    let lastLine = -1, lastCtx: unknown = null;
    try {
      const exec = new WgslExec(new WgslParser().parse(wgsl)) as WgslExec & { execStatement(s: { line?: number }, c: unknown): unknown };
      const orig = exec.execStatement.bind(exec);
      exec.execStatement = (s, c) => { if (s?.line) { lastLine = s.line; lastCtx = c; } return orig(s, c); };
      exec.dispatchWorkgroups('test_run', cases.length, groups);
    } catch (e) {
      const snippet = wgsl.split('\n').slice(Math.max(0, lastLine - 3), lastLine + 2).join('\n');
      const vm = (lastCtx as { variables?: Map<string, { value?: unknown }> } | null)?.variables;
      const vars = vm ? JSON.stringify(Array.from(vm.entries(), ([k, v]) => [k, v?.value])) : '';
      throw new Error(`Exec failed (${withHeat ? 'heat' : 'plain'}) at line ${lastLine}:\n${snippet}\nvars=${vars.slice(0, 600)}\n${e instanceof Error ? e.message : String(e)}`);
    }
    return { out, stats };
  };

  const base = runVariant(ordinaryMarked, true);
  const noFast = runVariant(closureNoFastMarked, false);
  const withFast = runVariant(closureWithFastMarked, true);

  const relErr = (a: number, b: number, floor: number) => Math.abs(a - b) / Math.max(Math.abs(b), floor);

  const toRowsEarly = (stats: Uint32Array): MarchRows => ({
    width: W, height: H, firstRow: 0,
    words: stats.subarray(12 + HEADER_WORDS, 12 + HEADER_WORDS + W * H * RAY_WORDS),
    times: [],
  });
  const bR = toRowsEarly(base.stats), fR = toRowsEarly(withFast.stats);
  const diag = cases.map((c, i) => {
    const o = i * 36;
    const br = rayAt(bR, c.gid[0], c.gid[1]), fr = rayAt(fR, c.gid[0], c.gid[1]);
    return {
      name: c.name,
      bSteps: br.steps, fSteps: fr.steps, bCells: br.cells, fCells: fr.cells,
      bReg: br.regions, fReg: fr.regions, bSh: br.shells, fSh: fr.shells, bPn: br.nebulae, fPn: fr.nebulae,
      base: Array.from(base.out.subarray(o + 32, o + 36)),
      noFast: Array.from(noFast.out.subarray(o + 32, o + 36)),
      withFast: Array.from(withFast.out.subarray(o + 32, o + 36)),
    };
  });
  console.error('DIAG:', JSON.stringify(diag, null, 2));

  for (let i = 0; i < cases.length; i++) {
    const name = cases[i]!.name;
    const o = i * 36;
    const baseTot = base.out.subarray(o + 32, o + 36);
    const nfTot = noFast.out.subarray(o + 32, o + 36);
    const wfTot = withFast.out.subarray(o + 32, o + 36);
    const lumScale = Math.max(baseTot[0]!, baseTot[1]!, baseTot[2]!, 1e-6);
    expect(lumScale, `${name} should carry real light`).toBeGreaterThan(1e-4);

    for (let c = 0; c < 3; c++) {
      expect(relErr(nfTot[c]!, baseTot[c]!, lumScale * 1e-3), `${name} no-fast total band ${c}: ${nfTot[c]} vs ${baseTot[c]}`).toBeLessThanOrEqual(1e-4);
      expect(relErr(wfTot[c]!, baseTot[c]!, lumScale * 1e-3), `${name} span_fast total band ${c}: ${wfTot[c]} vs ${baseTot[c]}`).toBeLessThanOrEqual(1e-4);
    }
    const tauScale = Math.max(baseTot[3]!, 1e-4);
    expect(relErr(nfTot[3]!, baseTot[3]!, tauScale), `${name} no-fast total tau`).toBeLessThanOrEqual(1e-4);
    expect(relErr(wfTot[3]!, baseTot[3]!, tauScale), `${name} span_fast total tau`).toBeLessThanOrEqual(1e-4);

    for (let seg = 0; seg < 4; seg++) {
      for (let c = 0; c < 3; c++) {
        const bSeg = base.out[o + 4 * seg + c]!;
        expect(relErr(noFast.out[o + 4 * seg + c]!, bSeg, lumScale * 1e-2), `${name} no-fast seg ${seg} band ${c}: ${noFast.out[o + 4 * seg + c]} vs ${bSeg}`).toBeLessThanOrEqual(1e-4);
        expect(relErr(withFast.out[o + 4 * seg + c]!, bSeg, lumScale * 1e-2), `${name} span_fast seg ${seg} band ${c}: ${withFast.out[o + 4 * seg + c]} vs ${bSeg}`).toBeLessThanOrEqual(1e-4);
      }
    }
  }

  const toRows = (stats: Uint32Array): MarchRows => ({
    width: W, height: H, firstRow: 0,
    words: stats.subarray(12 + HEADER_WORDS, 12 + HEADER_WORDS + W * H * RAY_WORDS),
    times: [],
  });
  const baseRows = toRows(base.stats);
  const fastRows = toRows(withFast.stats);
  const primReads = (r: ReturnType<typeof rayAt>) => r.regions + r.shells + r.nebulae + r.clouds + r.clusters + r.sums;

  const summary = cases.map(c => {
    const b = rayAt(baseRows, c.gid[0], c.gid[1]);
    const f = rayAt(fastRows, c.gid[0], c.gid[1]);
    return { name: c.name, basePrims: primReads(b), afterPrims: primReads(f), baseSteps: b.steps, afterSteps: f.steps, baseSamples: b.samples, afterSamples: f.samples };
  });

  for (const s of summary) {
    expect(s.basePrims, `${s.name} baseline prim reads`).toBeGreaterThan(200);
    expect(s.afterPrims, `${s.name} closure prim reads`).toBeLessThan(s.basePrims / 3);
  }
  const emptyCase = summary.find(s => s.name === 'empty_spans_with_prims')!;
  expect(emptyCase.baseSteps).toBeGreaterThan(40);
  expect(emptyCase.afterSteps).toBe(0);
  expect(emptyCase.afterSamples).toBe(0);

  const haloCase = summary.find(s => s.name === 'bounded_halo_spans')!;
  expect(haloCase.afterSteps).toBeLessThan(haloCase.baseSteps / 2);
  expect(haloCase.afterSamples).toBe(0);
}, 60_000);
