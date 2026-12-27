// Twin: engine/volume/sample-twin.ts. Layouts: engine/volume/layout.ts.

const VT_DUST:  u32 = 1u;
const VT_STAR:  u32 = 2u;
const VT_NEB:   u32 = 4u;
const VT_GAMER: u32 = 16u;
const VT_HI:    u32 = 32u;
const VT_MAX_OVERLAP: u32 = 4u;

const VT_CELL0: f32 = 0.8;          // universe/web/clipmap.ts CLIPMAP_CELL (unit test asserts)
const VT_INTERIOR: f32 = 16.0;
const VT_STORED: u32 = 18u;
const VT_FLAT_STORED_Z: u32 = 6u;
const VT_LEVEL_BIAS: i32 = 32;
const VT_NO_PARENT: u32 = 0xFFFFFFu;
const VT_NO_SLOT: u32 = 0xFFFFFu;
const VT_SLOT_MASK: u32 = 0xFFFFFu;
const VT_FLAT: u32 = 0x400000u;
const VT_RESIDENT: u32 = 0x800000u;
const VT_EMPTY: u32 = 0x1000000u;
const VT_BOUNDED: u32 = 0x4000000u;
const VT_BOUND_FP: f32 = 0.5;
const VT_NONE: u32 = 0xFFFFFFFFu;
// rows of VT_FRAME: written by tools/rows/write.mjs, do not edit
const VT_FRAME_ROWS: u32 = 14u;
const VT_FRAME_GAMER: u32 = 0u;  // all, one, two, three
const VT_FRAME_STEPS: u32 = 1u;  // least, hydrogen
const VT_FRAME_EXT_LEAST: u32 = 2u;  // r, g, b
const VT_FRAME_EXT_MOST: u32 = 3u;  // r, g, b
const VT_FRAME_REGIONS: u32 = 4u;  // first, seats, list, shares
const VT_FRAME_PLACES: u32 = 5u;  // 8 rows
const VT_FRAME_SHELLS: u32 = 13u;  // least
// end of the rows of VT_FRAME
// rows of VT_SYS: written by tools/rows/write.mjs, do not edit
const VT_SYS_ROWS: u32 = 227u;
const VT_SYS_FIELD_SCALE: u32 = 0u;  // 1 row
const VT_SYS_FIELD_SHAPE: u32 = 1u;  // 1 row
const VT_SYS_FIELD_PHASE: u32 = 2u;  // 1 row
const VT_SYS_FIELD_AMP: u32 = 3u;  // 4 rows
const VT_SYS_FIELD_GAMER: u32 = 7u;  // 1 row
const VT_SYS_SHEAR: u32 = 8u;  // 4 rows
const VT_SYS_MISC: u32 = 12u;  // winding, shearRadius, kpcPerUnit, localPerWorld
const VT_SYS_GEOM: u32 = 13u;  // rMin, lnSpan, nR, lifted
const VT_SYS_DIG: u32 = 14u;  // height, calmLoss, rootLevel, maxLevel
const VT_SYS_HALO: u32 = 15u;  // radius, plane, height, extent
const VT_SYS_NEB: u32 = 16u;  // hiiU, hiiAge, digU, digAge
const VT_SYS_HEIGHTS: u32 = 17u;  // 128 rows
const VT_SYS_COMP: u32 = 145u;  // 24 rows
const VT_SYS_BANDS: u32 = 169u;  // 5 rows
const VT_SYS_COLOUR: u32 = 174u;  // 4 rows
const VT_SYS_HII: u32 = 178u;  // near, reach, light
const VT_SYS_ANCHOR: u32 = 179u;  // 45 rows
const VT_SYS_CELL: u32 = 224u;  // x, y, z
const VT_SYS_CELL_REST: u32 = 225u;  // x, y, z
const VT_SYS_AFAR: u32 = 226u;  // back, gone
// end of the rows of VT_SYS
// rows of VT_PART: written by tools/rows/write.mjs, do not edit
const VT_PART_ROWS: u32 = 6u;
const VT_PART_FROM: u32 = 0u;  // 4 rows
const VT_PART_INFO: u32 = 4u;  // layer, flags, block, count
const VT_PART_GEOM: u32 = 5u;  // length, amplitude
// end of the rows of VT_PART
// rows of VT_BAND: written by tools/rows/write.mjs, do not edit
const VT_BAND_ROWS: u32 = 5u;
const VT_BAND_EXT: u32 = 0u;  // r, g, b, dust
const VT_BAND_ALBEDO: u32 = 1u;  // r, g, b, more
const VT_BAND_PHASE: u32 = 2u;  // r, g, b
const VT_BAND_WARM: u32 = 3u;  // none, power, pah, on
const VT_BAND_LINE: u32 = 4u;  // boost, r, g, b
// end of the rows of VT_BAND
// rows of GAS_BLOCK: written by tools/rows/write.mjs, do not edit
const GAS_BLOCK_ROWS: u32 = 149u;
const GAS_BLOCK_PARAMS: u32 = 0u;  // 133 rows
const GAS_BLOCK_HYDROGEN: u32 = 133u;  // 16 rows
// end of the rows of GAS_BLOCK
// rows of GAS_PARAM: written by tools/rows/write.mjs, do not edit
const GAS_PARAM_ROWS: u32 = 133u;
const GAS_PARAM_GEOM: u32 = 0u;  // rMin, lnSpan, nR, nPhi
const GAS_PARAM_BUBBLE0: u32 = 1u;  // x, y, z, radius
const GAS_PARAM_BUBBLE1: u32 = 2u;  // north, south, shell, on
const GAS_PARAM_MISC: u32 = 3u;  // lifted, driving, digHeight, digShare
const GAS_PARAM_PROFILE: u32 = 4u;  // 128 rows
const GAS_PARAM_CLOUDS: u32 = 132u;  // count, halpha, warm, near
// end of the rows of GAS_PARAM
// rows of VT_EYE: written by tools/rows/write.mjs, do not edit
const VT_EYE_ROWS: u32 = 3u;
const VT_EYE_AXIS: u32 = 0u;  // x, y, packing, far
const VT_EYE_TOWARD: u32 = 1u;  // x, y, packing, gasMass
const VT_EYE_EYE: u32 = 2u;  // x, y, z
// end of the rows of VT_EYE
const VT_MAX_COMP: u32 = 4u;
const VT_GAS_TABLE: i32 = 64;
const VT_ANCHOR_LEVEL: i32 = 20;
const VT_CELL_BIAS: i32 = 0x40000000;
// rows of HII: written by tools/rows/write.mjs, do not edit
const HII_ROWS: u32 = 12u;
const HII_FRONT: u32 = 0u;  // radius, used, absorbed, widest
const HII_MAP: u32 = 1u;  // x, y, size, core
const HII_CLOUD: u32 = 2u;  // x, y, z, sigma
const HII_LIGHT: u32 = 3u;  // peak, tau, line, stars
const HII_GIANT: u32 = 4u;  // x, y, z, sigma
const HII_GIANT_GAS: u32 = 5u;  // peak, radius, through, within
const HII_CRAFT: u32 = 6u;  // block, walls, light, stars
const HII_LINES: u32 = 7u;  // high, low, edge, mean
const HII_PLACE: u32 = 8u;  // x, y, z, reach
const HII_OWN: u32 = 9u;  // pc, system, halo, wall
const HII_SUM: u32 = 10u;  // held, coming, push, drift
const HII_RIM: u32 = 11u;  // sulphur, nitrogen
// end of the rows of HII
const VT_FLAG_COUNT: u32 = 0x80000000u;

struct VtSystem {
  local_from_view: mat4x3f,
  view_from_local: mat4x3f,
  aabb_lo: vec4f,
  aabb_hi: vec4f,            // xyz, w = kpc per local unit
  root: vec4u,
  root_lo: vec4i,
  tables: vec4u,             // x system table row, y first row of the eye's table (starlight-view.wgsl), z prim offset, w flags (x: content max level in bits 0..7)
  key: vec4u,                // layout.ts VtKey, of its carried gas: whether its young need no weight, one over all of it (a float's bits, negative where the stars stay), reach (a float's bits), level + VT_LEVEL_BIAS (0: none)
}
struct VtNode {
  cell: vec4i,
  child: u32,
  dust: u32,        // slot word: 0..19 slot (VT_NO_SLOT = inherit), 20..21 sub, 22 flat, 23 resident, 24 empty, 25 refine
  star: u32,
  spare: u32,       // its brick of carried gas + 1 (carried.wgsl), 0: none
  prims: u32,       // first (20 bits) | count (12 bits) into vt_prims
  kappa: u32,
  emis: u32,
  curv: u32,
  scale_dust: f32,
  scale_star: f32,
  stats: u32,
  stars: u32,
  sum: vec4u,
}
struct VtPrim {
  centre: vec3f, kind_flags: u32,  // kind in bits 0..7 (layout.ts VtPrimKind)
  rows: mat3x3f,
  params: vec4f,
  params2: vec4f,
}
struct VtFrame {
  bands: vec4u,
  pix: vec4f,
  epoch: vec4u,
}
struct VtStats {
  content_miss: atomic<u32>, overlap_drop: atomic<u32>, spans: atomic<u32>, samples: atomic<u32>,
  walk_cut: atomic<u32>, step_cut: atomic<u32>,
  most_spans: atomic<u32>, most_idle: atomic<u32>,
  most_single: atomic<u32>, single_cut: atomic<u32>,
  rays: atomic<u32>,
  steps: atomic<u32>,
  // #count stats_room
}

@group(1) @binding(0) var<storage, read> vt_systems: array<VtSystem>;
@group(1) @binding(1) var<storage, read> vt_nodes: array<VtNode>;
@group(1) @binding(2) var<storage, read> vt_prims_buf: array<VtPrim>;
@group(1) @binding(3) var<storage, read> vt_tables: array<vec4f>;
@group(1) @binding(4) var<storage, read> vt_ssp: array<vec4f>;
//   vt_comp  compositionTable(): (total O/H, F*) -> gas O/H, log D/G in C, silicate w/o Fe, Fe
//   vt_neb   nebBandTable(frame bands): (Z, age, U) -> band f_nu per unit Halpha, Halpha per photon
//   u_neb    per-frame band units; the smooth H II / DIG (log U, age) are per system (row VT_SYS_NEB)
const VT_COMP_ROWS: u32 = 1029u;
const VT_NEB_ROWS: u32 = 770u;
struct NebFrame {
  units: vec4f,
}
@group(1) @binding(5) var<uniform> vt_comp: array<vec4f, VT_COMP_ROWS>;
@group(1) @binding(6) var<uniform> vt_frame: VtFrame;
@group(1) @binding(8) var t_c1: texture_3d<f32>;
@group(1) @binding(10) var t_s0: texture_3d<f32>;
@group(1) @binding(11) var t_s1: texture_3d<f32>;
@group(1) @binding(12) var t_s2: texture_3d<f32>;
@group(1) @binding(15) var s_vt: sampler;
@group(1) @binding(16) var t_gamer_lut: texture_3d<f32>;
@group(1) @binding(17) var<storage, read_write> vt_stats: VtStats;
@group(1) @binding(18) var t_s3: texture_3d<f32>;
@group(1) @binding(19) var<uniform> vt_neb: array<vec4f, VT_NEB_ROWS>;
@group(1) @binding(20) var<uniform> u_neb: NebFrame;
@group(1) @binding(22) var t_gas: texture_2d_array<f32>;
@group(1) @binding(23) var s_gas: sampler;
@group(1) @binding(25) var t_tiles: texture_3d<f32>;
const VT_TILES_NEBULAE: f32 = 65.0;
const VT_TILES_SUM: u32 = 65u;
fn vt_stir(u: vec3f, layer: f32) -> vec4f {
  return textureSampleLevel(t_tiles, s_vt, (fract(u) * 64.0 + vec3f(0.5 + 65.0 * layer, 0.5, 0.5)) / vec3f(textureDimensions(t_tiles)), 0.0);
}

// Band row k of a galaxy: 0 k_ext and the dust multiplier, 1 albedo and f_ms, 2 g, 3 dust IR, 4 21 cm in yzw.
fn vt_band(sys: u32, k: u32) -> vec4f { return vt_tables[vt_systems[sys].tables.x + VT_SYS_BANDS + k]; }

fn vt_node_level(n: VtNode) -> i32 { return (n.cell.w & 0xFF) - VT_LEVEL_BIAS; }
fn vt_node_parent(n: VtNode) -> u32 { return u32(n.cell.w) >> 8u; }
fn vt_edge(level: i32) -> f32 { return VT_CELL0 * exp2(f32(1 - level)); }
fn vt_box_lo(n: VtNode) -> vec3f { return vec3f(n.cell.xyz) * vt_edge(vt_node_level(n)); }

fn vt_local_per_world(sys: u32) -> f32 { return length(vt_systems[sys].local_from_view[0]); }
fn vt_to_local(sys: u32, p: vec3f) -> vec3f { return vt_systems[sys].local_from_view * vec4f(p, 1.0); }
fn vt_dir_to_local(sys: u32, d: vec3f) -> vec3f { return vt_systems[sys].local_from_view * vec4f(d, 0.0); }
fn vt_origin(sys: u32) -> vec3f { return vt_systems[sys].local_from_view[3]; }
fn vt_box_rel(sys: u32, n: VtNode) -> vec3f {
  let r = vt_systems[sys].tables.x + VT_SYS_CELL;
  let cell = bitcast<vec3i>(vt_tables[r].xyz) - VT_CELL_BIAS;
  let level = vt_node_level(n);
  if (VT_ANCHOR_LEVEL - level >= 32) {
    let origin = vec3f(cell) * vt_edge(VT_ANCHOR_LEVEL) + vt_tables[r + 1u].xyz;
    return vt_box_lo(n) - origin;
  }
  let shift = vec3u(u32(VT_ANCHOR_LEVEL - level));
  let up = cell >> shift;
  let rest = vec3f(cell - (up << shift)) * vt_edge(VT_ANCHOR_LEVEL) + vt_tables[r + 1u].xyz;
  return vec3f(n.cell.xyz - up) * vt_edge(level) - rest;
}
fn vt_max_level(sys: u32) -> i32 { return i32(vt_systems[sys].tables.w & 0xFFu) - VT_LEVEL_BIAS; }

fn vt_level(fp: f32, sys: u32) -> f32 {
  let root = vt_systems[sys].root_lo.w;
  let l = f32(root) + log2(vt_edge(root) / (VT_INTERIOR * max(fp, 1e-30)));
  return clamp(l, f32(root), f32(vt_max_level(sys)));
}

fn vt_contains(n: VtNode, p: vec3f) -> bool {
  let e = vt_edge(vt_node_level(n));
  let lo = vec3f(n.cell.xyz) * e;
  return all(p >= lo) && all(p < lo + e);
}

fn vt_root_node(sys: u32, p: vec3f) -> u32 {
  let s = vt_systems[sys];
  let e = vt_edge(s.root_lo.w);
  let c = vec3i(floor(p / e)) - s.root_lo.xyz;
  if (any(c < vec3i(0)) || any(c >= vec3i(s.root.yzw))) { return VT_NONE; }
  let u = vec3u(c);
  return s.root.x + u.x + s.root.y * (u.y + s.root.z * u.z);
}

fn vt_root_entry(sys: u32, p: vec3f) -> vec3f {
  let s = vt_systems[sys];
  let e = vt_edge(s.root_lo.w);
  let lo = vec3f(s.root_lo.xyz) * e;
  let hi = lo + vec3f(s.root.yzw) * e;
  let k = max(p / hi, p / lo);
  let m = max(k.x, max(k.y, k.z));
  return p * select(1.0, 0.99999 / m, m > 0.99999);
}

fn vt_locate(sys: u32, start: u32, p: vec3f, level: i32) -> u32 {
  var n = start;
  for (var i = 0; i < 48; i++) {
    if (n == VT_NONE) { break; }
    let node = vt_nodes[n];
    if (vt_contains(node, p) && vt_node_level(node) <= level) { break; }
    let up = vt_node_parent(node);
    n = select(up, VT_NONE, up == VT_NO_PARENT);
  }
  if (n == VT_NONE) { n = vt_root_node(sys, p); }
  if (n == VT_NONE) { return VT_NONE; }
  for (var i = 0; i < 24; i++) {
    let node = vt_nodes[n];
    let l = vt_node_level(node);
    if (node.child == 0u || l >= level) { break; }
    let half = vt_box_lo(node) + 0.5 * vt_edge(l);
    let o = vec3u(p >= half);
    n = node.child + o.x + 2u * o.y + 4u * o.z;
  }
  return n;
}

fn vt_exit(n: VtNode, o: vec3f, d: vec3f) -> f32 {
  let e = vt_edge(vt_node_level(n));
  let lo = vec3f(n.cell.xyz) * e;
  let parallel = abs(d) < vec3f(1e-30);
  let inv = 1.0 / select(d, vec3f(1.0), parallel);
  let far = select(lo, lo + e, d > vec3f(0.0));
  let t = select((far - o) * inv, vec3f(1e30), parallel);
  return min(t.x, min(t.y, t.z));
}

const VT_SLIVER: f32 = 1e-3;
struct VtEntry { node: u32, t_exit: f32 }
fn vt_enter(sys: u32, start: u32, o: vec3f, d: vec3f, tq: f32, level: i32) -> VtEntry {
  var p = o + d * tq;
  var n = vt_locate(sys, start, p, level);
  var leave = tq;
  let parallel = abs(d) < vec3f(1e-30);
  let inv = 1.0 / select(d, vec3f(1.0), parallel);
  let upward = d > vec3f(0.0);
  for (var i = 0u; i < 6u; i++) {
    if (n == VT_NONE) { break; }
    let node = vt_nodes[n];
    let e = vt_edge(vt_node_level(node));
    let lo = vec3f(node.cell.xyz) * e;
    let t = select((select(lo, lo + e, upward) - o) * inv, vec3f(1e30), parallel);
    leave = min(t.x, min(t.y, t.z));
    let near = tq + VT_SLIVER * e / max(length(d), 1e-30);
    if (leave > near) { break; }
    let past = (abs(lo) + e) * 5e-7;
    p = select(p, select(lo - past, lo + e + past, upward), t <= vec3f(near));
    n = vt_locate(sys, n, p, level);
  }
  return VtEntry(n, leave);
}

fn vt_slab(sys: u32, o: vec3f, d: vec3f) -> vec2f {
  let s = vt_systems[sys];
  let ol = vt_to_local(sys, o);
  let dl = vt_dir_to_local(sys, d);
  let inv = 1.0 / select(dl, vec3f(1e-30), abs(dl) < vec3f(1e-30));
  let ta = (s.aabb_lo.xyz - ol) * inv;
  let tb = (s.aabb_hi.xyz - ol) * inv;
  let lo = min(ta, tb);
  let hi = max(ta, tb);
  return vec2f(max(lo.x, max(lo.y, lo.z)), min(hi.x, min(hi.y, hi.z)));
}
