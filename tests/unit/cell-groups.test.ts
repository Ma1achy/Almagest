import { describe, expect, it } from 'vitest';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import { GROUP_MIN_PRIMS, orderCellPrims } from '../../src/engine/volume/prim-groups';
import { attachPrims, fineCentre, sumRecord, type VtPrimSource } from '../../src/engine/volume/prims';
import {
  HiiRows, PnRows, ShellRows, VT_FRAME_ROWS, VT_HII_ROWS, VT_PN_ROWS, VT_PRIM_FLOATS,
  VT_SHELL_ROWS, VT_SYSTEM_ROWS, VtFrameRows, VtNodeWord, VtPrimKind, VtPrimRows, VtSysRows,
} from '../../src/engine/volume/layout';
import { packPrim, VtTree } from '../../src/engine/volume/tree';
import { VtTwin, type V3, type VtTwinTree } from '../../src/engine/volume/sample-twin';
import { heatCode } from '../../src/engine/volume/heat-shaders';
import { VT_MARCH_WGSL } from '../../src/engine/volume/fill';
import { marchWith } from '../../src/engine/volume/march-wgsl';
import { markedShader } from '../../src/engine/shader-imports';
import { EVENT_WORDS, HEADER_WORDS, RAY_WORDS, eventsOf, rayAt, type MarchRows } from '../../src/engine/volume/ray-record';
import halo from '../../src/engine/volume/shaders/sample/halo.wgsl?raw';
import flow from '../../src/engine/volume/shaders/flow.wgsl?raw';
import { VT_FLOW_BINDINGS } from '../../src/engine/volume/bindings';
import { studies } from './engine/shaders';
import { lcg } from './vt-fixture';

function singleCellTree(): VtTree {
  const tree = new VtTree();
  tree.addSystem({
    rotation: [1, 0, 0, 0, 1, 0, 0, 0, 1],
    scale: 1,
    translation: [0, 0, 0],
    aabbLo: [0, 0, 0],
    aabbHi: [1.5, 1.5, 1.5],
    rootLevel: 0,
    maxLevel: 0,
    kpcPerUnit: 4.8,
    tableRow: VT_FRAME_ROWS,
    eyeRow: VT_FRAME_ROWS + VT_SYSTEM_ROWS,
  });
  return tree;
}

function packUngrouped(tree: VtTree, prims: readonly VtPrimSource[]): Float32Array {
  const out = new Float32Array(Math.max(1, prims.length) * VT_PRIM_FLOATS);
  const words = new Uint32Array(out.buffer);
  const flags = VtPrimRows.float('centre', 'kind');
  let begin = prims.length, end = 0, kinds = 0;
  prims.forEach((p, i) => {
    kinds |= 1 << p.kind;
    if (p.kind === VtPrimKind.HII) {
      begin = Math.min(begin, i);
      end = i + 1;
    }
    packPrim(out, i, p);
  });
  if (end) words[flags]! |= (begin << 8) | (end << 20);
  tree.setWord(0, VtNodeWord.prims, prims.length ? (prims.length << 20) >>> 0 : 0);
  tree.primKinds[0] = kinds;
  return out;
}

function buildEvalAst() {
  const marked = markedShader(marchWith(VT_MARCH_WGSL), 'engine/volume/shaders/dust-volume-march.wgsl');
  let code = heatCode(marked);
  code = code.replace(/atomic<u32>/g, 'u32')
    .replace(/atomicAdd\(&vt_stats\.(\w+), ([^;]+)\);/g, 'vt_stats.$1 += $2;')
    .replace(/atomicMax\(&vt_stats\.(\w+), ([^;]+)\);/g, 'vt_stats.$1 = max(vt_stats.$1, $2);');
  const heatTailStart = code.indexOf('const HEAT_requested');
  const heatTail = code.slice(heatTailStart);
  let body = code.slice(0, heatTailStart);

  body = body.replace('u32(n.cell.w) >> 8u', '(bitcast<u32>(n.cell.w) / 256u)');
  body = body.replace('determinant(m)', 'dot(m[0], cross(m[1], m[2]))');
  body = body.replace(/0x80000000u/g, '0x00400000u').replace(/0xC0000000u/g, '0x00800000u').replace(/0xFFFFFFFDu/g, '0x00C00000u');
  body = body.replace(/q\.rows\[1\]\.y/g, 'vec3f(q.rows[1]).y');
  body = body.replace('let m = vt_prims_buf[tag - VT_GLOW_SUM].rows;', 'let q_sum = vt_prims_buf[tag - VT_GLOW_SUM]; let m = q_sum.rows;');
  body = body.replace(
    'return m_neb_high * m[0].x + m_neb_h * m[0].y + m_neb_low * m[0].z + m_neb_rim * m[1].x;',
    'let m0 = vec3f(m[0]); let m1 = vec3f(m[1]); return m_neb_high * m0.x + m_neb_h * m0.y + m_neb_low * m0.z + m_neb_rim * m1.x;',
  );
  body = body.replace('vec3u(p >= half)', 'select(vec3u(0u), vec3u(1u), p >= half)');
  body = body.replace(/f32\(([^()]+ [<>]=? [^()]+)\)/g, 'select(0.0, 1.0, $1)');
  body = body.replace(/^@group\(\d+\) @binding\(\d+\) var (?!<)[^;]+;$/gm, '');
  body = body.replace(/fn dust_tile\(uvw: vec3f, lod: f32\) -> vec4f \{[\s\S]*?\n\}/, 'fn dust_tile(uvw: vec3f, lod: f32) -> vec4f { return vec4f(0.0); }');
  body = body.replace(/fn dust_shear\(r: f32, dr: f32\) -> vec2f \{[\s\S]*?\n\}/, 'fn dust_shear(r: f32, dr: f32) -> vec2f { return vec2f(0.0); }');
  body = body.replace(/fn dust_ir_block\([^)]*\) -> vec3f \{[\s\S]*?\n\}/, 'fn dust_ir_block(sys: u32, tab: u32, p_abs: f32, power: f32, q_pah: f32) -> vec3f { return vec3f(0.4, 0.2, 0.1) * power; }');
  body = body.replace(/fn vt_dust_field\([^)]*\) -> vec2f \{[^\n]*\}/, 'fn vt_dust_field(row: u32, p: vec3f, fp: f32) -> vec2f { return vec2f(1.0); }');
  body = body.replace(/fn vt_cloud_detail\([^)]*\) -> f32 \{[\s\S]*?\n\}/, 'fn vt_cloud_detail(p: vec3f, d: vec3f, z: f32, fp: vec2f, m: f32, th: f32) -> f32 { return 1.0; }');
  body = body.replace(/fn vt_atlas_dims\(i: u32\) -> vec3u \{[\s\S]*?\n\}/, 'fn vt_atlas_dims(i: u32) -> vec3u { return vec3u(18u); }');
  body = body.replace(/fn vt_atlas\(i: u32, uvw: vec3f\) -> vec4f \{[\s\S]*?\n\}/, 'fn vt_atlas(i: u32, uvw: vec3f) -> vec4f { return vec4f(0.0); }');
  body = body.replace(/fn vt_gas_sample\([^)]*\) -> vec4f \{[^\n]*\}\nfn vt_gas_levels\(\) -> u32 \{[^\n]*\}/,
    'fn vt_gas_sample(l: u32, u: f32, v: f32, lod: f32) -> vec4f { return vec4f(0.0); }\nfn vt_gas_levels() -> u32 { return 1u; }');
  body = body.replace(/fn vt_stir\([^)]*\) -> vec4f \{[\s\S]*?\n\}/, 'fn vt_stir(u: vec3f, layer: f32) -> vec4f { return vec4f(0.0); }');
  body = body.replace(/fn pn_light\([^)]*\) -> vec3f \{[\s\S]*?\n\}/, 'fn pn_light(m: vec4f, z0: f32, p: vec3f) -> vec3f { return vec3f(0.5, 0.3, 0.2); }');

  while (body.includes('@compute')) {
    const at = body.indexOf('@compute');
    const brace = body.indexOf('{', at);
    let depth = 1, p = brace + 1;
    while (p < body.length && depth > 0) {
      if (body[p] === '{') depth++;
      else if (body[p] === '}') depth--;
      p++;
    }
    body = body.slice(0, at) + body.slice(p);
  }
  const dropFn = (name: string) => {
    const idx = body.indexOf(`fn ${name}(`);
    if (idx < 0) return;
    const brace = body.indexOf('{', idx);
    let depth = 1, p = brace + 1;
    while (p < body.length && depth > 0) {
      if (body[p] === '{') depth++;
      else if (body[p] === '}') depth--;
      p++;
    }
    body = body.slice(0, idx) + body.slice(p);
  };
  for (const fn of [
    'dv_froxel_aim', 'dv_dust_light', 'dv_step_light', 'star_in_disc', 'star_local', 'star_emis', 'star_gap',
    'ks_star_gap_outer', 'ks_starlight', 'ks_hidden', 'ks_write_empty', 'ks_write_output', 'l_store',
    'm_march', 'ks_classify_multi', 'vt_fetch_dust', 'vt_read_page', 'vt_sample_page', 'vt_sample',
    'vt_sample_march', 'vt_sample_dense', 'vt_sample_dense1', 'vt_sheet_column', 'vt_sheet_column_dense1',
    'vt_block_column_dense', 'vt_subspan_bound', 'ks_span_can_bound', 'ks_emit_block', 'ks_emit_blocks',
    'm_sheet_step', 'hii_level', 'hii_smooth', 'hii_knot', 'hii_step', 'hii_shine',
    'rm_shape', 'rm_sheet', 'rm_knot', 'rm_light', 'rm_side', 'crf_pair', 'crf_begin', 'crf_limit', 'crf_step', 'crf_bodies',
    'hs_read', 'hs_begin', 'hs_limit', 'hs_step',
  ]) dropFn(fn);

  const putScr = (at: string, src: string) => ['t', 'val', 'hi', 'stars', 'lines'].map(f => `screens[${at}].${f} = ${src}.${f};`).join(' ');
  body = body
    .replace('var<private> screens: array<VtMarchHit, 16>;', '@group(3) @binding(3) var<storage, read_write> screens: array<VtMarchHit, 16>;')
    .replace('screens[place] = screens[place - 1u];', `let moved_s = screens[place - 1u]; ${putScr('place', 'moved_s')}`)
    .replace('screens[place] = added;', putScr('place', 'added'))
    .replace(/screens\[nearest\] = (VtMarchHit\(.*\));/, (_, j: string) => `let joined_s = ${j}; ${putScr('nearest', 'joined_s')}`);
  const putGk = (at: string, src: string) => ['at', 'pull', 'reach', 'row', 'rank', 'share'].map(f => `gk_at[${at}].${f} = ${src}.${f};`).join(' ');
  body = body
    .replace('var<private> gk_at: array<GkCloud, 8>;', '@group(3) @binding(4) var<storage, read_write> gk_at: array<GkCloud, 8>;')
    .replace('while (i > 0u && gk_at[i - 1u].row > c.row) {', 'while (i > 0u) { if (gk_at[i - 1u].row <= c.row) { break; }')
    .replace('gk_at[j] = gk_at[j + 1u];', `let moved_g1 = gk_at[j + 1u]; ${putGk('j', 'moved_g1')}`)
    .replace('gk_at[i] = gk_at[i - 1u];', `let moved_g2 = gk_at[i - 1u]; ${putGk('i', 'moved_g2')}`)
    .replace('gk_at[i] = c;', putGk('i', 'c'));
  const putHii = (at: string, src: string) => ['row', 'own', 'lit', 'pc', 't0', 't1', 'scale', 'oc', 'dl', 'show'].map(f => `hii_at[${at}].${f} = ${src}.${f};`).join(' ');
  body = body
    .replace('struct HiiActive { row: u32, own: f32, lit: f32, pc: f32, t0: f32, t1: f32, scale: f32, oc: vec3f, dl: vec3f, show: f32, held: bool, knot: HiiKnot }',
      'struct HiiActive { row: u32, own: f32, lit: f32, pc: f32, t0: f32, t1: f32, scale: f32, oc: vec3f, dl: vec3f, show: f32, held: u32, knot: HiiKnot }')
    .replace('var<private> hii_at: array<HiiActive, 12>;', '@group(3) @binding(5) var<storage, read_write> hii_at: array<HiiActive, 12>;')
    .replace('let v = hii_weight(hii_at[j].row) + vt_tables[hii_at[j].row].y * hii_at[j].show;', 'let rj = u32(hii_at[j].row); let v = hii_weight(rj) + vt_tables[rj].y * hii_at[j].show;')
    .replace(/hii_at\[at\] = (HiiActive\(.*\));/, (_, j: string) => `let made_h = ${j.replace(', false,', ', 0u,')}; ${putHii('at', 'made_h')}`);

  const putHit = (at: string, src: string) => ['t', 'tau_v', 'j_rec', 'kind', 'prim'].map(f => `phits_buf[${at}].${f} = ${src}.${f};`).join(' ');
  body = body.replace(/fn vt_prims\(s: VtSpan, ray: VtRay, hits: ptr<function, VtPrimHits>\) -> u32 \{[\s\S]*?\n\}/, fnText =>
    '@group(3) @binding(6) var<storage, read_write> phits_buf: array<VtPrimHit, 16>;\nvar<private> phits_n: u32 = 0u;\n' +
    fnText
      .replace(/\(\*hits\)\.n\b/g, 'phits_n')
      .replace('(*hits).hit[h] = (*hits).hit[h + 1u];', `let moved_h1 = phits_buf[h + 1u]; ${putHit('h', 'moved_h1')}`)
      .replace('(*hits).hit[j] = (*hits).hit[j - 1u];', `let moved_h2 = phits_buf[j - 1u]; ${putHit('j', 'moved_h2')}`)
      .replace(/\(\*hits\)\.hit\[near\] = (VtPrimHit\(.*\));/, (_, s: string) => `let joined_h = ${s}; ${putHit('near', 'joined_h')}`)
      .replace(/\(\*hits\)\.hit\[j\] = (VtPrimHit\([\s\S]*?\));/, (_, s: string) => `let made_hit = ${s}; ${putHit('j', 'made_hit')}`)
      .replace(/\(\*hits\)\.hit\b/g, 'phits_buf'));

  const stubs = `
fn rm_side(hits: ptr<function, VtMarchHits>, s: VtSpan, ray: VtRay, row: u32, oc: vec3f, dl: vec3f, scale: f32, per: f32, ta: f32, tb: f32, show: f32) {
  if (tb > ta) { vt_neb_put(hits, s, 0.5 * (ta + tb), 10.0 / max(tb - ta, 1e-4), vec4f(show * 0.25), 0.0); }
}
fn crf_begin(slot: u32, row: u32, oc: vec3f, dl: vec3f, px: f32, s0: f32, s1: f32) {}
fn hs_begin(sys: u32, node: u32, ray: VtRay, pc: f32) { hs_on = true; }
`;

  const entry = `
struct TestRay { o: vec3f, begin: f32, d: vec3f, t0: f32, t1: f32, fp0: f32, fp_rate: f32, mode: u32 }
struct TestOut {
  light: vec3f, tau: f32,
  asks: u32, glows: u32, nebs: u32, scr_n: u32,
  hii_n_out: u32, gk_n_out: u32, prim_n: u32, pad: u32,
  scr_t0: f32, scr_t1: f32, hit_t0: f32, hit_t1: f32,
}
@group(3) @binding(0) var<storage, read> test_rays: array<TestRay>;
@group(3) @binding(1) var<storage, read_write> test_out: array<TestOut>;

@compute @workgroup_size(1)
fn run_ray(@builtin(global_invocation_id) id: vec3u) {
  let r = test_rays[id.x];
  heat = HeatCounts(0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0, 0u, 0u, 0u, 0.0);
  var g: KsGeom;
  g.eye = r.o; g.dir = r.d; g.d_len = length(r.d); g.near = r.begin;
  g.fp0 = r.fp0; g.fp_rate = r.fp_rate; g.jit_x = 0.5;
  g.k_term = 1.0; g.term_tau = 11.0; g.stars_on = true;

  let ol = vt_to_local(0u, r.o);
  let dl = vt_dir_to_local(0u, r.d);
  let lw = vt_local_per_world(0u);
  let asks = ks_node_asks(0u, ol, dl, r.begin, r.t0, r.t1, r.fp0, r.fp_rate, lw);

  let gid = vec2u(id.x, 0u);
  vt_stats.heat[heat_index(gid) + HEAT_requested] = asks;
  vt_stats.heat[heat_index(gid) + HEAT_kernel] = select(3u, 4u, r.mode == 0u);
  heat_begin(gid, g);
  heat_open(r.t0, r.t1);
  heat_cell(0u, 0u);

  var span: VtSpan;
  span.t0 = r.t0; span.t1 = r.t1; span.n = 1u;
  span.sys[0] = 0u; span.node[0] = 0u; span.prims = vt_prim_range(0u);
  let ray = VtRay(r.o, r.begin, r.d, 1e20, r.fp0, r.fp_rate, 0.5, 0.0);

  m_sys = 0u;
  m_neb_high = l_each(vec3f(0.9, 0.2, 0.1));
  m_neb_h = l_each(vec3f(0.2, 0.8, 0.3));
  m_neb_low = l_each(vec3f(0.1, 0.3, 0.9));
  m_neb_rim = l_each(vec3f(0.6, 0.4, 0.2));
  m_neb_young = l_each(vec3f(0.4, 0.5, 0.7));
  m_tau = 0.0;
  m_emis = l_zero();
  m_trans = l_attn(l_zero(), 0.0, 60.0);
  let k_ext = vec3f(1.0, 0.8, 0.6);

  var mhits: VtMarchHits;
  mhits.glows = 0u; mhits.nebs = 0u;
  var phits: VtPrimHits;
  phits.n = 0u;
  phits_n = 0u;
  var nh = 0u;

  if (r.mode == 0u) {
    vt_prims_march(span, ray, &mhits);
    m_glow_begin(&mhits);
    gk_begin(span, ray);
    nh = hii_begin(span, ray);
    phits.n = vt_prims(span, ray, &phits);
  } else {
    screens_begin(span, ray);
  }

  let steps = 16u;
  let dt = (r.t1 - r.t0) / f32(steps);
  var hi = 0u;
  for (var s = 0u; s < steps; s++) {
    let ta = r.t0 + f32(s) * dt;
    let tb = select(ta + dt, r.t1, s + 1u == steps);
    while (hi < screen_count && screens[hi].t < tb) {
      let sc = screens[hi];
      let sl = m_neb_high * sc.lines.x + m_neb_h * sc.lines.y + m_neb_low * sc.lines.z + m_neb_rim * sc.lines.w + m_neb_young * sc.stars;
      m_emis += l_mul(m_trans, sl);
      if (sc.val > 0.0) {
        m_trans = l_mul(m_trans, l_attn(k_ext, sc.val, 60.0));
        m_tau += sc.val;
      }
      hi += 1u;
    }
    let step_tau = 0.04 * dt;
    var add = l_zero();
    if (r.mode == 0u) { add = m_glow(&mhits, tb, 1.0); }
    m_emis += l_mul(m_trans, add);
    m_trans = l_mul(m_trans, l_attn(k_ext, step_tau, 60.0));
    m_tau += step_tau;
  }
  while (hi < screen_count) {
    let sc = screens[hi];
    let sl = m_neb_high * sc.lines.x + m_neb_h * sc.lines.y + m_neb_low * sc.lines.z + m_neb_rim * sc.lines.w + m_neb_young * sc.stars;
    m_emis += l_mul(m_trans, sl);
    if (sc.val > 0.0) {
      m_trans = l_mul(m_trans, l_attn(k_ext, sc.val, 60.0));
      m_tau += sc.val;
    }
    hi += 1u;
  }

  for (var i = 1u; i < screen_count; i++) {
    if (screens[i].t < screens[i - 1u].t) { m_tau = -999.0; }
  }
  for (var i = 1u; i < phits_n; i++) {
    if (phits_buf[i].t < phits_buf[i - 1u].t) { m_tau = -999.0; }
  }

  heat_finish(gid, steps, g);
  let lit = l_show(m_emis);
  let s0 = select(-1.0, screens[0].t, screen_count > 0u);
  let s1 = select(-1.0, screens[min(screen_count, 16u) - 1u].t, screen_count > 0u);
  let p0 = select(-1.0, phits_buf[0].t, phits_n > 0u);
  let p1 = select(-1.0, phits_buf[min(phits_n, 16u) - 1u].t, phits_n > 0u);
  test_out[id.x] = TestOut(lit, m_tau, asks, mhits.glows, mhits.nebs, screen_count, nh, gk_n, phits_n, 0u, s0, s1, p0, p1);
}
`;
  return new WgslParser().parse(body + '\n' + stubs + '\n' + heatTail + '\n' + entry);
}

const evalAst = buildEvalAst();

interface RaySpec {
  o: V3;
  begin: number;
  d: V3;
  t0: number;
  t1: number;
  fp0: number;
  fpRate: number;
  mode?: number;
}

function makeTables(hiiFirst: number, hiiSeats: number) {
  const T = new Float32Array(4 * 4096);
  VtFrameRows.writeSome({
    regions: { first: hiiFirst, seats: hiiSeats, list: 0, shares: 0 },
    shells: { least: 3 },
  }, T, 0);
  VtSysRows.writeSome({
    misc: { winding: 0, shearRadius: 1, kpcPerUnit: 4.8, localPerWorld: 1 },
  }, T, VT_FRAME_ROWS);
  T.set([1, 0.8, 0.6, 1], 4 * (VT_FRAME_ROWS + VtSysRows.at.bands));
  for (let c = 0; c < 4; c++) T.set([0.8 - 0.1 * c, 0.3 + 0.2 * c, 0.2 + 0.15 * c, 0.1], 4 * (VT_FRAME_ROWS + VtSysRows.at.colour + c));
  return T;
}

function runShaderOnPrims(tree: VtTree, primsBuf: Float32Array, tables: Float32Array, rays: readonly RaySpec[], pickedRay = -1) {
  const n = rays.length;
  const rayWords = new Float32Array(n * 12);
  const rayU32 = new Uint32Array(rayWords.buffer);
  rays.forEach((r, i) => {
    const b = i * 12;
    rayWords.set(r.o, b);
    rayWords[b + 3] = r.begin;
    rayWords.set(r.d, b + 4);
    rayWords[b + 7] = r.t0;
    rayWords[b + 8] = r.t1;
    rayWords[b + 9] = r.fp0;
    rayWords[b + 10] = r.fpRate;
    rayU32[b + 11] = r.mode ?? 0;
  });
  const obsBuf = new Float32Array(80);
  obsBuf[33] = 1.0;
  const bandBuf = Uint32Array.of(0, 1, 1, n);
  const vtFrameBuf = new Uint32Array(12);
  new Float32Array(vtFrameBuf.buffer).set([0.002, 1e-7, 0, 0], 4);
  vtFrameBuf[10] = 1;

  const room = HEADER_WORDS + n * RAY_WORDS;
  const statsWords = new Uint32Array(12 + room + 2048 * EVENT_WORDS);
  const px = pickedRay >= 0 ? pickedRay : 0xffffffff;
  const py = pickedRay >= 0 ? 0 : 0xffffffff;
  statsWords.set(Uint32Array.of(px, py, 0, room, 0, 0, 0, 0, 0, 0), 12);

  const outWords = new Uint32Array(n * 16);
  const nebTable = new Float32Array(4 * 1024);
  for (let i = 0; i < 1024; i++) nebTable.set([0.5 + 0.4 * ((i % 7) / 7), 0.3 + 0.5 * ((i % 5) / 5), 0.2 + 0.6 * ((i % 11) / 11), 1], 4 * i);

  const dustIr = new Float32Array(4 * 1280);
  dustIr.set([1e-30, 2, 2, 0], 4 * 61);
  new WgslExec(evalAst).dispatchWorkgroups('run_ray', n, {
    0: { 0: obsBuf, 6: nebTable },
    1: {
      0: tree.systemBuffer().slice(),
      1: tree.nodeBuffer().slice(),
      2: primsBuf.slice(),
      3: tables.slice(),
      4: new Float32Array(4 * 1024),
      5: new Float32Array(4 * 1029),
      6: vtFrameBuf,
      17: statsWords,
      19: nebTable,
      20: new Float32Array(4 * 1024),
      21: dustIr,
    },
    2: { 0: bandBuf },
    3: {
      0: rayWords,
      1: outWords,
      3: new Float32Array(256),
      4: new Float32Array(128),
      5: new Float32Array(512),
      6: new Float32Array(256),
    },
  });

  const outF32 = new Float32Array(outWords.buffer);
  const marchData: MarchRows = { width: n, height: 1, firstRow: 0, words: statsWords.subarray(12 + HEADER_WORDS, 12 + room), times: [] };
  const results = rays.map((_, i) => {
    const b = i * 16;
    const heat = rayAt(marchData, i, 0);
    return {
      light: [outF32[b]!, outF32[b + 1]!, outF32[b + 2]!] as V3,
      tau: outF32[b + 3]!,
      asks: outWords[b + 4]!,
      glows: outWords[b + 5]!,
      nebs: outWords[b + 6]!,
      screens: outWords[b + 7]!,
      hii: outWords[b + 8]!,
      gk: outWords[b + 9]!,
      primHits: outWords[b + 10]!,
      scrRange: [outF32[b + 12]!, outF32[b + 13]!] as [number, number],
      hitRange: [outF32[b + 14]!, outF32[b + 15]!] as [number, number],
      readsByKind: heat.clouds + heat.regions + heat.shells + heat.nebulae + heat.clusters + heat.sums,
      heat,
    };
  });
  const events = pickedRay >= 0 ? eventsOf(statsWords.subarray(12 + room), statsWords[12 + 4]!) : null;
  return { results, events };
}

function expectCloseLight(actual: V3, expected: V3, label: string) {
  const mag = Math.max(expected[0], expected[1], expected[2], actual[0], actual[1], actual[2]);
  if (mag === 0) return;
  for (let c = 0; c < 3; c++) {
    const rel = Math.abs(actual[c]! - expected[c]!) / Math.max(Math.abs(expected[c]!), 1e-12 * mag);
    expect(rel, `${label} channel ${c}: got ${actual[c]} vs ${expected[c]}`).toBeLessThan(1e-5);
  }
}

function sampleRays(count: number, seed: number, mode = 0): RaySpec[] {
  const rnd = lcg(seed);
  const rays: RaySpec[] = [];
  for (let i = 0; i < count; i++) {
    const o: V3 = [0.2 + 1.2 * rnd(), 0.2 + 1.2 * rnd(), -0.3];
    const target: V3 = [0.2 + 1.2 * rnd(), 0.2 + 1.2 * rnd(), 1.9];
    const raw = [target[0] - o[0], target[1] - o[1], target[2] - o[2]];
    const len = Math.hypot(...raw);
    const d: V3 = [raw[0]! / len, raw[1]! / len, raw[2]! / len];
    rays.push({ o, begin: 0, d, t0: 0.05, t1: 2.3, fp0: 0.001, fpRate: 0.0025, mode });
  }
  rays.push({ o: [-0.1, 0.8, 0.8], begin: 0, d: [1, 0.02, -0.01], t0: 0.05, t1: 1.8, fp0: 0.0008, fpRate: 0.002, mode });
  rays.push({ o: [0.8, -0.1, 0.8], begin: 0, d: [-0.01, 1, 0.01], t0: 0.05, t1: 1.8, fp0: 0.0008, fpRate: 0.002, mode });
  return rays;
}

describe('cell neighbour groups', () => {
  it('leaves cells with few records unchanged and packs nested bounds with exact H II range on crowded cells', () => {
    for (let n = 0; n <= GROUP_MIN_PRIMS; n++) {
      const tree = singleCellTree();
      const prims: VtPrimSource[] = Array.from({ length: n }, (_, i) => ({
        kind: i % 2 === 0 ? VtPrimKind.PN : VtPrimKind.HII,
        centre: [0.1 + 0.05 * i, 0.2, 0.3],
        lo: [0.09, 0.19, 0.29],
        hi: [0.11 + 0.05 * i, 0.21, 0.31],
      }));
      const buf = attachPrims(tree, 0, prims);
      const words = new Uint32Array(buf.buffer);
      const count = tree.word(0, VtNodeWord.prims) >>> 20;
      expect(count).toBe(n);
      for (let i = 0; i < n; i++) {
        expect(words[i * VT_PRIM_FLOATS + 3]! & 0xff).toBe(prims[i]!.kind);
      }
    }

    const rnd = lcg(42);
    const tree = singleCellTree();
    const prims: VtPrimSource[] = [
      { kind: VtPrimKind.CAVITY, centre: [0.8, 0.8, 0.8], params: [0.1, 0.1, 0.1, 0.02], params2: [0.1, 0.02, 0, 0], lo: [0, 0, -10], hi: [1.6, 1.6, 10] },
    ];
    const kinds = [VtPrimKind.CLOUD, VtPrimKind.CLUSTER, VtPrimKind.HII, VtPrimKind.SHELL, VtPrimKind.PN, VtPrimKind.SUM];
    for (let i = 0; i < 150; i++) {
      const kind = kinds[i % kinds.length]!;
      const c: V3 = [0.15 + 1.3 * rnd(), 0.15 + 1.3 * rnd(), 0.15 + 1.3 * rnd()];
      const e = 0.01;
      prims.push({ kind, centre: c, params: [i, 4800, e, 0], params2: [1e-5, 1e-5, e, 1], lo: [c[0] - e, c[1] - e, c[2] - e], hi: [c[0] + e, c[1] + e, c[2] + e] });
    }
    const packed = attachPrims(tree, 0, prims);
    const words = new Uint32Array(packed.buffer);
    const prWord = tree.word(0, VtNodeWord.prims);
    const first = prWord & 0xfffff, count = prWord >>> 20;
    expect(first).toBe(0);
    expect(count).toBeGreaterThan(prims.length);
    expect(words[3]! & 0xff).toBe(VtPrimKind.CAVITY);

    const seenOrds: number[] = [];
    let groupHeaders = 0;
    for (let i = 0; i < count; i++) {
      const b = i * VT_PRIM_FLOATS;
      const flags = words[b + 3]!;
      const kind = flags & 0xff;
      if (kind === VtPrimKind.GROUP) {
        groupHeaders++;
        const r0 = packed[b + 16]!, skip = packed[b + 18]!, mask = packed[b + 19]!;
        expect(r0).toBeGreaterThan(0);
        expect(skip).toBeGreaterThanOrEqual(1);
        expect(i + 1 + skip).toBeLessThanOrEqual(count);
        expect(mask).toBeGreaterThan(0);
      } else {
        const ord = i === 0 ? 0 : (flags >>> 8) & 0xfff;
        seenOrds.push(ord);
        expect(packed[b]).toBeCloseTo(Math.fround(prims[ord]!.centre[0]), 6);
      }
    }
    expect(groupHeaders).toBeGreaterThan(10);
    expect([...seenOrds].sort((a, b) => a - b)).toEqual(prims.map((_, i) => i));

    const wgslRange = `struct Node { prims: u32 }
struct Prim { kind_flags: u32 }
@group(0) @binding(0) var<storage, read> vt_nodes: array<Node>;
@group(0) @binding(1) var<storage, read> vt_prims_buf: array<Prim>;
@group(0) @binding(2) var<storage, read_write> range_out: array<vec2u>;
${halo.slice(halo.indexOf('fn vt_prim_range'), halo.indexOf('// Local Bubble cavity'))}
@compute @workgroup_size(1) fn main() { range_out[0] = vt_hii_range(0u); }`;
    const nodeWords = Uint32Array.of(prWord);
    const flagOnly = Uint32Array.from({ length: count }, (_, i) => words[i * VT_PRIM_FLOATS + 3]!);
    const rangeOut = new Uint32Array(2);
    new WgslExec(new WgslParser().parse(wgslRange)).dispatchWorkgroups('main', 1, { 0: [nodeWords, flagOnly, rangeOut] });
    const [hStart, hCount] = rangeOut;
    let hiiInside = 0;
    for (let i = 0; i < count; i++) {
      const k = words[i * VT_PRIM_FLOATS + 3]! & 0xff;
      const inRange = i >= hStart! && i < hStart! + hCount!;
      if (k === VtPrimKind.HII) { expect(inRange).toBe(true); hiiInside++; }
      if (inRange) expect([VtPrimKind.HII, VtPrimKind.GROUP]).toContain(k);
    }
    expect(hiiInside).toBe(prims.filter(p => p.kind === VtPrimKind.HII).length);
  });

  const pc = 4800;
  const hiiFirst = 512, shellFirst = 2100, pnFirst = 3000;
  const kindCases: {
    name: string;
    mode?: number;
    build: () => { prims: VtPrimSource[]; tables: Float32Array; rays: RaySpec[] };
  }[] = [
      {
        name: 'PN',
        build: () => {
          const rnd = lcg(101);
          const T = makeTables(hiiFirst, 0);
          const prims: VtPrimSource[] = [];
          for (let i = 0; i < 180; i++) {
            const c: V3 = i < 12
              ? [0.8 + 0.0004 * (rnd() - 0.5), 0.8 + 0.0004 * (rnd() - 0.5), 0.65 + 0.025 * i]
              : [0.1 + 1.4 * rnd(), 0.1 + 1.4 * rnd(), 0.65 + 0.3 * rnd()];
            const rPc = i % 5 === 0 ? 18 : 0.4 + 0.4 * rnd();
            const e = 7 * rPc / pc;
            const row = pnFirst + i * VT_PN_ROWS;
            PnRows.writeSome({
              light: { high: 2 + (120 - i) * 0.1, hydrogen: 3 + (120 - i) * 0.15, low: 1.2, star: 0.4 },
              map: { x: 0, y: 0, n: 0, m: 0 },
              size: { grid: rPc, rms: 0.85 * rPc, outer: rPc, globules: 0 },
            }, T, row);
            prims.push({ kind: VtPrimKind.PN, centre: c, rows: fineCentre(c), params: [row, pc, e, 0], pad: 2.74 / 16, lo: [c[0] - e, c[1] - e, c[2] - e], hi: [c[0] + e, c[1] + e, c[2] + e] });
          }
          const rays = sampleRays(24, 201);
          rays.push({ o: [0.8, 0.8, -0.1], begin: 0, d: [0, 0, 1], t0: 0.05, t1: 1.8, fp0: 0.001, fpRate: 0.002 });
          return { prims, tables: T, rays };
        },
      },
      {
        name: 'PN screens',
        mode: 1,
        build: () => {
          const rnd = lcg(102);
          const T = makeTables(hiiFirst, 0);
          const prims: VtPrimSource[] = [];
          for (let i = 0; i < 180; i++) {
            const c: V3 = [0.1 + 1.4 * rnd(), 0.1 + 1.4 * rnd(), 0.65 + 0.3 * rnd()];
            const rPc = 0.5;
            const e = 7 * rPc / pc;
            const row = pnFirst + i * VT_PN_ROWS;
            PnRows.writeSome({
              light: { high: 4, hydrogen: 6, low: 2, star: 0.5 },
              map: { x: 0, y: 0, n: 0, m: 0 },
              size: { grid: rPc, rms: 0.85 * rPc, outer: rPc, globules: 0 },
            }, T, row);
            prims.push({ kind: VtPrimKind.PN, centre: c, rows: fineCentre(c), params: [row, pc, e, 0], pad: 2.74 / 16, lo: [c[0] - e, c[1] - e, c[2] - e], hi: [c[0] + e, c[1] + e, c[2] + e] });
          }
          return { prims, tables: T, rays: sampleRays(24, 202, 1) };
        },
      },
      {
        name: 'SHELL',
        build: () => {
          const rnd = lcg(103);
          const T = makeTables(hiiFirst, 0);
          const prims: VtPrimSource[] = [];
          for (let i = 0; i < 180; i++) {
            const c: V3 = i < 11
              ? [0.75 + 0.001 * (rnd() - 0.5), 0.75 + 0.001 * (rnd() - 0.5), 0.65 + 0.028 * i]
              : [0.1 + 1.4 * rnd(), 0.1 + 1.4 * rnd(), 0.65 + 0.3 * rnd()];
            const rPc = 15 + 20 * rnd();
            const e = 5 / Math.sqrt(3) * rPc / pc;
            const row = shellFirst + i * VT_SHELL_ROWS;
            ShellRows.writeSome({
              radii: { mean: rPc, least: 0.5 * rPc, most: 1.5 * rPc, behind: 0.02 },
              maps: { shapeX: 0, shapeY: 0, lightX: 0, lightY: 0 },
              size: { light: i % 4 === 0 ? 64 : 0, slope: 0.3, shape: i % 4 === 0 ? 64 : 0, strands: 0 },
              light: { hydrogen: 5 + i * 0.1, o3: 3, n2: 2, s2: 1.5 },
              field: { x: 0, y: 0, z: 1, along: 1 },
              phase: { x: 0.1, y: 0.2, z: 0.3, smooth: 0.8 },
            }, T, row);
            prims.push({ kind: VtPrimKind.SHELL, centre: c, rows: fineCentre(c), params: [row, pc, e, 0], lo: [c[0] - e, c[1] - e, c[2] - e], hi: [c[0] + e, c[1] + e, c[2] + e] });
          }
          const rays = sampleRays(24, 203);
          rays.push({ o: [0.75, 0.75, -0.1], begin: 0, d: [0, 0, 1], t0: 0.05, t1: 1.8, fp0: 0.001, fpRate: 0.002 });
          return { prims, tables: T, rays };
        },
      },
      {
        name: 'CLOUD',
        build: () => {
          const rnd = lcg(104);
          const T = makeTables(hiiFirst, 0);
          const prims: VtPrimSource[] = [];
          for (let i = 0; i < 180; i++) {
            const c: V3 = i < 10
              ? [0.6 + 0.005 * (rnd() - 0.5), 0.6 + 0.005 * (rnd() - 0.5), 0.22 + 0.08 * i]
              : [0.1 + 1.4 * rnd(), 0.1 + 1.4 * rnd(), 0.65 + 0.3 * rnd()];
            const sx = 0.008 + 0.01 * rnd(), sy = 0.006 + 0.01 * rnd(), sz = 0.007 + 0.008 * rnd();
            const r = Math.sqrt(30) * Math.max(sx, sy, sz);
            prims.push({
              kind: VtPrimKind.CLOUD,
              centre: c,
              rows: [[1 / sx, 0, 0], [0, 1 / sy, 0], [0, 0, 1 / sz]],
              params: [40 + i, 0.02, 1, 0],
              lo: [c[0] - r, c[1] - r, c[2] - r],
              hi: [c[0] + r, c[1] + r, c[2] + r],
            });
          }
          const rays = sampleRays(24, 204);
          rays.push({ o: [0.6, 0.6, 0.22], begin: 0, d: [0, 0, 1], t0: 0, t1: 1.6, fp0: 0.001, fpRate: 0.002 });
          return { prims, tables: T, rays };
        },
      },
      {
        name: 'CLUSTER',
        build: () => {
          const rnd = lcg(105);
          const T = makeTables(hiiFirst, 0);
          const prims: VtPrimSource[] = [];
          for (let i = 0; i < 180; i++) {
            const c: V3 = i < 22
              ? [0.9 + 0.003 * (rnd() - 0.5), 0.5 + 0.003 * (rnd() - 0.5), 0.2 + 0.05 * i]
              : [0.1 + 1.4 * rnd(), 0.1 + 1.4 * rnd(), 0.65 + 0.3 * rnd()];
            const ang = 0.7 * i;
            const ca = Math.cos(ang), sa = Math.sin(ang);
            const sx = 0.012, sy = 0.004, sz = 0.006;
            const r = Math.sqrt(30) * sx;
            prims.push({
              kind: VtPrimKind.CLUSTER,
              centre: c,
              rows: [[ca / sx, sa / sx, 0], [-sa / sy, ca / sy, 0], [0, 0, 1 / sz]],
              params: [200 + 5 * i, i % 64, 0.05, 0.2],
              params2: [0, 16, 0, 0],
              lo: [c[0] - r, c[1] - r, c[2] - r],
              hi: [c[0] + r, c[1] + r, c[2] + r],
            });
          }
          const rays = sampleRays(24, 205);
          rays.push({ o: [0.9, 0.5, -0.1], begin: 0, d: [0, 0, 1], t0: 0.05, t1: 1.8, fp0: 0.001, fpRate: 0.002 });
          return { prims, tables: T, rays };
        },
      },
      {
        name: 'HII',
        build: () => {
          const rnd = lcg(106);
          const count = 160;
          const T = makeTables(hiiFirst, count);
          const prims: VtPrimSource[] = [];
          for (let i = 0; i < count; i++) {
            const c: V3 = i < 9
              ? [0.45 + 0.002 * (rnd() - 0.5), 0.85 + 0.002 * (rnd() - 0.5), 0.3 + 0.1 * i]
              : [0.1 + 1.4 * rnd(), 0.1 + 1.4 * rnd(), 0.65 + 0.3 * rnd()];
            const rPc = 30 + 25 * rnd(), rMax = 1.6 * rPc;
            const hasGather = i % 3 === 1;
            const hasGiant = i % 4 === 2;
            const giantOff: V3 = hasGiant || hasGather ? [20, -15, 5] : [0, 0, 0];
            const wide = hasGiant ? 45 : hasGather ? 60 : 0;
            const pad = hasGather ? 15 : 0;
            const e = Math.max(1.2 * rMax, Math.hypot(...giantOff) + wide + pad) / pc;
            const sum = sumRecord([{ at: c, light: [2, 5, 3, 0.8, 1.5], radius: rPc / pc, core: 1 / pc, from: e, own: true }], 0);
            const row = hiiFirst + i * VT_HII_ROWS;
            HiiRows.writeSome({
              front: { radius: rPc, used: 4 + 0.2 * (count - i), absorbed: 0.75, widest: 0.85 * rMax },
              map: { x: 0, y: 0, size: i % 5 === 0 ? 64 : 0, core: 0.8 },
              cloud: { x: 0, y: 0, z: 0, sigma: 8 },
              light: { peak: 0.05, tau: 1e-3, line: 1.8, stars: 2.2 },
              giant: { x: giantOff[0], y: giantOff[1], z: giantOff[2], sigma: hasGather ? 18 : 15 },
              giantGas: { peak: hasGiant ? 0.04 : 0, radius: wide, through: hasGiant ? 0.35 : pad, within: 1.2 * rMax },
              craft: { block: 0, walls: 1, light: 1, stars: 2.2 },
              lines: { high: 0.8, low: 1.1, edge: 0.3, mean: 0.4 },
              place: { x: c[0], y: c[1], z: c[2], reach: 200 },
              own: { pc, system: 0, halo: 1, wall: 0.2 },
              sum: { held: 0, coming: 0, push: 0, drift: 0 },
              rim: { sulphur: 1, nitrogen: 1 },
            }, T, row);
            prims.push({
              kind: VtPrimKind.HII,
              centre: c,
              rows: sum.rows,
              params: [i, pc, e, 0],
              params2: sum.params,
              lo: [c[0] - e, c[1] - e, c[2] - e],
              hi: [c[0] + e, c[1] + e, c[2] + e],
            });
          }
          const rays = sampleRays(24, 206);
          rays.push({ o: [0.45, 0.85, -0.1], begin: 0, d: [0, 0, 1], t0: 0.05, t1: 1.8, fp0: 0.001, fpRate: 0.002 });
          return { prims, tables: T, rays };
        },
      },
      {
        name: 'SUM',
        build: () => {
          const rnd = lcg(107);
          const T = makeTables(hiiFirst, 0);
          const prims: VtPrimSource[] = [];
          for (let i = 0; i < 160; i++) {
            const c: V3 = i < 8
              ? [0.35 + 0.002 * (rnd() - 0.5), 0.35 + 0.002 * (rnd() - 0.5), 0.3 + 0.11 * i]
              : [0.1 + 1.4 * rnd(), 0.1 + 1.4 * rnd(), 0.65 + 0.3 * rnd()];
            prims.push(sumRecord([{ at: c, light: [1.5, 4 + 0.1 * i, 2.2, 0.5, 1.8], radius: 0.004, core: 0.0005, from: 0.01, own: false }], 0.006));
          }
          const rays = sampleRays(24, 207);
          rays.push({ o: [0.35, 0.35, -0.1], begin: 0, d: [0, 0, 1], t0: 0.05, t1: 1.8, fp0: 0.001, fpRate: 0.002 });
          return { prims, tables: T, rays };
        },
      },
      {
        name: 'MIXED',
        build: () => {
          const rnd = lcg(108);
          const hiiCount = 35;
          const T = makeTables(hiiFirst, hiiCount);
          const prims: VtPrimSource[] = [
            { kind: VtPrimKind.CAVITY, centre: [0.8, 0.8, 0.8], params: [0.1, 0.1, 0.1, 0.02], params2: [0.1, 0.02, 0, 0], lo: [0, 0, -10], hi: [1.6, 1.6, 10] },
          ];
          for (let i = 0; i < 30; i++) {
            const c: V3 = [0.1 + 1.4 * rnd(), 0.1 + 1.4 * rnd(), 0.65 + 0.3 * rnd()];
            const s = 0.007, r = Math.sqrt(30) * s;
            prims.push({ kind: VtPrimKind.CLOUD, centre: c, rows: [[1 / s, 0, 0], [0, 1 / s, 0], [0, 0, 1 / s]], params: [30, 0.02, 1, 0], lo: [c[0] - r, c[1] - r, c[2] - r], hi: [c[0] + r, c[1] + r, c[2] + r] });
          }
          for (let i = 0; i < 30; i++) {
            const c: V3 = [0.1 + 1.4 * rnd(), 0.1 + 1.4 * rnd(), 0.65 + 0.3 * rnd()];
            const s = 0.008, r = Math.sqrt(30) * s;
            prims.push({ kind: VtPrimKind.CLUSTER, centre: c, rows: [[1 / s, 0, 0], [0, 1 / s, 0], [0, 0, 1 / s]], params: [200, i, 0, 0], params2: [0, 0, 0, 0], lo: [c[0] - r, c[1] - r, c[2] - r], hi: [c[0] + r, c[1] + r, c[2] + r] });
          }
          for (let i = 0; i < hiiCount; i++) {
            const c: V3 = [0.1 + 1.4 * rnd(), 0.1 + 1.4 * rnd(), 0.65 + 0.3 * rnd()];
            const rPc = 25, rMax = 40, e = 1.2 * rMax / pc, row = hiiFirst + i * VT_HII_ROWS;
            const sum = sumRecord([{ at: c, light: [2, 5, 3, 1, 1.5], radius: rPc / pc, core: 1 / pc, from: e, own: true }], 0);
            HiiRows.writeSome({
              front: { radius: rPc, used: 3, absorbed: 0.75, widest: 34 }, map: { x: 0, y: 0, size: 0, core: 0.8 },
              cloud: { x: 0, y: 0, z: 0, sigma: 8 }, light: { peak: 0.04, tau: 1e-3, line: 1.8, stars: 2 },
              giant: { x: 0, y: 0, z: 0, sigma: 15 }, giantGas: { peak: 0, radius: 0, through: 0, within: 48 },
              craft: { block: 0, walls: 1, light: 1, stars: 2 }, lines: { high: 1, low: 1, edge: 0.3, mean: 0.4 },
              place: { x: c[0], y: c[1], z: c[2], reach: 180 }, own: { pc, system: 0, halo: 1, wall: 0.2 },
              sum: { held: 0, coming: 0, push: 0, drift: 0 }, rim: { sulphur: 1, nitrogen: 1 },
            }, T, row);
            prims.push({ kind: VtPrimKind.HII, centre: c, rows: sum.rows, params: [i, pc, e, 0], params2: sum.params, lo: [c[0] - e, c[1] - e, c[2] - e], hi: [c[0] + e, c[1] + e, c[2] + e] });
          }
          for (let i = 0; i < 40; i++) {
            const c: V3 = [0.1 + 1.4 * rnd(), 0.1 + 1.4 * rnd(), 0.65 + 0.3 * rnd()];
            const rPc = 20, e = 5 / Math.sqrt(3) * rPc / pc, row = shellFirst + i * VT_SHELL_ROWS;
            ShellRows.writeSome({
              radii: { mean: rPc, least: 10, most: 30, behind: 0 }, maps: { shapeX: 0, shapeY: 0, lightX: 0, lightY: 0 },
              size: { light: 0, slope: 0.2, shape: 0, strands: 0 }, light: { hydrogen: 5, o3: 3, n2: 2, s2: 1 },
              field: { x: 0, y: 0, z: 1, along: 1 }, phase: { x: 0, y: 0, z: 0, smooth: 0.5 },
            }, T, row);
            prims.push({ kind: VtPrimKind.SHELL, centre: c, rows: fineCentre(c), params: [row, pc, e, 0], lo: [c[0] - e, c[1] - e, c[2] - e], hi: [c[0] + e, c[1] + e, c[2] + e] });
          }
          for (let i = 0; i < 60; i++) {
            const c: V3 = [0.1 + 1.4 * rnd(), 0.1 + 1.4 * rnd(), 0.65 + 0.3 * rnd()];
            const rPc = 0.6, e = 7 * rPc / pc, row = pnFirst + i * VT_PN_ROWS;
            PnRows.writeSome({ light: { high: 3, hydrogen: 4, low: 2, star: 0.5 }, map: { x: 0, y: 0, n: 0, m: 0 }, size: { grid: rPc, rms: 0.85 * rPc, outer: rPc, globules: 0 } }, T, row);
            prims.push({ kind: VtPrimKind.PN, centre: c, rows: fineCentre(c), params: [row, pc, e, 0], pad: 2.74 / 16, lo: [c[0] - e, c[1] - e, c[2] - e], hi: [c[0] + e, c[1] + e, c[2] + e] });
          }
          for (let i = 0; i < 30; i++) {
            const c: V3 = [0.1 + 1.4 * rnd(), 0.1 + 1.4 * rnd(), 0.65 + 0.3 * rnd()];
            prims.push(sumRecord([{ at: c, light: [1.5, 4, 2, 0.5, 1.5], radius: 0.004, core: 0.0005, from: 0.01, own: false }], 0.005));
          }
          return { prims, tables: T, rays: sampleRays(24, 208) };
        },
      },
    ];

  for (const c of kindCases) {
    it(`matches ungrouped light to 1e-5, preserves order and glows, and cuts reads (${c.name})`, () => {
      const { prims, tables, rays } = c.build();
      const oldTree = singleCellTree();
      const oldBuf = packUngrouped(oldTree, prims);
      const newTree = singleCellTree();
      const newBuf = attachPrims(newTree, 0, prims);

      const oldRun = runShaderOnPrims(oldTree, oldBuf, tables, rays, 0);
      const newRun = runShaderOnPrims(newTree, newBuf, tables, rays, 0);

      let oldKindReads = 0, newKindReads = 0, litCount = 0;
      rays.forEach((r, idx) => {
        const a = oldRun.results[idx]!;
        const b = newRun.results[idx]!;
        oldKindReads += a.readsByKind;
        newKindReads += b.readsByKind;
        expect(b.tau, `${c.name} ray ${idx} tau (ordering check >= 0)`).toBeGreaterThanOrEqual(0);
        expect(Math.abs(b.tau - a.tau), `${c.name} ray ${idx} tau`).toBeLessThan(1e-5 * Math.max(1, a.tau));
        expect(b.asks, `${c.name} ray ${idx} ks_node_asks`).toBe(a.asks);
        expect(b.glows, `${c.name} ray ${idx} glows`).toBe(a.glows);
        expect(b.nebs, `${c.name} ray ${idx} nebs`).toBe(a.nebs);
        expect(b.screens, `${c.name} ray ${idx} screens`).toBe(a.screens);
        expect(b.hii, `${c.name} ray ${idx} hii`).toBe(a.hii);
        expect(b.gk, `${c.name} ray ${idx} gk`).toBe(a.gk);
        expect(b.primHits, `${c.name} ray ${idx} vt_prims count`).toBe(a.primHits);
        if (a.screens > 0) {
          expect(b.scrRange[0]).toBeCloseTo(a.scrRange[0], 5);
          expect(b.scrRange[1]).toBeCloseTo(a.scrRange[1], 5);
        }
        if (a.primHits > 0) {
          expect(b.hitRange[0]).toBeCloseTo(a.hitRange[0], 5);
          expect(b.hitRange[1]).toBeCloseTo(a.hitRange[1], 5);
        }
        if (a.light[0] + a.light[1] + a.light[2] > 0) litCount++;
        expectCloseLight(b.light, a.light, `${c.name} ray ${idx}`);

        if (c.name === 'CLOUD' || c.name === 'CLUSTER') {
          const empty = { dims: [1, 1, 1] as V3, data: new Float32Array(4) };
          const makeTwin = (tr: VtTree, pb: Float32Array) => new VtTwin({
            systems: tr.systemBuffer(), nodes: tr.nodeBuffer(), prims: pb, tables,
            frame: { pix: [0.002, 1e-7, 0, 0], systems: 1 }, atlas: { c0: empty, c1: empty, c2: empty },
            gas: { levels: 1, texel: () => [0, 0, 0, 0] },
          } as unknown as VtTwinTree);
          const span = { t0: r.t0, t1: r.t1, n: 1, sys: [0], node: [0], kappaMax: 0, kappaMin: 0, emisMax: 0, stepDust: 0, stepStar: 0, level: 0, prims: [0, 0] as [number, number] };
          const vr = { o: r.o, t0: r.begin, d: r.d, t1: 1e20, fp0: r.fp0, fpRate: r.fpRate, jitter: 0.5 };
          const hOld = makeTwin(oldTree, oldBuf).vtPrims(span, vr);
          const hNew = makeTwin(newTree, newBuf).vtPrims(span, vr);
          expect(hNew.length).toBe(hOld.length);
          for (let h = 0; h < hOld.length; h++) {
            expect(hNew[h]!.t).toBeCloseTo(hOld[h]!.t, 5);
            expect(hNew[h]!.tauV).toBeCloseTo(hOld[h]!.tauV, 5);
            expect(hNew[h]!.jRec).toBeCloseTo(hOld[h]!.jRec, 5);
          }
        }
      });

      expect(litCount + (c.name === 'CLOUD' ? 1 : 0), `${c.name} had active hits`).toBeGreaterThan(0);
      expect(newKindReads, `${c.name} kind reads dropped sharply`).toBeLessThan(oldKindReads / 5);
      const oldTotalEvents = oldRun.events!.spans[0]!.reads.length;
      const newTotalEvents = newRun.events!.spans[0]!.reads.length;
      expect(newTotalEvents, `${c.name} total buffer reads (headers + prims)`).toBeLessThan(oldTotalEvents / 3);
    });
  }

  it('never misses a record sitting on the outer boundary of a group bound', () => {
    const pc = 4800, hiiFirst = 512, shellFirst = 2100, pnFirst = 3000;
    const T = makeTables(hiiFirst, 1);
    const prims: VtPrimSource[] = [];
    const rnd = lcg(999);
    for (let i = 0; i < 20; i++) {
      const c: V3 = [0.15 + 1.2 * rnd(), 0.15 + 1.2 * rnd(), 0.15 + 1.2 * rnd()];
      const rPc = 0.3, e = 7 * rPc / pc, row = pnFirst + i * VT_PN_ROWS;
      PnRows.writeSome({ light: { high: 1, hydrogen: 1, low: 1, star: 0.1 }, map: { x: 0, y: 0, n: 0, m: 0 }, size: { grid: rPc, rms: 0.85 * rPc, outer: rPc, globules: 0 } }, T, row);
      prims.push({ kind: VtPrimKind.PN, centre: c, rows: fineCentre(c), params: [row, pc, e, 0], pad: 2.74 / 16, lo: [c[0] - e, c[1] - e, c[2] - e], hi: [c[0] + e, c[1] + e, c[2] + e] });
    }

    const pnC: V3 = [0.38, 0.38, 0.95], pnR = 0.6, pnE = 7 * pnR / pc, pnRow = pnFirst + 30 * VT_PN_ROWS;
    PnRows.writeSome({ light: { high: 10, hydrogen: 15, low: 5, star: 4 }, map: { x: 0, y: 0, n: 0, m: 0 }, size: { grid: pnR, rms: 1.5 * pnR, outer: pnR, globules: 0 } }, T, pnRow);
    prims.push({ kind: VtPrimKind.PN, centre: pnC, rows: fineCentre(pnC), params: [pnRow, pc, pnE, 0], pad: 2.74 / 16, lo: [pnC[0] - pnE, pnC[1] - pnE, pnC[2] - pnE], hi: [pnC[0] + pnE, pnC[1] + pnE, pnC[2] + pnE] });

    const shC: V3 = [1.1, 0.3, 1.05], shR = 35, shE = 5 / Math.sqrt(3) * shR / pc;
    ShellRows.writeSome({
      radii: { mean: shR, least: 0.5 * shR, most: 1.5 * shR, behind: 0 },
      maps: { shapeX: 0, shapeY: 0, lightX: 0, lightY: 0 },
      size: { light: 0, slope: 0.2, shape: 0, strands: 0 },
      light: { hydrogen: 20, o3: 10, n2: 8, s2: 4 },
      field: { x: 0, y: 0, z: 1, along: 1 },
      phase: { x: 0, y: 0, z: 0, smooth: 1 },
    }, T, shellFirst);
    prims.push({ kind: VtPrimKind.SHELL, centre: shC, rows: fineCentre(shC), params: [shellFirst, pc, shE, 0], lo: [shC[0] - shE, shC[1] - shE, shC[2] - shE], hi: [shC[0] + shE, shC[1] + shE, shC[2] + shE] });

    const clC: V3 = [0.3, 1.15, 0.7], sx = 0.02, sy = 0.002, sz = 0.002;
    const ca = Math.SQRT1_2, sa = Math.SQRT1_2, clR = Math.sqrt(30) * sx;
    prims.push({
      kind: VtPrimKind.CLUSTER,
      centre: clC,
      rows: [[ca / sx, sa / sx, 0], [-sa / sy, ca / sy, 0], [0, 0, 1 / sz]],
      params: [500, 1, 0, 0],
      params2: [0, 9, 0, 0],
      lo: [clC[0] - clR, clC[1] - clR, clC[2] - clR],
      hi: [clC[0] + clR, clC[1] + clR, clC[2] + clR],
    });

    const hiiC: V3 = [1.15, 1.15, 0.6], giantOff: V3 = [120, 0, 0], gSig = 25, gWide = 3 * gSig;
    const hiiE = (Math.hypot(...giantOff) + gWide) / pc;
    const hiiSum = sumRecord([{ at: hiiC, light: [2, 5, 3, 1, 2], radius: 20 / pc, core: 1 / pc, from: hiiE, own: true }], 0);
    HiiRows.writeSome({
      front: { radius: 20, used: 5, absorbed: 0.75, widest: 30 },
      map: { x: 0, y: 0, size: 0, core: 0.8 },
      cloud: { x: 0, y: 0, z: 0, sigma: 8 },
      light: { peak: 0.05, tau: 1e-3, line: 1.8, stars: 2 },
      giant: { x: giantOff[0], y: giantOff[1], z: giantOff[2], sigma: gSig },
      giantGas: { peak: 0.08, radius: gWide, through: 0.9, within: 40 },
      craft: { block: 0, walls: 1, light: 1, stars: 2 },
      lines: { high: 1, low: 1, edge: 0.3, mean: 0.4 },
      place: { x: hiiC[0], y: hiiC[1], z: hiiC[2], reach: 200 },
      own: { pc, system: 0, halo: 1, wall: 0.2 },
      sum: { held: 0, coming: 0, push: 0, drift: 0 },
      rim: { sulphur: 1, nitrogen: 1 },
    }, T, hiiFirst);
    prims.push({ kind: VtPrimKind.HII, centre: hiiC, rows: hiiSum.rows, params: [0, pc, hiiE, 0], params2: hiiSum.params, lo: [hiiC[0] - hiiE, hiiC[1] - hiiE, hiiC[2] - hiiE], hi: [hiiC[0] + hiiE, hiiC[1] + hiiE, hiiC[2] + hiiE] });

    const fpAt = (t: number) => 0.001 + 0.004 * t;
    const fpPn = fpAt(pnC[2]);
    const pnGrazingOff = 0.998 * Math.sqrt((1.5 * pnR / pc) ** 2 * 10 + 7.5 * fpPn * fpPn);
    const shAxialReach = Math.sqrt(10 * (shR / pc) ** 2 + 7.5 * fpAt(shC[2]) ** 2);
    const traceCl = 1 / (sx * sx) + 1 / (sy * sy) + 1 / (sz * sz);
    const softCl = 1 / (1 + (0.25 / 3) * fpAt(clC[2]) ** 2 * traceCl);
    const clLongReach = 0.995 * sx * Math.sqrt(30 / softCl);
    const giantCentreX = hiiC[0] + giantOff[0] / pc;
    const giantEdgeX = giantCentreX + 0.995 * Math.sqrt(16 * ((gSig / pc) ** 2 + 0.25 * fpAt(hiiC[2]) ** 2));

    const boundaryRays: RaySpec[] = [
      { o: [pnC[0] + pnGrazingOff, pnC[1], 0], begin: 0, d: [0, 0, 1], t0: 0.1, t1: 1.4, fp0: 0.001, fpRate: 0.004 },
      { o: [pnC[0], pnC[1], 0], begin: 0, d: [0, 0, 1], t0: 0.1, t1: pnC[2] - 0.99 * Math.sqrt(7.5) * fpPn, fp0: 0.001, fpRate: 0.004 },
      { o: [shC[0], shC[1], 0], begin: 0, d: [0, 0, 1], t0: 0.1, t1: shC[2] - 0.995 * shAxialReach, fp0: 0.001, fpRate: 0.004 },
      { o: [clC[0] + ca * clLongReach, clC[1] + sa * clLongReach, 0], begin: 0, d: [0, 0, 1], t0: 0.1, t1: 1.4, fp0: 0.001, fpRate: 0.004 },
      { o: [giantEdgeX, hiiC[1], 0], begin: 0, d: [0, 0, 1], t0: 0.1, t1: 1.4, fp0: 0.001, fpRate: 0.004 },
    ];

    const oldTree = singleCellTree();
    const oldBuf = packUngrouped(oldTree, prims);
    const newTree = singleCellTree();
    const newBuf = attachPrims(newTree, 0, prims);
    expect(newTree.word(0, VtNodeWord.prims) >>> 20).toBeGreaterThan(prims.length);

    const oldRun = runShaderOnPrims(oldTree, oldBuf, T, boundaryRays);
    const newRun = runShaderOnPrims(newTree, newBuf, T, boundaryRays);

    boundaryRays.forEach((_, i) => {
      const a = oldRun.results[i]!, b = newRun.results[i]!;
      const active = a.light[0] + a.light[1] + a.light[2] + (a.screens > 0 ? a.tau : 0);
      expect(active, `boundary ray ${i} actually touches the target prim`).toBeGreaterThan(0);
      expect(b.asks, `boundary ray ${i} asks`).toBe(a.asks);
      expect(b.glows, `boundary ray ${i} glows`).toBe(a.glows);
      expect(b.nebs, `boundary ray ${i} nebs`).toBe(a.nebs);
      expect(b.screens, `boundary ray ${i} screens`).toBe(a.screens);
      expect(Math.abs(b.tau - a.tau), `boundary ray ${i} tau`).toBeLessThan(1e-6);
      expectCloseLight(b.light, a.light, `boundary ray ${i}`);
    });
  });

  it('skips non-flow groups in fl_span and keeps crossing stored flows', () => {
    const rnd = lcg(77);
    const prims: VtPrimSource[] = [];
    for (let i = 0; i < 40; i++) {
      const c: V3 = [0.1 + 1.3 * rnd(), 0.1 + 1.3 * rnd(), 0.1 + 1.3 * rnd()];
      prims.push({ kind: VtPrimKind.PN, centre: c, params: [i, 4800, 0.002, 0], lo: [c[0] - 0.002, c[1] - 0.002, c[2] - 0.002], hi: [c[0] + 0.002, c[1] + 0.002, c[2] + 0.002] });
    }
    prims.push({ kind: VtPrimKind.FLOW, centre: [0.8, 0.8, 0.8], params: [0, 0, 0, 0], lo: [0.75, 0.75, 0.75], hi: [0.85, 0.85, 0.85] });
    const plan = orderCellPrims(prims, 1.6);
    expect(plan.entries.some(e => e.prim.kind === VtPrimKind.GROUP)).toBe(true);

    const tree = singleCellTree();
    const buf = attachPrims(tree, 0, prims);
    const count = tree.word(0, VtNodeWord.prims) >>> 20;

    const stub = `
alias Light = vec3f;
struct Obs { screen_cfg: vec4f }
struct VtSpan { t0: f32, t1: f32, n: u32, node: array<u32, 4> }
struct VtPrim { centre: vec3f, kind_flags: u32, rows: mat3x3f, params: vec4f, params2: vec4f }
@group(0) @binding(0) var<storage, read> vt_prims_buf: array<VtPrim>;
@group(0) @binding(1) var<storage, read_write> out_fl: array<u32>;
var<private> obs: Obs;
var<private> reads: u32;
fn l_zero() -> vec3f { return vec3f(0.0); }
fn l_cluster(tag: u32) -> vec3f { return vec3f(1.0); }
fn vt_prim_range(n: u32) -> vec2u { return vec2u(0u, ${count}u); }
`;
    const flBody = flow
      .replace(new RegExp(`^@group\\(1\\) @binding\\(${VT_FLOW_BINDINGS.flows}\\).*$`, 'm'), 'var<private> vt_flows: array<VtFlow, 32>;')
      .replace(/^@group\(1\).*$/gm, '')
      .replace(/^(fn fl_decode[\s\S]*)$/m, '')
      .replace('let q = vt_prims_buf[pr.x + i];', 'reads += 1u; let q = vt_prims_buf[pr.x + i];')
      .replace('atomicAdd(&vt_stats.overlap_drop, 1u); ', '');
    const code = `${stub}\n${flBody}
@compute @workgroup_size(1) fn main() {
  vt_flows[0].c0 = vec4f(8.0, 8.0, 8.0, 1.0);
  vt_flows[0].bx = vec4f(16.0, 0.0, 0.0, 16.0);
  vt_flows[0].by = vec4f(0.0, 16.0, 0.0, 16.0);
  vt_flows[0].bz = vec4f(0.0, 0.0, 16.0, 16.0);
  vt_flows[0].light = vec4f(0.0, 1.0, 0.0, 0.0625);
  fl_d = vec2f(0.0, 0.0);
  var s: VtSpan; s.t0 = 0.0; s.t1 = 3.0; s.n = 1u; s.node[0] = 0u;
  reads = 0u;
  fl_span(s);
  out_fl[0] = fl_n;
  out_fl[1] = reads;
}`;
    const outFl = new Uint32Array(2);
    new WgslExec(new WgslParser().parse(code)).dispatchWorkgroups('main', 1, { 0: [buf, outFl] });
    expect(outFl[0]).toBe(1);
    expect(outFl[1]).toBeLessThan(20);
  });

  it('preserves VT_SHARED glow order when a large H II region follows earlier kinds and compiles all studied-nebula marches', () => {
    const pc = 4800, hiiFirst = 512, shellFirst = 2100;
    const hiiCount = 8;
    const T = makeTables(hiiFirst, hiiCount);
    const prims: VtPrimSource[] = [];
    for (let i = 0; i < 20; i++) {
      const c: V3 = [0.2 + 0.05 * i, 0.2, 0.5];
      const rPc = 15, e = 5 / Math.sqrt(3) * rPc / pc, row = shellFirst + i * VT_SHELL_ROWS;
      ShellRows.writeSome({
        radii: { mean: rPc, least: 8, most: 22, behind: 0 }, maps: { shapeX: 0, shapeY: 0, lightX: 0, lightY: 0 },
        size: { light: 0, slope: 0.2, shape: 0, strands: 0 }, light: { hydrogen: 2, o3: 1, n2: 1, s2: 0.5 },
        field: { x: 0, y: 0, z: 1, along: 1 }, phase: { x: 0, y: 0, z: 0, smooth: 0.5 },
      }, T, row);
      prims.push({ kind: VtPrimKind.SHELL, centre: c, rows: fineCentre(c), params: [row, pc, e, 0], lo: [c[0] - e, c[1] - e, c[2] - e], hi: [c[0] + e, c[1] + e, c[2] + e] });
    }
    for (let i = 0; i < hiiCount; i++) {
      const c: V3 = [0.8, 0.8, 0.3 + 0.1 * i];
      const isLarge = i === 6;
      const rPc = isLarge ? 1300 : 25;
      const rMax = 1.6 * rPc, e = 1.2 * rMax / pc, row = hiiFirst + i * VT_HII_ROWS;
      const sum = sumRecord([{ at: c, light: [2, 5, 3, 1, 1.5], radius: rPc / pc, core: 1 / pc, from: e, own: true }], 0);
      HiiRows.writeSome({
        front: { radius: rPc, used: isLarge ? 25 : 4, absorbed: 0.75, widest: 0.85 * rMax },
        map: { x: 0, y: 0, size: 0, core: 0.8 },
        cloud: { x: 0, y: 0, z: 0, sigma: 8 },
        light: { peak: 0.04, tau: 1e-3, line: 1.8, stars: 1.5 },
        giant: { x: 0, y: 0, z: 0, sigma: 15 },
        giantGas: { peak: 0, radius: 0, through: 0, within: 1.2 * rMax },
        craft: { block: 0, walls: 1, light: 1, stars: 1.5 },
        lines: { high: isLarge ? 6.0 : 0.3 + 0.1 * i, low: isLarge ? 0.1 : 2.5 - 0.1 * i, edge: 0.3, mean: 0.4 },
        place: { x: c[0], y: c[1], z: c[2], reach: 200 },
        own: { pc, system: 0, halo: 1, wall: 0.2 },
        sum: { held: 0, coming: 0, push: 0, drift: 0 },
        rim: { sulphur: isLarge ? 4.0 : 0.5, nitrogen: 1 },
      }, T, row);
      prims.push({ kind: VtPrimKind.HII, centre: c, rows: sum.rows, params: [i, pc, e, 0], params2: sum.params, lo: [c[0] - e, c[1] - e, c[2] - e], hi: [c[0] + e, c[1] + e, c[2] + e] });
    }
    const rays: RaySpec[] = [{ o: [0.8, 0.8, -0.1], begin: 0, d: [0, 0, 1], t0: 0.05, t1: 1.6, fp0: 0.001, fpRate: 0.002 }];
    const oldTree = singleCellTree(), oldBuf = packUngrouped(oldTree, prims);
    const newTree = singleCellTree(), newBuf = attachPrims(newTree, 0, prims);
    const oldRes = runShaderOnPrims(oldTree, oldBuf, T, rays).results[0]!;
    const newRes = runShaderOnPrims(newTree, newBuf, T, rays).results[0]!;
    expectCloseLight(newRes.light, oldRes.light, 'large H II after SHELLs');

    const parser = new WgslParser();
    for (const [name, wgsl] of Object.entries(studies())) {
      expect(parser.parse(wgsl).length, name).toBeGreaterThan(0);
    }
  });
});
