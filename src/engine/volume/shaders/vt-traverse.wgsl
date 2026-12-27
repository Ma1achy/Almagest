// Traversal half of VolumeSampler v1 (BRICKS.md sections 3 and 7.2).
// Imported by vt-sample.wgsl; consumers import vt-sample.wgsl only.
// Twin: engine/volume/sample-twin.ts. Layouts: engine/volume/layout.ts.

const VT_DUST:  u32 = 1u;   // channel mask bits for vt_sample
const VT_STAR:  u32 = 2u;
const VT_NEB:   u32 = 4u;
const VT_GAMER: u32 = 16u;  // evaluate Phi (else Phi = 1: column-only bounds, transparent spans)
const VT_HI:    u32 = 32u;  // neutral hydrogen (the 21 cm line) in the march samples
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
// Rows of vt_tables (engine/volume/layout.ts).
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
const VT_GAS_TABLE: i32 = 64;   // radial rows of a galaxy's heights and variances
const VT_ANCHOR_LEVEL: i32 = 20;   // of the lattice cell at VT_SYS_CELL
const VT_CELL_BIAS: i32 = 0x40000000;
// One H II region (hii-march.wgsl says what its numbers are). Here, for gather.wgsl reads it in texts that have no march of regions.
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
// vt_frame.epoch.w bits.
const VT_FLAG_COUNT: u32 = 0x80000000u;  // count spans and samples (telemetry runs only)

struct VtSystem {
  local_from_view: mat4x3f,  // camera-relative world -> local (rotation * 1/scale, translation)
  view_from_local: mat4x3f,
  aabb_lo: vec4f,            // local AABB xyz, w = e_root
  aabb_hi: vec4f,            // xyz, w = kpc per local unit
  root: vec4u,               // x first root node, yzw root grid dims
  root_lo: vec4i,            // lattice index of the root grid corner, w = root level
  tables: vec4u,             // x system table row, y first row of the eye's table (starlight-view.wgsl), z prim offset, w flags (x: content max level in bits 0..7)
  key: vec4u,                // layout.ts VtKey, of its carried gas: whether its young need no weight, one over all of it (a float's bits, negative where the stars stay), reach (a float's bits), level + VT_LEVEL_BIAS (0: none)
}
struct VtNode {
  cell: vec4i,      // ix, iy, iz; w = (parent << 8) | (level + VT_LEVEL_BIAS)
  child: u32,       // first of 8 contiguous children (x fastest, then y, z); 0 = leaf
  dust: u32,        // slot word: 0..19 slot (VT_NO_SLOT = inherit), 20..21 sub, 22 flat, 23 resident, 24 empty, 25 refine
  star: u32,
  spare: u32,       // its brick of carried gas + 1 (carried.wgsl), 0: none
  prims: u32,       // first (20 bits) | count (12 bits) into vt_prims
  kappa: u32,       // pack2x16float(smooth kappa_V min, max) per local unit, incl. profile peaks
  emis: u32,        // pack2x16float(stellar band-luminosity density bound, max j_rec)
  curv: u32,        // pack2x16float(safe step dust-mean, safe step stars), local units
  scale_dust: f32,  // f16 payload x scale
  scale_star: f32,
  stats: u32,
  stars: u32,
  sum: vec4u,       // stored sum of the regions (hii-sum.wgsl): slot + 1 in use, slot + 1 of the next set, first child
                    // that only the sum reads, bit 0: a node below holds one
}
struct VtPrim {
  centre: vec3f, kind_flags: u32,  // kind in bits 0..7 (layout.ts VtPrimKind)
  rows: mat3x3f,                   // axes / sigma rows (cloud), semi-axes (cavity)
  params: vec4f,
  params2: vec4f,
}
struct VtFrame {
  bands: vec4u,      // xyz band ids of the 3 frame channels, w count
  pix: vec4f,        // x footprint per unit axial range, y footprint floor, z, w reserved
  epoch: vec4u,      // x tree epoch, y frame index, z systems, w flags (VT_FLAG_*)
}
struct VtStats {
  content_miss: atomic<u32>, overlap_drop: atomic<u32>, spans: atomic<u32>, samples: atomic<u32>,
  walk_cut: atomic<u32>, step_cut: atomic<u32>,      // rays cut short by the cap on their spans and on their steps: always counted
  most_spans: atomic<u32>, most_idle: atomic<u32>,   // the longest walk, and the most answers without a span on one (VT_FLAG_COUNT)
  most_single: atomic<u32>, single_cut: atomic<u32>, // the same two of the march through one galaxy (ks_dense1), which has a cap of its own
  rays: atomic<u32>,                                 // rays marched to their end (VT_FLAG_COUNT)
  steps: atomic<u32>,                                // steps of those rays (VT_FLAG_COUNT)
  // #count stats_room
}

@group(1) @binding(0) var<storage, read> vt_systems: array<VtSystem>;
@group(1) @binding(1) var<storage, read> vt_nodes: array<VtNode>;
@group(1) @binding(2) var<storage, read> vt_prims_buf: array<VtPrim>;
@group(1) @binding(3) var<storage, read> vt_tables: array<vec4f>;
@group(1) @binding(4) var<storage, read> vt_ssp: array<vec4f>;
// Nebular host bindings (BRICKS 7.1; neb-fields.wgsl reads them). Uniform, not
// storage: fixed-size tables, and the march is at 6 of 8 storage buffers.
//   vt_comp  compositionTable(): (total O/H, F*) -> gas O/H, log D/G in C, silicate w/o Fe, Fe
//   vt_neb   nebBandTable(frame bands): (Z, age, U) -> band f_nu per unit Halpha, Halpha per photon
//   u_neb    per-frame band units; the smooth H II / DIG (log U, age) are per system (row VT_SYS_NEB)
const VT_COMP_ROWS: u32 = 1029u;  // 49 O/H x 21 F*
const VT_NEB_ROWS: u32 = 770u;    // 11 Z x 10 age x 7 U
struct NebFrame {
  units: vec4f,  // x band units per unit (j_rec x weight); yzw reserved
}
@group(1) @binding(5) var<uniform> vt_comp: array<vec4f, VT_COMP_ROWS>;
@group(1) @binding(6) var<uniform> vt_frame: VtFrame;
// Bindings 7 (C0) and 9 (C2) are unused: the sampler reads the gas maps directly; C1 holds halo-only r16float.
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
// Gas maps of every layer (gas.ts VtGasMaps): array layer 2k = face-on columns
// per phase, 2k + 1 = aux (x mid-plane z, w clumped H2), rgba16float with a
// box-filtered mip chain, sampled with hardware trilinear filtering (s_gas:
// radius clamps, azimuth repeats).
@group(1) @binding(22) var t_gas: texture_2d_array<f32>;
@group(1) @binding(23) var s_gas: sampler;
// Small 3d tiles in one texture (tiles.ts): the stirring of ionised gas (makers/galaxy/physics/nebular/stir.ts, periodic, 64 cells and the
// first again) and beside it where its flow carries a point; behind them in y the maps of planetary nebulae, in z the stored sum.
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

// Local units per world unit of a system (its uniform scale).
fn vt_local_per_world(sys: u32) -> f32 { return length(vt_systems[sys].local_from_view[0]); }
fn vt_to_local(sys: u32, p: vec3f) -> vec3f { return vt_systems[sys].local_from_view * vec4f(p, 1.0); }
fn vt_dir_to_local(sys: u32, d: vec3f) -> vec3f { return vt_systems[sys].local_from_view * vec4f(d, 0.0); }
// The camera origin in the system's frame (f32: smooth fields only).
fn vt_origin(sys: u32) -> vec3f { return vt_systems[sys].local_from_view[3]; }
// A node's low corner less the camera origin. Integer cells cancel first, so
// the result is precise for a node beside the camera at any depth down to
// VT_ANCHOR_LEVEL.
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

// Fractional read level for a footprint in local units (universe/web/lattice.ts vtLevel).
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

// Root grid cell holding a local point, or VT_NONE.
fn vt_root_node(sys: u32, p: vec3f) -> u32 {
  let s = vt_systems[sys];
  let e = vt_edge(s.root_lo.w);
  let c = vec3i(floor(p / e)) - s.root_lo.xyz;
  if (any(c < vec3i(0)) || any(c >= vec3i(s.root.yzw))) { return VT_NONE; }
  let u = vec3u(c);
  return s.root.x + u.x + s.root.y * (u.y + s.root.z * u.z);
}

// Where a local point's line to the system's centre enters the root grid (the point
// itself inside it). A system's dust ends there, so what shadows its light on the
// way to a point beyond is what shadows it here.
fn vt_root_entry(sys: u32, p: vec3f) -> vec3f {
  let s = vt_systems[sys];
  let e = vt_edge(s.root_lo.w);
  let lo = vec3f(s.root_lo.xyz) * e;
  let hi = lo + vec3f(s.root.yzw) * e;
  let k = max(p / hi, p / lo);
  let m = max(k.x, max(k.y, k.z));
  return p * select(1.0, 0.99999 / m, m > 0.99999);
}

// Deepest node holding p no finer than `level`, starting from `start` (any
// node, or VT_NONE): pop by parent links to an ancestor holding p, then
// descend by child octant. The standard sparse-voxel-octree restart.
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

// Exit t of a node box along a local ray (t in the ray's own parameter).
fn vt_exit(n: VtNode, o: vec3f, d: vec3f) -> f32 {
  let e = vt_edge(vt_node_level(n));
  let lo = vec3f(n.cell.xyz) * e;
  // The cursor is inside this node. A parallel axis cannot limit its
  // exit, even when the origin lies exactly on the selected face.
  let parallel = abs(d) < vec3f(1e-30);
  let inv = 1.0 / select(d, vec3f(1.0), parallel);
  let far = select(lo, lo + e, d > vec3f(0.0));
  let t = select((far - o) * inv, vec3f(1e30), parallel);
  return min(t.x, min(t.y, t.z));
}

// The node a walk goes on in from tq, and where the ray leaves it. A node holds its lower faces and not its upper ones (vt_contains). A ray
// close to a face moves so little sideways that rounding can place it in the node it has just left. It would leave that node where it is,
// again and again, a nudge at a time, and every such sliver of a span reads the node's lists. So a node that ends within VT_SLIVER of its
// edge from here is passed over: the ray goes on in the one across each face it has reached, and that one's span has the sliver too.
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
    // Across the face by more than its own rounding: an edge of 1.6 is no exact number here, and lo + e of one node and lo of the next one
    // can differ.
    let past = (abs(lo) + e) * 5e-7;
    p = select(p, select(lo - past, lo + e + past, upward), t <= vec3f(near));
    n = vt_locate(sys, n, p, level);
  }
  return VtEntry(n, leave);
}

// AABB entry and exit of a system along a camera-relative ray.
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
