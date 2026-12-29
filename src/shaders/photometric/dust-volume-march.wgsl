// #import ./splat-types.wgsl
// #import ./dust-volume-common.wgsl
// #import ./dust-knots.wgsl
// #import ./dust-volume-jitter.wgsl
// #import ./dust-volume-integrate.wgsl
// #import ./stellar-field.wgsl
// #import ./volume/vt-sample.wgsl
// #import ./dust-reads.wgsl
// #flow-module

// Half-resolution front-to-back march. Dust, gas, scattered light and dust
// IR are read through the VolumeSampler (volume/vt-sample.wgsl, group 1):
// the sparse brick tree's spans (vt_next skips empty nodes), the sampler's
// fields at a step-filtered footprint (vt_sample), named clouds as closed-
// form screens (vt_prims) and exact smooth columns over spans too thin to
// matter (vt_sheet_column), and their light from the eye's starlight
// table (volume/starlight.wgsl). Unresolved starlight is the stellar field
// (stellar_emissivity) at the same samples, its disc modulation read from the
// face-on star map (t_star, stellar-source.wgsl); star-only gaps between
// dust spans take their own steps (star_gap).
// Per texel it writes eight depths: where the dust starts, where the
// cumulative V-band optical depth reaches k/7 of its total (k = 1..6) and
// where it ends, plus the total tau_V and the emission attenuated by the dust
// in front. Quantiles of the ray's own column keep tau(t) continuous in the
// total, so neighbouring pixels never switch between different depth
// profiles. The raster reads these to give every splat the dust
// transmittance at its own depth. Depths are axial (view z) relative to the
// rebased origin (u = t - shift, obs.screen_cfg.z), so they keep f32
// precision for a distant eye exactly as the raster's own axial offsets do.
// World points here are offsets from that origin, in scene axes: the eye is
// at (or, for a distant eye, projected onto) zero, and no galaxy coordinate
// passes through f32 (docs/nested-frames.md).

@group(0) @binding(0) var<uniform> obs: ObsUniform;
@group(0) @binding(1) var<uniform> clips: array<DustClip,4>;
@group(0) @binding(6) var<storage, read> cluster_sed: array<vec4f>;
@group(0) @binding(9) var s_lv: sampler;
// Band SEDs of the stellar populations (stellar-spectra.wgsl; spectrum()).
@group(0) @binding(10) var<storage, read> peak: array<u32, 256>;
@group(0) @binding(12) var out_a: texture_storage_2d<rgba32float, write>;
@group(0) @binding(13) var out_b: texture_storage_2d<rgba32float, write>;
@group(0) @binding(14) var out_t: texture_storage_2d<rgba32float, write>;
// The star map: the disc's in-plane modulation (stellar_disc_surface) over
// the galaxy box (half-size clips[0].cfg.w), box-filtered mips.
@group(0) @binding(20) var t_star: texture_2d_array<f32>;
@group(0) @binding(21) var s_star: sampler;
@group(0) @binding(33) var t_star_layers: texture_2d_array<f32>; // physics/stellar-layers.ts
// Temporal accumulation (DustVolume.encode). jit.xyz = this frame's point
// of the Halton(5, 2, 3) sequence (step, x, y in [0, 1)), rotated per texel by
// dv_jitter; jit.w = weight of this frame in the running mean (1 for a
// frame that reads no mean: the first after a change, which the spatial
// pass then resolves, or a frame for the reconstruction). cfg.x = the
// field filter as a fraction of the step (0.12 on a resolved first frame,
// 0.03 on frames that are averaged); cfg.y = step length scale (1 marches
// every step; the reconstruction may take fewer samples); cfg.z and cfg.w = how
// many times a step's dust is read (dv_reads).
struct DvAcc {
  jit: vec4<f32>,
  cfg: vec4<f32>,
  // xyz = the origin of this uniform's camera less the origin the tree is seen from. Zero but for a closure
  // page, which keeps its own camera while the live one moves on.
  at: vec4<f32>,
  // Cones an opaque body near by fills: axis, cosine (0 = none). Nothing behind it is marched.
  hidden: array<vec4<f32>, 2>,
  // x = half-resolution texels across a cell of the regions' light (region_froxel). yz = share and most of the dust reads inside a region.
  cell: vec4<f32>,
  // For depth shells (volume/shells.ts): spheres about a point, less the origin the tree is seen from. The ray begins where it leaves `range`
  // if its w is below 0 (radius -w), ends there if above, and ends where it leaves `until` (w above 0). at.w = 1: only
  // texels the frame before left at a column below 0 are marched.
  range: vec4<f32>,
  until: vec4<f32>,
}
@group(0) @binding(26) var<uniform> u_acc: DvAcc;
// The frame before: a, b and t as its layers.
@group(0) @binding(27) var last_frame: texture_2d_array<f32>;
// 64 x 64 tiled blue-noise ranks, two u16 per word, row-major
// (tools/bake-blue-noise.py).
@group(0) @binding(31) var<uniform> u_blue: array<vec4<u32>, 512>;
// Where this ray's light comes from, for what keeps it (docs/reconstruction.md):
// x = mean depth of compact sources (clusters, regions), y = their light, z = all
// light, w = its mean depth (as the knots' depths). Not accumulated.
@group(0) @binding(30) var out_d: texture_storage_2d<rgba32float, write>;

// First row of this dispatch. A march longer than one submit's GPU budget
// runs as row bands (DustVolume.encode); a whole march is band 0 at row 0.
@group(2) @binding(0) var<uniform> band: vec4<u32>;

// ------------------------------------------------------------ the dust's own light
// Scattered starlight and dust infrared per unit kappa_V toward the eye, in
// the frame's bands, for every galaxy (volume/starlight.wgsl toward_eye).
@group(0) @binding(32) var t_eye_light: texture_3d<f32>;
var<private> m_eye: vec3f;
var<private> m_dir: vec3f;
// What H II regions add to the light on the dust round them (region_froxel).
@group(0) @binding(34) var t_froxel: texture_3d<f32>;
@group(0) @binding(35) var out_froxel: texture_storage_3d<rgba16float, write>;
fn dv_table_light(sys: u32, pl: vec3f) -> Light {
  return l_table(sfe_uvw(sys, pl)) * (1.0 / sfe_flatten(pl));
}
// At march units t. Every galaxy's table holds the light of all of them, but
// is fine only along its own dust layer. So where galaxies overlap the tables
// are averaged, each by the dust its galaxy is likely to have at the point.
fn dv_star_light(t: f32) -> Light {
  let p = m_eye + m_dir * t;
  if (vt_frame.epoch.z < 2u) { return dv_table_light(0u, vt_to_local(0u, p)); }
  var sum = l_zero();
  var total = 0.0;
  for (var s = 0u; s < vt_frame.epoch.z; s++) {
    let q = vt_to_local(s, p);
    let w = sfe_share(s, q);
    if (w > 0.0) { sum += dv_table_light(s, q) * w; total += w; }
  }
  return sum * (1.0 / max(total, 1e-30));
}
// The starlight table is smooth over an H II region; the regions' own part comes on top.
fn dv_dust_light(t: f32) -> Light {
  dv_region(t);
  return l_floor0(dv_star_light(t) + dv_near);
}

// The same for a marched step's dust. The table is the light in evenly spread dust; a strand lies in its own shade
// and the gaps between strands are lit from all round, the more the deeper the layer: (density / mean)^-e,
// e = .053 (k tau_V)^.75 with tau_V the layer's mean depth face-on. A fit within a tenth (rms) to a Monte Carlo of this
// noise in slabs of depth 1, 2.5 and 5 in B and R (DESIGN 13). Closed columns have no strands.
var<private> m_deep: f32;        // .053 tau_V^.75
var<private> m_shade: vec3f;     // k^.75
fn dv_step_light(t: f32) -> Light {
  let j = dv_dust_light(t);
  return l_mul(j, l_attn(l_each(m_shade), log(max(vt_strand, 0.05)) * m_deep, 60.0));
}

// Light of the last closed-form column (vt_col). Its dust is lit where it lies: a step
// is far longer than the sheet is thick, so any other point of it is lit differently.
// The gas shines too, as in the marched steps: a step's method must not show.
fn dv_col_light(stars_on: bool) -> Light {
  var j = l_zero();
  if (stars_on) { j = dv_gas_light(vt_col.neb, select(vt_col.t_halo, vt_col.t_disc, vt_col.disc > 0.0)); }
  if (obs.flux_cfg.w <= 0.0 && obs.counts_pad.z != 2u) { return j; }
  if (vt_col.disc > 0.0) { j += dv_dust_light(vt_col.t_disc) * vt_col.disc; }
  if (vt_col.halo > 0.0) { j += dv_dust_light(vt_col.t_halo) * vt_col.halo; }
  return j;
}
// Light of a named cloud where the ray passes nearest its centre: its dust scatters and glows like any
// other dust, and its atomic hydrogen has its line.
fn dv_hit_light(h: VtMarchHit, stars_on: bool) -> Light {
  var j = l_zero();
  if (stars_on && h.hi > 0.0) { j = dv_gas_light(vec3f(0.0, 0.0, h.hi), h.t); }
  if (obs.flux_cfg.w > 0.0 || obs.counts_pad.z == 2u) {
    // The table is the light round the cloud; its inside is in its own shade. A Gaussian cloud in an even field
    // (Monte Carlo, albedo .67, g .54) sends out .84 .76 .56 .34 of unweakened single scattering at depths 1 2 4 8
    // through its centre: the mean of exp(-x) along a third of the depth, .85 .73 .55 .35.
    let shade = l_self(l_ext(), h.val / 3.0, l_attn(l_ext(), h.val / 3.0, 60.0));
    j += l_mul(shade, dv_dust_light(h.t)) * h.val;
  }
  return j;
}
// Column-weighted depth of that dust (t where the column is empty).
fn dv_col_t(t: f32) -> f32 {
  let c = vt_col.disc + vt_col.halo;
  return select(t, (vt_col.t_disc * vt_col.disc + vt_col.t_halo * vt_col.halo) / max(c, 1e-30), c > 0.0);
}

// ------------------------------------------------------------ the galaxy the ray is in
// Each galaxy has its own redshift, and so its own opacity, scattering and spectra in the picture's bands
// (layout.ts, rows 169 on). They are read when a span opens in another galaxy, never per sample. Galaxies whose
// dust shares a span lie together in space: the span's first one speaks for them.
var<private> m_sys: u32 = 0xFFFFFFFFu;
var<private> m_ext: vec3f;
fn m_enter(sys: u32) {
  if (sys == m_sys) { return; }
  m_sys = sys;
  m_ext = vt_band(sys, 0u).xyz;
  m_shade = pow(m_ext, vec3f(0.75));
  gas_hii = l_peak(32u * sys);
  gas_dig = l_peak(32u * sys + 3u);
  gas_hi = l_each(vt_band(sys, 4u).yzw);
}
// Opacity of this galaxy, and the least and the greatest of them all.
fn l_ext() -> Light { return l_each(m_ext); }
fn l_ext_least() -> Light { return l_each(vt_tables[2].xyz); }
fn l_ext_most() -> Light { return l_each(vt_tables[3].xyz); }

// #light-layers begin
fn l_each(a: vec3f) -> Light { return a; } // the same in every layer
fn l_table(uvw: vec3f) -> Light { let t = textureSampleLevel(t_eye_light, s_lv, uvw, 0.0); m_deep = t.w; return t.xyz; }
fn l_froxel(uvw: vec3f) -> Light { let f = textureSampleLevel(t_froxel, s_lv, uvw, 0.0); dv_ion = f.w; return f.xyz; }
fn l_cluster(tag: u32) -> Light { return cluster_sed[2u * tag].xyz; }
// Of the galaxy the ray is in, per 1e6 Lsun r: its regions' three line groups (0-2) and its young stars (3).
fn l_nebula(i: u32) -> Light { return vt_tables[vt_systems[m_sys].tables.x + VT_SYS_COLOUR + i].xyz; }
// ... and the lines of the last of the light, [S II] and [O I].
fn l_rim() -> Light { let r = vt_systems[m_sys].tables.x + VT_SYS_COLOUR; return vec3f(vt_tables[r].w, vt_tables[r + 1u].w, vt_tables[r + 2u].w); }
fn l_mix(a: Light, b: Light, u: f32) -> Light { return mix(a, b, u); }
fn l_dust_ir(p_abs: f32, power: f32, q_pah: f32) -> Light { return dust_ir_emit3(m_sys, p_abs, power, q_pah); }
// Componentwise operations.
fn l_any(a: Light) -> bool { return any(a != vec3f(0.0)); }
fn l_lo(a: Light) -> f32 { return b_lo(a); }
fn l_hi(a: Light) -> f32 { return b_hi(a); }
fn l_attn(k: Light, x: f32, cap: f32) -> Light { return b_attn(k, x, cap); }
fn l_self(k: Light, x: f32, step_t: Light) -> Light { return b_self(k * x, step_t); }
fn l_floor0(a: Light) -> Light { return max(a, vec3f(0.0)); }
fn l_share(a: Light, b: Light) -> Light { return a / b_floor(b); }
// The display's own bands (the last layer), and its output.
fn l_show(a: Light) -> vec3f { return a; }
fn l_store(at: vec2<i32>, shown: vec4f, light: Light) { textureStore(out_t, at, shown); }
// #light-layers end
fn b_lo(a: vec3f) -> f32 { return min(a.x, min(a.y, a.z)); }
fn b_hi(a: vec3f) -> f32 { return max(a.x, max(a.y, a.z)); }
fn b_phase(g: vec3f, mu: f32) -> vec3f {
  return (1.0 - g * g) / pow(max(1.0 + g * g - 2.0 * g * mu, vec3f(1e-3)), vec3f(1.5));
}
// Phase function of this galaxy's dust, times 4 pi, and its albedo.
fn l_phase(mu: f32) -> Light { return l_each(b_phase(vt_band(m_sys, 2u).xyz, mu)); }
fn l_albedo() -> Light { return l_each(vt_band(m_sys, 1u).xyz); }
fn b_floor(a: vec3f) -> vec3f { return max(a, vec3f(1e-30)); }
// Transmittance of column x.
fn b_attn(k: vec3f, x: f32, cap: f32) -> vec3f { return exp(-min(k * x, vec3f(cap))); }
// Mean transmittance inside an interval of optical depth x; step_t = exp(-x).
fn b_self(x: vec3f, step_t: vec3f) -> vec3f {
  let small = vec3f(1.0) - 0.5 * x + (x * x) * 0.16666667;
  let safe_x = max(x, vec3f(1e-4));
  return select((vec3f(1.0) - step_t) / safe_x, small, x < vec3f(1e-3));
}
// Light of the gas per unit length (or over a column): x recombination, y diffuse, z neutral hydrogen's line.
// At march units t: the thin gas shines by the ionising light there (dv_ion).
fn dv_gas_light(neb: vec3f, t: f32) -> Light { dv_region(t); return neb.x * gas_hii + (neb.y * dv_ion) * gas_dig + neb.z * gas_hi; }

// ------------------------------------------------------------ regions' light on the dust round them
// The starlight table has the light of all of a galaxy's stars, smoothed over a few hundred parsecs. Near an H II region the
// dust is lit by that region: 1/r^2 from its star, dimmed by its wall (hii_shine). region_froxel puts that light, less the part of the
// table's own that it stands for, on camera-aligned cells: cell.x half-resolution texels across, slices even in log distance over
// dv_froxel_range. Per unit of dust depth, like the table. w: the thin gas's ionising light over its layer's own, since what leaks from
// a region is used up near it first. Written once a camera before its march; a scene without regions never reads it.
// The finest level a cell's gas is looked up at.
const DV_CELL_LEVEL: i32 = 1;
var<private> dv_ion: f32 = 1.0;
var<private> dv_near: Light;
var<private> dv_near_t: f32 = -1e30;
var<private> dv_fr: vec2f;
var<private> dv_fr_uv: vec2f;
var<private> dv_fr_log: vec2f;
fn dv_any_regions() -> bool { return vt_tables[VT_FRAME_REGIONS].y > 0.0; }
// Axial range from the eye that the slices span: the near plane (or the nearest corner of any galaxy's box) to the farthest corner.
fn dv_froxel_range() -> vec2f {
  let fwd = -vec3f(obs.inv_cam_r0.z, obs.inv_cam_r1.z, obs.inv_cam_r2.z);
  let shift = obs.screen_cfg.z;
  var lo = 1e30;
  var hi = -1e30;
  for (var s = 0u; s < vt_frame.epoch.z; s++) {
    let sy = vt_systems[s];
    for (var c = 0u; c < 8u; c++) {
      let l = select(sy.aabb_lo.xyz, sy.aabb_hi.xyz, vec3<bool>((c & 1u) != 0u, (c & 2u) != 0u, (c & 4u) != 0u));
      let a = dot(sy.view_from_local * vec4f(l, 1.0) - u_acc.at.xyz, fwd) + shift;
      lo = min(lo, a);
      hi = max(hi, a);
    }
  }
  let a0 = max(obs.reserved0.z, lo);
  return vec2f(a0, max(hi, a0 * 1.001));
}
// Aim the cells' reader at full-resolution position xp.
fn dv_froxel_aim(xp: vec2f) {
  dv_near_t = -1e30;
  dv_ion = 1.0;
  dv_near = l_zero();
  if (!dv_any_regions()) { return; }
  dv_fr = dv_froxel_range();
  dv_fr_uv = 0.5 * xp / (u_acc.cell.x * vec2f(textureDimensions(t_froxel).xy));
  let inv_log = 1.0 / log2(dv_fr.y / dv_fr.x);
  dv_fr_log = vec2f(inv_log, -log2(dv_fr.x) * inv_log);
}
// Sets dv_near and dv_ion for march units t.
fn dv_region(t: f32) {
  if (t == dv_near_t || !dv_any_regions()) { return; }
  dv_near_t = t;
  let a = max(t + obs.screen_cfg.z, dv_fr.x);
  dv_near = l_froxel(vec3f(dv_fr_uv, log2(a) * dv_fr_log.x + dv_fr_log.y));
}

// The H II regions whose light reaches this block of 8 x 8 cells.
const DV_NEAR: u32 = 256u;
var<workgroup> dv_near_n: atomic<u32>;
var<workgroup> dv_near_row: array<u32, 256>;
struct DvRay { eye: vec3f, dir: vec3f, d_len: f32 }
fn dv_cell_ray(xy: vec2f) -> DvRay {
  let d_v = vec3f((2.0 * xy * u_acc.cell.x - vec2f(obs.cam_r0.w, obs.cam_r1.w)) / obs.reserved0.y, -1.0);
  let o_v = vec3f(d_v.xy * obs.screen_cfg.z, 0.0);
  return DvRay(u_acc.at.xyz + vec3f(dot(obs.inv_cam_r0.xyz, o_v), dot(obs.inv_cam_r1.xyz, o_v), dot(obs.inv_cam_r2.xyz, o_v)),
    vec3f(dot(obs.inv_cam_r0.xyz, d_v), dot(obs.inv_cam_r1.xyz, d_v), dot(obs.inv_cam_r2.xyz, d_v)), length(d_v));
}
@compute @workgroup_size(8, 8, 1)
fn region_froxel(@builtin(global_invocation_id) g: vec3<u32>, @builtin(workgroup_id) wg: vec3<u32>, @builtin(local_invocation_index) li: u32) {
  let dims = textureDimensions(out_froxel);
  let shift = obs.screen_cfg.z;
  let r = dv_froxel_range();
  let a0 = r.x * pow(r.y / r.x, f32(g.z) / f32(dims.z));
  let a1 = r.x * pow(r.y / r.x, (f32(g.z) + 1.0) / f32(dims.z));
  // Width of a cell over its distance from the eye.
  let width = 2.0 * u_acc.cell.x / obs.reserved0.y;
  let regions = vt_tables[VT_FRAME_REGIONS];
  {
    let mid = dv_cell_ray(8.0 * vec2f(wg.xy) + 4.0);
    let at = mid.eye + mid.dir * (0.5 * (a0 + a1) - shift);
    let size = 0.5 * (a1 - a0) * mid.d_len + 6.0 * width * a1 * mid.d_len;
    for (var i = li; i < u32(regions.y); i += 64u) {
      if (vt_hii_share(i) <= 0.0) { continue; }
      let row = u32(regions.x) + HII_ROWS * i;
      let c = vt_tables[row + 8u];
      let sys = u32(vt_tables[row + 9u].y);
      if (length(vt_to_local(sys, at) - c.xyz) < c.w / vt_tables[row + 9u].x + size * vt_local_per_world(sys)) {
        let k = atomicAdd(&dv_near_n, 1u);
        if (k < DV_NEAR) { dv_near_row[k] = row; }
      }
    }
  }
  workgroupBarrier();
  if (any(g >= dims)) { return; }
  let count = min(atomicLoad(&dv_near_n), DV_NEAR);
  let ray = dv_cell_ray(vec2f(g.xy) + 0.5);
  let d_len = ray.d_len;
  let dir = ray.dir;
  let a = r.x * pow(r.y / r.x, (f32(g.z) + 0.5) / f32(dims.z));
  let p = ray.eye + dir * (a - shift);
  let fp = a * d_len * 2.0 / obs.reserved0.y;
  // The part of the starlight on the dust here that is the regions' own.
  var given = vec3f(0.0);
  var dust: array<f32, 4>;
  // The thin gas near a region takes its leaked photons from what the whole layer of its galaxy has of them.
  var taken = 0.0;
  var most = -1.0;
  for (var s = 0u; s < vt_frame.epoch.z; s++) {
    let pl = vt_to_local(s, p);
    let root = vt_root_node(s, pl);
    if (root == VT_NONE) { continue; }
    let lw = vt_local_per_world(s);
    let fpl = max(fp, vt_frame.pix.y) * lw;
    let n = vt_locate(s, root, pl, min(i32(floor(vt_level(fpl, s))), DV_CELL_LEVEL));
    if (n == VT_NONE) { continue; }
    let own_row = vt_systems[s].tables.x;
    let owned = vt_tables[own_row + VT_SYS_HII];
    let fine = smoothstep(1.0, 2.5, owned.y / (width * a * d_len * lw));
    dust[s] = vt_smooth_dust(s, n, pl, max(fpl, 0.01));
    // One number a cell: where galaxies overlap, the one with the most gas there.
    if (dust[s] <= most) { continue; }
    most = dust[s];
    taken = owned.x * fine;
    // Light of all the galaxy's stars (stellar-spectra.wgsl), and the share of it that dust near the regions scatters.
    var all = vec3f(0.0);
    for (var q = 0u; q < 8u; q++) {
      let w = 32u * s + 8u + 3u * q;
      all += bitcast<vec3f>(vec3u(peak[w], peak[w + 1u], peak[w + 2u]));
    }
    given = min(vt_tables[own_row + VT_SYS_COLOUR + 3u].xyz * owned.z / max(all, vec3f(1e-30)), vec3f(0.5)) * fine;
    // The table's light also holds the dust's own heat, which stays: in the infrared, where dust scatters next to nothing, all of it.
    given *= smoothstep(vec3f(0.012), vec3f(0.04), vt_band(s, 0u).xyz * vt_band(s, 1u).xyz);
  }
  var near = vec3f(0.0);
  var halo = 0.0;
  for (var i = 0u; i < count; i++) {
    let row = dv_near_row[i];
    let c = vt_tables[row + 8u];
    let own = vt_tables[row + 9u];
    let sys = u32(own.y);
    let o = vt_to_local(sys, ray.eye - dir * shift);
    let d = vt_dir_to_local(sys, dir) * own.x;
    let far = length(o - c.xyz) * own.x;
    let half = 0.5 * width * a * length(d);
    // Too small for the cells: it is part of the disc's smooth light from here.
    let fade = vt_hii_share((row - u32(regions.x)) / HII_ROWS) * smoothstep(1.0, 2.5, c.w / (width * max(far, 1e-9)));
    if (fade <= 0.0) { continue; }
    let per_world = length(d) / d_len;
    let v = hii_shine(row, sys, (o - c.xyz) * own.x + a * d, d, a0 - a, a1 - a, half, dust[sys] / per_world,
      vt_tables[row].x / max(far * 2.0 / obs.reserved0.y, 1e-9), per_world);
    let ext = vt_band(sys, 0u);
    near += v.xyz * ext.xyz * (fade * ext.w) * vt_band(sys, 1u).xyz;
    halo += fade * v.w;
  }
  m_eye = ray.eye;
  m_dir = dir;
  if (any(given > vec3f(0.0))) { near -= given * l_show(dv_star_light(a - shift)); }
  textureStore(out_froxel, g, vec4f(near, 1.0 - taken + halo / (1.0 + halo / HII_HALO_MAX)));
}

// Light of the dust round a compact H II region between x0 and x1 along the ray
// (from its centre, in its sigmas): its stars' light over their surroundings (even
// dust, a Gaussian cluster, out to a reach within its layer), scattered and
// re-emitted. The rest of that light is in the table (starlight.ts surroundings).
fn dv_region_glow(g: VtMarchGlow, x0: f32, x1: f32) -> Light {
  let a = clamp(x0, -g.half, g.half);
  let b = clamp(x1, -g.half, g.half);
  if (b <= a) { return l_zero(); }
  // Integral of light / (4 pi r^2) along the chord, less its value at the edge.
  let path = (atan(b / g.side) - atan(a / g.side)) / g.side - (b - a) * g.inv;
  let dust = vt_band(m_sys, 0u);
  let col = g.amp * path * dust.w;
  let alb = vt_band(m_sys, 1u);
  let ir = vt_band(m_sys, 3u);
  var j = l_mul(l_each(dust.xyz * alb.xyz * alb.w * (g.near * col)), l_cluster(g.tag));
  if (ir.w > 0.0) { j += l_dust_ir(ir.y * g.heat / (g.side * g.side), g.heat * col, ir.z); }
  return j;
}

// Luminance moments of the emission over depth: sum w, w t, about dv_ref
// (the ray's entry).
var<private> dv_mom: vec2<f32>;
// Light of compact sources as it reaches the eye: its sum and its sum times
// depth. They lie at a depth of their own, before or behind the dust around.
var<private> dv_glow: vec2<f32>;
var<private> dv_ref: f32;
fn dv_lum(c: vec3f) -> f32 { return (c.x + c.y + c.z) / 3.0; }
fn dv_places(scale: f32) -> vec4f {
  return vec4f(dv_glow.y / max(dv_glow.x, 1e-30), dv_glow.x * scale, dv_mom.x * scale, select(0.0, dv_ref + dv_mom.y / max(dv_mom.x, 1e-30), dv_mom.x > 0.0));
}
fn dv_shine(c: Light, t: f32) { dv_glow += dv_lum(l_show(l_mul(m_trans, c))) * vec2f(1.0, t); }
fn dv_moment(c: Light, t: f32) {
  let w = dv_lum(l_show(c));
  let x = t - dv_ref;
  dv_mom += vec2f(w, w * x);
}

// Where galaxy i can shine: the ellipsoid of in-plane radius cfg.w that both
// spheroids fade to zero on (stellar-volume.ts spheroidFit; the discs end well
// inside). Returns the scale that makes it a sphere. A box would start
// neighbouring rays at a face, and its edges would show in the outer light.
fn star_bound(i: u32) -> vec3f {
  return vec3f(1.0, 1.0, 1.0 / clamp(max(clips[i].halo.y, clips[i].bulge.y), 0.2, 1.0));
}
fn star_chord(i: u32, eye: vec3f, dir: vec3f) -> vec2f {
  let k = star_bound(i);
  let a = view_position(i, eye) * k; // eye relative to the camera origin
  let u = vec3f(dot(dir, clips[i].lv[0].xyz), dot(dir, clips[i].lv[1].xyz), dot(dir, clips[i].lv[2].xyz)) * k;
  let inv = 1.0 / dot(u, u);
  let tc = -dot(a, u) * inv;
  let c = a + u * tc;
  let h2 = (clips[i].cfg.w * clips[i].cfg.w - dot(c, c)) * inv;
  if (h2 <= 0.0) { return vec2f(1e20, -1e20); }
  return vec2f(tc - sqrt(h2), tc + sqrt(h2));
}

// Unresolved starlight (band emissivity per unit volume) at p, filtered to
// the footprint fp.
fn star_emis(p: vec3f, fp: f32) -> Light {
  var j=l_zero();
  for(var i=0u;i<u32(clips[0].cfg.z);i++){
    stellar_sys=i;
    let q=view_position(i,p);
    let lw=length(clips[i].lv[0].xyz);
    if(length(q*star_bound(i))<=clips[i].cfg.w){j+=star_local(q,fp*lw,p)*lw*lw*lw;}
  }
  return j;
}
// The eye as an offset from the camera origin: ahead of it by the axial shift (camera_eye_world_3d less the origin).
fn dv_eye() -> vec3f { return u_acc.at.xyz + obs.screen_cfg.z * obs.cam_r2.xyz; }
fn star_local(p: vec3f, fp: f32, world: vec3f) -> Light {
  let r = clips[stellar_sys].cfg.w;
  var surf = vec4f(0.0);
  let h = max(0.01, clips[stellar_sys].disc.w);
  var lay = vec4f(0.0, 0.0, 1.0, 1.0);
  var own = vec4f(0.0, 1.0, 0.0, 1.0);
  if (abs(p.z) < 8.0 * h + fp + clips[stellar_sys].shape.z) {
    let uv = (p.xy / r + 1.0) * 0.5;
    if (all(uv >= vec2f(0.0)) && all(uv <= vec2f(1.0))) {
      let n = f32(textureDimensions(t_star).x);
      let level = log2(max(fp * n / (2.0 * r), 1.0));
      surf = textureSampleLevel(t_star, s_star, uv, i32(stellar_sys), level);
      lay = textureSampleLevel(t_star_layers, s_star, uv, i32(stellar_sys), 0.0);
      if (surf.y + surf.z > 0.0) { own = own_layer(surf.yz, textureSampleLevel(t_star, s_star, uv, i32(stellar_sys) + DV_SYSTEMS, level), lay); }
    }
  }
  // The disc's stars near the eye are drawn one by one (subsystems/near-groups.ts); the field keeps the rest.
  let reach = clips[stellar_sys].shape.w;
  if (reach > 0.0) {
    let d = length(world - dv_eye()) * reach;
    if (d < 1.0) {
      let x = sqrt(d) * 15.0;
      let i = min(u32(x), 14u);
      surf = vec4f(surf.x, surf.yz * mix(clips[stellar_sys].near[i], clips[stellar_sys].near[i + 1u], x - f32(i)).yz, surf.w);
      dv_drawn = x;
    }
  }
  let light = stellar_emissivity(p, fp, fp, surf, lay, own);
  dv_drawn = -1.;
  return light;
}

// Depth of the drawn bands against V. The column is always carried as tau_V;
// `hi` and `lo` are the most and least opaque band's extinction over it.
// `scale` is 1 for every band the dust alone sets (k <= DV_BAND_K_DUST), and
// grows past it (gas below 912 A), so that rules written in tau_V can be read
// in the depth the picture sees. A step rule that follows the band belongs
// here too.
struct DvBandDepth { hi: f32, lo: f32, scale: f32 }
const DV_BAND_K_DUST: f32 = 6.0;
fn dv_band_depth(k: Light) -> DvBandDepth {
  let hi = l_hi(k);
  return DvBandDepth(hi, l_lo(k), max(hi / DV_BAND_K_DUST, 1.0));
}

// Extinction over tau_V that spans, blocks and tile classes are judged by. A
// span nearly clear in every band is read as one smooth column, without the
// gas's structure. That is sound where dust only absorbs, not where a clear band
// draws the gas itself (21 cm, free-free, far-infrared dust). A view with such
// a custom band (vt_tables[1].x = 1, host.ts writeFrame) is judged no clearer
// than V.
fn dv_step_k(k: Light) -> f32 { return max(l_hi(k), vt_tables[1].x); }

// Crossing levels recorded during the march, in tau_V: 24 from 0.002 to 22
// (0.002 * 1.5^j). When a band is more opaque than dust makes it the first
// level falls by `scale` and the ratio widens, so the same 24 reach from its
// surface to the depth where the clearer bands end.
const DV_CROSS: u32 = 24u;
var<private> dv_cross_first: f32 = 0.002;
var<private> dv_cross_ratio: f32 = 1.5;
fn dv_cross_begin() {
  let s = dv_band_depth(l_ext_most()).scale;
  dv_cross_first = 0.002 / s;
  dv_cross_ratio = select(1.5, 1.5 * pow(s, 1.0 / 23.0), s > 1.0);
}
fn dv_cross_level(j: u32) -> f32 { return dv_cross_first * pow(dv_cross_ratio, f32(j)); }
// Hang guard (counted: step-cap hits are telemetry, never a correctness device).
const DV_MAX_STEPS: u32 = 8192u; // dust reads
const DV_MAX_GAP: u32 = 1024u;   // steps of starlight alone
// Spans of a ray through one galaxy (ks_dense1); one cut short there is counted (vt_stats.single_cut).
const KS_MAX_SPANS: u32 = 256u;
// A step cut short by a cell edge goes on in the next cell: 'left' is its
// remaining length in ray t. Restarting there would put neighbouring rays on
// one sampling pattern, which aliases against the tightly wound dust near the
// centre as vertical ripples (frame averaging keeps them). Joining a short
// remainder to the next step would be a jump that draws a visible edge.
fn dv_plan(step_t: f32, left: f32) -> f32 {
  return select(step_t, clamp(left, 0.05 * step_t, step_t), left > 0.0);
}
// The reads of this ray's next step (dust-reads.wgsl). `smooth_k`: its dust a unit length without the noise, from the read before.
// What is in front counts without the noise too: the depth met jumps with the jitter, and with it the count.
fn dv_reads(smooth_k: f32, step_w: f32, fp: f32) -> u32 { return dv_reads_by(smooth_k, step_w, fp, u_acc.cfg.zw); }
// `rule` = share, most: cfg.zw, and inside a glowing region cell.yz (volume/reads.ts).
fn dv_reads_by(smooth_k: f32, step_w: f32, fp: f32, rule: vec2f) -> u32 {
  let k = l_ext();
  let shows = l_hi(l_mul(k, l_attn(k, m_smooth, 60.0))) * smooth_k * step_w * obs.flux_cfg.w;
  m_smooth += smooth_k * step_w;
  return dust_reads(shows, step_w / max(fp, 1e-30), rule.x, rule.y);
}

// Least-opaque-band extinction rate of this ray (dv_termination_rate).
var<private> occ_k: f32;
// The stellar step grows fourfold as that band's transmittance falls from
// 1/4 to 1/16: whatever lies behind contributes at most that fraction.
fn occ_grow(tau: f32) -> f32 { return clamp(0.25 * exp(occ_k * tau), 1., 4.); }

// The stellar grid voxel (xy) of the level holding p: the scale the
// march steps at there (the levels grow away from the galaxy centre, as
// the content does; finer detail is prefiltered to the step).
fn dv_level_w(p:vec3f)->f32{
  var w=1e20;
  for(var i=0u;i<u32(clips[0].cfg.z);i++){
    w=min(w,local_level(i,view_position(i,p))/length(clips[i].lv[0].xyz));
  }
  return w;
}
fn local_level(i:u32,p:vec3f)->f32{
  let q = abs(p);
  let inv_base = 1.0 / (61.44 * clips[i].lv[0].w);
  let uz = 4.0 * q.z * inv_base;
  let dz = min(uz, sqrt(8.0 * uz));
  let uxy = max(q.x, q.y) * inv_base;
  return clips[i].lv[0].w * clamp(max(uxy, dz), 1.0, 32.0);
}

// ------------------------------------------------------------ segments
// A closure page (dust-closure-march.wgsl) wants the same ray cut into depth
// segments, each lit and dimmed only by what lies past its own front. This
// constant is false in every other pipeline, and the hooks compile away.
override DV_SEGMENTED: bool = false;
const DV_SEGMENTS: u32 = 4u;
var<private> sg_end: array<f32, 4>;   // end of each segment in t (last: 1e30)
var<private> sg_i: u32;
var<private> sg_tr: vec3f;            // transmittance since this segment's front
var<private> sg_E: array<vec3f, 4>;
var<private> sg_tau: array<f32, 4>;
// A segment has one depth: where the detail it shows is. Of overlapping clouds
// the eye follows the one of most contrast, so depths are weighted by contrast
// squared. Step i of the dust takes a_i = e^dtau_i - 1 of all the light seen
// from behind it, V - F_i: V the light seen in all, F_i that from in front.
// V is known only at the end, so (a_i (V - F_i))^2 is kept as its three terms.
var<private> sg_F: f32;                // light seen so far in this segment
var<private> sg_V: array<f32, 4>;      // and in each when it ended
var<private> sg_q0: array<vec2f, 4>;   // sum of a^2, times distance
var<private> sg_q1: array<vec2f, 4>;   // a^2 F
var<private> sg_q2: array<vec2f, 4>;   // a^2 F^2, and compact light squared
var<private> sg_me: array<vec2f, 4>;   // smooth starlight, times distance
// Weight of smooth starlight's contrast, against 1 for dust, clusters and nebulae.
var<private> sg_smooth: f32;
fn sg_reset() {
  sg_i = 0u; sg_tr = vec3f(1.0); sg_F = 0.0;
  for (var j = 0u; j < DV_SEGMENTS; j++) { sg_E[j] = vec3f(0.0); sg_tau[j] = 0.0; sg_V[j] = 0.0; sg_q0[j] = vec2f(0.0); sg_q1[j] = vec2f(0.0); sg_q2[j] = vec2f(0.0); sg_me[j] = vec2f(0.0); }
}
fn sg_at(t: f32) {
  if (!DV_SEGMENTED) { return; }
  while (sg_i < DV_SEGMENTS - 1u && t >= sg_end[sg_i]) { sg_i += 1u; sg_tr = vec3f(1.0); sg_F = 0.0; }
}
// What is left of the segment holding t (after sg_at).
fn sg_room(t: f32) -> f32 {
  if (!DV_SEGMENTED) { return 1e30; }
  return sg_end[sg_i] - t;
}
fn sg_next(t: f32) -> f32 {
  if (!DV_SEGMENTED) { return 1e30; }
  for (var j = sg_i; j < DV_SEGMENTS; j++) { if (sg_end[j] > t) { return sg_end[j]; } }
  return 1e30;
}
fn sg_light(e: vec3f, t: f32, detail: f32) {
  if (!DV_SEGMENTED) { return; }
  sg_E[sg_i] += sg_tr * e;
  let w = dv_lum(sg_tr * e);
  let c = w * detail;
  sg_me[sg_i] += (w - c) * vec2f(1.0, t);
  sg_q2[sg_i] += c * c * vec2f(1.0, t);
  sg_F += w;
  sg_V[sg_i] = sg_F;
}
fn sg_dust(dtau: f32, step_t: vec3f, t: f32) {
  if (!DV_SEGMENTED) { return; }
  let a = exp(min(dv_lum(m_ext) * dtau, 8.0)) - 1.0; // deeper and V - F is lost to rounding
  let q = a * a * vec2f(1.0, t);
  sg_q0[sg_i] += q; sg_q1[sg_i] += q * sg_F; sg_q2[sg_i] += q * sg_F * sg_F;
  sg_tr *= step_t;
  sg_tau[sg_i] += dtau;
}

// Starlight across a gap with no dust (before, between and after the dust
// spans): stars only, attenuated by the column in front. Steps of two
// voxels of the stellar level geometry there (dv_level_w's levels grow
// away from the galaxy centre, as the content does), growing as the ray's
// least opaque band darkens (occ_grow); jittered per frame, so the
// accumulated frames stratify each step. The field is filtered to a
// fraction of the step (as the dust samples are).
fn star_gap(eye: vec3f, dir: vec3f, d_len: f32, begin: f32, end: f32, tau: f32, jitter: f32) -> Light {
  if (end <= begin) { return l_zero(); }
  let fp_rate = 2. * d_len / obs.reserved0.y;
  let gap_trans = m_trans;
  var j = l_zero();
  var t = begin;
  for (var i = 0u; i < DV_MAX_GAP && t < end; i++) {
    let fp = max(t + obs.screen_cfg.z, 0.) * fp_rate;
    let step = max(2. * occ_grow(tau) * dv_level_w(eye+dir*t) / d_len, fp / d_len) * u_acc.cfg.y;
    sg_at(t);
    let dt = min(min(step, end - t), sg_room(t));
    let tm = t + jitter * dt;
    let add = star_emis(eye + dir * tm, max(fp, u_acc.cfg.x * dt * d_len)) * (dt * d_len);
    j += add;
    sg_light(l_show(add), tm, 0.0);
    dv_moment(l_mul(add, gap_trans), tm);
    t += dt;
  }
  return l_mul(j, gap_trans);
}

// The column is independent of the observing filters. Radiance can
// terminate only when even the least opaque band is dark.
fn dv_termination_rate(k_ext: Light, column: bool) -> f32 {
  return select(l_lo(k_ext), 0.0, column);
}
// Optical depth in that band where radiance ends: transmittance e^-7
// (0.09%). The raster-stage readbacks that report tau_V (tauV,
// emissionNoDust, lineHa) keep the deeper e^-11.
fn dv_termination_tau() -> f32 {
  return select(7.0, 11.0, obs.counts_pad.z == 2u && (obs.counts_pad.w & 0xffu) == 1u);
}

// ------------------------------------------------------------ ray state
// One ray's running column, emission and depth bookkeeping (private: WGSL
// functions cannot capture the entry point's locals).
var<private> m_tau: f32;
var<private> m_smooth: f32; // depth of the gas maps' dust in front, without the noise (dv_reads)
var<private> m_trans: Light;
// Spectra of the recombination and diffuse gas light.
var<private> gas_hii: Light;
var<private> gas_dig: Light;
var<private> gas_hi: Light;
// Level of the first content node on the ray, relative to the root (-1: none): the Level of detail view.
var<private> m_lvl: i32;
var<private> m_emis: Light;
var<private> m_cursor: f32;
var<private> m_far: f32;
var<private> m_cross: array<f32, 24>;
var<private> m_k: u32;
var<private> m_threshold: f32;
var<private> m_start: f32;
var<private> m_finish: f32;
// Optical depth above the last crossing level and its depth moment: the
// final interval ends where linear growth would put that centroid, so the
// knots stay continuous as the total passes a crossing level.
var<private> m_tail_m: f32;
var<private> m_tail_c: f32;
var<private> m_dlen: f32;
var<private> m_jit: f32;

// Transparent intervals integrate stars as a gap up to their back face.
// Dense spans handle the leading gap once and carry stars in each step.
fn m_interval(a: f32, b: f32, dtau: f32, add: Light, tm: f32, stars_inline: bool, detail: f32) {
  let k_ext = l_ext();
  if (!stars_inline && m_cursor < min(b, m_far)) {
    m_emis += star_gap(m_eye, m_dir, m_dlen, m_cursor, min(b, m_far), m_tau, m_jit);
    m_cursor = min(b, m_far);
  }
  sg_at(a);
  if (dtau > 0.0) {
    let step_t = l_attn(k_ext, dtau, 60.0);
    if (l_any(add)) {
      let phi = l_self(k_ext, dtau, step_t);
      let e = l_mul(l_mul(m_trans, phi), add);
      m_emis += e;
      sg_light(l_show(phi) * l_show(add), tm, detail);
      dv_moment(e, tm);
    }
    sg_dust(dtau, l_show(step_t), tm);
    m_trans = l_mul(m_trans, step_t);
  } else {
    if (l_any(add)) {
      let e = l_mul(m_trans, add);
      m_emis += e;
      sg_light(l_show(add), tm, detail);
      dv_moment(e, tm);
    }
    return;
  }
  let next = m_tau + dtau;
  if (m_tau <= 0.0) { m_start = a; }
  let k0 = m_k;
  while (m_k < DV_CROSS && next >= m_threshold) {
    let f = (m_threshold - m_tau) / max(dtau, 1e-12);
    m_cross[m_k] = a + f * (b - a);
    m_k += 1u;
    m_threshold = dv_cross_level(m_k);
  }
  if (m_k > k0) {
    m_tail_m = next - dv_cross_level(m_k - 1u);
    m_tail_c = m_tail_m * 0.5 * (m_cross[m_k - 1u] + b);
  } else {
    m_tail_m += dtau;
    m_tail_c += dtau * 0.5 * (a + b);
  }
  m_finish = b;
  m_tau = next;
}

fn m_glow_colour(tag: u32) -> Light {
  if (tag == VT_GLOW_YOUNG) { return l_nebula(3u); }
  if (tag >= VT_GLOW_SUM) {
    let m = vt_prims_buf[tag - VT_GLOW_SUM].rows;
    return l_nebula(0u) * m[0].x + l_nebula(1u) * m[0].y + l_nebula(2u) * m[0].z + l_rim() * m[1].x;
  }
  if (tag >= VT_GLOW_HII) { return hii_lines(tag - VT_GLOW_HII, vec4f(vec3f(1.0), HII_RIM_MEAN)); }
  return l_cluster(tag);
}
// wisp: density structure of the ionised gas here; a region too small or far for its map still shows it.
// Clusters' light between the last call and t1: a compact complex has a
// normalized Gaussian chord and its own catalogue SED.
fn m_glow(hits: ptr<function, VtMarchHits>, t1: f32, wisp: f32) -> Light {
  var j = l_zero();
  for (var i = 0u; i < (*hits).glows; i++) {
    let g = (*hits).glow[i];
    let at = vt_gauss_cdf(t1 - g.t, 1.0 / g.rate);
    var e = l_zero();
    if (at > g.at) { e = m_glow_colour(g.tag) * (g.val * (at - g.at) * select(1.0, wisp, g.tag >= VT_GLOW_HII && g.tag != VT_GLOW_YOUNG)); }
    if (g.half > 0.0) { e += dv_region_glow(g, (g.begin - g.t) * g.rate, (t1 - g.t) * g.rate); }
    dv_shine(e, g.t);
    j += e;
    (*hits).glow[i].at = at;
    (*hits).glow[i].begin = t1;
  }
  for (var i = 0u; i < (*hits).nebs; i++) {
    let g = (*hits).neb[i];
    let at = vt_gauss_cdf(t1 - g.t, 1.0 / g.rate);
    if (at > g.at) {
      let e = (l_nebula(0u) * g.val.x + l_nebula(1u) * g.val.y + l_nebula(2u) * g.val.z + l_rim() * g.val.w + l_nebula(3u) * g.young) * (at - g.at);
      dv_shine(e, g.t);
      j += e;
    }
    (*hits).neb[i].at = at;
  }
  return j;
}

// A named cloud: a screen at its closest approach.
// Step control (BRICKS 7.3, S1 rule; S2 replaces it with node curvature
// bounds). Across the sheets: c_v of the thinnest layer height, or half the
// distance to the nearest sheet when the ray is far from every one, over
// the rate the ray crosses it (per unit t). Returns t units.
const DV_STEP_V: f32 = 0.35;
fn m_sheet_step(sys: u32, pl: vec3f, dl: vec3f, fpl: f32) -> f32 {
  let r0 = vt_systems[sys].tables.x + VT_SYS_COMP;
  let nc = min(bitcast<u32>(vt_tables[r0 + 4u].w), VT_MAX_COMP);
  let hs = vt_heights(pl);
  let h = min(hs.h.x, min(hs.h.y, hs.h.z));
  var step = 1e30;
  for (var c = 0u; c < nc; c++) {
    let cr = r0 + c * VT_COMP_ROWS_SYS;
    let m = mat4x3f(vt_tables[cr].xyz, vt_tables[cr + 1u].xyz, vt_tables[cr + 2u].xyz, vt_tables[cr + 3u].xyz);
    let q = m * vec4f(pl, 1.0);
    let dq = m * vec4f(dl, 0.0);
    let info = bitcast<vec4u>(vt_tables[cr + 4u]);
    let geo = vt_tables[cr + 5u];
    let geom = vt_tables[info.z];
    let r = max(length(q.xy), 1e-9);
    let u = log(r / geom.x) / geom.y;
    let turns = (atan2(q.y, q.x) - vt_gas_block_row(info.z, u, 0u).w) / 6.283185307;
    // The warp (aux.x) varies on kiloparsecs: read it from the coarse mips.
    let lod = f32(vt_gas_levels() - 1u) - 2.0;
    let z0 = vt_gas_sample(2u * info.x + 1u, u, turns - floor(turns), max(lod, 0.0)).x;
    let d = abs(q.z - z0) / geo.x;
    let rate = abs(dq.z) / geo.x;
    step = min(step, DV_STEP_V * max(h, 0.5 * d) / max(rate, 1e-30));
  }
  return step;
}

// Smooth kappa bounds exclude the GAMER multiplier: Phi above this is rare
// enough that a span this thin stays below the transparency limit.
const DV_PHI_MAX: f32 = 8.0;
const DV_TRANSPARENT: f32 = 1e-3;
// A step whose disc cannot reach this column has only halo dust. Far below any
// disc the picture shows: where a node face cuts the sheet the short piece has a
// small column of its own, and leaving it out drew the face as a thin dark line.
const DV_NO_DISC: f32 = 1e-9;

// The ray through full-resolution position xp (its samples at m_jit of each step).
fn m_aim(xp: vec2f, jitter: f32) {
  dv_froxel_aim(xp);
  let focal = obs.reserved0.y;
  m_jit = jitter;
  let d_v = vec3<f32>((xp.x - obs.cam_r0.w) / focal, (xp.y - obs.cam_r1.w) / focal, -1.0);
  m_dlen = length(d_v);
  // #flow fl_d = d_v.xy;
  m_dir = vec3<f32>(dot(obs.inv_cam_r0.xyz, d_v), dot(obs.inv_cam_r1.xyz, d_v), dot(obs.inv_cam_r2.xyz, d_v));
  let o_v = vec3<f32>(d_v.xy * obs.screen_cfg.z, 0.0);
  m_eye = u_acc.at.xyz + vec3<f32>(dot(obs.inv_cam_r0.xyz, o_v), dot(obs.inv_cam_r1.xyz, o_v), dot(obs.inv_cam_r2.xyz, o_v));
  m_k = 0u;
  dv_cross_begin();
  m_threshold = dv_cross_level(0u);
  m_tau = 0.0;
  m_smooth = 0.0;
  m_trans = l_attn(l_zero(), 0.0, 60.0);
  m_lvl = -1;
  m_emis = l_zero();
  m_start = 0.0;
  m_finish = 0.0;
  m_tail_m = 0.0;
  m_tail_c = 0.0;
}

// March the aimed ray between r0 and r1: every pipeline's ray but the split kernels'. Returns the steps taken.
fn m_march(xp: vec2f, r0: f32, r1: f32) -> u32 {
    let eye = m_eye; let dir = m_dir; let d_len = m_dlen;
    let shift = obs.screen_cfg.z;
    let near = obs.reserved0.z - shift;
    let column = obs.counts_pad.z == 2u && (obs.counts_pad.w & 0x100u) != 0u;
    let k_term = dv_termination_rate(l_ext_least(), column);
    let term_tau = dv_termination_tau();
    occ_k = k_term;
    let pix = 2.0 / obs.reserved0.y; // half-resolution footprint per unit range
    m_cursor=1e20;
    m_far=-1e20;
    for(var i=0u;i<u32(clips[0].cfg.z);i++){
      let c=star_chord(i,eye,dir);
      let t0=max(near,c.x);
      if(c.y>t0){m_cursor=min(m_cursor,t0);m_far=max(m_far,c.y);}
    }
    // No unresolved stars: column readbacks, a debug view, a placed system
    // (its field is zero until it has its own subtree, step 3b).
    let stars_on = !(column || clips[0].spheroid.w > 0. || (obs.counts_pad.z == 1u && obs.counts_pad.w == 6u));
    m_cursor = max(m_cursor, r0);
    m_far = min(m_far, r1);
    if (!stars_on) { m_cursor = m_far; }
    // Dust physics runs for the display with dust on and for every
    // readback (emissionNoDust keeps the dust's own light, without its
    // extinction: flux_cfg.w = 0 there).
    let dust_on = obs.flux_cfg.w;
    let walk = vt_frame.epoch.z > 0u && (stars_on || dust_on > 0.0 || obs.counts_pad.z == 2u);
    var steps = 0u;
    var left = 0.0;
    if (walk) {
      let fp_rate = d_len * pix;
      var ray = VtRay(eye, r0, dir, r1, shift * fp_rate, fp_rate, m_jit, 0.0);
      var cur = vt_begin(ray);
      let k_hi = dv_step_k(l_ext_most());
      let mask = VT_DUST | VT_GAMER | select(0u, VT_NEB, stars_on) | select(0u, VT_HI, stars_on && vt_tables[1].y > 0.0);
      var mhits: VtMarchHits;
      var way: VtWalk;
      loop {
        if (steps >= DV_MAX_STEPS || k_term * m_tau > term_tau) { break; }
        let span = vt_walk(&cur, &way);
        if (way.done) { break; }
        m_enter(span.sys[0]);
        let len = span.t1 - span.t0;
        vt_prims_march(span, ray, &mhits);
        gk_begin(span, ray);
        // #flow fl_span(span);
        let np = mhits.n;
        let page = vt_nodes[span.node[0]];
        let owner = page.dust & VT_SLOT_MASK;
        if (m_lvl < 0 && owner != VT_NO_SLOT) {
          m_lvl = max(vt_node_level(page) - vt_systems[span.sys[0]].root_lo.w, 0);
        }
        if (np == 0u && span.n == 1u && owner != VT_NO_SLOT &&
            span.kappa_max * len * d_len * k_hi * DV_PHI_MAX * max(dust_on, 1.0) < DV_TRANSPARENT) {
          var ta = span.t0;
          loop {
            let tb = min(span.t1, sg_next(ta));
            steps += 1u;
            let col = vt_sheet_column(span, ray, ta, tb);
            let c = col.x + col.y + col.z + col.w;
            var glow = l_zero();
            if (stars_on) { glow = m_glow(&mhits, tb, 1.0); }
            let light = dv_col_light(stars_on);
            // #flow if (fl_n > 0u) {
            // #flow   if (stars_on && m_cursor < min(tb, m_far)) { m_emis += star_gap(eye, dir, d_len, m_cursor, min(tb, m_far), m_tau, m_jit); m_cursor = min(tb, m_far); }
            // #flow   if (fl_run_m(ta, tb, c * dust_on, light + glow, span_fp(ray, ta), d_len, stars_on, dust_on, k_term, term_tau)) { break; }
            // #flow } else
            if (c > 0.0 || l_any(light)) {
              m_interval(ta, tb, c * dust_on, light + glow, dv_col_t(select(ta, 0.5 * (ta + tb), DV_SEGMENTED)), false, 1.0);
            } else if (l_any(glow)) {
              m_interval(ta, tb, 0.0, glow, 0.5 * (ta + tb), true, 1.0);
            }
            ta = tb;
            if (!DV_SEGMENTED || !(ta < span.t1) || steps >= DV_MAX_STEPS) { break; }
          }
          continue;
        }
        if (m_cursor < min(span.t0, m_far)) {
          m_emis += star_gap(eye, dir, d_len, m_cursor, min(span.t0, m_far), m_tau, m_jit);
        }
        m_cursor = max(m_cursor, min(span.t1, m_far));
        let pc = vt_make_page_cache(span.sys[0], page);
        let s_n = span.n;
        let s_sys = vec4u(span.sys[0], span.sys[1], span.sys[2], span.sys[3]);
        let s_node = vec4u(span.node[0], span.node[1], span.node[2], span.node[3]);
        let t_end = span.t1;
        var t = span.t0;
        world_direction = dir;
        var vert = 1e30;
        for (var k = 0u; k < s_n; k++) {
          let j = s_sys[k]; vt_load(j);
          let d = vt_dir_to_local(j, dir);
          vert = min(vert, m_sheet_step(j, vt_to_local(j, eye) + d * t, d, span_fp(ray, t) * vt_local_per_world(j)));
        }
        var hi = 0u;
        var star_end = t;
        var j_star = l_zero();
        var star_i = sg_i;
        let inv_dlen = 1.0 / d_len;
        var plan = 0.0;
        var part = 0.0;
        var t_step = t;
        var reads = 0u; // still to do in this step
        while (t < t_end) {
          if (steps >= DV_MAX_STEPS) { break; }
          steps += 1u;
          let fp = span_fp(ray, t);
          let along = 1.4 * max(fp, dv_level_w(eye + dir * t));
          let step_t = max(min(along * inv_dlen, vert), fp * inv_dlen) * u_acc.cfg.y;
          if (reads == 0u) {
            plan = dv_plan(step_t, left);
            sg_at(t);
            let whole = min(min(plan, t_end - t), sg_room(t));
            left = plan - whole;
            reads = dv_reads(vt_smooth, whole * d_len, fp);
            part = whole / f32(reads);
            t_step = t + whole;
          }
          reads -= 1u;
          let dt = select(part, max(t_step - t, 0.0), reads == 0u);
          while (hi < np && mhits.hit[hi].t < t + dt) {
            m_interval(mhits.hit[hi].t, mhits.hit[hi].t, mhits.hit[hi].val * dust_on, dv_hit_light(mhits.hit[hi], stars_on), mhits.hit[hi].t, true, 1.0);
            hi += 1u;
          }
          let tm = t + m_jit * dt;
          let step_w = dt * d_len;
          let fpg = max(fp, u_acc.cfg.x * step_w);
          let pt = eye + dir * tm;
          vt_ahead = t + dt - tm;
          let ms = vt_sample_march(s_n, s_sys, s_node, pt, fpg, mask, pc);
          vert = DV_STEP_V * max(vt_hint.z * vt_hint.y, 0.5 * vt_hint.x);
          let kd = ms.kd;
          var add = l_zero();
          var stars = l_zero();
          if (DV_SEGMENTED && star_i != sg_i) { star_end = t; star_i = sg_i; } // a segment keeps its own light
          if (stars_on && t >= star_end - 1e-3 * dt) {
            let dg = min(min(plan + step_t * f32(KS_STAR_STEPS - 1u), t_end - t), sg_room(t));
            let tg = t + m_jit * dg;
            j_star = star_emis(eye + dir * tg, max(fp, u_acc.cfg.x * dg * d_len));
            star_end = t + dg;
          }
          if (stars_on) { stars = j_star; add = (stars + dv_gas_light(ms.neb, tm)) * step_w + m_glow(&mhits, t + dt, vt_wisp); }
          if (kd > 0.0 && (dust_on > 0.0 || obs.counts_pad.z == 2u)) { add += dv_step_light(tm) * (kd * step_w); }
          // #flow if (fl_n > 0u) {
          // #flow   if (fl_run_m(t, t + dt, kd * step_w * dust_on, add, fp, d_len, stars_on, dust_on, k_term, term_tau)) { break; }
          // #flow } else
          if (kd > 0.0 || stars_on) {
            var detail = 1.0;
            if (DV_SEGMENTED) { detail = 1.0 - min(1.0, dv_lum(l_show(stars)) * step_w / max(dv_lum(l_show(add)), 1e-30)); }
            m_interval(t, t + dt, kd * step_w * dust_on, add, tm, true, detail);
            if (k_term * m_tau > term_tau) { break; }
          }
          t += dt;
        }
        while (hi < np) {
          m_interval(mhits.hit[hi].t, mhits.hit[hi].t, mhits.hit[hi].val * dust_on, dv_hit_light(mhits.hit[hi], stars_on), mhits.hit[hi].t, true, 1.0);
          hi += 1u;
        }
      }
    }
    if (m_cursor < m_far && k_term * m_tau <= term_tau) {
      m_emis += star_gap(eye, dir, d_len, m_cursor, m_far, m_tau, m_jit);
    }
    // Radiance ended early. Splats behind still need the column that the
    // e^-11 march gave them, or bright stars show through the lane: carry
    // the rest up to that depth as a screen where the march stopped.
    let deep = 11.0 / max(k_term, 1e-12);
    if (k_term * m_tau > term_tau && m_tau < deep) {
      sg_dust(deep - m_tau, l_show(l_attn(l_ext(), deep - m_tau, 60.0)), m_finish);
      let k0 = m_k;
      while (m_k < DV_CROSS && deep >= m_threshold) {
        m_cross[m_k] = m_finish;
        m_k += 1u;
        m_threshold = dv_cross_level(m_k);
      }
      if (m_k > k0) {
        m_tail_m = deep - dv_cross_level(m_k - 1u);
        m_tail_c = m_tail_m * m_finish;
      } else {
        m_tail_m += deep - m_tau;
        m_tail_c += (deep - m_tau) * m_finish;
      }
      m_tau = deep;
    }
    return steps;
}

// A shallow group keeps rays at similar disc latitudes together.
// Match the march dispatch in DustVolume.encode.
@compute @workgroup_size(16, 2, 1)
fn main(@builtin(global_invocation_id) local_gid: vec3<u32>) {
  let gid = vec3<u32>(local_gid.x, local_gid.y + band.x, local_gid.z);
  let dims = textureDimensions(out_t);
  if (gid.x >= dims.x || gid.y >= dims.y) { return; }
  m_aim(vec2f(0.0), 0.0);
  dv_mom = vec2f(0.0);
  dv_glow = vec2f(0.0);
  dv_ref = 0.0;
  var emis_scale = 0.0;
  var ka = vec4<f32>(0.0);
  var kb = vec4<f32>(0.0);
  let n = u32(clips[0].cfg.x);
  if (clips[0].cfg.y > 0.5 && n > 0u) {
    let jit = dv_jitter(gid.xy);
    let xp = vec2f(f32(gid.x) * 2.0 + 2.0 * jit.y, f32(gid.y) * 2.0 + 2.0 * jit.z);
    m_aim(xp, jit.x);
    let near = obs.reserved0.z - obs.screen_cfg.z;
    dv_ref = near;
    let steps = m_march(xp, near, 1e20);
    if (steps >= DV_MAX_STEPS) { atomicAdd(&vt_stats.step_cut, 1u); }
  if ((vt_frame.epoch.w & VT_FLAG_COUNT) != 0u) { atomicAdd(&vt_stats.rays, 1u); atomicAdd(&vt_stats.steps, steps); }
    // The deposit and the light rows are per unit source area.
    emis_scale = obs.flux_cfg.y / (m_dlen * m_dlen * m_dlen);
    m_emis *= emis_scale;
    // Depth at each knot of the column (dv_knot), interpolating the crossings.
    var knots = array<f32, 8>(0., 0., 0., 0., 0., 0., 0., 0.);
    let tail_lo = select(m_start, m_cross[max(m_k, 1u) - 1u], m_k > 0u);
    let tail_end = clamp(2.0 * m_tail_c / max(m_tail_m, 1e-20) - tail_lo, tail_lo, max(m_finish, tail_lo));
    let end = select(m_finish, tail_end, m_tail_m > 0.0);
    knots[0] = m_start;
    knots[7] = end;
    let tau = m_tau;
    let ratio = dv_knot_ratio(tau);
    for (var q = 1u; q < 7u; q++) {
      let goal = dv_knot(ratio, q);
      var lo_tau = 0.0;
      var lo_t = m_start;
      var hi_tau = tau;
      var hi_t = end;
      for (var j = 0u; j < m_k; j++) {
        let lv = dv_cross_level(j);
        if (lv <= goal) { lo_tau = lv; lo_t = m_cross[j]; }
        else { hi_tau = lv; hi_t = m_cross[j]; break; }
      }
      knots[q] = mix(lo_t, hi_t, clamp((goal - lo_tau) / max(hi_tau - lo_tau, 1e-12), 0.0, 1.0));
    }
    ka = vec4<f32>(knots[0], knots[1], knots[2], knots[3]);
    kb = vec4<f32>(knots[4], knots[5], knots[6], knots[7]);
  }
  var ot = vec4<f32>(m_tau, l_show(m_emis));
  // Level of detail view: the emission in the colour of the tree level
  // the ray first reads (grey: no content node).
  if (select(0u, obs.counts_pad.w, obs.counts_pad.z == 1u) == 3u) {
    let lum = dv_lum(l_show(m_emis));
    ot = vec4<f32>(0.0, dv_tree_level_color(m_lvl) * lum);
  }
  let w = u_acc.jit.w;
  if (w < 1.0) {
    // Running mean of tau and emission; the depths are column-weighted, as
    // the raster blends neighbouring texels (an empty frame has no depths).
    let pt = textureLoad(last_frame, vec2<i32>(gid.xy), 2, 0);
    let wp = (1.0 - w) * pt.x;
    let wc = w * m_tau;
    let wk = wc / max(wp + wc, 1e-30);
    if (wp + wc > 0.0) {
      ka = mix(textureLoad(last_frame, vec2<i32>(gid.xy), 0, 0), ka, wk);
      kb = mix(textureLoad(last_frame, vec2<i32>(gid.xy), 1, 0), kb, wk);
    }
    ot = mix(pt, ot, w);
  }
  textureStore(out_a, vec2<i32>(gid.xy), ka);
  textureStore(out_b, vec2<i32>(gid.xy), kb);
  l_store(vec2<i32>(gid.xy), ot, m_emis);
  textureStore(out_d, vec2<i32>(gid.xy), dv_places(emis_scale));
}

fn dv_tree_level_color(l: i32) -> vec3<f32> {
  if (l < 0) { return vec3<f32>(0.6); }
  if (l == 0) { return vec3<f32>(0.22, 0.56, 1.00); }
  if (l == 1) { return vec3<f32>(0.16, 0.92, 0.48); }
  if (l == 2) { return vec3<f32>(1.00, 0.72, 0.14); }
  return vec3<f32>(0.98, 0.24, 0.88);
}

// Footprint (world units) at axial t.
fn span_fp(ray: VtRay, t: f32) -> f32 { return max(ray.fp0 + ray.fp_rate * t, 0.0); }

// ------------------------------------------------------------ kernel-split 2D-ordered tile march
// Splits 16x2 screen tiles by work (0=light/thin/halo, 1=single-system prim-free
// dense, 2=multi-system prim-free dense, 3=prim/cavity/cluster) using a single
// classification pass + deterministic 2D-ordered tile scan + indirect dispatches.
// Every SIMDgroup stays an intact 16x2 screen tile in exact 2D screen order.
// m_cross[24] is spilled to Tile-SoA storage (3 KB/tile L1-resident) and knots[8]
// is computed scalar-by-scalar, eliminating all dynamically-indexed local arrays
// from ks_dense1. Uses the exact same physics functions.

struct KsWork {
  cnt: array<atomic<u32>, 4>,
  num: array<u32, 4>,         // 0=light, 1=dense1, 2=denseN, 3=prim (tile counts)
  pad: array<u32, 8>,         // pad[0] = n_tiles, pad[1] = tile_stride
  data: array<u32>,
}
@group(2) @binding(1) var<storage, read_write> ks: KsWork;

// ks.data layout (band.z = tile_stride):
//   0 * band.z .. 1 * band.z - 1 : per-tile class (0=skip, 1=light, 2=dense1, 3=denseN, 4=prim)
//   1 * band.z .. 5 * band.z - 1 : 4 deterministic 2D-ordered tile queues (tile_id)
//   5 * band.z ..                : Tile-SoA m_cross[24] scratch (768 u32 per active tile)
// 773 * band.z ..                : per-tile noise fade depths (KS_FADE u32 per tile_id, ks_fade)
fn ks_cross_r(tile_wg: u32, li: u32, k: u32) -> f32 {
  return bitcast<f32>(ks.data[5u * band.z + tile_wg * 768u + k * 32u + li]);
}
fn ks_cross_w(tile_wg: u32, li: u32, k: u32, val: f32) {
  ks.data[5u * band.z + tile_wg * 768u + k * 32u + li] = bitcast<u32>(val);
}

// Where the dust still ahead of a ray can no longer change the picture in any
// drawn band, neither by what it hides nor by its own glow, its density noise
// fades to its mean (1), which conserves dust mass, and the samplers skip it.
// Largest change allowed, as a fraction of the light arriving from there on.
const KS_FAR_EPS: f32 = 0.01;
// Fade depths are kept for transmittances exp(-i * KS_FAR_W), i = 0..4; the
// last is KS_FAR_EPS itself, below which anything ahead is far.
const KS_FADE: u32 = 5u;
const KS_FAR_W: f32 = 1.1512925;
// The fade on this ray given its dust so far: x = depth at which the noise is
// still whole, y = depth beyond which it is gone (error KS_FAR_EPS; at x it
// would be exp(KS_FAR_W), 3.2 times that). Continuous in the column. Read once
// a node: a stale value only keeps noise longer.
fn ks_fade(tile_id: u32) -> vec2f {
  let l = min(occ_k * m_tau / KS_FAR_W, f32(KS_FADE - 1u));
  let i = u32(l);
  let b = 773u * band.z + tile_id * KS_FADE;
  let s0 = bitcast<f32>(ks.data[b + i]);
  let s1 = bitcast<f32>(ks.data[b + min(i + 1u, KS_FADE - 1u)]);
  let s2 = bitcast<f32>(ks.data[b + min(i + 2u, KS_FADE - 1u)]);
  let f = l - f32(i);
  return vec2f(mix(s1, s2, f), mix(s0, s1, f));
}
// Share of the noise kept at t.
fn ks_noise(fade: vec2f, t: f32) -> f32 { return clamp((fade.y - t) / max(fade.y - fade.x, 1e-6), 0.0, 1.0); }
// Steps lengthen up to this many times where the noise is gone: nothing the dust
// does there shows. Light from gas (its share of the light at the last step)
// holds them back, and the sheet's own limit (vert) always applies.
// Held at 1: longer steps also thin the starlight samples, which draws faint
// bands in smooth near-infrared sky.
const KS_FAR_STEP: f32 = 1.0;
fn ks_far_step(fade: vec2f, t: f32, gas: f32) -> f32 {
  return mix(KS_FAR_STEP, 1.0, max(ks_noise(fade, t), gas));
}
fn ks_gas_share(gas: Light, stars: Light) -> f32 { return l_hi(l_share(gas, gas + stars)); }
fn ks_tile_id(q: u32, wg_x: u32) -> u32 { return ks.data[(1u + q) * band.z + wg_x]; }

var<workgroup> ks_wg_cls: array<u32, 32>;

struct KsGeom {
  eye: vec3f,
  dir: vec3f,
  d_len: f32,
  jit_x: f32,
  near: f32,
  fp0: f32,
  fp_rate: f32,
  stars_on: bool,
  k_term: f32,
  term_tau: f32,
  far: f32,
}
// Where a ray that starts inside a sphere (xyz centre, |w| radius) leaves it, no nearer than lo.
fn ks_sphere(eye: vec3f, dir: vec3f, ball: vec4f, lo: f32) -> f32 {
  let o = eye - ball.xyz;
  let a = dot(dir, dir); let b = dot(o, dir);
  return max((sqrt(max(b * b - a * (dot(o, o) - ball.w * ball.w), 0.0)) - b) / a, lo);
}

fn ks_ray_geom_basic(gid: vec2<u32>) -> KsGeom {
  let focal = obs.reserved0.y;
  let jit = dv_jitter(gid);
  let xp = f32(gid.x) * 2.0 + 2.0 * jit.y;
  let yp = f32(gid.y) * 2.0 + 2.0 * jit.z;
  let d_v = vec3f((xp - obs.cam_r0.w) / focal, (yp - obs.cam_r1.w) / focal, -1.0);
  let d_len = length(d_v);
  // #flow fl_d = d_v.xy;
  let dir = vec3f(dot(obs.inv_cam_r0.xyz, d_v), dot(obs.inv_cam_r1.xyz, d_v), dot(obs.inv_cam_r2.xyz, d_v));
  let shift = obs.screen_cfg.z;
  let o_v = vec3f(d_v.xy * shift, 0.0);
  let eye = u_acc.at.xyz + vec3f(dot(obs.inv_cam_r0.xyz, o_v), dot(obs.inv_cam_r1.xyz, o_v), dot(obs.inv_cam_r2.xyz, o_v));
  var near = obs.reserved0.z - shift;
  var far = 1e20;
  if (u_acc.range.w > 0.0) { far = ks_sphere(eye, dir, u_acc.range, near); }
  if (u_acc.range.w < 0.0) { near = ks_sphere(eye, dir, u_acc.range, near); }
  if (u_acc.until.w > 0.0) { far = ks_sphere(eye, dir, u_acc.until, near); }
  let column = obs.counts_pad.z == 2u && (obs.counts_pad.w & 0x100u) != 0u;
  let k_term = dv_termination_rate(l_ext_least(), column);
  let term_tau = dv_termination_tau();
  let stars_on = !(column || clips[0].spheroid.w > 0. || (obs.counts_pad.z == 1u && obs.counts_pad.w == 6u));
  let pix = 2.0 / focal;
  let fp_rate = d_len * pix;
  return KsGeom(eye, dir, d_len, jit.x, near, shift * fp_rate, fp_rate, stars_on, k_term, term_tau, far);
}

fn ks_ray_geom(gid: vec2<u32>) -> KsGeom {
  let g = ks_ray_geom_basic(gid);
  let jit = dv_jitter(gid);
  let xp = f32(gid.x) * 2.0 + 2.0 * jit.y;
  let yp = f32(gid.y) * 2.0 + 2.0 * jit.z;
  dv_froxel_aim(vec2f(xp, yp));
  dv_ref = g.near;
  occ_k = g.k_term;
  m_eye = g.eye;
  m_dir = g.dir;
  m_k = 0u;
  dv_cross_begin();
  m_threshold = dv_cross_level(0u);
  m_tau = 0.0;
  m_smooth = 0.0;
  m_trans = l_attn(l_zero(), 0.0, 60.0);
  m_lvl = -1;
  m_emis = l_zero();
  m_start = 0.0;
  m_finish = 0.0;
  m_tail_m = 0.0;
  m_tail_c = 0.0;
  dv_mom = vec2f(0.0);
  dv_glow = vec2f(0.0);
  m_cursor = 1e20;
  m_far = -1e20;
  for (var i = 0u; i < u32(clips[0].cfg.z); i++) {
    let c = star_chord(i, g.eye, g.dir);
    let t0 = max(g.near, c.x);
    let t1 = min(g.far, c.y);
    if (t1 > t0) { m_cursor = min(m_cursor, t0); m_far = max(m_far, t1); }
  }
  if (!g.stars_on) { m_cursor = m_far; }
  return g;
}

// Exact conservative ray-vs-prim test for classification (zero false negatives).
// Checks cavity cylinder (2*a + shell) and exact ellipsoid qq <= 30 for clouds/clusters.
fn ks_node_hits_prim(node_idx: u32, ol: vec3f, dl: vec3f, t0: f32, t1: f32, fp0: f32, fp_rate: f32, lw: f32) -> bool {
  let pr = vt_prim_range(node_idx);
  if (pr.y == 0u) { return false; }
  for (var i = 0u; i < pr.y; i++) {
    let q = vt_prims_buf[pr.x + i];
    let kind = q.kind_flags & 0xFFu;
    if (kind == VT_PRIM_BOX) {
      if (vt_box_missed(q, ol - q.centre, dl, t0, t1, fp0, fp_rate, lw)) { i += u32(q.params.x); }
      continue;
    }
    // #flow if (kind == VT_PRIM_FLOW) { if (fl_crosses(u32(q.params.x), t0, t1)) { return true; } continue; }
    if (kind == VT_PRIM_CAVITY) {
      let r = 2.0 * q.params.x + max(q.params.w, 0.0);
      let oc = ol.xy - q.centre.xy;
      let vv = dot(dl.xy, dl.xy);
      let ts = clamp(-dot(oc, dl.xy) / max(vv, 1e-30), t0, t1);
      let d = oc + dl.xy * ts;
      if (dot(d, d) <= r * r) { return true; }
      continue;
    }
    if (kind == VT_PRIM_SUM) {
      let oc = ol - q.centre;
      let ts = clamp(-dot(oc, dl) / max(dot(dl, dl), 1e-30), t0, t1);
      let near = oc + ts * dl;
      let fp = (fp0 + fp_rate * max(ts, 0.0)) * lw;
      if (dot(near, near) <= 30.0 * (max(q.params.x, q.params.y) + 0.25 * fp * fp)) { return true; }
      continue;
    }
    if (kind == VT_PRIM_HII) {
      let row = vt_hii_seat(q).row;
      if (row == 0u) {
        let away = ol - q.centre + clamp(-dot(ol - q.centre, dl) / max(dot(dl, dl), 1e-30), t0, t1) * dl;
        let wide = (fp0 + fp_rate * max(t1, 0.0)) * lw;
        if (dot(away, away) <= 30.0 * (max(q.params2.x, q.params2.y) + 0.25 * wide * wide)) { return true; }
        continue;
      }
      let g = vt_tables[row];
      let oc = ol - q.centre;
      let ts = clamp(-dot(oc, dl) / max(dot(dl, dl), 1e-30), t0, t1);
      let near = oc + ts * dl;
      let fp = (fp0 + fp_rate * max(ts, 0.0)) * lw;
      let rl = g.x / q.params.y;
      let core = VT_YOUNG_PC / q.params.y;
      let reach = select(5.5 * sqrt(max(0.2 * rl * rl, core * core) + 0.25 * fp * fp), max(5.5 * 0.45 * rl, hii_reach(row) / q.params.y), vt_tables[row + 1u].z > 0.0 && rl > 3.0 * fp);
      // Gas drawn into a cloud is read by the walk that knows the clouds.
      let lim = select(min(reach, q.params.z), q.params.z, vt_tables[row + 5u].x <= 0.0 && vt_tables[row + 5u].y > 0.0);
      if (dot(near, near) <= lim * lim) { return true; }
      continue;
    }
    if (kind == VT_PRIM_SHELL || kind == VT_PRIM_PN) {
      let oc = ol - q.centre;
      let ts = clamp(-dot(oc, dl) / max(dot(dl, dl), 1e-30), t0, t1);
      let near = oc + ts * dl;
      let fp = (fp0 + fp_rate * max(ts, 0.0)) * lw;
      var lim2 = q.params.z * q.params.z + 7.5 * fp * fp;
      if (kind == VT_PRIM_SHELL) { lim2 = rm_reach2(q, fp); }
      if (dot(near, near) <= lim2) { return true; }
      continue;
    }
    if (kind != VT_PRIM_CLOUD && kind != VT_PRIM_CLUSTER) { continue; }
    let m = q.rows;
    let oc = ol - q.centre;
    let u0 = vec3f(dot(oc, m[0]), dot(oc, m[1]), dot(oc, m[2]));
    let v = vec3f(dot(dl, m[0]), dot(dl, m[1]), dot(dl, m[2]));
    let vv = max(dot(v, v), 1e-30);
    let ts = -dot(u0, v) / vv;
    let wq = u0 + ts * v;
    // A cloud is a screen at closest approach; a cluster shines along its chord.
    let qq = dot(wq, wq) * select(1.0, vt_glow_soft(m, (fp0 + fp_rate * max(ts, 0.0)) * lw), kind == VT_PRIM_CLUSTER);
    if (qq > 30.0) { continue; }
    let reach = select(0.0, sqrt(30.0 - qq) / sqrt(vv), kind == VT_PRIM_CLUSTER);
    if (ts + reach >= t0 && ts - reach < t1) { return true; }
  }
  return false;
}

// Interval accumulator writing m_cross directly to Tile-SoA ks.data (zero m_cross[24] in regs).
fn ks_interval(tile_wg: u32, li: u32, a: f32, b: f32, dtau: f32, add: Light, tm: f32) {
  let k_ext = l_ext();
  if (dtau > 0.0) {
    let step_t = l_attn(k_ext, dtau, 60.0);
    if (l_any(add)) {
      let phi = l_self(k_ext, dtau, step_t);
      let e = l_mul(l_mul(m_trans, phi), add);
      m_emis += e;
      dv_moment(e, tm);
    }
    m_trans = l_mul(m_trans, step_t);
  } else {
    if (l_any(add)) {
      let e = l_mul(m_trans, add);
      m_emis += e;
      dv_moment(e, tm);
    }
    return;
  }
  let next = m_tau + dtau;
  if (m_tau <= 0.0) { m_start = a; }
  let k0 = m_k;
  var last_cx = 0.0;
  while (m_k < DV_CROSS && next >= m_threshold) {
    let f = (m_threshold - m_tau) / max(dtau, 1e-12);
    last_cx = a + f * (b - a);
    ks_cross_w(tile_wg, li, m_k, last_cx);
    m_k += 1u;
    m_threshold = dv_cross_level(m_k);
  }
  if (m_k > k0) {
    m_tail_m = next - dv_cross_level(m_k - 1u);
    m_tail_c = m_tail_m * 0.5 * (last_cx + b);
  } else {
    m_tail_m += dtau;
    m_tail_c += dtau * 0.5 * (a + b);
  }
  m_finish = b;
  m_tau = next;
}

fn ks_hidden(gid: vec2<u32>) -> bool {
  if (u_acc.hidden[0].w <= 0.0) { return false; }
  let v = vec3f((f32(gid.x) * 2.0 + 1.0 - obs.cam_r0.w) / obs.reserved0.y, (f32(gid.y) * 2.0 + 1.0 - obs.cam_r1.w) / obs.reserved0.y, -1.0);
  let d = normalize(vec3f(dot(obs.inv_cam_r0.xyz, v), dot(obs.inv_cam_r1.xyz, v), dot(obs.inv_cam_r2.xyz, v)));
  let b = u_acc.hidden[1];
  return dot(d, u_acc.hidden[0].xyz) > u_acc.hidden[0].w || (b.w > 0.0 && dot(d, b.xyz) > b.w);
}

fn ks_write_empty(gid: vec2<u32>) {
  var ka = vec4f(0.0);
  var kb = vec4f(0.0);
  var ot = vec4f(0.0);
  let w = u_acc.jit.w;
  if (w < 1.0) {
    let pt = textureLoad(last_frame, vec2<i32>(gid), 2, 0);
    if ((1.0 - w) * pt.x > 0.0) {
      ka = textureLoad(last_frame, vec2<i32>(gid), 0, 0);
      kb = textureLoad(last_frame, vec2<i32>(gid), 1, 0);
    }
    ot = pt * (1.0 - w);
  }
  textureStore(out_a, vec2<i32>(gid), ka);
  textureStore(out_b, vec2<i32>(gid), kb);
  l_store(vec2<i32>(gid), ot, l_zero());
  textureStore(out_d, vec2<i32>(gid), vec4f(0.0));
}

fn ks_write_output(gid: vec2<u32>, tile_wg: u32, li: u32, steps: u32, g: KsGeom) {
  let deep = 11.0 / max(g.k_term, 1e-12);
  if (g.k_term * m_tau > g.term_tau && m_tau < deep) {
    let k0 = m_k;
    while (m_k < DV_CROSS && deep >= m_threshold) {
      ks_cross_w(tile_wg, li, m_k, m_finish);
      m_k += 1u;
      m_threshold = dv_cross_level(m_k);
    }
    if (m_k > k0) {
      m_tail_m = deep - dv_cross_level(m_k - 1u);
      m_tail_c = m_tail_m * m_finish;
    } else {
      m_tail_m += deep - m_tau;
      m_tail_c += (deep - m_tau) * m_finish;
    }
    m_tau = deep;
  }
  if (steps >= DV_MAX_STEPS) { atomicAdd(&vt_stats.step_cut, 1u); }
  if ((vt_frame.epoch.w & VT_FLAG_COUNT) != 0u) { atomicAdd(&vt_stats.rays, 1u); atomicAdd(&vt_stats.steps, steps); }
  let emis_scale = obs.flux_cfg.y / (g.d_len * g.d_len * g.d_len);
  m_emis *= emis_scale;
  let last_cx = select(m_start, ks_cross_r(tile_wg, li, max(m_k, 1u) - 1u), m_k > 0u);
  let tail_end = clamp(2.0 * m_tail_c / max(m_tail_m, 1e-20) - last_cx, last_cx, max(m_finish, last_cx));
  let end = select(m_finish, tail_end, m_tail_m > 0.0);
  let tau = m_tau;
  // Single forward pass over spilled m_cross (<= 24 loads total, zero knots[8] array).
  var ka = vec4f(m_start, 0.0, 0.0, 0.0);
  var kb = vec4f(0.0, 0.0, 0.0, end);
  var q = 1u;
  let ratio = dv_knot_ratio(tau);
  var lo_tau = 0.0;
  var lo_t = m_start;
  for (var j = 0u; j < m_k && q < 7u; j++) {
    let lv = dv_cross_level(j);
    let cx = ks_cross_r(tile_wg, li, j);
    while (q < 7u && lv > dv_knot(ratio, q)) {
      let kv = mix(lo_t, cx, clamp((dv_knot(ratio, q) - lo_tau) / max(lv - lo_tau, 1e-12), 0.0, 1.0));
      if (q < 4u) { ka[q] = kv; } else { kb[q - 4u] = kv; }
      q += 1u;
    }
    lo_tau = lv;
    lo_t = cx;
  }
  while (q < 7u) {
    let kv = mix(lo_t, end, clamp((dv_knot(ratio, q) - lo_tau) / max(tau - lo_tau, 1e-12), 0.0, 1.0));
    if (q < 4u) { ka[q] = kv; } else { kb[q - 4u] = kv; }
    q += 1u;
  }
  var ot = vec4f(tau, l_show(m_emis));
  if (select(0u, obs.counts_pad.w, obs.counts_pad.z == 1u) == 3u) {
    let lum = dv_lum(l_show(m_emis));
    ot = vec4f(0.0, dv_tree_level_color(m_lvl) * lum);
  }
  let w = u_acc.jit.w;
  if (w < 1.0) {
    let pt = textureLoad(last_frame, vec2<i32>(gid), 2, 0);
    let wp = (1.0 - w) * pt.x;
    let wc = w * tau;
    let wk = wc / max(wp + wc, 1e-30);
    if (wp + wc > 0.0) {
      ka = mix(textureLoad(last_frame, vec2<i32>(gid), 0, 0), ka, wk);
      kb = mix(textureLoad(last_frame, vec2<i32>(gid), 1, 0), kb, wk);
    }
    ot = mix(pt, ot, w);
  }
  textureStore(out_a, vec2<i32>(gid), ka);
  textureStore(out_b, vec2<i32>(gid), kb);
  l_store(vec2<i32>(gid), ot, m_emis);
  textureStore(out_d, vec2<i32>(gid), dv_places(emis_scale));
}

fn ks_tile_gid(q: u32, wg_x: u32, lid: vec2<u32>) -> vec2<u32> {
  let gx = (band.w + 15u) / 16u;
  let tile_id = ks_tile_id(q, wg_x);
  let ty = tile_id / gx;
  let tx = tile_id - ty * gx;
  return vec2<u32>(tx * 16u + lid.x, ty * 2u + lid.y + band.x);
}

// ------------------------------------------------------------ span-outside bounds & outer star gap
// Used ONLY by ks_classify, ks_light, and ks_denseN (plus stateless ks_star_gap_outer
// outside ks_dense1's inner loop). Zero live registers added to ks_dense1's inner dust loop.

// Length over which a spheroid's density changes along the ray. `edge`: the density
// subtracted at its bound over the normalization; near there the rest falls faster.
fn ks_star_ps_scale(q: vec3f, u: vec3f, re: f32, flat: f32, n_idx: f32, bn: f32, slope: f32, edge: f32) -> f32 {
  let inv_f = 1.0 / max(flat, 0.1);
  let inv_r = 1.0 / max(re, 1e-4);
  let a = vec3f(q.xy, q.z * inv_f) * inv_r;
  let v = vec3f(u.xy, u.z * inv_f) * inv_r;
  let vv = dot(v, v);
  if (vv <= 1e-24) { return 1e20; }
  let R = max(length(a), 0.1);
  let V = sqrt(vv);
  let bp = bn * pow(R, 1.0 / max(n_idx, 0.5));
  let left = max(1.0 - edge * exp(min(bp + slope * log(R), 80.0)), 0.05);
  let alpha = (slope + bp / max(n_idx, 0.5)) / left;
  return R / (V * sqrt(alpha * alpha + 2.0 * alpha));
}

// Stateless outer stellar gap: skips intergalactic voids between the galaxies' star_chord spans
// and integrates smooth outer Prugniel-Simien halos/bulges with curvature-bounded 2-point GL.
// Zero persistent var<private> arrays live across any dust march loop.
fn ks_star_gap_outer(eye: vec3f, dir: vec3f, d_len: f32, begin: f32, end: f32, tau: f32, jitter: f32) -> Light {
  if (end <= begin) { return l_zero(); }
  let n = u32(clips[0].cfg.x);
  let n_gal = min(u32(clips[0].cfg.z), 4u);
  var gt0 = vec4f(1.0);
  var gt1 = vec4f(0.0);
  for (var g = 0u; g < n_gal; g++) {
    let c = star_chord(g, eye, dir);
    let ta = max(begin, c.x);
    let tb = min(end, c.y);
    if (tb > ta) { gt0[g] = ta; gt1[g] = tb; }
  }
  let fp_rate = 2.0 * d_len / obs.reserved0.y;
  let atten = m_trans;
  let grow = 2.0 * occ_grow(tau);
  let inv_dlen = 1.0 / d_len;
  var j = l_zero();
  var t = begin;
  for (var i = 0u; i < DV_MAX_GAP && t < end; i++) {
    var seg_end = end;
    var in_box = false;
    var next_enter = end;
    for (var g = 0u; g < n_gal; g++) {
      let a = gt0[g];
      let b = gt1[g];
      if (b <= a) { continue; }
      if (t >= a && t < b) {
        in_box = true;
        seg_end = min(seg_end, b);
      } else if (a > t) {
        next_enter = min(next_enter, a);
        seg_end = min(seg_end, a);
      }
    }
    if (!in_box) {
      t = min(next_enter, end);
      continue;
    }
    let fp = max(t + obs.screen_cfg.z, 0.0) * fp_rate;
    let step = max(grow * dv_level_w(eye + dir * t) * inv_dlen, fp * inv_dlen) * u_acc.cfg.y;
    if (seg_end - t > 2.2 * step) {
      var smooth_outer = true;
      var t_lim = seg_end;
      var l_char = 1e20;
      for (var g = 0u; g < n_gal; g++) {
        if (!(t >= gt0[g] && t < gt1[g])) { continue; }
        if (clips[g].spheroid.w > 0.0) { continue; }
        let qt = view_position(g, eye + dir * t);
        let ug = vec3f(dot(dir, clips[g].lv[0].xyz), dot(dir, clips[g].lv[1].xyz), dot(dir, clips[g].lv[2].xyz));
        let h = max(0.01, clips[g].disc.w);
        let z_guard = clips[g].shape.z + 14.0 * h + 0.15;
        let halo = clips[g].halo;
        let r_halo = length(vec3f(qt.xy, qt.z / max(halo.y, 0.2))) / max(halo.x, 0.1);
        if (abs(qt.z) <= z_guard || r_halo < 0.6) { smooth_outer = false; break; }
        if (qt.z > z_guard && ug.z < -1e-9) {
          t_lim = min(t_lim, t + (z_guard - qt.z) / ug.z);
        } else if (qt.z < -z_guard && ug.z > 1e-9) {
          t_lim = min(t_lim, t + (-z_guard - qt.z) / ug.z);
        }
        let fit_h = clips[g].halo_fit;
        var lh = ks_star_ps_scale(qt, ug, halo.x, halo.y, halo.z, fit_h.x, fit_h.y, fit_h.w / fit_h.z);
        let s_try = min(3.0 * lh, t_lim - t);
        let ah = vec3f(qt.xy, qt.z / max(halo.y, 0.2));
        let vh = vec3f(ug.xy, ug.z / max(halo.y, 0.2));
        let vhv = dot(vh, vh);
        if (vhv > 1e-24 && dot(ah, vh) < 0.0) {
          let sc = clamp(-dot(ah, vh) / vhv, 0.0, s_try);
          lh = min(lh, ks_star_ps_scale(qt + ug * sc, ug, halo.x, halo.y, halo.z, fit_h.x, fit_h.y, fit_h.w / fit_h.z));
        }
        l_char = min(l_char, lh);
        let bulge = clips[g].bulge;
        if (bulge.w < 0.999) {
          let re = max(0.025, bulge.x);
          let flat = max(0.2, bulge.y);
          let fit_b = clips[g].spheroid.xyz;
          var lb = ks_star_ps_scale(qt, ug, re, flat, bulge.z, fit_b.x, fit_b.y, halo.w / fit_b.z);
          let ab = vec3f(qt.xy, qt.z / flat);
          let vb = vec3f(ug.xy, ug.z / flat);
          let vbv = dot(vb, vb);
          if (vbv > 1e-24 && dot(ab, vb) < 0.0) {
            let sc = clamp(-dot(ab, vb) / vbv, 0.0, min(3.0 * lb, t_lim - t));
            lb = min(lb, ks_star_ps_scale(qt + ug * sc, ug, re, flat, bulge.z, fit_b.x, fit_b.y, halo.w / fit_b.z));
          }
          l_char = min(l_char, lb);
        }
      }
      let dt_macro = min(3.0 * l_char, t_lim - t);
      if (smooth_outer && dt_macro > 2.2 * step) {
        let t1 = t + 0.211324865 * dt_macro;
        let t2 = t + 0.788675135 * dt_macro;
        let hw = 0.5 * dt_macro * d_len;
        let fp1 = max(max(t1 + obs.screen_cfg.z, 0.0) * fp_rate, u_acc.cfg.x * hw);
        let fp2 = max(max(t2 + obs.screen_cfg.z, 0.0) * fp_rate, u_acc.cfg.x * hw);
        let add1 = star_emis(eye + dir * t1, fp1) * hw;
        let add2 = star_emis(eye + dir * t2, fp2) * hw;
        j += add1 + add2;
        dv_moment(l_mul(add1, atten), t1);
        dv_moment(l_mul(add2, atten), t2);
        t += dt_macro;
        continue;
      }
    }
    let dt = min(step, seg_end - t);
    let tm = t + jitter * dt;
    let add = star_emis(eye + dir * tm, max(fp, u_acc.cfg.x * dt * d_len)) * (dt * d_len);
    j += add;
    dv_moment(l_mul(add, atten), tm);
    t += dt;
  }
  return l_mul(j, atten);
}

// Verify node n0 and reachable coarser ancestors (>= lv_min plus one blend parent)
// are resident, VT_BOUNDED and cavity-free; return (ok, halo_lo, halo_hi).
fn vt_halo_chain(sys: u32, n0: u32, lv_min: i32) -> vec3f {
  var cur = n0;
  var h_lo = 1e30;
  var h_hi = 0.0;
  var extra = false;
  for (var i = 0; i < 8 && cur != VT_NONE; i++) {
    let nd = vt_nodes[cur];
    let has_cav = nd.prims != 0u &&
      (vt_prims_buf[nd.prims & 0xFFFFFu].kind_flags & 0xFFu) == VT_PRIM_CAVITY;
    if ((nd.dust & VT_BOUNDED) == 0u || (nd.dust & VT_RESIDENT) == 0u ||
        (nd.dust & VT_SLOT_MASK) == VT_NO_SLOT || has_cav) {
      return vec3f(0.0);
    }
    let hb = unpack2x16float(nd.stats) * nd.scale_dust;
    h_lo = min(h_lo, hb.x);
    h_hi = max(h_hi, hb.y);
    let lv = vt_node_level(nd);
    if (extra || lv < lv_min) { break; }
    if (lv == lv_min) { extra = true; }
    let up = vt_node_parent(nd);
    if (up == VT_NO_PARENT) { break; }
    cur = up;
  }
  return vec3f(1.0, min(h_lo, h_hi), h_hi);
}

struct VtSubBound { tau_disc: f32, tau_halo: f32, tau_halo_var: f32, halo_len: f32, xy_len: f32, neb_max: f32, d_max: f32, smooth_disc: bool }

fn vt_subspan_bound(span: VtSpan, ray: VtRay, ta: f32, tb: f32, k_hi: f32, dust_on: f32) -> VtSubBound {
  var tau_disc = 0.0;
  var tau_halo = 0.0;
  var tau_halo_var = 0.0;
  var halo_len = 0.0;
  var xy_len = 0.0;
  var neb_max = 0.0;
  var smooth_disc = true;
  let d_scale = k_hi * max(dust_on, 1.0);
  for (var k = 0u; k < span.n; k++) {
    let sys = span.sys[k];
    let nd = vt_nodes[span.node[k]];
    let lw = vt_local_per_world(sys);
    let ol = vt_to_local(sys, ray.o);
    let dl = vt_dir_to_local(sys, ray.d);
    let dl_len = length(dl);
    let len_loc = (tb - ta) * dl_len;
    let za = ol.z + dl.z * ta;
    let zb = ol.z + dl.z * tb;
    let z_lo = min(za, zb);
    let z_hi = max(za, zb);
    let dz = abs(zb - za);
    let c_fast = bitcast<f32>(nd.star);
    let c_slow = nd.scale_star;
    let c_young = bitcast<f32>(nd.emis);
    if (c_fast > 0.0 || c_slow > 0.0 || c_young > 0.0) {
      let z0 = unpack2x16float(nd.stars);
      let d_min = max(0.0, max(z_lo - z0.y, z0.x - z_hi));
      let hh = unpack2x16float(nd.curv);
      let h_dig = vt_tables[vt_systems[sys].tables.x + 14u].x;
      let fpl_min = max(span_fp(ray, ta), vt_frame.pix.y) * lw;
      let phi_max = vt_phi_max(sys, fpl_min);
      if (phi_max > 1.0) { smooth_disc = false; }
      xy_len = max(xy_len, (tb - ta) * length(dl.xy));
      var k_fast_int: f32;
      var k_slow_int: f32;
      var dig_int: f32;
      if (d_min > 0.0) {
        k_fast_int = c_fast * exp(-d_min / hh.x) * vt_phi1(dz / hh.x) * len_loc;
        k_slow_int = c_slow * exp(-d_min / hh.y) * vt_phi1(dz / hh.y) * len_loc;
        dig_int = c_young * (0.505 / h_dig) * exp(-d_min / h_dig) * vt_phi1(dz / h_dig) * len_loc * lw * lw;
      } else {
        k_fast_int = c_fast * 0.25 * len_loc;
        k_slow_int = c_slow * len_loc;
        dig_int = c_young * (0.505 / h_dig) * len_loc * lw * lw;
      }
      tau_disc += (k_fast_int + k_slow_int) * phi_max;
      let h_h2_ub = 1.813799364 * hh.x;
      let hii_peak = select(1e6, 0.243 / d_min, d_min > 1e-4);
      let hii_int = c_young * hii_peak * exp(-0.25 * (d_min / h_h2_ub) * (d_min / h_h2_ub)) * len_loc * lw * lw;
      neb_max += hii_int + dig_int;
    }
    let hc = vt_halo_chord(sys, ol, dl);
    let ha = max(ta, hc.x);
    let hb = min(tb, hc.y);
    if (hb > ha) {
      let fp_end = span_fp(ray, hb);
      let fpl_max = max(max(fp_end, u_acc.cfg.x * min((hb - ha) * length(ray.d), max(fp_end, 0.35))), vt_frame.pix.y) * lw;
      let lv_min = i32(floor(vt_level(fpl_max, sys)));
      let ch = vt_halo_chain(sys, span.node[k], lv_min);
      if (ch.x == 0.0) { return VtSubBound(1e30, 1e30, 1e30, 1e30, 1e30, 1e30, 1e30, false); }
      if (ch.z > 0.0) {
        let hmean = vt_halo_mean_exp(sys, ol.z + dl.z * ha, ol.z + dl.z * hb);
        let lh = (hb - ha) * dl_len;
        tau_halo += ch.z * hmean * lh;
        tau_halo_var += max(ch.z - ch.y, 0.0) * hmean * lh;
        halo_len = max(halo_len, lh);
      }
    }
  }
  return VtSubBound(tau_disc, tau_halo, tau_halo_var, halo_len, xy_len, neb_max, (tau_disc + tau_halo) * d_scale, smooth_disc);
}

fn vt_block_count(b: VtSubBound, k_hi: f32, dust_on: f32, stars_on: bool) -> u32 {
  let d_scale = k_hi * max(dust_on, 1.0);
  if (b.tau_disc == 0.0 && b.tau_halo == 0.0 && (!stars_on || b.neb_max == 0.0)) { return 0u; }
  if (b.d_max < DV_TRANSPARENT) { return 1u; }
  let d_disc = b.tau_disc * d_scale;
  if (d_disc >= DV_TRANSPARENT) {
    if (!b.smooth_disc || b.d_max > 0.06) { return 99u; }
    let n_em = ceil(b.d_max / 0.01);
    let n_xy = ceil(b.xy_len / 0.35);
    let n_curv = b.halo_len * sqrt(160.0 * b.tau_halo_var * d_scale);
    return u32(max(1.0, ceil(max(max(n_em, n_xy), n_curv))));
  }
  let d_halo = b.tau_halo * d_scale;
  let n_em = ceil(d_halo / 0.015);
  let n_curv = b.halo_len * sqrt(160.0 * b.tau_halo_var * d_scale);
  return u32(max(1.0, ceil(max(n_em, n_curv))));
}

fn ks_span_can_bound(span: VtSpan, ray: VtRay, d_len: f32) -> bool {
  let len = span.t1 - span.t0;
  for (var k = 0u; k < span.n; k++) {
    let sys_k = span.sys[k];
    let nd_k = vt_nodes[span.node[k]];
    let lw_k = vt_local_per_world(sys_k);
    let fp_end = span_fp(ray, span.t1);
    let fpl_max = max(max(fp_end, u_acc.cfg.x * min(len * d_len, max(fp_end, 0.35))), vt_frame.pix.y) * lw_k;
    if ((bitcast<f32>(nd_k.star) > 0.0 || nd_k.scale_star > 0.0 || bitcast<f32>(nd_k.emis) > 0.0) &&
        fpl_max > VT_BOUND_FP) { return false; }
    let lv_min = i32(floor(vt_level(fpl_max, sys_k)));
    if (vt_halo_chain(sys_k, span.node[k], lv_min).x == 0.0) { return false; }
  }
  return true;
}

fn ks_emit_block(tile_wg: u32, li: u32, g: KsGeom, span: VtSpan, ray: VtRay, ta: f32, tb: f32, pure_halo: bool, dust_on: f32) {
  let c = vt_block_column_dense(span, ray, ta, tb, pure_halo);
  let add = dv_col_light(g.stars_on);
  let tm = dv_col_t(ta + g.jit_x * (tb - ta));
  if (c > 0.0 || l_any(add)) {
    let dtau = c * dust_on;
    if (m_cursor < min(ta, m_far)) {
      m_emis += ks_star_gap_outer(g.eye, g.dir, g.d_len, m_cursor, min(ta, m_far), m_tau, g.jit_x);
      m_cursor = min(ta, m_far);
    }
    if (m_cursor < min(tb, m_far)) {
      let sg = ks_star_gap_outer(g.eye, g.dir, g.d_len, m_cursor, min(tb, m_far), m_tau, g.jit_x);
      m_emis += l_mul(sg, l_self(l_ext(), dtau, l_attn(l_ext(), dtau, 60.0)));
      m_cursor = min(tb, m_far);
    }
    ks_interval(tile_wg, li, ta, tb, dtau, add, tm);
  }
}

fn ks_emit_blocks(tile_wg: u32, li: u32, g: KsGeom, span: VtSpan, ray: VtRay, ta: f32, tb: f32, n_sub: u32, pure_halo: bool, dust_on: f32) {
  let dt = (tb - ta) / f32(n_sub);
  for (var s = 0u; s < n_sub; s++) {
    let u0 = ta + f32(s) * dt;
    let u1 = select(u0 + dt, tb, s + 1u == n_sub);
    ks_emit_block(tile_wg, li, g, span, ray, u0, u1, pure_halo, dust_on);
  }
}

// Multi-system octree scan for classification only (no sampling, no vt_stats).
fn ks_classify_multi(g: KsGeom, k_hi: f32, dust_on: f32) -> u32 {
  let ray = VtRay(g.eye, g.near, g.dir, g.far, g.fp0, g.fp_rate, g.jit_x, 0.0);
  var n_inst = 0u;
  var inst = array<u32, 4>(0u, 0u, 0u, 0u);
  var t_in = array<f32, 4>(0.0, 0.0, 0.0, 0.0);
  var t_out = array<f32, 4>(0.0, 0.0, 0.0, 0.0);
  var node = array<u32, 4>(VT_NONE, VT_NONE, VT_NONE, VT_NONE);
  var t_exit = array<f32, 4>(-1e30, -1e30, -1e30, -1e30);
  var reach = 0.0;
  let ns = vt_frame.epoch.z;
  for (var s = 0u; s < ns; s++) {
    let tt = vt_slab(s, ray.o, ray.d);
    let a = max(tt.x, ray.t0);
    let b = min(tt.y, ray.t1);
    if (!(b > a) || n_inst == 4u) { continue; }
    var j = n_inst;
    while (j > 0u) {
      if (!(t_in[j - 1u] > a)) { break; }
      inst[j] = inst[j - 1u]; t_in[j] = t_in[j - 1u]; t_out[j] = t_out[j - 1u];
      j -= 1u;
    }
    inst[j] = s; t_in[j] = a; t_out[j] = b;
    n_inst += 1u;
    reach = max(reach, length(vt_to_local(s, ray.o)) / max(length(vt_dir_to_local(s, ray.d)), 1e-30));
  }
  var t = ray.t0;
  var any_dense = false;
  for (var it = 0; it < 256; it++) {
    if (t >= ray.t1) { break; }
    var t1 = ray.t1;
    var any_ahead = false;
    var all_empty = true;
    var sn = 0u;
    var sys0 = 0u;
    var node0 = VT_NONE;
    var sp_sys = vec4u(0u);
    var sp_node = vec4u(VT_NONE);
    let tq = t + vt_nudge(t, reach);
    let fp = ray.fp0 + ray.fp_rate * tq;
    for (var k = 0u; k < n_inst; k++) {
      if (t_out[k] <= t) { continue; }
      any_ahead = true;
      if (t_in[k] > t) { t1 = min(t1, t_in[k]); continue; }
      let sys = inst[k];
      let ol = vt_to_local(sys, ray.o);
      let dl = vt_dir_to_local(sys, ray.d);
      if (node[k] == VT_NONE || t >= t_exit[k]) {
        let lev = i32(floor(vt_level(fp * vt_local_per_world(sys), sys)));
        let at = vt_enter(sys, node[k], ol, dl, tq, lev);
        let n = at.node;
        node[k] = n;
        if (n == VT_NONE) {
          t_exit[k] = min(t_out[k], tq + vt_edge(vt_systems[sys].root_lo.w) / max(length(dl), 1e-30));
        } else {
          t_exit[k] = min(at.t_exit, t_out[k]);
        }
      }
      t1 = min(t1, t_exit[k]);
      let n = node[k];
      if (n == VT_NONE || sn == VT_MAX_OVERLAP) { continue; }
      if (sn == 0u) { sys0 = sys; node0 = n; }
      sp_sys[sn] = sys;
      sp_node[sn] = n;
      sn += 1u;
      let nd = vt_nodes[n];
      if ((nd.dust & VT_EMPTY) == 0u || nd.prims != 0u) { all_empty = false; }
    }
    let st1 = max(t1, tq);
    if (!any_ahead) { break; }
    if (sn > 0u && !all_empty) {
      for (var k = 0u; k < sn; k++) {
        let sk = sp_sys[k];
        if (ks_node_hits_prim(sp_node[k], vt_to_local(sk, ray.o), vt_dir_to_local(sk, ray.d), t, st1, ray.fp0, ray.fp_rate, vt_local_per_world(sk))) {
          return 4u;
        }
      }
      if (!any_dense) {
        var cspan: VtSpan;
        cspan.t0 = t; cspan.t1 = st1; cspan.n = sn;
        for (var k = 0u; k < sn; k++) { cspan.sys[k] = sp_sys[k]; cspan.node[k] = sp_node[k]; }
        var light_ok = false;
        if (ks_span_can_bound(cspan, ray, g.d_len)) {
          let b0 = vt_subspan_bound(cspan, ray, t, st1, k_hi, dust_on);
          if (vt_block_count(b0, k_hi, dust_on, g.stars_on) <= 8u) { light_ok = true; }
        } else if (sn == 1u) {
          let nd0 = vt_nodes[node0];
          let owner = nd0.dust & VT_SLOT_MASK;
          let kmax = unpack2x16float(nd0.kappa).y * vt_local_per_world(sys0);
          if (owner != VT_NO_SLOT && kmax * (st1 - t) * g.d_len * k_hi * DV_PHI_MAX * max(dust_on, 1.0) < DV_TRANSPARENT) {
            light_ok = true;
          }
        }
        if (!light_ok) { any_dense = true; }
      }
    }
    t = st1;
  }
  return select(1u, 3u, any_dense);
}

// Single tile classification pass (16x2 tiles, zero atomics).
@compute @workgroup_size(16, 2, 1)
fn ks_classify(
  @builtin(global_invocation_id) local_gid: vec3<u32>,
  @builtin(workgroup_id) wg_id: vec3<u32>,
  @builtin(local_invocation_index) li: u32,
) {
  let gx = (band.w + 15u) / 16u;
  let gy = (band.y + 1u) / 2u;
  if (wg_id.x == 0u && wg_id.y == 0u && li == 0u) {
    ks.pad[0] = gx * gy;
    ks.pad[1] = band.z;
  }
  let gid = vec2<u32>(local_gid.x, local_gid.y + band.x);
  let dims = textureDimensions(out_t);
  var valid = local_gid.x < band.w && local_gid.y < band.y && gid.x < dims.x && gid.y < dims.y;
  if (valid && u_acc.at.w > 0.0) { valid = textureLoad(last_frame, vec2<i32>(gid), 2, 0).x < 0.0; }
  var cls = 0u;
  if (valid) {
    let n = u32(clips[0].cfg.x);
    if (clips[0].cfg.y <= 0.5 || n == 0u || ks_hidden(gid)) {
      ks_write_empty(gid);
    } else {
      let g = ks_ray_geom_basic(gid);
      var c_cur = 1e20;
      var c_far = -1e20;
      for (var i = 0u; i < u32(clips[0].cfg.z); i++) {
        let c = star_chord(i, g.eye, g.dir);
        let t0 = max(g.near, c.x);
        let t1 = min(g.far, c.y);
        if (t1 > t0) { c_cur = min(c_cur, t0); c_far = max(c_far, t1); }
      }
      if (!g.stars_on) { c_cur = c_far; }
      let dust_on = obs.flux_cfg.w;
      let walk = vt_frame.epoch.z > 0u && (g.stars_on || dust_on > 0.0 || obs.counts_pad.z == 2u);
      if (!walk) {
        if (c_cur < c_far) { cls = 1u; } else { ks_write_empty(gid); }
      } else {
        var n_hit = 0u;
        var hit_sys = 0u;
        var hit_a = 0.0;
        var hit_b = 0.0;
        let ns = vt_frame.epoch.z;
        for (var s = 0u; s < ns; s++) {
          let tt = vt_slab(s, g.eye, g.dir);
          let a = max(tt.x, g.near);
          let b = min(tt.y, g.far);
          if (b > a) {
            n_hit += 1u;
            hit_sys = s;
            hit_a = a;
            hit_b = b;
          }
        }
        if (n_hit == 0u) {
          if (c_cur < c_far) { cls = 1u; } else { ks_write_empty(gid); }
        } else {
          let k_hi = dv_step_k(l_ext_most());
          if (n_hit == 1u) {
            let ol = vt_to_local(hit_sys, g.eye);
            let dl = vt_dir_to_local(hit_sys, g.dir);
            let lw = vt_local_per_world(hit_sys);
            let dl_len = max(length(dl), 1e-30);
            let reach = length(ol) / dl_len;
            var t = select(hit_a, max(hit_a, g.near + vt_nudge(g.near, reach)), hit_a > g.near);
            var c_node = VT_NONE;
            var any_prims = false;
            var any_dense = false;
            for (var it = 0; it < 256; it++) {
              if (t >= hit_b) { break; }
              let tq = t + vt_nudge(t, reach);
              let fp = g.fp0 + g.fp_rate * tq;
              let lev = i32(floor(vt_level(fp * lw, hit_sys)));
              let at = vt_enter(hit_sys, c_node, ol, dl, tq, lev);
              c_node = at.node;
              var t_ex: f32;
              if (c_node == VT_NONE) {
                t_ex = min(hit_b, tq + vt_edge(vt_systems[hit_sys].root_lo.w) / dl_len);
              } else {
                t_ex = min(at.t_exit, hit_b);
              }
              let t1 = max(t_ex, tq);
              if (c_node != VT_NONE) {
                let nd = vt_nodes[c_node];
                if ((nd.dust & VT_EMPTY) == 0u || nd.prims != 0u) {
                  if (ks_node_hits_prim(c_node, ol, dl, t, t1, g.fp0, g.fp_rate, lw)) { any_prims = true; break; }
                  if (!any_dense) {
                    let owner = nd.dust & VT_SLOT_MASK;
                    let kmax = unpack2x16float(nd.kappa).y * lw;
                    var light_ok = owner != VT_NO_SLOT && kmax * (t1 - t) * g.d_len * k_hi * DV_PHI_MAX * max(dust_on, 1.0) < DV_TRANSPARENT;
                    if (!light_ok && (nd.dust & VT_BOUNDED) != 0u) {
                      let ray1 = VtRay(g.eye, g.near, g.dir, g.far, g.fp0, g.fp_rate, g.jit_x, 0.0);
                      var cspan: VtSpan;
                      cspan.t0 = t; cspan.t1 = t1; cspan.n = 1u; cspan.sys[0] = hit_sys; cspan.node[0] = c_node;
                      if (ks_span_can_bound(cspan, ray1, g.d_len)) {
                        let b0 = vt_subspan_bound(cspan, ray1, t, t1, k_hi, dust_on);
                        if (vt_block_count(b0, k_hi, dust_on, g.stars_on) <= 8u) { light_ok = true; }
                      }
                    }
                    if (!light_ok) { any_dense = true; }
                  }
                }
              }
              t = t1;
            }
            if (any_prims) { cls = 4u; }
            else if (any_dense) { cls = 2u; }
            else { cls = 1u; }
          } else {
            cls = ks_classify_multi(g, k_hi, dust_on);
          }
        }
      }
    }
  }
  ks_wg_cls[li] = cls;
  workgroupBarrier();
  if (li == 0u) {
    var m = 0u;
    for (var i = 0u; i < 32u; i++) { m = max(m, ks_wg_cls[i]); }
    ks.data[wg_id.y * gx + wg_id.x] = m;
  }
}

// Noise fade depths of a tile (ks_fade), from the centre ray of KS_TAIL_ROWS
// tiles stacked into one block of 16 x 8 pixels. Uses the smooth dust column only, so they move smoothly with the camera.
// At transmittance T to depth t the noise is gone when both
//   T (1 - exp(-k S)) <= eps      (S: dust column beyond t)
//   T D <= eps E                  (D: dust light from beyond t, E: the ray's light)
// Each system gets an equal share of eps.
const KS_TAIL_SUB: u32 = 4u;
const KS_TAIL_ROWS: u32 = 4u;
fn ks_tail_node(sys: u32, at: ptr<function, u32>, ol: vec3f, dl: vec3f, g: KsGeom, t: f32, t_out: f32, reach: f32) -> f32 {
  let tq = t + vt_nudge(t, reach);
  let lev = i32(floor(vt_level((g.fp0 + g.fp_rate * tq) * vt_local_per_world(sys), sys)));
  let next = vt_enter(sys, *at, ol, dl, tq, lev);
  let n = next.node;
  *at = n;
  if (n == VT_NONE) { return max(min(t_out, tq + vt_edge(vt_systems[sys].root_lo.w) / max(length(dl), 1e-30)), tq); }
  return max(min(next.t_exit, t_out), tq);
}
@compute @workgroup_size(8, 4, 1)
fn ks_tail(@builtin(global_invocation_id) id: vec3<u32>) {
  let gx = (band.w + 15u) / 16u;
  let gy = (band.y + 1u) / 2u;
  let row = id.y * KS_TAIL_ROWS;
  if (id.x >= gx || row >= gy) { return; }
  let rows = min(KS_TAIL_ROWS, gy - row);
  var dense = false;
  for (var i = 0u; i < rows; i++) { dense = dense || ks.data[(row + i) * gx + id.x] >= 2u; }
  if (!dense) { return; }
  let g = ks_ray_geom(vec2<u32>(min(id.x * 16u + 8u, band.w - 1u), band.x + min(2u * row + rows, band.y - 1u)));
  let ns = vt_frame.epoch.z;
  var sw = array<f32, 5>(g.near, g.near, g.near, g.near, g.near);
  // Column views and scenes with more systems than the sums below hold keep all noise.
  // So do views that draw the gas itself: its light follows the noise and is not counted here.
  // And copies of a depth shell: one depth for a block of rays shows as a step in what no later frame averages away.
  if (obs.counts_pad.z == 2u || ns > 4u || vt_tables[1].x > 0.0 || u_acc.range.w < 0.0) { sw = array<f32, 5>(1e30, 1e30, 1e30, 1e30, 1e30); }
  let eps = KS_FAR_EPS / f32(max(ns, 1u));
  let dust = max(obs.flux_cfg.w, 0.0) * g.d_len;
  var light = l_zero();
  var sum_s = array<f32, 4>(0.0, 0.0, 0.0, 0.0);
  var sum_d = array<Light, 4>(l_zero(), l_zero(), l_zero(), l_zero());
  for (var pass_i = 0u; pass_i < 2u; pass_i++) {
    for (var s = 0u; s < min(ns, 4u); s++) {
      let tt = vt_slab(s, g.eye, g.dir);
      let t_in = max(tt.x, g.near);
      let t_out = min(tt.y, g.far);
      if (t_out <= t_in) { continue; }
      m_enter(s);
      let k_ext = l_ext();
      let ol = vt_to_local(s, g.eye);
      let dl = vt_dir_to_local(s, g.dir);
      let reach = length(ol) / max(length(dl), 1e-30);
      var node = VT_NONE;
      var t = t_in;
      var tau = 0.0;
      var rem_s = sum_s[s];
      var rem_d = sum_d[s];
      // Error against the limit at the last segment boundary, per level.
      var prev = vec4f(1e30);
      var end = vec4f(g.near);
      for (var it = 0; it < 256; it++) {
        if (t >= t_out) { break; }
        let t1 = ks_tail_node(s, &node, ol, dl, g, t, t_out, reach);
        let ta = t;
        t = t1;
        if (node == VT_NONE) { continue; }
        let nd = vt_nodes[node];
        if (pass_i == 1u) {
          let pr = vt_prim_range(node);
          for (var k = 0u; k < pr.y; k++) {
            let q = vt_prims_buf[pr.x + k];
            let kind = q.kind_flags & 0xFFu;
            if (kind == VT_PRIM_BOX && vt_box_missed(q, ol - q.centre, dl, 0.0, 1e30, g.fp0, g.fp_rate, vt_local_per_world(s))) { k += u32(q.params.x); continue; }
            var seat = HiiSeat(0u, 0.0);
            if (kind == VT_PRIM_HII) { seat = vt_hii_seat(q); }
            if (seat.share > 0.0 && vt_tables[seat.row + 1u].z > 0.0) {
              // A mapped region keeps the noise that shaped it.
              let oc3 = ol - q.centre;
              let a3 = max(dot(dl, dl), 1e-30);
              let b3 = dot(oc3, dl);
              let disc3 = b3 * b3 - a3 * (dot(oc3, oc3) - q.params.z * q.params.z);
              if (disc3 > 0.0 && b3 < 0.0) {
                let fp3 = (g.fp0 - g.fp_rate * b3 / a3) * vt_local_per_world(s);
                if (vt_tables[seat.row].x > 3.0 * fp3 * q.params.y) {
                  let ex3 = (sqrt(disc3) - b3) / a3;
                  for (var j = 0u; j < KS_FADE; j++) { sw[j] = max(sw[j], ex3); }
                }
              }
              continue;
            }
            if (kind != VT_PRIM_CAVITY) { continue; }
            // The local cavity's own dust layer and walls belong to ks_prim.
            let r = 1.02 * (2.0 * q.params.x + max(q.params.w, 0.0));
            let oc = ol.xy - q.centre.xy;
            let a = max(dot(dl.xy, dl.xy), 1e-30);
            let b = dot(oc, dl.xy);
            let disc = b * b - a * (dot(oc, oc) - r * r);
            if (disc > 0.0) {
              let ex = (sqrt(disc) - b) / a;
              for (var j = 0u; j < KS_FADE; j++) { sw[j] = max(sw[j], ex); }
            }
          }
        }
        if ((nd.dust & VT_EMPTY) != 0u) { continue; }
        let dt = (t1 - ta) / f32(KS_TAIL_SUB);
        for (var k = 0u; k < KS_TAIL_SUB; k++) {
          let a = ta + dt * f32(k);
          let col = vt_sheet_column_dense1(s, node, g.eye, g.dir, g.fp0, g.fp_rate, a, a + dt, 0.5) * dust;
          let trans = l_attn(k_ext, tau + 0.5 * col, 30.0);
          let j_dust = dv_dust_light(a + 0.5 * dt) * (col / max(obs.flux_cfg.w, 1e-6));
          if (pass_i == 0u) {
            sum_s[s] += col;
            sum_d[s] += l_mul(trans, j_dust);
            var e = j_dust;
            if (g.stars_on) {
              e += star_emis(g.eye + g.dir * (a + 0.5 * dt), max(g.fp0 + g.fp_rate * a, 0.0)) * (dt * g.d_len);
            }
            light += l_mul(trans, e);
          } else {
            rem_s = max(rem_s - col, 0.0);
            rem_d = l_floor0(rem_d - l_mul(trans, j_dust));
            // rem_d relative to the light passing the segment's end.
            let glow = l_share(rem_d, l_mul(l_attn(k_ext, tau + col, 30.0), light));
            let worst = max(1.0 - exp(-l_hi(k_ext) * rem_s), l_hi(glow));
            let err = exp(-KS_FAR_W * vec4f(0.0, 1.0, 2.0, 3.0)) * worst / eps;
            let cross = a + dt * clamp((prev - 1.0) / max(prev - err, vec4f(1e-6)), vec4f(0.0), vec4f(1.0));
            end = select(select(end, cross, prev > vec4f(1.0)), vec4f(a + dt), err > vec4f(1.0));
            prev = err;
          }
          tau += col;
        }
      }
      if (pass_i == 1u) { for (var j = 0u; j < 4u; j++) { sw[j] = max(sw[j], end[j]); } }
    }
  }
  for (var i = 0u; i < rows; i++) {
    let slot = 773u * band.z + ((row + i) * gx + id.x) * KS_FADE;
    for (var j = 0u; j < KS_FADE; j++) { ks.data[slot + j] = bitcast<u32>(sw[j]); }
  }
}

// Queue 0: light tiles (certified halo/smooth-disc blocks + outer star gaps; zero GAMER, zero prims).
@compute @workgroup_size(16, 2, 1)
fn ks_light(
  @builtin(workgroup_id) wg_id: vec3<u32>,
  @builtin(local_invocation_id) lid: vec3<u32>,
  @builtin(local_invocation_index) li: u32,
) {
  let gid = ks_tile_gid(0u, wg_id.x, lid.xy);
  let dims = textureDimensions(out_t);
  if (gid.x >= band.w || gid.y >= band.x + band.y || gid.x >= dims.x || gid.y >= dims.y) { return; }
  if (clips[0].cfg.y <= 0.5 || u32(clips[0].cfg.x) == 0u) { return; }
  let g = ks_ray_geom(gid);
  let k_hi = dv_step_k(l_ext_most());
  let dust_on = obs.flux_cfg.w;
  let d_scale = k_hi * max(dust_on, 1.0);
  var steps = 0u;
  let walk = vt_frame.epoch.z > 0u && (g.stars_on || dust_on > 0.0 || obs.counts_pad.z == 2u);
  if (walk) {
    let ray = VtRay(g.eye, g.near, g.dir, g.far, g.fp0, g.fp_rate, g.jit_x, 0.0);
    var cur = vt_begin(ray);
    if (cur.n_inst == 0u && m_cursor >= m_far) { return; }
    var way: VtWalk;
    loop {
      if (steps >= DV_MAX_STEPS || g.k_term * m_tau > g.term_tau) { break; }
      let span = vt_walk(&cur, &way);
      if (way.done) { break; }
      m_enter(span.sys[0]);
      let page = vt_nodes[span.node[0]];
      let owner = page.dust & VT_SLOT_MASK;
      if (m_lvl < 0 && owner != VT_NO_SLOT) {
        m_lvl = max(vt_node_level(page) - vt_systems[span.sys[0]].root_lo.w, 0);
      }
      if (ks_span_can_bound(span, ray, g.d_len)) {
        let b0 = vt_subspan_bound(span, ray, span.t0, span.t1, k_hi, dust_on);
        let n0 = vt_block_count(b0, k_hi, dust_on, g.stars_on);
        if (n0 == 0u) { continue; }
        if (n0 <= 8u) {
          steps += n0;
          let ph0 = b0.tau_disc * d_scale < DV_NO_DISC && (!g.stars_on || b0.neb_max < DV_NO_DISC);
          ks_emit_blocks(wg_id.x, li, g, span, ray, span.t0, span.t1, n0, ph0, dust_on);
          continue;
        }
      }
      steps += 1u;
      let c = vt_sheet_column_dense1(span.sys[0], span.node[0], g.eye, g.dir, g.fp0, g.fp_rate, span.t0, span.t1, g.jit_x);
      let light = dv_col_light(g.stars_on);
      if (c > 0.0 || l_any(light)) {
        if (m_cursor < min(span.t1, m_far)) {
          m_emis += ks_star_gap_outer(g.eye, g.dir, g.d_len, m_cursor, min(span.t1, m_far), m_tau, g.jit_x);
          m_cursor = min(span.t1, m_far);
        }
        ks_interval(wg_id.x, li, span.t0, span.t1, c * dust_on, light, dv_col_t(span.t0));
      }
    }
  } else if (m_cursor >= m_far) {
    return;
  }
  if (m_cursor < m_far && g.k_term * m_tau <= g.term_tau) {
    m_emis += ks_star_gap_outer(g.eye, g.dir, g.d_len, m_cursor, m_far, m_tau, g.jit_x);
  }
  ks_write_output(gid, wg_id.x, li, steps, g);
}

// Starlight varies slowly against the dust, so one jittered point serves
// this many steps. Averaged over the jitter that is exact; interpolating
// between fixed points is not, across a thin disc.
const KS_STAR_STEPS: u32 = 2u;
// The point in use, and the ray t its share of the ray ends at.
struct KsStar { j: Light, end: f32 }
// Starlight of the step [t, t + dt]: each point weighs exactly the length it was drawn
// from. Counting steps instead gave it whatever length they had: near a sheet they
// shrink, and the error drew evenly spaced lines along the faces the rays came in by.
fn ks_starlight(s: ptr<function, KsStar>, g: KsGeom, t: f32, dt: f32, step_t: f32, t1: f32, fp: f32) -> Light {
  let e = t + dt;
  var j = (*s).j * clamp((*s).end - t, 0.0, dt);
  if (e - (*s).end > 1e-3 * dt) {
    let a = max((*s).end, t);
    let dg = min(max(step_t * f32(KS_STAR_STEPS), e - a), t1 - a);
    (*s).j = star_emis(g.eye + g.dir * (a + g.jit_x * dg), max(fp, u_acc.cfg.x * dg * g.d_len));
    (*s).end = a + dg;
    j += (*s).j * (e - a);
  }
  return j * g.d_len;
}

// Queue 1 (HOT): single-system prim-free dense dust tiles (intact 16x2 screen tiles).
// 100% scalar cursor (zero VtCursor/VtSpan/VtMarchHits/m_cross/knots/u_dust_field/
// vt_cavity/vt_solar_layer/vt_prims_march).
@compute @workgroup_size(16, 2, 1)
fn ks_dense1(
  @builtin(workgroup_id) wg_id: vec3<u32>,
  @builtin(local_invocation_id) lid: vec3<u32>,
  @builtin(local_invocation_index) li: u32,
) {
  let gid = ks_tile_gid(1u, wg_id.x, lid.xy);
  let dims = textureDimensions(out_t);
  if (gid.x >= band.w || gid.y >= band.x + band.y || gid.x >= dims.x || gid.y >= dims.y) { return; }
  if (clips[0].cfg.y <= 0.5 || u32(clips[0].cfg.x) == 0u) { return; }
  let tile_id = ks_tile_id(1u, wg_id.x);
  let g = ks_ray_geom(gid);
  var found = false;
  var sys = 0u;
  var t_in = 0.0;
  var t_out = 0.0;
  let ns = vt_frame.epoch.z;
  for (var s = 0u; s < ns; s++) {
    let tt = vt_slab(s, g.eye, g.dir);
    let a = max(tt.x, g.near);
    let b = min(tt.y, g.far);
    if (b > a) { found = true; sys = s; t_in = a; t_out = b; break; }
  }
  var steps = 0u;
  var left = 0.0;
  if (!found) {
    if (m_cursor >= m_far) { return; }
  } else {
    let ol = vt_to_local(sys, g.eye);
    let dl = vt_dir_to_local(sys, g.dir);
    let lw = vt_local_per_world(sys);
    let dl_len = max(length(dl), 1e-30);
    let reach = length(ol) / dl_len;
    m_enter(sys);
    let k_hi = dv_step_k(l_ext_most());
    let dust_on = obs.flux_cfg.w;
    let mask = VT_DUST | VT_GAMER | select(0u, VT_NEB, g.stars_on) | select(0u, VT_HI, g.stars_on && vt_tables[1].y > 0.0);
    let inv_dlen = 1.0 / g.d_len;
    world_direction = g.dir;
    var t_cur = select(t_in, max(t_in, g.near + vt_nudge(g.near, reach)), t_in > g.near);
    var c_node = VT_NONE;
    for (var it = 0u; ; it++) {
      if (t_cur >= t_out || steps >= DV_MAX_STEPS || g.k_term * m_tau > g.term_tau) { break; }
      if (it >= KS_MAX_SPANS) { atomicAdd(&vt_stats.single_cut, 1u); break; }
      if ((vt_frame.epoch.w & VT_FLAG_COUNT) != 0u) { atomicMax(&vt_stats.most_single, it + 1u); }
      let tq = t_cur + vt_nudge(t_cur, reach);
      let fp_q = g.fp0 + g.fp_rate * tq;
      let lev = i32(floor(vt_level(fp_q * lw, sys)));
      let at = vt_enter(sys, c_node, ol, dl, tq, lev);
      c_node = at.node;
      var t_ex: f32;
      if (c_node == VT_NONE) {
        t_ex = min(t_out, tq + vt_edge(vt_systems[sys].root_lo.w) / dl_len);
      } else {
        t_ex = min(at.t_exit, t_out);
      }
      let s_t0 = t_cur;
      let s_t1 = max(t_ex, tq);
      t_cur = s_t1;
      if (c_node == VT_NONE) { continue; }
      let page = vt_nodes[c_node];
      if ((page.dust & VT_EMPTY) != 0u && page.prims == 0u) { continue; }
      if ((vt_frame.epoch.w & VT_FLAG_COUNT) != 0u) { atomicAdd(&vt_stats.spans, 1u); }
      let owner = page.dust & VT_SLOT_MASK;
      if (m_lvl < 0 && owner != VT_NO_SLOT) {
        m_lvl = max(vt_node_level(page) - vt_systems[sys].root_lo.w, 0);
      }
      let len = s_t1 - s_t0;
      let kmax = unpack2x16float(page.kappa).y * lw;
      if (owner != VT_NO_SLOT && kmax * len * g.d_len * k_hi * DV_PHI_MAX * max(dust_on, 1.0) < DV_TRANSPARENT) {
        steps += 1u;
        let c = vt_sheet_column_dense1(sys, c_node, g.eye, g.dir, g.fp0, g.fp_rate, s_t0, s_t1, g.jit_x);
        let light = dv_col_light(g.stars_on);
        if (c > 0.0 || l_any(light)) {
          if (m_cursor < min(s_t1, m_far)) {
            m_emis += ks_star_gap_outer(g.eye, g.dir, g.d_len, m_cursor, min(s_t1, m_far), m_tau, g.jit_x);
            m_cursor = min(s_t1, m_far);
          }
          ks_interval(wg_id.x, li, s_t0, s_t1, c * dust_on, light, dv_col_t(s_t0));
        }
        continue;
      }
      if (m_cursor < min(s_t0, m_far)) {
        m_emis += ks_star_gap_outer(g.eye, g.dir, g.d_len, m_cursor, min(s_t0, m_far), m_tau, g.jit_x);
      }
      m_cursor = max(m_cursor, min(s_t1, m_far));
      let pc = vt_make_page_cache(sys, page);
      var t = s_t0;
      vt_sys_row = vt_systems[sys].tables.x;
      var vert = m_sheet_step(sys, ol + dl * t, dl, max(g.fp0 + g.fp_rate * t, 0.0) * lw);
      var star = KsStar(l_zero(), t);
      let fade = ks_fade(tile_id);
      var gas = 0.0;
      var plan = 0.0;
      var part = 0.0;
      var t_step = t;
      var reads = 0u; // still to do in this step
      while (t < s_t1) {
        if (steps >= DV_MAX_STEPS) { break; }
        steps += 1u;
        let fp = max(g.fp0 + g.fp_rate * t, 0.0);
        let along = 1.4 * max(fp, dv_level_w(g.eye + g.dir * t)) * ks_far_step(fade, t, gas);
        let step_t = max(min(along * inv_dlen, vert), fp * inv_dlen) * u_acc.cfg.y;
        if (reads == 0u) {
          plan = dv_plan(step_t, left);
          let whole = min(plan, s_t1 - t);
          left = plan - whole;
          reads = dv_reads(vt_smooth, whole * g.d_len, fp);
          part = whole / f32(reads);
          t_step = t + whole;
        }
        reads -= 1u;
        let dt = select(part, max(t_step - t, 0.0), reads == 0u);
        let tm = t + g.jit_x * dt;
        let step_w = dt * g.d_len;
        let fpg = max(fp, u_acc.cfg.x * step_w);
        let pt = g.eye + g.dir * tm;
        vt_noise = ks_noise(fade, tm);
        vt_ahead = t + dt - tm;
        let ms = vt_sample_dense1(sys, c_node, pt, fpg, mask, pc);
        vert = DV_STEP_V * max(vt_hint.z * vt_hint.y, 0.5 * vt_hint.x);
        let kd = ms.kd;
        var add = l_zero();
        if (g.stars_on) {
          let starlight = ks_starlight(&star, g, t, dt, step_t, s_t1, fp);
          let j_gas = dv_gas_light(ms.neb, tm);
          gas = ks_gas_share(j_gas, star.j);
          add = starlight + j_gas * step_w;
        }
        if (kd > 0.0 && (dust_on > 0.0 || obs.counts_pad.z == 2u)) { add += dv_step_light(tm) * (kd * step_w); }
        if (kd > 0.0 || g.stars_on) {
          ks_interval(wg_id.x, li, t, t + dt, kd * step_w * dust_on, add, tm);
          if (g.k_term * m_tau > g.term_tau) { break; }
        }
        t += dt;
      }
    }
  }
  if (m_cursor < m_far && g.k_term * m_tau <= g.term_tau) {
    m_emis += ks_star_gap_outer(g.eye, g.dir, g.d_len, m_cursor, m_far, m_tau, g.jit_x);
  }
  ks_write_output(gid, wg_id.x, li, steps, g);
}

// Queue 2: multi-system prim-free dense dust tiles (antennae, minor, triple).
// Kept free of span-outside slab-splitting / block integration so it stays below
// the M3 register-occupancy cliff; certified halo/smooth-disc tiles run in ks_light.
@compute @workgroup_size(16, 2, 1)
fn ks_denseN(
  @builtin(workgroup_id) wg_id: vec3<u32>,
  @builtin(local_invocation_id) lid: vec3<u32>,
  @builtin(local_invocation_index) li: u32,
) {
  let gid = ks_tile_gid(2u, wg_id.x, lid.xy);
  let dims = textureDimensions(out_t);
  if (gid.x >= band.w || gid.y >= band.x + band.y || gid.x >= dims.x || gid.y >= dims.y) { return; }
  if (clips[0].cfg.y <= 0.5 || u32(clips[0].cfg.x) == 0u) { return; }
  let tile_id = ks_tile_id(2u, wg_id.x);
  let g = ks_ray_geom(gid);
  let k_hi = dv_step_k(l_ext_most());
  let dust_on = obs.flux_cfg.w;
  let mask = VT_DUST | VT_GAMER | select(0u, VT_NEB, g.stars_on) | select(0u, VT_HI, g.stars_on && vt_tables[1].y > 0.0);
  let inv_dlen = 1.0 / g.d_len;
  world_direction = g.dir;
  let ray = VtRay(g.eye, g.near, g.dir, g.far, g.fp0, g.fp_rate, g.jit_x, 0.0);
  var cur = vt_begin(ray);
  if (cur.n_inst == 0u && m_cursor >= m_far) { return; }
  var steps = 0u;
  var left = 0.0;
  var way: VtWalk;
  loop {
    if (steps >= DV_MAX_STEPS || g.k_term * m_tau > g.term_tau) { break; }
    let span = vt_walk(&cur, &way);
    if (way.done) { break; }
    m_enter(span.sys[0]);
    let page = vt_nodes[span.node[0]];
    let owner = page.dust & VT_SLOT_MASK;
    if (m_lvl < 0 && owner != VT_NO_SLOT) {
      m_lvl = max(vt_node_level(page) - vt_systems[span.sys[0]].root_lo.w, 0);
    }
    let len = span.t1 - span.t0;
    if (span.n == 1u && owner != VT_NO_SLOT &&
        span.kappa_max * len * g.d_len * k_hi * DV_PHI_MAX * max(dust_on, 1.0) < DV_TRANSPARENT) {
      steps += 1u;
      let c = vt_sheet_column_dense1(span.sys[0], span.node[0], g.eye, g.dir, g.fp0, g.fp_rate, span.t0, span.t1, g.jit_x);
      let light = dv_col_light(g.stars_on);
      if (c > 0.0 || l_any(light)) {
        if (m_cursor < min(span.t1, m_far)) {
          m_emis += ks_star_gap_outer(g.eye, g.dir, g.d_len, m_cursor, min(span.t1, m_far), m_tau, g.jit_x);
          m_cursor = min(span.t1, m_far);
        }
        ks_interval(wg_id.x, li, span.t0, span.t1, c * dust_on, light, dv_col_t(span.t0));
      }
      continue;
    }
    if (m_cursor < min(span.t0, m_far)) {
      m_emis += ks_star_gap_outer(g.eye, g.dir, g.d_len, m_cursor, min(span.t0, m_far), m_tau, g.jit_x);
    }
    m_cursor = max(m_cursor, min(span.t1, m_far));
    let pc = vt_make_page_cache(span.sys[0], page);
    let s_n = span.n;
    let s_sys = vec4u(span.sys[0], span.sys[1], span.sys[2], span.sys[3]);
    let s_node = vec4u(span.node[0], span.node[1], span.node[2], span.node[3]);
    let t_end = span.t1;
    var t = span.t0;
    var vert = 1e30;
    for (var k = 0u; k < s_n; k++) {
      let j = s_sys[k];
      vt_sys_row = vt_systems[j].tables.x;
      let d = vt_dir_to_local(j, g.dir);
      vert = min(vert, m_sheet_step(j, vt_to_local(j, g.eye) + d * t, d, max(g.fp0 + g.fp_rate * t, 0.0) * vt_local_per_world(j)));
    }
    var star = KsStar(l_zero(), t);
    let fade = ks_fade(tile_id);
    var gas = 0.0;
    var plan = 0.0;
    var part = 0.0;
    var t_step = t;
    var reads = 0u; // still to do in this step
    while (t < t_end) {
      if (steps >= DV_MAX_STEPS) { break; }
      steps += 1u;
      let fp = max(g.fp0 + g.fp_rate * t, 0.0);
      let along = 1.4 * max(fp, dv_level_w(g.eye + g.dir * t)) * ks_far_step(fade, t, gas);
      let step_t = max(min(along * inv_dlen, vert), fp * inv_dlen) * u_acc.cfg.y;
      if (reads == 0u) {
        plan = dv_plan(step_t, left);
        let whole = min(plan, t_end - t);
        left = plan - whole;
        reads = dv_reads(vt_smooth, whole * g.d_len, fp);
        part = whole / f32(reads);
        t_step = t + whole;
      }
      reads -= 1u;
      let dt = select(part, max(t_step - t, 0.0), reads == 0u);
      let tm = t + g.jit_x * dt;
      let step_w = dt * g.d_len;
      let fpg = max(fp, u_acc.cfg.x * step_w);
      let pt = g.eye + g.dir * tm;
      vt_noise = ks_noise(fade, tm);
      vt_ahead = t + dt - tm;
      let ms = vt_sample_dense(s_n, s_sys, s_node, pt, fpg, mask, pc);
      vert = DV_STEP_V * max(vt_hint.z * vt_hint.y, 0.5 * vt_hint.x);
      let kd = ms.kd;
      var add = l_zero();
      if (g.stars_on) {
        let starlight = ks_starlight(&star, g, t, dt, step_t, t_end, fp);
        let j_gas = dv_gas_light(ms.neb, tm);
        gas = ks_gas_share(j_gas, star.j);
        add = starlight + j_gas * step_w;
      }
      if (kd > 0.0 && (dust_on > 0.0 || obs.counts_pad.z == 2u)) { add += dv_step_light(tm) * (kd * step_w); }
      if (kd > 0.0 || g.stars_on) {
        ks_interval(wg_id.x, li, t, t + dt, kd * step_w * dust_on, add, tm);
        if (g.k_term * m_tau > g.term_tau) { break; }
      }
      t += dt;
    }
  }
  if (m_cursor < m_far && g.k_term * m_tau <= g.term_tau) {
    m_emis += ks_star_gap_outer(g.eye, g.dir, g.d_len, m_cursor, m_far, m_tau, g.jit_x);
  }
  ks_write_output(gid, wg_id.x, li, steps, g);
}

// Longest step (ray t) that follows a gathered cloud (gather.wgsl).
fn gk_span_step(sys: u32, p: vec3f, dir: vec3f) -> f32 {
  if (gk_n == 0u) { return 1e30; }
  return gk_step(vt_to_local(sys, p)) / max(length(vt_dir_to_local(sys, dir)), 1e-30);
}

// Queue 3: tiles hitting Local Bubble cavities, named clouds, H II regions, or compact clusters.
@compute @workgroup_size(16, 2, 1)
fn ks_prim(
  @builtin(workgroup_id) wg_id: vec3<u32>,
  @builtin(local_invocation_id) lid: vec3<u32>,
  @builtin(local_invocation_index) li: u32,
) {
  let gid = ks_tile_gid(3u, wg_id.x, lid.xy);
  let dims = textureDimensions(out_t);
  if (gid.x >= band.w || gid.y >= band.x + band.y || gid.x >= dims.x || gid.y >= dims.y) { return; }
  if (clips[0].cfg.y <= 0.5 || u32(clips[0].cfg.x) == 0u) { return; }
  let tile_id = ks_tile_id(3u, wg_id.x);
  let g = ks_ray_geom(gid);
  let k_hi = dv_step_k(l_ext_most());
  let dust_on = obs.flux_cfg.w;
  let mask = VT_DUST | VT_GAMER | select(0u, VT_NEB, g.stars_on) | select(0u, VT_HI, g.stars_on && vt_tables[1].y > 0.0);
  let inv_dlen = 1.0 / g.d_len;
  world_direction = g.dir;
  let ray = VtRay(g.eye, g.near, g.dir, g.far, g.fp0, g.fp_rate, g.jit_x, 0.0);
  var cur = vt_begin(ray);
  if (cur.n_inst == 0u && m_cursor >= m_far) { return; }
  var steps = 0u;
  var left = 0.0;
  var mhits: VtMarchHits;
  var way: VtWalk;
  loop {
    if (steps >= DV_MAX_STEPS || g.k_term * m_tau > g.term_tau) { break; }
    let span = vt_walk(&cur, &way);
    if (way.done) { break; }
    m_enter(span.sys[0]);
    let len = span.t1 - span.t0;
    vt_prims_march(span, ray, &mhits);
    // #flow fl_span(span);
    gk_begin(span, ray);
    let nh = select(0u, hii_begin(span, ray), g.stars_on || dust_on > 0.0);
    let np = mhits.n;
    let page = vt_nodes[span.node[0]];
    let owner = page.dust & VT_SLOT_MASK;
    if (m_lvl < 0 && owner != VT_NO_SLOT) {
      m_lvl = max(vt_node_level(page) - vt_systems[span.sys[0]].root_lo.w, 0);
    }
    if (np == 0u && nh == 0u && gk_n == 0u && span.n == 1u && owner != VT_NO_SLOT &&
        span.kappa_max * len * g.d_len * k_hi * DV_PHI_MAX * max(dust_on, 1.0) < DV_TRANSPARENT) {
      steps += 1u;
      let col = vt_sheet_column(span, ray, span.t0, span.t1);
      let c = col.x + col.y + col.z + col.w;
      var glow = l_zero();
      if (g.stars_on) { glow = m_glow(&mhits, span.t1, 1.0); }
      let light = dv_col_light(g.stars_on);
      // #flow if (fl_n > 0u) {
      // #flow   if (m_cursor < min(span.t1, m_far)) { m_emis += star_gap(g.eye, g.dir, g.d_len, m_cursor, min(span.t1, m_far), m_tau, g.jit_x); m_cursor = min(span.t1, m_far); }
      // #flow   if (fl_run(wg_id.x, li, span.t0, span.t1, c * dust_on, light + glow, g, dust_on)) { break; }
      // #flow   continue;
      // #flow }
      if (c > 0.0 || l_any(light)) {
        if (m_cursor < min(span.t1, m_far)) {
          m_emis += star_gap(g.eye, g.dir, g.d_len, m_cursor, min(span.t1, m_far), m_tau, g.jit_x);
          m_cursor = min(span.t1, m_far);
        }
        ks_interval(wg_id.x, li, span.t0, span.t1, c * dust_on, light + glow, dv_col_t(span.t0));
      } else if (l_any(glow)) {
        ks_interval(wg_id.x, li, span.t0, span.t1, 0.0, glow, 0.5 * (span.t0 + span.t1));
      }
      continue;
    }
    if (m_cursor < min(span.t0, m_far)) {
      m_emis += star_gap(g.eye, g.dir, g.d_len, m_cursor, min(span.t0, m_far), m_tau, g.jit_x);
    }
    m_cursor = max(m_cursor, min(span.t1, m_far));
    let pc = vt_make_page_cache(span.sys[0], page);
    let s_n = span.n;
    let s_sys = vec4u(span.sys[0], span.sys[1], span.sys[2], span.sys[3]);
    let s_node = vec4u(span.node[0], span.node[1], span.node[2], span.node[3]);
    let t_end = span.t1;
    var t = span.t0;
    var vert = 1e30;
    for (var k = 0u; k < s_n; k++) {
      let j = s_sys[k]; vt_load(j);
      let d = vt_dir_to_local(j, g.dir);
      vert = min(vert, m_sheet_step(j, vt_to_local(j, g.eye) + d * t, d, span_fp(ray, t) * vt_local_per_world(j)));
    }
    vert = min(vert, gk_span_step(s_sys.x, g.eye + g.dir * t, g.dir));
    var hi = 0u;
    var star = KsStar(l_zero(), t);
    let fade = ks_fade(tile_id);
    var gas = 0.0;
    var plan = 0.0;
    var part = 0.0;
    var t_step = t;
    var reads = 0u; // still to do in this step
    // Steps follow the fronts of the regions on this span, and none crosses into one.
    var near_t = 1e30;
    var gap = 1e30;
    if (nh > 0u) { near_t = hii_limit(ray, t); gap = hii_ahead(t); }
    while (t < t_end) {
      if (steps >= DV_MAX_STEPS) { break; }
      steps += 1u;
      let fp = span_fp(ray, t);
      let along = 1.4 * max(fp, dv_level_w(g.eye + g.dir * t)) * ks_far_step(fade, t, gas);
      let step_t = max(min(along * inv_dlen, min(vert, near_t)), fp * inv_dlen) * u_acc.cfg.y;
      if (reads == 0u) {
        plan = dv_plan(step_t, left);
        // A gap of rounding's size is none, or a step could be endlessly short at a region's edge.
        let apart = gap > 1e-6 * abs(t);
        let whole = min(min(plan, t_end - t), select(1e30, gap, apart));
        left = plan - whole;
        reads = dv_reads_by(vt_smooth, whole * g.d_len, fp, select(u_acc.cell.yz, u_acc.cfg.zw, apart));
        part = whole / f32(reads);
        t_step = t + whole;
      }
      reads -= 1u;
      let dt = select(part, max(t_step - t, 0.0), reads == 0u);
      while (hi < np && mhits.hit[hi].t < t + dt) {
        ks_interval(wg_id.x, li, mhits.hit[hi].t, mhits.hit[hi].t, mhits.hit[hi].val * dust_on, dv_hit_light(mhits.hit[hi], g.stars_on), mhits.hit[hi].t);
        hi += 1u;
      }
      let tm = t + g.jit_x * dt;
      let step_w = dt * g.d_len;
      let fpg = max(fp, u_acc.cfg.x * step_w);
      let pt = g.eye + g.dir * tm;
      vt_noise = ks_noise(fade, tm);
      vt_ahead = t + dt - tm;
      let ms = vt_sample_march(s_n, s_sys, s_node, pt, fpg, mask, pc);
      vert = DV_STEP_V * max(vt_hint.z * vt_hint.y, 0.5 * vt_hint.x);
      var kd = ms.kd;
      var add = l_zero();
      var near = HiiLight(l_zero(), 0.0, 1.0, l_zero());
      if (nh > 0u) {
        hii_dust = vt_phi;
        near = hii_step(ray, t, t + dt, kd);
        gap = hii_ahead(t + dt);
        near_t = hii_limit(ray, t + dt);
        kd = kd * near.keep + near.dust / max(step_w, 1e-30);
      }
      if (g.stars_on) {
        let starlight = ks_starlight(&star, g, t, dt, step_t, t_end, fp);
        let j_gas = dv_gas_light(ms.neb, tm);
        gas = ks_gas_share(j_gas, star.j);
        dv_shine(near.add, tm);
        add = starlight + j_gas * step_w + m_glow(&mhits, t + dt, vt_wisp) + near.add + near.sca * min(dust_on, 1.0);
      }
      if (kd > 0.0 && (dust_on > 0.0 || obs.counts_pad.z == 2u)) { add += dv_step_light(tm) * (kd * step_w); }
      // #flow if (fl_n > 0u) {
      // #flow   if (fl_run(wg_id.x, li, t, t + dt, kd * step_w * dust_on, add, g, dust_on)) { break; }
      // #flow } else
      if (kd > 0.0 || g.stars_on) {
        ks_interval(wg_id.x, li, t, t + dt, kd * step_w * dust_on, add, tm);
        if (g.k_term * m_tau > g.term_tau) { break; }
      }
      t += dt;
    }
    while (hi < np) {
      ks_interval(wg_id.x, li, mhits.hit[hi].t, mhits.hit[hi].t, mhits.hit[hi].val * dust_on, dv_hit_light(mhits.hit[hi], g.stars_on), mhits.hit[hi].t);
      hi += 1u;
    }
  }
  if (m_cursor < m_far && g.k_term * m_tau <= g.term_tau) {
    m_emis += star_gap(g.eye, g.dir, g.d_len, m_cursor, m_far, m_tau, g.jit_x);
  }
  ks_write_output(gid, wg_id.x, li, steps, g);
}
