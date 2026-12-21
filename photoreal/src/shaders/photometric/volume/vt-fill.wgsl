// Fill kernels of the sparse brick tree (BRICKS.md sections 4.1, 4.2, 5).
// Bricks are filled from the field contracts at footprint = the voxel, in the
// system-local frame, summed over each component's preimage (5.6; rigid maps
// in closed form). Never imported by the march.
// #import ./vt-sample.wgsl
// #import ../dust-density.wgsl
//
// Dust group (C0, C1, C2), per voxel centre and apron texel:
//   C0  kappa_V amplitude per sheet phase (H2, cold HI, warm HI, lifted): the
//       face-on column of the gas maps (dust_phases' m), so that the sampler's
//       A P(d / h) / h is dust_phases' rho. / scale_dust.
//   C1  x clumped molecular amplitude (H2 profile); y circumgalactic kappa_V
//       (profile none: halo_density of the live deposit, wisps included);
//       zw j_rec H II / DIG: 0 until S3 (amendment A2: filled from the young
//       bins' Q, the stage that first reads them).
//   C2  x d = z - z0 (signed distance to the gas sheet, local units); y h
//       multiplier; z total 12 + log(O/H); w x_ion (0 until S3, as C1.zw).
// The Local Bubble is not in the bricks: the cavity prim applies it once in
// the sampler. Within two cavity radii of the Sun the amplitudes blend to the
// solar plane-parallel layer (density.ts solarLayer), as the live march did.

const VT_FILL_ROWS: u32 = 8u;
const VT_JOB_DUST: u32 = 0u;
const VT_JOB_LIGHT: u32 = 2u;
// Staging: per (job, atlas) one full brick of 256 B rows (18 x 18 rows), packed rgba16float.
const VT_STAGE_ROW_BYTES: u32 = 256u;
const VT_STAGE_BRICK_U32: u32 = 20736u;  // 18 * 18 * 256 / 4
// Accumulator: per job 18^3 texels x 12 f32 (C0, C1, C2).
const VT_ACC_TEXEL: u32 = 12u;
const VT_ACC_JOB: u32 = 69984u;          // 5832 * 12

struct VtFillJob { node: u32, slot: u32, kind: u32, system: u32 }
// Storage budget: the device keeps default limits (8 storage buffers per
// stage) and group 1 takes 3, so the fill's tables share one buffer, f_data:
//   rows [0, 8 systems)       fill rows (VT_FILL_ROWS per system, below)
//   then VT_FILL_COMP_ROWS per component (VtFillComp), then GAS_ROWS per gas layer (GasMapParams)
// and the per-job results live after the accumulator (VT_RESULT_BASE).
const VT_FILL_BATCH: u32 = 128u;
const VT_RESULT_BASE: u32 = 8957952u;    // VT_FILL_BATCH * VT_ACC_JOB
const VT_FILL_COMP_ROWS: u32 = 6u;
const VT_GAS_ROWS: u32 = 133u;           // gas-maps.ts GAS_PARAM_VEC4
// One preimage source of a system (rigid or identity map): canonical point
// q = canon_from_local * p; `len` canonical length per local length. A face-on
// column (tau_V) is invariant under a rigid map, so `amp` is 1 there; it is
// the hook for the sheet preimager's normal stretch (5.6).
struct VtFillComp {
  canon_from_local: mat4x3f,
  info: vec4u,     // x gas layer, y flags (bit 0: primary, its sheet defines d), zw reserved
  geom: vec4f,     // x len, y amp, z, w reserved
}

@group(0) @binding(0) var<storage, read> f_jobs: array<VtFillJob>;
@group(0) @binding(1) var<storage, read_write> f_staging: array<u32>;
@group(0) @binding(3) var<storage, read> f_data: array<vec4f>;
@group(0) @binding(5) var t_gmap: texture_2d_array<f32>;                // rgba32float, mip chain
@group(0) @binding(6) var<storage, read> f_bounds: array<vec4f>;       // gas.ts, pairs of radial extrema
// Per-system fill rows (volume/fill-tables.ts VtFillRow), at f_data[8 system]:
//   0 x first comp row (u32 bits), y comps (u32 bits), z total 12+log(O/H), w first gas row (u32 bits)
//   1 cavity centre xyz (local), w in-plane radius (solar blend over [r, 2r]; 0 = off)
//   2 solar layer amplitudes per phase (H2, cold, warm, lifted): kappa bounds only (the layer itself is on the cavity prim)
//   3 halo centre xyz (local), w halo dust strength (u_vol cfg0.w)
//   4 AGN cone axis xyz, w cos half angle
//   5 x AGN strength, y halo bound (u_vol hii_if_tint.w), z wisp frequency (per local unit), w wisp on
//   6 x solar layer plane z (local; the gas map's mid-plane at the Sun): kappa bounds only; yzw reserved
//   7 reserved
@group(0) @binding(8) var t_wisp: texture_3d<f32>;
@group(0) @binding(9) var s_wisp: sampler;
@group(0) @binding(10) var<storage, read_write> f_acc: array<f32>;      // accumulators, then results (4 words per job)
@group(0) @binding(11) var<storage, read_write> f_nodes: array<VtNode>;  // vt_node_apply only

// ------------------------------------------------------------ gas map host (dust-density.wgsl contract)
var<private> u_gas: GasMapParams;
var<private> g_layer: i32;
var<private> g_lod: i32;
// One array texture (gas.ts VtGasMaps.maps): layer 2k columns, 2k + 1 aux.
fn gas_map(i: vec2i) -> vec4f { return textureLoad(t_gmap, i, 2 * g_layer, g_lod); }
fn gas_aux(i: vec2i) -> vec4f { return textureLoad(t_gmap, i, 2 * g_layer + 1, g_lod); }
fn gas_cloud(i: i32) -> vec4f { return vec4f(0.0); }

// Face-on gas columns at canonical q, box-filtered to the footprint fp
// (canonical units) by the maps' mip chain: the fractional level whose texel
// matches fp, blended between the two bracketing levels.
struct VtGasFp { map: vec4f, aux: vec4f, u: f32 }
fn vt_gas_fp(q: vec3f, fp: f32) -> VtGasFp {
  let r = max(length(q.xy), 1e-9);
  let u = log(r / u_gas.geom.x) / u_gas.geom.y;
  let hr = gas_row(u, 0);
  let turns = (atan2(q.y, q.x) - hr.w) / 6.283185307;
  let v = turns - floor(turns);
  let n_r = u_gas.geom.z;
  let n_phi = u_gas.geom.w;
  // Texel edge at level 0: radial r ln-span / n_r, azimuthal 2 pi r / n_phi.
  let texel = r * max(u_gas.geom.y / n_r, 6.283185307 / n_phi);
  let levels = f32(textureNumLevels(t_gmap));
  let lod = clamp(log2(max(fp, 1e-30) / texel), 0.0, levels - 1.0);
  let l0 = i32(floor(lod));
  let l1 = min(l0 + 1, i32(levels) - 1);
  var gf: VtGasFp;
  gf.u = u;
  let geom = u_gas.geom;
  for (var k = 0; k < 2; k++) {
    let l = select(l0, l1, k == 1);
    g_lod = l;
    u_gas.geom = vec4f(geom.xy, max(1.0, floor(geom.z / exp2(f32(l)))), max(1.0, floor(geom.w / exp2(f32(l)))));
    let w = select(1.0 - (lod - f32(l0)), lod - f32(l0), k == 1);
    gf.map += gas_bilinear_map(u, v) * w;
    gf.aux += gas_bilinear_aux(u, v) * w;
  }
  u_gas.geom = geom;
  g_lod = 0;
  return gf;
}

// dust-volume-deposit.wgsl halo_density without its ellipsoid cut, in local units, rows from f_rows.
fn vt_fill_halo(p: vec3f, base: u32) -> f32 {
  let c = f_data[base + 3u];
  let cone_c = f_data[base + 4u];
  let misc = f_data[base + 5u];
  let d = p - c.xyz;
  let agn = misc.x;
  // Unbounded: the sampler applies the ellipsoid analytically (vt_halo_inside).
  if (c.w <= 0.0 && agn <= 0.0) { return 0.; }
  let r = max(length(d), .001);
  let axis = abs(dot(d / r, cone_c.xyz));
  let edge = cone_c.w;
  let cone = smoothstep(edge - .12, min(edge + .08, .995), axis);
  let k = .085 * c.w * exp(-length(d.xy) / 1.95 - abs(d.z) / .78) + .22 * agn * cone * exp(-r / 2.4);
  let wisp = select(1.0, .58 + .84 * textureSampleLevel(t_wisp, s_wisp, p * misc.z, 0.).w, misc.w > 0.0);
  return k * wisp;
}

// Local position of stored texel t (x fastest) of a node's brick.
fn vt_fill_texel_pos(node: VtNode, flat: bool, t: u32) -> vec3f {
  let e = vt_edge(vt_node_level(node));
  let x = t % VT_STORED;
  let y = (t / VT_STORED) % VT_STORED;
  let z = t / (VT_STORED * VT_STORED);
  let kz = select(1.0, 4.0, flat);
  let u = vec3f(f32(x) - 0.5, f32(y) - 0.5, kz * (f32(z) - 0.5));
  return vec3f(node.cell.xyz) * e + u * (e / VT_INTERIOR);
}

var<workgroup> wg_max: array<atomic<u32>, 2>;   // f32 bits (non-negative): max amplitude, max kappa
var<workgroup> wg_min: atomic<u32>;             // min kappa
var<workgroup> wg_halo: array<atomic<u32>, 2>;  // f32 bits (non-negative): min/max stored r16f halo (unprofiled / scale_dust)

// Conservative per-node disc & halo bounds (reusing 6 idle VtNode words under VT_BOUNDED).
fn vt_bound_disc(node: VtNode, cr: u32, dst: u32, halo_lo: f32, halo_hi: f32) -> u32 {
  let info = bitcast<vec4u>(f_data[cr + 4u]);
  if ((info.y & 1u) == 0u || any(f_data[cr].xyz != vec3f(1,0,0)) ||
      any(f_data[cr+1u].xyz != vec3f(0,1,0)) || any(f_data[cr+2u].xyz != vec3f(0,0,1)) ||
      any(f_data[cr+3u].xyz != vec3f(0)) || any(f_data[cr+5u].xy != vec2f(1))) { return 0u; }
  if (!(halo_lo >= 0.0 && halo_hi >= halo_lo && halo_hi < 65000.0)) { return 0u; }
  let h_lo_pad = select(0.0, max(0.0, halo_lo * 0.998 - 1e-6), halo_lo > 0.0);
  let h_hi_pad = select(0.0, halo_hi * 1.002 + 1e-6, halo_hi > 0.0);
  let g = u_gas.geom;
  let edge = vt_edge(vt_node_level(node));
  let mid = abs(vt_box_lo(node).xy + 0.5 * edge);
  let r = vec2f(length(max(mid - 0.501 * edge, vec2f(0))), length(mid + 0.501 * edge));
  let u = log(max(r, vec2f(1e-9)) / g.x) / g.y;
  if (u.x > 1.001) {
    f_acc[dst] = 0.0;
    f_acc[dst + 1u] = 0.0;
    f_acc[dst + 2u] = 0.0;
    f_acc[dst + 3u] = bitcast<f32>(pack2x16float(vec2f(0.0, 0.0)));
    f_acc[dst + 4u] = bitcast<f32>(pack2x16float(vec2f(1.0, 1.0)));
    f_acc[dst + 5u] = bitcast<f32>(pack2x16float(vec2f(h_lo_pad, h_hi_pad)));
    return VT_BOUNDED;
  }
  let layer = info.x * 1024u;
  var max_a = vec4f(-1e30);
  var zmin = 1e30;
  var zmax = -1e30;
  var ymax = -1e30;
  var pmin = 1e30;
  let texel = max(r.x, 1e-9) * max(g.y / g.z, 6.283185307 / g.w);
  let last = min(textureNumLevels(t_gmap) - 1u, u32(ceil(max(0.0, log2(1.01 * VT_BOUND_FP / texel)))));
  for (var m = 0u; m <= last; m++) {
    let n = u32(g.z) >> m;
    let rows = vec2u(clamp(floor(u * f32(n)) + vec2f(-1, 1), vec2f(0), vec2f(f32(n-1u))));
    for (var x = rows.x; x <= rows.y; x++) {
      let i = 2u * (layer + 1024u - (1024u >> m) + x);
      let ma = f_bounds[i];
      let ab = f_bounds[i + 1u];
      max_a = max(max_a, ma);
      zmin = min(zmin, ab.x);
      zmax = max(zmax, ab.y);
      ymax = max(ymax, ab.z);
      pmin = min(pmin, ab.w);
    }
  }
  let rows = vec2u(clamp(floor(u * 64.0) + vec2f(-1, 1), vec2f(0), vec2f(63)));
  var h_lo = vec3f(1e30);
  var h_hi = vec3f(-1e30);
  for (var x = rows.x; x <= rows.y; x++) {
    let h = u_gas.rows[2u * x].xyz;
    h_lo = min(h_lo, h);
    h_hi = max(h_hi, h);
  }
  let h_lift = u_gas.misc.x;
  let h_dig = u_gas.misc.z;
  let h_cold_e = max(h_hi.x, h_hi.y) / 1.813799364;
  let h_warm_e = h_hi.z / 1.813799364;
  if (!(all(h_lo > vec3f(0.0)) && h_cold_e < 100.0 && h_warm_e < 100.0 && h_lift > 0.0 && h_lift < 100.0 &&
        h_dig > 0.0 && h_dig < 100.0 && pmin >= 0.0 && ymax >= 0.0 &&
        zmin > -100.0 && zmax < 100.0 && all(max_a < vec4f(1e6)) && ymax < 1e6)) { return 0u; }
  let warm_in_fast = h_warm_e <= h_lift;
  let h_fast = select(h_cold_e, max(h_cold_e, h_warm_e), warm_in_fast);
  let h_slow = select(max(h_warm_e, h_lift), h_lift, warm_in_fast);
  let k_cold = 1.82 * (max_a.x / h_lo.x + max_a.y / h_lo.y);
  let k_warm = 1.82 * (max_a.z / h_lo.z);
  let k_lift = 0.505 * (max_a.w / h_lift);
  let c_fast = k_cold + select(0.0, k_warm, warm_in_fast);
  let c_slow = k_lift + select(k_warm, 0.0, warm_in_fast);
  let c_young = 1.002 * ymax;
  let pad = max(abs(zmin), abs(zmax)) * 0.002 + 1e-5;
  f_acc[dst] = c_fast;
  f_acc[dst + 1u] = c_slow;
  f_acc[dst + 2u] = c_young;
  f_acc[dst + 3u] = bitcast<f32>(pack2x16float(vec2f(zmin - pad, zmax + pad)));
  f_acc[dst + 4u] = bitcast<f32>(pack2x16float(vec2f(h_fast * 1.002 + 1e-6, h_slow * 1.002 + 1e-6)));
  f_acc[dst + 5u] = bitcast<f32>(pack2x16float(vec2f(h_lo_pad, h_hi_pad)));
  return VT_BOUNDED;
}

@compute @workgroup_size(64)
fn fill_dust(@builtin(workgroup_id) wg: vec3u, @builtin(local_invocation_index) li: u32) {
  let ji = wg.x;
  let job = f_jobs[ji];
  if (li == 0u) {
    atomicStore(&wg_max[0], 0u); atomicStore(&wg_max[1], 0u); atomicStore(&wg_min, 0x7F7FFFFFu);
    atomicStore(&wg_halo[0], 0x7F7FFFFFu); atomicStore(&wg_halo[1], 0u);
  }
  workgroupBarrier();
  vt_load(job.system);
  let node = vt_nodes[job.node];
  let flat = (job.slot & VT_FLAT) != 0u;
  let nz = select(VT_STORED, VT_FLAT_STORED_Z, flat);
  let count = VT_STORED * VT_STORED * nz;
  let base = job.system * VT_FILL_ROWS;
  let r0 = f_data[base];
  let first = bitcast<u32>(r0.x);
  let ncomp = bitcast<u32>(r0.y);
  let gas0 = bitcast<u32>(r0.w);
  let lw = vt_local_per_world(job.system);
  let e = vt_edge(vt_node_level(node));
  let voxel = e / VT_INTERIOR;
  let acc0 = ji * VT_ACC_JOB;
  // Pass 1: zero, then each component's columns (amplitudes in local units).
  for (var t = li; t < count; t += 64u) {
    for (var c = 0u; c < VT_ACC_TEXEL; c++) { f_acc[acc0 + t * VT_ACC_TEXEL + c] = 0.0; }
    f_acc[acc0 + t * VT_ACC_TEXEL + 9u] = 1.0;   // h multiplier
  }
  for (var ci = 0u; ci < ncomp; ci++) {
    let cr = first + ci * VT_FILL_COMP_ROWS;
    var comp: VtFillComp;
    comp.canon_from_local = mat4x3f(f_data[cr].xyz, f_data[cr + 1u].xyz, f_data[cr + 2u].xyz, f_data[cr + 3u].xyz);
    comp.info = bitcast<vec4u>(f_data[cr + 4u]);
    comp.geom = f_data[cr + 5u];
    g_layer = i32(comp.info.x);
    let gr = gas0 + comp.info.x * VT_GAS_ROWS;
    u_gas.geom = f_data[gr]; u_gas.bubble0 = f_data[gr + 1u]; u_gas.bubble1 = f_data[gr + 2u]; u_gas.misc = f_data[gr + 3u];
    for (var q = 0u; q < 128u; q++) { u_gas.rows[q] = f_data[gr + 4u + q]; }
    u_gas.clouds = f_data[gr + 132u];
    let primary = (comp.info.y & 1u) != 0u;
    let len = comp.geom.x;
    for (var t = li; t < count; t += 64u) {
      let p = vt_fill_texel_pos(node, flat, t);
      let q = comp.canon_from_local * vec4f(p, 1.0);
      let g = vt_gas_fp(q, voxel * len);
      let edge = clamp((1.0 - g.u) * u_gas.geom.z, 0.0, 1.0);
      let a = g.map * (edge * comp.geom.y);
      let b = acc0 + t * VT_ACC_TEXEL;
      f_acc[b + 0u] += a.x; f_acc[b + 1u] += a.y; f_acc[b + 2u] += a.z; f_acc[b + 3u] += a.w;
      f_acc[b + 4u] += g.aux.w * edge * comp.geom.y;
      if (primary) { f_acc[b + 8u] = (q.z - g.aux.x) / len; }
    }
  }
  // Pass 2: solar blend, halo, composition; then the brick maxima.
  let cav = f_data[base + 1u];
  let sol = f_data[base + 2u];
  let oh = r0.z;
  for (var t = li; t < count; t += 64u) {
    let p = vt_fill_texel_pos(node, flat, t);
    let b = acc0 + t * VT_ACC_TEXEL;
    var a = vec4f(f_acc[b], f_acc[b + 1u], f_acc[b + 2u], f_acc[b + 3u]);
    var clumped = f_acc[b + 4u];
    // Solar ring: the bricks hold the map unweighted; the sampler applies the
    // analytic (1 - blend) and adds the layer's share from the cavity prim
    // (vt_solar_layer), so the ring's weight is never resampled.
    var blend = 0.0;
    if (cav.w > 0.0) { blend = 1.0 - smoothstep(cav.w, 2.0 * cav.w, distance(p.xy, cav.xy)); }
    let halo = vt_fill_halo(p, base);
    f_acc[b] = a.x; f_acc[b + 1u] = a.y; f_acc[b + 2u] = a.z; f_acc[b + 3u] = a.w;
    // Stored over the halo's vertical profile (vt_halo_profile), as the sheets over theirs.
    f_acc[b + 4u] = clumped; f_acc[b + 5u] = halo / vt_halo_profile(job.system, p);
    f_acc[b + 10u] = oh;
    let amax = max(max(max(a.x, a.y), max(a.z, a.w)), max(clumped, halo));
    // Bounds see the halo inside its ellipsoid only (the sampler's analytic cut).
    let hb = halo * vt_halo_inside(job.system, p);
    atomicMax(&wg_max[0], bitcast<u32>(max(amax, 0.0)));
    // kappa bounds per local unit at this texel's column: profile peaks (max) and values at d (min).
    let hs = vt_heights(p);
    let d = f_acc[b + 8u];
    let ls = blend * sol;
    let dl = p.z - f_data[base + 6u].x;
    let am = a * (1.0 - blend);
    let cm = clumped * (1.0 - blend);
    let peak = (am.x + cm) * vt_sech2(0.0, hs.h.x) + am.y * vt_sech2(0.0, hs.h.y) + am.z * vt_sech2(0.0, hs.h.z) + am.w * vt_expp(0.0, hs.h.w) + hb
             + ls.x * vt_sech2(0.0, hs.h.x) + ls.y * vt_sech2(0.0, hs.h.y) + ls.z * vt_sech2(0.0, hs.h.z) + ls.w * vt_expp(0.0, hs.h.w);
    let here = (am.x + cm) * vt_sech2(d, hs.h.x) + am.y * vt_sech2(d, hs.h.y) + am.z * vt_sech2(d, hs.h.z) + am.w * vt_expp(d, hs.h.w) + hb
             + ls.x * vt_sech2(dl, hs.h.x) + ls.y * vt_sech2(dl, hs.h.y) + ls.z * vt_sech2(dl, hs.h.z) + ls.w * vt_expp(dl, hs.h.w);
    atomicMax(&wg_max[1], bitcast<u32>(max(peak, 0.0)));
    atomicMin(&wg_min, bitcast<u32>(max(here, 0.0)));
  }
  workgroupBarrier();
  let amax = bitcast<f32>(atomicLoad(&wg_max[0]));
  // f16 holds up to 65504: map the brick maximum to 1024 (about 1e-3 relative below it).
  let scale = select(1.0, amax / 1024.0, amax > 0.0);
  let inv = 1.0 / scale;
  // Pass 3: encode staging rows (r16float halo-only C1).
  let s0 = ji * VT_STAGE_BRICK_U32;
  let half_row = VT_STORED / 2u;
  let half_count = half_row * VT_STORED * nz;
  for (var pair = li; pair < half_count; pair += 64u) {
    let xp = pair % half_row;
    let yz = pair / half_row;
    let t0 = yz * VT_STORED + 2u * xp;
    let h0 = f_acc[acc0 + t0 * VT_ACC_TEXEL + 5u] * inv;
    let h1 = f_acc[acc0 + (t0 + 1u) * VT_ACC_TEXEL + 5u] * inv;
    let hy0 = max(h0, 0.0);
    let hy1 = max(h1, 0.0);
    atomicMin(&wg_halo[0], bitcast<u32>(min(hy0, hy1)));
    atomicMax(&wg_halo[1], bitcast<u32>(max(hy0, hy1)));
    let o = yz * (VT_STAGE_ROW_BYTES / 4u) + xp;
    f_staging[s0 + o] = pack2x16float(vec2f(h0, h1));
  }
  workgroupBarrier();
  storageBarrier();
  if (li == 0u) {
    let kmax = bitcast<f32>(atomicLoad(&wg_max[1]));
    let kmin = min(bitcast<f32>(atomicLoad(&wg_min)), kmax);
    let empty = select(0u, 1u, kmax <= 0.0);
    // Safe steps: no curvature bound before S2 (the f16 maximum).
    let rb = VT_RESULT_BASE + 4u * ji;
    f_acc[rb] = scale;
    f_acc[rb + 1u] = bitcast<f32>(pack2x16float(vec2f(kmin, kmax)));
    f_acc[rb + 2u] = bitcast<f32>(pack2x16float(vec2f(65504.0, 65504.0)));
    var flags = empty;
    if (ncomp == 1u) {
      let h_hi = bitcast<f32>(atomicLoad(&wg_halo[1]));
      let h_lo = min(bitcast<f32>(atomicLoad(&wg_halo[0])), h_hi);
      flags |= vt_bound_disc(node, first, acc0, h_lo, h_hi);
    }
    f_acc[rb + 3u] = bitcast<f32>(flags);
  }
}

// Node records after a fill batch: slot word (resident), scale, bounds, flags.
@compute @workgroup_size(64)
fn vt_node_apply(@builtin(global_invocation_id) gid: vec3u) {
  let i = gid.x;
  if (i >= arrayLength(&f_jobs)) { return; }
  let job = f_jobs[i];
  let rb = VT_RESULT_BASE + 4u * i;
  let r = vec4u(bitcast<u32>(f_acc[rb]), bitcast<u32>(f_acc[rb + 1u]), bitcast<u32>(f_acc[rb + 2u]), bitcast<u32>(f_acc[rb + 3u]));
  if (job.kind == VT_JOB_LIGHT) {
    f_nodes[job.node].light = job.slot | VT_RESIDENT;
    return;
  }
  if (job.kind == VT_JOB_DUST) {
    var w = (job.slot | VT_RESIDENT) & ~VT_EMPTY;
    if ((r.w & 1u) != 0u) { w |= VT_EMPTY; }
    if ((r.w & VT_BOUNDED) != 0u) {
      w |= VT_BOUNDED;
      let src = i * VT_ACC_JOB;
      f_nodes[job.node].star = bitcast<u32>(f_acc[src]);
      f_nodes[job.node].scale_star = f_acc[src + 1u];
      f_nodes[job.node].emis = bitcast<u32>(f_acc[src + 2u]);
      f_nodes[job.node].stars = bitcast<u32>(f_acc[src + 3u]);
      f_nodes[job.node].curv = bitcast<u32>(f_acc[src + 4u]);
      f_nodes[job.node].stats = bitcast<u32>(f_acc[src + 5u]);
    } else {
      f_nodes[job.node].curv = r.z;
    }
    f_nodes[job.node].dust = w;
    f_nodes[job.node].scale_dust = bitcast<f32>(r.x);
    f_nodes[job.node].kappa = r.y;
  }
}

// ------------------------------------------------------------ light groups (6.4, interim S1 source)
// The stellar field's 16 regions (stellar-source.wgsl star_regions; 4 x 4
// bins, centroid and second moment, band flux / 4 pi), merged pairwise along
// x into 8 groups by luminosity: centroid, variance about the merged centroid
// (r_soft^2), band flux and a share of the system's bolometric luminosity.
// Run once per system version (frozen: the regions drift with the camera's
// LOD weights, and shadows cached against moving sources would go stale).
struct VtLightSrc { pos_rad: vec4f, flux: vec4f }
struct VtLightParams { row: u32, sys: u32, groups: u32, _p: u32, l_bol: f32, _q: f32, _r: f32, _s: f32 }
@group(0) @binding(12) var<storage, read> lg_src: array<VtLightSrc>;
@group(0) @binding(13) var<uniform> lg: VtLightParams;
@group(0) @binding(14) var<storage, read_write> lg_tables: array<vec4f>;
@group(0) @binding(15) var<storage, read> lg_systems: array<VtSystem>;

@compute @workgroup_size(1)
fn light_groups(@builtin(workgroup_id) id:vec3u) { let base=id.x*16u;
  var total = 0.0;
  for (var i = 0u; i < 16u * lg.sys; i++) { let f = lg_src[i].flux.xyz; total += max(f.x + f.y + f.z, 0.0); }
  let m = lg_systems[id.x].local_from_view;
  let lw = length(m[0]);
  for (var g = 0u; g < 8u; g++) {
    let a = lg_src[base+2u * g];
    let b = lg_src[base+2u * g + 1u];
    let wa = max(a.flux.x + a.flux.y + a.flux.z, 0.0);
    let wb = max(b.flux.x + b.flux.y + b.flux.z, 0.0);
    let w = wa + wb;
    var c = 0.5 * (a.pos_rad.xyz + b.pos_rad.xyz);
    var v = 0.5 * (a.pos_rad.w + b.pos_rad.w);
    if (w > 0.0) {
      c = (a.pos_rad.xyz * wa + b.pos_rad.xyz * wb) / w;
      let da = a.pos_rad.xyz - c;
      let db = b.pos_rad.xyz - c;
      v = (wa * (a.pos_rad.w + dot(da, da)) + wb * (b.pos_rad.w + dot(db, db))) / w;
    }
    let flux = (a.flux.xyz + b.flux.xyz) * 12.566370614;
    // Frozen (_p = 1): membership, centres, radii and L_bol shares hold (the
    // light bricks' shadows were filled from them); only this deposit's band
    // flux is rewritten (supplementary filters deposit their own bands).
    if (lg._p == 1u) {
      lg_tables[base+lg.row + 2u * g + 1u] = vec4f(flux, lg_tables[base+lg.row + 2u * g + 1u].w);
      continue;
    }
    let cl = c;
    lg_tables[base+lg.row + 2u * g] = vec4f(cl, sqrt(max(v, 0.0)));
    lg_tables[base+lg.row + 2u * g + 1u] = vec4f(flux, select(0.0, lg.l_bol * w / total, total > 0.0));
  }
}

// ------------------------------------------------------------ light bricks (6.4)
// tau_V from every light voxel (8^3 interior, apron included: 10^3 stored) to
// each group's centroid: the smooth column (vt_sheet_column, no GAMER: Phi's
// mean is 1) over every span of the tree, at the light voxel's footprint.
// L0 = groups 0..3, L1 = 4..7, rgba16float rows of 256 B (10 x 10 rows per atlas).
const VT_LIGHT_ROW_U32: u32 = 64u;
const VT_LIGHT_BRICK_U32: u32 = 6400u;   // 10 * 10 * 64

fn vt_light_tau(sys: u32, pl: vec3f, cl: vec3f, fp: f32) -> f32 {
  let m = vt_systems[sys].view_from_local;
  var ray: VtRay;
  ray.o = m * vec4f(pl, 1.0);
  ray.d = m * vec4f(cl - pl, 0.0);
  ray.t0 = 0.0;
  ray.t1 = 1.0;
  ray.fp0 = fp;
  ray.fp_rate = 0.0;
  ray.jitter = 0.5;
  var c = vt_begin(ray);
  var tau = 0.0;
  for (var i = 0; i < 512; i++) {
    let s = vt_next(&c, false);
    if (s.n > 0u) {
      let col = vt_sheet_column(s, ray, s.t0, s.t1);
      tau += col.x + col.y + col.z + col.w;
    }
    if (c.t >= ray.t1) { break; }
  }
  return tau;
}

@compute @workgroup_size(64)
fn fill_light(@builtin(workgroup_id) wg: vec3u, @builtin(local_invocation_index) li: u32) {
  let job = f_jobs[wg.x];
  let node = vt_nodes[job.node];
  let sys = job.system;
  vt_load(sys);
  let e = vt_edge(vt_node_level(node));
  let lo = vec3f(node.cell.xyz) * e;
  let lw = vt_local_per_world(sys);
  let row = vt_systems[sys].tables.y;
  let ng = min(u32(vt_tables[2].w), 8u);
  let fp = e / 8.0 / lw;
  let s0 = wg.x * 2u * VT_LIGHT_BRICK_U32;
  for (var t = li; t < 1000u; t += 64u) {
    let k = vec3u(t % 10u, (t / 10u) % 10u, t / 100u);
    let pl = lo + (vec3f(k) - 0.5) * (e / 8.0);
    vt_load(sys);
    let h = vt_heights(pl).h.y;
    var sh = array<f32, 8>(0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0);
    for (var g = 0u; g < ng; g++) {
      let c = vt_tables[row + 2u * g].xyz;
      let col = vt_shadow_column(pl, c, h);
      if (col > 0.0) { sh[g] = min(65504.0, vt_light_tau(sys, pl, c, fp) / col); }
    }
    let o = (k.y + 10u * k.z) * VT_LIGHT_ROW_U32 + 2u * k.x;
    f_staging[s0 + o] = pack2x16float(vec2f(sh[0], sh[1]));
    f_staging[s0 + o + 1u] = pack2x16float(vec2f(sh[2], sh[3]));
    f_staging[s0 + VT_LIGHT_BRICK_U32 + o] = pack2x16float(vec2f(sh[4], sh[5]));
    f_staging[s0 + VT_LIGHT_BRICK_U32 + o + 1u] = pack2x16float(vec2f(sh[6], sh[7]));
  }
}
