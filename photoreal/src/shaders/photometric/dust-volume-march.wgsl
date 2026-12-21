// #import ./splat-types.wgsl
// #import ./dust-volume-common.wgsl
// #import ./dust-volume-jitter.wgsl
// #import ./dust-volume-integrate.wgsl
// #import ./stellar-field.wgsl
// #import ./volume/vt-sample.wgsl

// Half-resolution front-to-back march. Dust, gas, scattered light and dust
// IR are read through the VolumeSampler (volume/vt-sample.wgsl, group 1):
// the sparse brick tree's spans (vt_next skips empty nodes), the sampler's
// fields at a step-filtered footprint (vt_sample), named clouds as closed-
// form screens (vt_prims) and exact smooth columns over spans too thin to
// matter (vt_sheet_column), and their light from the light froxel
// (light_froxel, once per frame). Unresolved starlight is the stellar field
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

@group(0) @binding(0) var<uniform> obs: ObsUniform;
@group(0) @binding(1) var<uniform> clips: array<DustClip,4>;
@group(0) @binding(6) var<storage, read> cluster_sed: array<vec4f>;
@group(0) @binding(9) var s_lv: sampler;
// Band SEDs of the stellar populations (stellar-spectra.wgsl; spectrum()).
@group(0) @binding(10) var<storage, read> peak: array<u32, 128>;
@group(0) @binding(12) var out_a: texture_storage_2d<rgba32float, write>;
@group(0) @binding(13) var out_b: texture_storage_2d<rgba32float, write>;
@group(0) @binding(14) var out_t: texture_storage_2d<rgba32float, write>;
// The star map: the disc's in-plane modulation (stellar_disc_surface) over
// the galaxy box (half-size clips[0].cfg.w), box-filtered mips.
@group(0) @binding(20) var t_star: texture_2d_array<f32>;
@group(0) @binding(21) var s_star: sampler;
// Temporal accumulation (DustVolume.encode). jit.xyz = this frame's point
// of the Halton(5, 2, 3) sequence (step, x, y in [0, 1)), rotated per texel by
// dv_jitter; jit.w = weight of this frame in the running mean (1 for a
// frame that reads no mean: the first after a change, which the spatial
// pass then resolves, or a frame for the reconstruction). cfg.x = the
// field filter as a fraction of the step (0.12 on a resolved first frame,
// 0.03 on frames that are averaged); cfg.y = step length scale (1 marches
// every step; the reconstruction may take fewer samples).
struct DvAcc {
  jit: vec4<f32>,
  cfg: vec4<f32>,
}
@group(0) @binding(26) var<uniform> u_acc: DvAcc;
@group(0) @binding(27) var prev_a: texture_2d<f32>;
@group(0) @binding(28) var prev_b: texture_2d<f32>;
@group(0) @binding(29) var prev_t: texture_2d<f32>;
// 64 x 64 tiled blue-noise ranks, two u16 per word, row-major
// (tools/bake-blue-noise.py).
@group(0) @binding(31) var<uniform> u_blue: array<vec4<u32>, 512>;
// Reprojection depth for the reconstruction (docs/volume-reconstruction.md
// on perf/reconstruct): x = radiance-weighted mean axial depth of the
// emission (relative to the rebased origin, as the knots), y = its standard
// deviation, z = the luminance that weighted them (0: no emission, x and y
// unset). Not accumulated: it describes this frame's ray.
@group(0) @binding(30) var out_d: texture_storage_2d<rgba32float, write>;

// First row of this dispatch. A march longer than one submit's GPU budget
// runs as row bands (DustVolume.encode); a whole march is band 0 at row 0.
@group(2) @binding(0) var<uniform> band: vec4<u32>;

// ------------------------------------------------------------ light froxel (FRAME-ARCH 5)
// Scattered light and dust IR per unit kappa_V toward the viewer, in the
// frame's bands, on camera-aligned cells: u_acc.cfg.z half-resolution texels
// across, log-spaced slices in axial depth over dv_froxel_range. Each cell
// evaluates vt_emit3's exact 8-group sum (Henyey-Greenstein phase with its
// own ray direction, each group's shadow from the light bricks) with kappa 1;
// the march multiplies by its sample's kappa (vt_emit3 is linear in kappa,
// dust IR included: U comes from the absorbed power per unit mass). A derived
// product of this frame's camera and tree: written by light_froxel before
// the march, read only by it. Raw mode: cfg.z 1 and more slices (parameters).
@group(0) @binding(32) var t_froxel: texture_3d<f32>;
@group(0) @binding(33) var out_froxel: texture_storage_3d<rgba16float, write>;

// Axial range [a0, a1] from the eye that the slices span: the near plane (or
// the nearest corner of any system's box) to the farthest corner.
fn dv_froxel_range() -> vec2f {
  let pan = vec3f(obs.inv_cam_r0.w, obs.inv_cam_r1.w, obs.inv_cam_r2.w);
  let fwd = -vec3f(obs.inv_cam_r0.z, obs.inv_cam_r1.z, obs.inv_cam_r2.z);
  let shift = obs.screen_cfg.z;
  var lo = 1e30;
  var hi = -1e30;
  for (var s = 0u; s < vt_frame.epoch.z; s++) {
    let sy = vt_systems[s];
    for (var c = 0u; c < 8u; c++) {
      let l = select(sy.aabb_lo.xyz, sy.aabb_hi.xyz, vec3<bool>((c & 1u) != 0u, (c & 2u) != 0u, (c & 4u) != 0u));
      let a = dot(sy.view_from_local * vec4f(l, 1.0) - pan, fwd) + shift;
      lo = min(lo, a);
      hi = max(hi, a);
    }
  }
  let a0 = max(obs.reserved0.z, lo);
  return vec2f(a0, max(hi, a0 * 1.001));
}

// Light per unit kappa at half-resolution texel position xh (continuous) and axial t (march units).
var<private> dv_fr: vec2f;
var<private> dv_fr_uv: vec2f;
var<private> dv_fr_log: vec2f;
fn dv_froxel(t: f32) -> vec3f {
  let a = max(t + obs.screen_cfg.z, dv_fr.x);
  let w = log2(a) * dv_fr_log.x + dv_fr_log.y;
  return textureSampleLevel(t_froxel, s_lv, vec3f(dv_fr_uv, w), 0.0).xyz;
}

// The finest level holding light bricks (volume/host.ts VT_LIGHT_LEVEL; a unit test pins it).
const DV_LIGHT_LEVEL: i32 = 1;
@compute @workgroup_size(8, 8, 1)
fn light_froxel(@builtin(global_invocation_id) g: vec3<u32>) {
  let dims = textureDimensions(out_froxel);
  if (any(g >= dims)) { return; }
  let focal = obs.reserved0.y;
  let xp = 2.0 * (f32(g.x) + 0.5) * u_acc.cfg.z;
  let yp = 2.0 * (f32(g.y) + 0.5) * u_acc.cfg.z;
  let d_v = vec3f((xp - obs.cam_r0.w) / focal, (yp - obs.cam_r1.w) / focal, -1.0);
  let d_len = length(d_v);
  let dir = vec3f(dot(obs.inv_cam_r0.xyz, d_v), dot(obs.inv_cam_r1.xyz, d_v), dot(obs.inv_cam_r2.xyz, d_v));
  let shift = obs.screen_cfg.z;
  let pan = vec3f(obs.inv_cam_r0.w, obs.inv_cam_r1.w, obs.inv_cam_r2.w);
  let o_v = vec3f(d_v.xy * shift, 0.0);
  let eye = pan + vec3f(dot(obs.inv_cam_r0.xyz, o_v), dot(obs.inv_cam_r1.xyz, o_v), dot(obs.inv_cam_r2.xyz, o_v));
  let r = dv_froxel_range();
  let a = r.x * pow(r.y / r.x, (f32(g.z) + 0.5) / f32(dims.z));
  let p = eye + dir * (a - shift);
  let fp = a * d_len * 2.0 / focal;
  var j = vec3f(0.0);
  for (var s = 0u; s < vt_frame.epoch.z; s++) {
    let pl = vt_to_local(s, p);
    let root = vt_root_node(s, pl);
    if (root == VT_NONE) { continue; }
    // The light bricks as vt_sample reads them (level from the footprint,
    // blended toward the parent). They stop at DV_LIGHT_LEVEL (finer nodes
    // inherit it), so the walk never goes deeper than that.
    let fpl = max(fp, vt_frame.pix.y) * vt_local_per_world(s);
    let lev = vt_level(fpl, s);
    let lv = i32(floor(lev));
    let n = vt_locate(s, root, pl, min(lv, DV_LIGHT_LEVEL));
    if (n == VT_NONE) { continue; }
    let node = vt_nodes[n];
    let up = vt_node_parent(node);
    let w = select(0.0, 1.0 - (lev - f32(lv)), vt_node_level(node) == lv && up != VT_NO_PARENT && lev < f32(vt_max_level(s)));
    var l = vt_fetch_light(n, pl);
    if (w > 0.0) {
      let b = vt_fetch_light(up, pl);
      l = array<vec4f, 2>(mix(l[0], b[0], w), mix(l[1], b[1], w));
    }
    var x: VtPhys;
    x.p = p;
    x.sys = s;
    x.kappa = vec4f(1.0, 0.0, 0.0, 0.0);
    vt_load(s);
    let h = vt_heights(pl).h.y;
    x.shadow[0] = vt_restore_shadow(s, pl, h, 0u, l[0]);
    x.shadow[1] = vt_restore_shadow(s, pl, h, 4u, l[1]);
    // Every overlapping system's light groups light the dust here (a per-sample
    // read took only the span's first system's).
    j += vt_emit3(x, dir, fp, VT_LIGHT);
  }
  textureStore(out_froxel, g, vec4f(j, 0.0));
}

// Luminance moments of the emission over depth: sum w, w t, w t^2. Moments
// are about dv_ref (the ray's entry), so the variance keeps f32 precision
// when the column is thin against its distance.
var<private> dv_mom: vec3<f32>;
var<private> dv_ref: f32;
fn dv_lum(c: vec3f) -> f32 { return (c.x + c.y + c.z) / 3.0; }
fn dv_moment(c: vec3f, t: f32) {
  let w = dv_lum(c);
  let x = t - dv_ref;
  dv_mom += vec3f(w, w * x, w * x * x);
}

// Unresolved starlight (band emissivity per unit volume) at p, filtered to
// the footprint fp.
fn star_emis(p: vec3f, fp: f32) -> vec3f {
  var j=vec3f(0);
  for(var i=0u;i<u32(clips[0].cfg.z);i++){
    stellar_sys=i;
    let q=local_position(i,p);
    let lw=length(clips[i].lv[0].xyz);
    if(all(abs(q)<=vec3f(clips[i].cfg.w))){j+=star_local(q,fp*lw)*lw*lw*lw;}
  }
  return j;
}
fn star_local(p: vec3f, fp: f32) -> vec3f {
  let r = clips[stellar_sys].cfg.w;
  var surf = vec2f(0.0);
  let h = max(0.01, clips[stellar_sys].disc.w);
  let rw = max(length(p.xy) - 1.0, 0.0);
  let max_warp = abs(clips[stellar_sys].shape.z) * 0.1 * rw * rw;
  if (abs(p.z) < 6.0 * h + fp + max_warp) {
    let uv = (p.xy / r + 1.0) * 0.5;
    if (all(uv >= vec2f(0.0)) && all(uv <= vec2f(1.0))) {
      let n = f32(textureDimensions(t_star).x);
      surf = textureSampleLevel(t_star, s_star, uv, i32(stellar_sys), log2(max(fp * n / (2.0 * r), 1.0))).xy;
    }
  }
  return stellar_emissivity(p, fp, fp, surf);
}

// Absolute crossing levels recorded during the march (0.002 * 1.5^j).
const DV_CROSS: u32 = 24u;
fn dv_cross_level(j: u32) -> f32 { return 0.002 * pow(1.5, f32(j)); }
// Hang guard (counted: step-cap hits are telemetry, never a correctness device).
const DV_MAX_STEPS: u32 = 1024u;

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
    w=min(w,local_level(i,local_position(i,p))/length(clips[i].lv[0].xyz));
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

// Starlight across a gap with no dust (before, between and after the dust
// spans): stars only, attenuated by the column in front. Steps of two
// voxels of the stellar level geometry there (dv_level_w's levels grow
// away from the galaxy centre, as the content does), growing as the ray's
// least opaque band darkens (occ_grow); jittered per frame, so the
// accumulated frames stratify each step. The field is filtered to a
// fraction of the step (as the dust samples are).
fn star_gap(eye: vec3f, dir: vec3f, d_len: f32, begin: f32, end: f32, tau: f32, jitter: f32) -> vec3f {
  if (end <= begin) { return vec3f(0); }
  let fp_rate = 2. * d_len / obs.reserved0.y;
  let gap_trans = m_trans;
  var j = vec3f(0);
  var t = begin;
  for (var i = 0u; i < DV_MAX_STEPS && t < end; i++) {
    let fp = max(t + obs.screen_cfg.z, 0.) * fp_rate;
    let step = max(2. * occ_grow(tau) * dv_level_w(eye+dir*t) / d_len, fp / d_len) * u_acc.cfg.y;
    let dt = min(step, end - t);
    let tm = t + jitter * dt;
    let add = star_emis(eye + dir * tm, max(fp, u_acc.cfg.x * dt * d_len)) * (dt * d_len);
    j += add;
    dv_moment(add * gap_trans, tm);
    t += dt;
  }
  return j * gap_trans;
}

// The column is independent of the observing filters. Radiance can
// terminate only when even the least opaque band is dark.
fn dv_termination_rate(k_ext: vec3f, column: bool) -> f32 {
  return select(min(k_ext.x, min(k_ext.y, k_ext.z)), 0.0, column);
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
var<private> m_trans: vec3f;
// Level of the first content node on the ray, relative to the root (-1: none): the Level of detail view.
var<private> m_lvl: i32;
var<private> m_emis: vec3f;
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
var<private> m_eye: vec3f;
var<private> m_dir: vec3f;
var<private> m_dlen: f32;
var<private> m_jit: f32;

// Transparent intervals integrate stars as a gap up to their back face.
// Dense spans handle the leading gap once and carry stars in each step.
fn m_interval(a: f32, b: f32, dtau: f32, add: vec3f, tm: f32, stars_inline: bool) {
  let k_ext = obs.k_ext_flags.xyz;
  if (!stars_inline && m_cursor < min(b, m_far)) {
    m_emis += star_gap(m_eye, m_dir, m_dlen, m_cursor, min(b, m_far), m_tau, m_jit);
    m_cursor = min(b, m_far);
  }
  if (dtau > 0.0) {
    let x = k_ext * dtau;
    let step_t = exp(-min(x, vec3f(60.0)));
    if (any(add != vec3f(0.0))) {
      let small = vec3f(1.0) - 0.5 * x + (x * x) * 0.16666667;
      let safe_x = max(x, vec3f(1e-4));
      let phi = select((vec3f(1.0) - step_t) / safe_x, small, x < vec3f(1e-3));
      let e = m_trans * phi * add;
      m_emis += e;
      dv_moment(e, tm);
    }
    m_trans *= step_t;
  } else {
    if (any(add != vec3f(0.0))) {
      let e = m_trans * add;
      m_emis += e;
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

// A compact complex has a normalized Gaussian chord and its own
// catalogue SED. Its depth participates in the same front-to-back walk.
fn m_hit_march(h: VtMarchHit, dust_on: f32, emit: bool) {
  if (h.tag != 0xFFFFFFFFu) {
    if (emit) {
      let e = m_trans * cluster_sed[2u * h.tag].xyz * h.val;
      m_emis += e;
      dv_moment(e, h.t);
    }
  } else {
    m_screen(h.t, h.val * dust_on);
  }
}

// A named cloud: a screen at its closest approach.
fn m_screen(tc: f32, dtau: f32) {
  if (dtau <= 0.0) { return; }
  m_trans *= exp(-min(obs.k_ext_flags.xyz * dtau, vec3f(60.0)));
  let next = m_tau + dtau;
  if (m_tau <= 0.0) { m_start = tc; }
  let k0 = m_k;
  while (m_k < DV_CROSS && next >= m_threshold) {
    m_cross[m_k] = tc;
    m_k += 1u;
    m_threshold = dv_cross_level(m_k);
  }
  if (m_k > k0) {
    m_tail_m = next - dv_cross_level(m_k - 1u);
    m_tail_c = m_tail_m * tc;
  } else {
    m_tail_m += dtau;
    m_tail_c += dtau * tc;
  }
  m_finish = max(m_finish, tc);
  m_tau = next;
}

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

// A shallow group keeps rays at similar disc latitudes together.
// Match the march dispatch in DustVolume.encode.
@compute @workgroup_size(16, 2, 1)
fn main(@builtin(global_invocation_id) local_gid: vec3<u32>) {
  let gid = vec3<u32>(local_gid.x, local_gid.y + band.x, local_gid.z);
  let dims = textureDimensions(out_t);
  if (gid.x >= dims.x || gid.y >= dims.y) { return; }
  m_k = 0u;
  m_threshold = dv_cross_level(0u);
  m_tau = 0.0;
  m_trans = vec3f(1.0);
  m_lvl = -1;
  m_emis = vec3<f32>(0.0);
  m_start = 0.0;
  m_finish = 0.0;
  m_tail_m = 0.0;
  m_tail_c = 0.0;
  dv_mom = vec3f(0.0);
  dv_ref = 0.0;
  var emis_scale = 0.0;
  var ka = vec4<f32>(0.0);
  var kb = vec4<f32>(0.0);
  let n = u32(clips[0].cfg.x);
  if (clips[0].cfg.y > 0.5 && n > 0u) {
    let focal = obs.reserved0.y;
    let jit = dv_jitter(gid.xy);
    m_jit = jit.x;
    let xp = f32(gid.x) * 2.0 + 2.0 * jit.y;
    let yp = f32(gid.y) * 2.0 + 2.0 * jit.z;
    let d_v = vec3<f32>((xp - obs.cam_r0.w) / focal, (yp - obs.cam_r1.w) / focal, -1.0);
    let d_len = length(d_v);
    let dir = vec3<f32>(dot(obs.inv_cam_r0.xyz, d_v), dot(obs.inv_cam_r1.xyz, d_v), dot(obs.inv_cam_r2.xyz, d_v));
    let shift = obs.screen_cfg.z;
    let pan = vec3<f32>(obs.inv_cam_r0.w, obs.inv_cam_r1.w, obs.inv_cam_r2.w);
    let o_v = vec3<f32>(d_v.xy * shift, 0.0);
    let eye = pan + vec3<f32>(dot(obs.inv_cam_r0.xyz, o_v), dot(obs.inv_cam_r1.xyz, o_v), dot(obs.inv_cam_r2.xyz, o_v));
    m_eye = eye;
    m_dir = dir;
    m_dlen = d_len;
    let near = obs.reserved0.z - shift;
    dv_ref = near;
    let k_ext = obs.k_ext_flags.xyz;
    let column = obs.counts_pad.z == 2u && (obs.counts_pad.w & 0x100u) != 0u;
    let k_term = dv_termination_rate(k_ext, column);
    let term_tau = dv_termination_tau();
    occ_k = k_term;
    let pix = 2.0 / focal; // half-resolution footprint per unit range
    dv_fr = dv_froxel_range();
    let xh = vec2f(xp, yp) * 0.5;
    let fdims = vec2f(textureDimensions(t_froxel).xy);
    dv_fr_uv = xh / (u_acc.cfg.z * fdims);
    let inv_log = 1.0 / log2(dv_fr.y / dv_fr.x);
    dv_fr_log = vec2f(inv_log, -log2(dv_fr.x) * inv_log);
    m_cursor=1e20;
    m_far=-1e20;
    for(var i=0u;i<u32(clips[0].cfg.z);i++){
      let a=local_position(i,eye);
      let u=vec3f(dot(dir,clips[i].lv[0].xyz),dot(dir,clips[i].lv[1].xyz),dot(dir,clips[i].lv[2].xyz));
      let di=1./select(u,vec3f(1e-12),abs(u)<vec3f(1e-12));
      let lo=(-clips[i].cfg.w-a)*di;
      let hi=( clips[i].cfg.w-a)*di;
      let en=min(lo,hi);let ex=max(lo,hi);
      let t0=max(near,max(en.x,max(en.y,en.z)));
      let t1=min(ex.x,min(ex.y,ex.z));
      if(t1>t0){m_cursor=min(m_cursor,t0);m_far=max(m_far,t1);}
    }
    // No unresolved stars: column readbacks, a debug view, a placed system
    // (its field is zero until it has its own subtree, step 3b).
    let stars_on = !(column || clips[0].spheroid.w > 0. || (obs.counts_pad.z == 1u && obs.counts_pad.w == 6u));
    if (!stars_on) { m_cursor = m_far; }
    // Dust physics runs for the display with dust on and for every
    // readback (emissionNoDust keeps the dust's own light, without its
    // extinction: flux_cfg.w = 0 there).
    let dust_on = obs.flux_cfg.w;
    let walk = vt_frame.epoch.z > 0u && (stars_on || dust_on > 0.0 || obs.counts_pad.z == 2u);
    var steps = 0u;
    if (walk) {
      let fp_rate = d_len * pix;
      var ray = VtRay(eye, near, dir, 1e20, shift * fp_rate, fp_rate, jit.x, 0.0);
      var cur = vt_begin(ray);
      let k_hi = max(k_ext.x, max(k_ext.y, k_ext.z));
      // Light comes from the froxel (dv_froxel): no light bricks per sample.
      let mask = VT_DUST | VT_GAMER | select(0u, VT_NEB, stars_on);
      neb_hii = bitcast<vec3f>(vec3u(peak[0], peak[1], peak[2]));
      neb_dig = bitcast<vec3f>(vec3u(peak[3], peak[4], peak[5]));
      var mhits: VtMarchHits;
      loop {
        if (steps >= DV_MAX_STEPS || k_term * m_tau > term_tau) { break; }
        let span = vt_next(&cur, false);
        if (span.n == 0u) {
          if (span.t1 >= ray.t1) { break; }
          continue;
        }
        let len = span.t1 - span.t0;
        let np = vt_prims_march(span, ray, &mhits);
        let page = vt_nodes[span.node[0]];
        let owner = page.dust & VT_SLOT_MASK;
        if (m_lvl < 0 && owner != VT_NO_SLOT) {
          m_lvl = max(vt_node_level(page) - vt_systems[span.sys[0]].root_lo.w, 0);
        }
        if (np == 0u && span.n == 1u && owner != VT_NO_SLOT &&
            span.kappa_max * len * d_len * k_hi * DV_PHI_MAX * max(dust_on, 1.0) < DV_TRANSPARENT) {
          steps += 1u;
          let col = vt_sheet_column(span, ray, span.t0, span.t1);
          let c = col.x + col.y + col.z + col.w;
          if (c > 0.0 && (dust_on > 0.0 || obs.counts_pad.z == 2u)) {
            let tm = span.t0 + jit.x * len;
            m_interval(span.t0, span.t1, c * dust_on, dv_froxel(tm) * c, tm, false);
          }
          continue;
        }
        if (m_cursor < min(span.t0, m_far)) {
          m_emis += star_gap(eye, dir, d_len, m_cursor, min(span.t0, m_far), m_tau, jit.x);
        }
        m_cursor = max(m_cursor, min(span.t1, m_far));
        let pc = vt_make_page_cache(page);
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
        let inv_dlen = 1.0 / d_len;
        while (t < t_end) {
          if (steps >= DV_MAX_STEPS) { break; }
          steps += 1u;
          let fp = span_fp(ray, t);
          let along = 1.4 * max(fp, dv_level_w(eye + dir * t));
          let step_t = max(min(along * inv_dlen, vert), fp * inv_dlen) * u_acc.cfg.y;
          let dt = min(step_t, t_end - t);
          while (hi < np && mhits.hit[hi].t < t + dt) {
            m_hit_march(mhits.hit[hi], dust_on, stars_on);
            hi += 1u;
          }
          let tm = t + jit.x * dt;
          let step_w = dt * d_len;
          let fpg = max(fp, u_acc.cfg.x * step_w);
          let pt = eye + dir * tm;
          let ms = vt_sample_march(s_n, s_sys, s_node, pt, fpg, mask, pc);
          vert = DV_STEP_V * max(vt_hint.z * vt_hint.y, 0.5 * vt_hint.x);
          let kd = ms.kd;
          var add = vec3f(0.0);
          if (stars_on) { add = (star_emis(pt, fpg) + ms.neb.x * neb_hii + ms.neb.y * neb_dig) * step_w; }
          if (kd > 0.0 && (dust_on > 0.0 || obs.counts_pad.z == 2u)) { add += dv_froxel(tm) * (kd * step_w); }
          if (kd > 0.0 || stars_on) {
            m_interval(t, t + dt, kd * step_w * dust_on, add, tm, true);
            if (k_term * m_tau > term_tau) { break; }
          }
          t += dt;
        }
        while (hi < np) {
          m_hit_march(mhits.hit[hi], dust_on, stars_on);
          hi += 1u;
        }
      }
    }
    if (m_cursor < m_far && k_term * m_tau <= term_tau) {
      m_emis += star_gap(eye, dir, d_len, m_cursor, m_far, m_tau, jit.x);
    }
    // Radiance ended early. Splats behind still need the column that the
    // e^-11 march gave them, or bright stars show through the lane: carry
    // the rest up to that depth as a screen where the march stopped.
    let deep = 11.0 / max(k_term, 1e-12);
    if (k_term * m_tau > term_tau && m_tau < deep) {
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
    if (steps >= DV_MAX_STEPS && (vt_frame.epoch.w & VT_FLAG_COUNT) != 0u) { atomicAdd(&vt_stats.overlap_drop, 0x10000u); }
    // The deposit and the light rows are per unit source area.
    emis_scale = obs.flux_cfg.y / (d_len * d_len * d_len);
    m_emis *= emis_scale;
    // Depth at each seventh of the column, interpolating the crossings.
    var knots = array<f32, 8>(0., 0., 0., 0., 0., 0., 0., 0.);
    let tail_lo = select(m_start, m_cross[max(m_k, 1u) - 1u], m_k > 0u);
    let tail_end = clamp(2.0 * m_tail_c / max(m_tail_m, 1e-20) - tail_lo, tail_lo, max(m_finish, tail_lo));
    let end = select(m_finish, tail_end, m_tail_m > 0.0);
    knots[0] = m_start;
    knots[7] = end;
    let tau = m_tau;
    for (var q = 1u; q < 7u; q++) {
      let goal = tau * f32(q) / 7.0;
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
  var ot = vec4<f32>(m_tau, m_emis);
  // Level of detail view: the emission in the colour of the tree level
  // the ray first reads (grey: no content node).
  if (select(0u, obs.counts_pad.w, obs.counts_pad.z == 1u) == 3u) {
    let lum = (m_emis.x + m_emis.y + m_emis.z) / 3.0;
    ot = vec4<f32>(0.0, dv_tree_level_color(m_lvl) * lum);
  }
  let w = u_acc.jit.w;
  if (w < 1.0) {
    // Running mean of tau and emission; the depths are column-weighted, as
    // the raster blends neighbouring texels (an empty frame has no depths).
    let pt = textureLoad(prev_t, vec2<i32>(gid.xy), 0);
    let wp = (1.0 - w) * pt.x;
    let wc = w * m_tau;
    let wk = wc / max(wp + wc, 1e-30);
    if (wp + wc > 0.0) {
      ka = mix(textureLoad(prev_a, vec2<i32>(gid.xy), 0), ka, wk);
      kb = mix(textureLoad(prev_b, vec2<i32>(gid.xy), 0), kb, wk);
    }
    ot = mix(pt, ot, w);
  }
  textureStore(out_a, vec2<i32>(gid.xy), ka);
  textureStore(out_b, vec2<i32>(gid.xy), kb);
  textureStore(out_t, vec2<i32>(gid.xy), ot);
  let m = dv_mom.yz / max(dv_mom.x, 1e-30);
  let sd = sqrt(max(m.y - m.x * m.x, 0.0));
  textureStore(out_d, vec2<i32>(gid.xy), select(vec4f(0.0), vec4f(dv_ref + m.x, sd, dv_mom.x * emis_scale, 0.0), dv_mom.x > 0.0));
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
fn ks_cross_r(tile_wg: u32, li: u32, k: u32) -> f32 {
  return bitcast<f32>(ks.data[5u * band.z + tile_wg * 768u + k * 32u + li]);
}
fn ks_cross_w(tile_wg: u32, li: u32, k: u32, val: f32) {
  ks.data[5u * band.z + tile_wg * 768u + k * 32u + li] = bitcast<u32>(val);
}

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
}

fn ks_ray_geom_basic(gid: vec2<u32>) -> KsGeom {
  let focal = obs.reserved0.y;
  let jit = dv_jitter(gid);
  let xp = f32(gid.x) * 2.0 + 2.0 * jit.y;
  let yp = f32(gid.y) * 2.0 + 2.0 * jit.z;
  let d_v = vec3f((xp - obs.cam_r0.w) / focal, (yp - obs.cam_r1.w) / focal, -1.0);
  let d_len = length(d_v);
  let dir = vec3f(dot(obs.inv_cam_r0.xyz, d_v), dot(obs.inv_cam_r1.xyz, d_v), dot(obs.inv_cam_r2.xyz, d_v));
  let shift = obs.screen_cfg.z;
  let pan = vec3f(obs.inv_cam_r0.w, obs.inv_cam_r1.w, obs.inv_cam_r2.w);
  let o_v = vec3f(d_v.xy * shift, 0.0);
  let eye = pan + vec3f(dot(obs.inv_cam_r0.xyz, o_v), dot(obs.inv_cam_r1.xyz, o_v), dot(obs.inv_cam_r2.xyz, o_v));
  let near = obs.reserved0.z - shift;
  let column = obs.counts_pad.z == 2u && (obs.counts_pad.w & 0x100u) != 0u;
  let k_term = dv_termination_rate(obs.k_ext_flags.xyz, column);
  let term_tau = dv_termination_tau();
  let stars_on = !(column || clips[0].spheroid.w > 0. || (obs.counts_pad.z == 1u && obs.counts_pad.w == 6u));
  let pix = 2.0 / focal;
  let fp_rate = d_len * pix;
  return KsGeom(eye, dir, d_len, jit.x, near, shift * fp_rate, fp_rate, stars_on, k_term, term_tau);
}

fn ks_ray_geom(gid: vec2<u32>) -> KsGeom {
  let g = ks_ray_geom_basic(gid);
  let jit = dv_jitter(gid);
  let xp = f32(gid.x) * 2.0 + 2.0 * jit.y;
  let yp = f32(gid.y) * 2.0 + 2.0 * jit.z;
  dv_ref = g.near;
  occ_k = g.k_term;
  dv_fr = dv_froxel_range();
  let fdims = vec2f(textureDimensions(t_froxel).xy);
  dv_fr_uv = (vec2f(xp, yp) * 0.5) / (u_acc.cfg.z * fdims);
  let inv_log = 1.0 / log2(dv_fr.y / dv_fr.x);
  dv_fr_log = vec2f(inv_log, -log2(dv_fr.x) * inv_log);
  m_k = 0u;
  m_threshold = dv_cross_level(0u);
  m_tau = 0.0;
  m_trans = vec3f(1.0);
  m_lvl = -1;
  m_emis = vec3f(0.0);
  m_start = 0.0;
  m_finish = 0.0;
  m_tail_m = 0.0;
  m_tail_c = 0.0;
  dv_mom = vec3f(0.0);
  m_cursor = 1e20;
  m_far = -1e20;
  for (var i = 0u; i < u32(clips[0].cfg.z); i++) {
    let a = local_position(i, g.eye);
    let u = vec3f(dot(g.dir, clips[i].lv[0].xyz), dot(g.dir, clips[i].lv[1].xyz), dot(g.dir, clips[i].lv[2].xyz));
    let di = 1.0 / select(u, vec3f(1e-12), abs(u) < vec3f(1e-12));
    let lo = (-clips[i].cfg.w - a) * di;
    let hi = (clips[i].cfg.w - a) * di;
    let en = min(lo, hi);
    let ex = max(lo, hi);
    let t0 = max(g.near, max(en.x, max(en.y, en.z)));
    let t1 = min(ex.x, min(ex.y, ex.z));
    if (t1 > t0) { m_cursor = min(m_cursor, t0); m_far = max(m_far, t1); }
  }
  if (!g.stars_on) { m_cursor = m_far; }
  return g;
}

// Exact conservative ray-vs-prim test for classification (zero false negatives).
// Checks cavity cylinder (2*a + shell) and exact ellipsoid qq <= 30 for clouds/clusters.
fn ks_node_hits_prim(node_idx: u32, ol: vec3f, dl: vec3f, t0: f32, t1: f32) -> bool {
  let pr = vt_prim_range(node_idx);
  if (pr.y == 0u) { return false; }
  for (var i = 0u; i < pr.y; i++) {
    let q = vt_prims_buf[pr.x + i];
    let kind = q.kind_flags & 0xFFu;
    if (kind == VT_PRIM_CAVITY) {
      let r = 2.0 * q.params.x + max(q.params.w, 0.0);
      let oc = ol.xy - q.centre.xy;
      let vv = dot(dl.xy, dl.xy);
      let ts = clamp(-dot(oc, dl.xy) / max(vv, 1e-30), t0, t1);
      let d = oc + dl.xy * ts;
      if (dot(d, d) <= r * r) { return true; }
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
    if (dot(wq, wq) <= 30.0 && ts >= t0 && ts < t1) { return true; }
  }
  return false;
}

// Interval accumulator writing m_cross directly to Tile-SoA ks.data (zero m_cross[24] in regs).
fn ks_interval(tile_wg: u32, li: u32, a: f32, b: f32, dtau: f32, add: vec3f, tm: f32) {
  let k_ext = obs.k_ext_flags.xyz;
  if (dtau > 0.0) {
    let x = k_ext * dtau;
    let step_t = exp(-min(x, vec3f(60.0)));
    if (any(add != vec3f(0.0))) {
      let small = vec3f(1.0) - 0.5 * x + (x * x) * 0.16666667;
      let safe_x = max(x, vec3f(1e-4));
      let phi = select((vec3f(1.0) - step_t) / safe_x, small, x < vec3f(1e-3));
      let e = m_trans * phi * add;
      m_emis += e;
      dv_moment(e, tm);
    }
    m_trans *= step_t;
  } else {
    if (any(add != vec3f(0.0))) {
      let e = m_trans * add;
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

fn ks_screen(tile_wg: u32, li: u32, tc: f32, dtau: f32) {
  if (dtau <= 0.0) { return; }
  m_trans *= exp(-min(obs.k_ext_flags.xyz * dtau, vec3f(60.0)));
  let next = m_tau + dtau;
  if (m_tau <= 0.0) { m_start = tc; }
  let k0 = m_k;
  while (m_k < DV_CROSS && next >= m_threshold) {
    ks_cross_w(tile_wg, li, m_k, tc);
    m_k += 1u;
    m_threshold = dv_cross_level(m_k);
  }
  if (m_k > k0) {
    m_tail_m = next - dv_cross_level(m_k - 1u);
    m_tail_c = m_tail_m * tc;
  } else {
    m_tail_m += dtau;
    m_tail_c += dtau * tc;
  }
  m_finish = max(m_finish, tc);
  m_tau = next;
}

fn ks_hit_march(tile_wg: u32, li: u32, h: VtMarchHit, dust_on: f32, emit: bool) {
  if (h.tag != 0xFFFFFFFFu) {
    if (emit) {
      let e = m_trans * cluster_sed[2u * h.tag].xyz * h.val;
      m_emis += e;
      dv_moment(e, h.t);
    }
  } else {
    ks_screen(tile_wg, li, h.t, h.val * dust_on);
  }
}

fn ks_write_empty(gid: vec2<u32>) {
  var ka = vec4f(0.0);
  var kb = vec4f(0.0);
  var ot = vec4f(0.0);
  let w = u_acc.jit.w;
  if (w < 1.0) {
    let pt = textureLoad(prev_t, vec2<i32>(gid), 0);
    if ((1.0 - w) * pt.x > 0.0) {
      ka = textureLoad(prev_a, vec2<i32>(gid), 0);
      kb = textureLoad(prev_b, vec2<i32>(gid), 0);
    }
    ot = pt * (1.0 - w);
  }
  textureStore(out_a, vec2<i32>(gid), ka);
  textureStore(out_b, vec2<i32>(gid), kb);
  textureStore(out_t, vec2<i32>(gid), ot);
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
  if (steps >= DV_MAX_STEPS && (vt_frame.epoch.w & VT_FLAG_COUNT) != 0u) { atomicAdd(&vt_stats.overlap_drop, 0x10000u); }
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
  var lo_tau = 0.0;
  var lo_t = m_start;
  for (var j = 0u; j < m_k && q < 7u; j++) {
    let lv = dv_cross_level(j);
    let cx = ks_cross_r(tile_wg, li, j);
    while (q < 7u && lv > tau * f32(q) / 7.0) {
      let kv = mix(lo_t, cx, clamp((tau * f32(q) / 7.0 - lo_tau) / max(lv - lo_tau, 1e-12), 0.0, 1.0));
      if (q < 4u) { ka[q] = kv; } else { kb[q - 4u] = kv; }
      q += 1u;
    }
    lo_tau = lv;
    lo_t = cx;
  }
  while (q < 7u) {
    let kv = mix(lo_t, end, clamp((tau * f32(q) / 7.0 - lo_tau) / max(tau - lo_tau, 1e-12), 0.0, 1.0));
    if (q < 4u) { ka[q] = kv; } else { kb[q - 4u] = kv; }
    q += 1u;
  }
  var ot = vec4f(tau, m_emis);
  if (select(0u, obs.counts_pad.w, obs.counts_pad.z == 1u) == 3u) {
    let lum = (m_emis.x + m_emis.y + m_emis.z) / 3.0;
    ot = vec4f(0.0, dv_tree_level_color(m_lvl) * lum);
  }
  let w = u_acc.jit.w;
  if (w < 1.0) {
    let pt = textureLoad(prev_t, vec2<i32>(gid), 0);
    let wp = (1.0 - w) * pt.x;
    let wc = w * tau;
    let wk = wc / max(wp + wc, 1e-30);
    if (wp + wc > 0.0) {
      ka = mix(textureLoad(prev_a, vec2<i32>(gid), 0), ka, wk);
      kb = mix(textureLoad(prev_b, vec2<i32>(gid), 0), kb, wk);
    }
    ot = mix(pt, ot, w);
  }
  textureStore(out_a, vec2<i32>(gid), ka);
  textureStore(out_b, vec2<i32>(gid), kb);
  textureStore(out_t, vec2<i32>(gid), ot);
  let m = dv_mom.yz / max(dv_mom.x, 1e-30);
  let sd = sqrt(max(m.y - m.x * m.x, 0.0));
  textureStore(out_d, vec2<i32>(gid), select(vec4f(0.0), vec4f(dv_ref + m.x, sd, dv_mom.x * emis_scale, 0.0), dv_mom.x > 0.0));
}

fn ks_tile_gid(q: u32, wg_x: u32, lid: vec2<u32>) -> vec2<u32> {
  let gx = (band.w + 15u) / 16u;
  let tile_id = ks.data[(1u + q) * band.z + wg_x];
  let ty = tile_id / gx;
  let tx = tile_id - ty * gx;
  return vec2<u32>(tx * 16u + lid.x, ty * 2u + lid.y + band.x);
}

// Multi-system octree scan for classification only (no sampling, no vt_stats).
fn ks_classify_multi(g: KsGeom, k_hi: f32, dust_on: f32) -> u32 {
  let ray = VtRay(g.eye, g.near, g.dir, 1e20, g.fp0, g.fp_rate, g.jit_x, 0.0);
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
        let pl = ol + dl * tq;
        let lev = i32(floor(vt_level(fp * vt_local_per_world(sys), sys)));
        let n = vt_locate(sys, node[k], pl, lev);
        node[k] = n;
        if (n == VT_NONE) {
          t_exit[k] = min(t_out[k], tq + vt_edge(vt_systems[sys].root_lo.w) / max(length(dl), 1e-30));
        } else {
          t_exit[k] = min(vt_exit(vt_nodes[n], ol, dl), t_out[k]);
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
        if (ks_node_hits_prim(sp_node[k], vt_to_local(sk, ray.o), vt_dir_to_local(sk, ray.d), t, st1)) {
          return 4u;
        }
      }
      if (sn > 1u) {
        any_dense = true;
      } else {
        let nd0 = vt_nodes[node0];
        let owner = nd0.dust & VT_SLOT_MASK;
        let kmax = unpack2x16float(nd0.kappa).y * vt_local_per_world(sys0);
        if (!(owner != VT_NO_SLOT && kmax * (st1 - t) * g.d_len * k_hi * DV_PHI_MAX * max(dust_on, 1.0) < DV_TRANSPARENT)) {
          any_dense = true;
        }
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
  let valid = local_gid.x < band.w && local_gid.y < band.y && gid.x < dims.x && gid.y < dims.y;
  var cls = 0u;
  if (valid) {
    let n = u32(clips[0].cfg.x);
    if (clips[0].cfg.y <= 0.5 || n == 0u) {
      ks_write_empty(gid);
    } else {
      let g = ks_ray_geom_basic(gid);
      var c_cur = 1e20;
      var c_far = -1e20;
      for (var i = 0u; i < u32(clips[0].cfg.z); i++) {
        let a = local_position(i, g.eye);
        let u = vec3f(dot(g.dir, clips[i].lv[0].xyz), dot(g.dir, clips[i].lv[1].xyz), dot(g.dir, clips[i].lv[2].xyz));
        let di = 1.0 / select(u, vec3f(1e-12), abs(u) < vec3f(1e-12));
        let lo = (-clips[i].cfg.w - a) * di;
        let hi = (clips[i].cfg.w - a) * di;
        let en = min(lo, hi);
        let ex = max(lo, hi);
        let t0 = max(g.near, max(en.x, max(en.y, en.z)));
        let t1 = min(ex.x, min(ex.y, ex.z));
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
          let b = min(tt.y, 1e20);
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
          let k_ext = obs.k_ext_flags.xyz;
          let k_hi = max(k_ext.x, max(k_ext.y, k_ext.z));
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
              c_node = vt_locate(hit_sys, c_node, ol + dl * tq, lev);
              var t_ex: f32;
              if (c_node == VT_NONE) {
                t_ex = min(hit_b, tq + vt_edge(vt_systems[hit_sys].root_lo.w) / dl_len);
              } else {
                t_ex = min(vt_exit(vt_nodes[c_node], ol, dl), hit_b);
              }
              let t1 = max(t_ex, tq);
              if (c_node != VT_NONE) {
                let nd = vt_nodes[c_node];
                if ((nd.dust & VT_EMPTY) == 0u || nd.prims != 0u) {
                  if (ks_node_hits_prim(c_node, ol, dl, t, t1)) { any_prims = true; break; }
                  let owner = nd.dust & VT_SLOT_MASK;
                  let kmax = unpack2x16float(nd.kappa).y * lw;
                  if (!(owner != VT_NO_SLOT && kmax * (t1 - t) * g.d_len * k_hi * DV_PHI_MAX * max(dust_on, 1.0) < DV_TRANSPARENT)) {
                    any_dense = true;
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

// Queue 0: light tiles (certified transparent/halo spans + star gaps; zero GAMER, zero prims).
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
  let dust_on = obs.flux_cfg.w;
  var steps = 0u;
  let walk = vt_frame.epoch.z > 0u && (g.stars_on || dust_on > 0.0 || obs.counts_pad.z == 2u);
  if (walk) {
    let ray = VtRay(g.eye, g.near, g.dir, 1e20, g.fp0, g.fp_rate, g.jit_x, 0.0);
    var cur = vt_begin(ray);
    if (cur.n_inst == 0u && m_cursor >= m_far) { return; }
    loop {
      if (steps >= DV_MAX_STEPS || g.k_term * m_tau > g.term_tau) { break; }
      let span = vt_next(&cur, false);
      if (span.n == 0u) {
        if (span.t1 >= ray.t1) { break; }
        continue;
      }
      let page = vt_nodes[span.node[0]];
      let owner = page.dust & VT_SLOT_MASK;
      if (m_lvl < 0 && owner != VT_NO_SLOT) {
        m_lvl = max(vt_node_level(page) - vt_systems[span.sys[0]].root_lo.w, 0);
      }
      steps += 1u;
      let c = vt_sheet_column_dense1(span.sys[0], span.node[0], g.eye, g.dir, g.fp0, g.fp_rate, span.t0, span.t1);
      if (c > 0.0 && (dust_on > 0.0 || obs.counts_pad.z == 2u)) {
        if (m_cursor < min(span.t1, m_far)) {
          m_emis += star_gap(g.eye, g.dir, g.d_len, m_cursor, min(span.t1, m_far), m_tau, g.jit_x);
          m_cursor = min(span.t1, m_far);
        }
        let tm = span.t0 + g.jit_x * (span.t1 - span.t0);
        ks_interval(wg_id.x, li, span.t0, span.t1, c * dust_on, dv_froxel(tm) * c, tm);
      }
    }
  } else if (m_cursor >= m_far) {
    return;
  }
  if (m_cursor < m_far && g.k_term * m_tau <= g.term_tau) {
    m_emis += star_gap(g.eye, g.dir, g.d_len, m_cursor, m_far, m_tau, g.jit_x);
  }
  ks_write_output(gid, wg_id.x, li, steps, g);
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
  let g = ks_ray_geom(gid);
  var found = false;
  var sys = 0u;
  var t_in = 0.0;
  var t_out = 0.0;
  let ns = vt_frame.epoch.z;
  for (var s = 0u; s < ns; s++) {
    let tt = vt_slab(s, g.eye, g.dir);
    let a = max(tt.x, g.near);
    let b = min(tt.y, 1e20);
    if (b > a) { found = true; sys = s; t_in = a; t_out = b; break; }
  }
  var steps = 0u;
  if (!found) {
    if (m_cursor >= m_far) { return; }
  } else {
    let ol = vt_to_local(sys, g.eye);
    let dl = vt_dir_to_local(sys, g.dir);
    let lw = vt_local_per_world(sys);
    let dl_len = max(length(dl), 1e-30);
    let reach = length(ol) / dl_len;
    let k_ext = obs.k_ext_flags.xyz;
    let k_hi = max(k_ext.x, max(k_ext.y, k_ext.z));
    let dust_on = obs.flux_cfg.w;
    let mask = VT_DUST | VT_GAMER | select(0u, VT_NEB, g.stars_on);
    let inv_dlen = 1.0 / g.d_len;
    neb_hii = bitcast<vec3f>(vec3u(peak[0], peak[1], peak[2]));
    neb_dig = bitcast<vec3f>(vec3u(peak[3], peak[4], peak[5]));
    world_direction = g.dir;
    var t_cur = select(t_in, max(t_in, g.near + vt_nudge(g.near, reach)), t_in > g.near);
    var c_node = VT_NONE;
    for (var it = 0; it < 256; it++) {
      if (t_cur >= t_out || steps >= DV_MAX_STEPS || g.k_term * m_tau > g.term_tau) { break; }
      let tq = t_cur + vt_nudge(t_cur, reach);
      let fp_q = g.fp0 + g.fp_rate * tq;
      let lev = i32(floor(vt_level(fp_q * lw, sys)));
      c_node = vt_locate(sys, c_node, ol + dl * tq, lev);
      var t_ex: f32;
      if (c_node == VT_NONE) {
        t_ex = min(t_out, tq + vt_edge(vt_systems[sys].root_lo.w) / dl_len);
      } else {
        t_ex = min(vt_exit(vt_nodes[c_node], ol, dl), t_out);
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
        let c = vt_sheet_column_dense1(sys, c_node, g.eye, g.dir, g.fp0, g.fp_rate, s_t0, s_t1);
        if (c > 0.0 && (dust_on > 0.0 || obs.counts_pad.z == 2u)) {
          if (m_cursor < min(s_t1, m_far)) {
            m_emis += star_gap(g.eye, g.dir, g.d_len, m_cursor, min(s_t1, m_far), m_tau, g.jit_x);
            m_cursor = min(s_t1, m_far);
          }
          let tm = s_t0 + g.jit_x * len;
          ks_interval(wg_id.x, li, s_t0, s_t1, c * dust_on, dv_froxel(tm) * c, tm);
        }
        continue;
      }
      if (m_cursor < min(s_t0, m_far)) {
        m_emis += star_gap(g.eye, g.dir, g.d_len, m_cursor, min(s_t0, m_far), m_tau, g.jit_x);
      }
      m_cursor = max(m_cursor, min(s_t1, m_far));
      let pc = vt_make_page_cache(page);
      var t = s_t0;
      vt_sys_row = vt_systems[sys].tables.x;
      var vert = m_sheet_step(sys, ol + dl * t, dl, max(g.fp0 + g.fp_rate * t, 0.0) * lw);
      while (t < s_t1) {
        if (steps >= DV_MAX_STEPS) { break; }
        steps += 1u;
        let fp = max(g.fp0 + g.fp_rate * t, 0.0);
        let along = 1.4 * max(fp, dv_level_w(g.eye + g.dir * t));
        let step_t = max(min(along * inv_dlen, vert), fp * inv_dlen) * u_acc.cfg.y;
        let dt = min(step_t, s_t1 - t);
        let tm = t + g.jit_x * dt;
        let step_w = dt * g.d_len;
        let fpg = max(fp, u_acc.cfg.x * step_w);
        let pt = g.eye + g.dir * tm;
        let ms = vt_sample_dense1(sys, c_node, pt, fpg, mask, pc);
        vert = DV_STEP_V * max(vt_hint.z * vt_hint.y, 0.5 * vt_hint.x);
        let kd = ms.kd;
        var add = vec3f(0.0);
        if (g.stars_on) { add = (star_emis(pt, fpg) + ms.neb.x * neb_hii + ms.neb.y * neb_dig) * step_w; }
        if (kd > 0.0 && (dust_on > 0.0 || obs.counts_pad.z == 2u)) { add += dv_froxel(tm) * (kd * step_w); }
        if (kd > 0.0 || g.stars_on) {
          ks_interval(wg_id.x, li, t, t + dt, kd * step_w * dust_on, add, tm);
          if (g.k_term * m_tau > g.term_tau) { break; }
        }
        t += dt;
      }
    }
  }
  if (m_cursor < m_far && g.k_term * m_tau <= g.term_tau) {
    m_emis += star_gap(g.eye, g.dir, g.d_len, m_cursor, m_far, m_tau, g.jit_x);
  }
  ks_write_output(gid, wg_id.x, li, steps, g);
}

// Queue 2: multi-system prim-free dense dust tiles (antennae, minor, triple overlaps).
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
  let g = ks_ray_geom(gid);
  let k_ext = obs.k_ext_flags.xyz;
  let k_hi = max(k_ext.x, max(k_ext.y, k_ext.z));
  let dust_on = obs.flux_cfg.w;
  let mask = VT_DUST | VT_GAMER | select(0u, VT_NEB, g.stars_on);
  let inv_dlen = 1.0 / g.d_len;
  neb_hii = bitcast<vec3f>(vec3u(peak[0], peak[1], peak[2]));
  neb_dig = bitcast<vec3f>(vec3u(peak[3], peak[4], peak[5]));
  world_direction = g.dir;
  let ray = VtRay(g.eye, g.near, g.dir, 1e20, g.fp0, g.fp_rate, g.jit_x, 0.0);
  var cur = vt_begin(ray);
  if (cur.n_inst == 0u && m_cursor >= m_far) { return; }
  var steps = 0u;
  loop {
    if (steps >= DV_MAX_STEPS || g.k_term * m_tau > g.term_tau) { break; }
    let span = vt_next(&cur, false);
    if (span.n == 0u) {
      if (span.t1 >= ray.t1) { break; }
      continue;
    }
    let page = vt_nodes[span.node[0]];
    let owner = page.dust & VT_SLOT_MASK;
    if (m_lvl < 0 && owner != VT_NO_SLOT) {
      m_lvl = max(vt_node_level(page) - vt_systems[span.sys[0]].root_lo.w, 0);
    }
    let len = span.t1 - span.t0;
    if (span.n == 1u && owner != VT_NO_SLOT &&
        span.kappa_max * len * g.d_len * k_hi * DV_PHI_MAX * max(dust_on, 1.0) < DV_TRANSPARENT) {
      steps += 1u;
      let c = vt_sheet_column_dense1(span.sys[0], span.node[0], g.eye, g.dir, g.fp0, g.fp_rate, span.t0, span.t1);
      if (c > 0.0 && (dust_on > 0.0 || obs.counts_pad.z == 2u)) {
        if (m_cursor < min(span.t1, m_far)) {
          m_emis += star_gap(g.eye, g.dir, g.d_len, m_cursor, min(span.t1, m_far), m_tau, g.jit_x);
          m_cursor = min(span.t1, m_far);
        }
        let tm = span.t0 + g.jit_x * len;
        ks_interval(wg_id.x, li, span.t0, span.t1, c * dust_on, dv_froxel(tm) * c, tm);
      }
      continue;
    }
    if (m_cursor < min(span.t0, m_far)) {
      m_emis += star_gap(g.eye, g.dir, g.d_len, m_cursor, min(span.t0, m_far), m_tau, g.jit_x);
    }
    m_cursor = max(m_cursor, min(span.t1, m_far));
    let pc = vt_make_page_cache(page);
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
    while (t < t_end) {
      if (steps >= DV_MAX_STEPS) { break; }
      steps += 1u;
      let fp = max(g.fp0 + g.fp_rate * t, 0.0);
      let along = 1.4 * max(fp, dv_level_w(g.eye + g.dir * t));
      let step_t = max(min(along * inv_dlen, vert), fp * inv_dlen) * u_acc.cfg.y;
      let dt = min(step_t, t_end - t);
      let tm = t + g.jit_x * dt;
      let step_w = dt * g.d_len;
      let fpg = max(fp, u_acc.cfg.x * step_w);
      let pt = g.eye + g.dir * tm;
      let ms = vt_sample_dense(s_n, s_sys, s_node, pt, fpg, mask, pc);
      vert = DV_STEP_V * max(vt_hint.z * vt_hint.y, 0.5 * vt_hint.x);
      let kd = ms.kd;
      var add = vec3f(0.0);
      if (g.stars_on) { add = (star_emis(pt, fpg) + ms.neb.x * neb_hii + ms.neb.y * neb_dig) * step_w; }
      if (kd > 0.0 && (dust_on > 0.0 || obs.counts_pad.z == 2u)) { add += dv_froxel(tm) * (kd * step_w); }
      if (kd > 0.0 || g.stars_on) {
        ks_interval(wg_id.x, li, t, t + dt, kd * step_w * dust_on, add, tm);
        if (g.k_term * m_tau > g.term_tau) { break; }
      }
      t += dt;
    }
  }
  if (m_cursor < m_far && g.k_term * m_tau <= g.term_tau) {
    m_emis += star_gap(g.eye, g.dir, g.d_len, m_cursor, m_far, m_tau, g.jit_x);
  }
  ks_write_output(gid, wg_id.x, li, steps, g);
}

// Queue 3: tiles hitting Local Bubble cavities, named clouds, or compact clusters.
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
  let g = ks_ray_geom(gid);
  let k_ext = obs.k_ext_flags.xyz;
  let k_hi = max(k_ext.x, max(k_ext.y, k_ext.z));
  let dust_on = obs.flux_cfg.w;
  let mask = VT_DUST | VT_GAMER | select(0u, VT_NEB, g.stars_on);
  let inv_dlen = 1.0 / g.d_len;
  neb_hii = bitcast<vec3f>(vec3u(peak[0], peak[1], peak[2]));
  neb_dig = bitcast<vec3f>(vec3u(peak[3], peak[4], peak[5]));
  world_direction = g.dir;
  let ray = VtRay(g.eye, g.near, g.dir, 1e20, g.fp0, g.fp_rate, g.jit_x, 0.0);
  var cur = vt_begin(ray);
  if (cur.n_inst == 0u && m_cursor >= m_far) { return; }
  var steps = 0u;
  var mhits: VtMarchHits;
  loop {
    if (steps >= DV_MAX_STEPS || g.k_term * m_tau > g.term_tau) { break; }
    let span = vt_next(&cur, false);
    if (span.n == 0u) {
      if (span.t1 >= ray.t1) { break; }
      continue;
    }
    let len = span.t1 - span.t0;
    let np = vt_prims_march(span, ray, &mhits);
    let page = vt_nodes[span.node[0]];
    let owner = page.dust & VT_SLOT_MASK;
    if (m_lvl < 0 && owner != VT_NO_SLOT) {
      m_lvl = max(vt_node_level(page) - vt_systems[span.sys[0]].root_lo.w, 0);
    }
    if (np == 0u && span.n == 1u && owner != VT_NO_SLOT &&
        span.kappa_max * len * g.d_len * k_hi * DV_PHI_MAX * max(dust_on, 1.0) < DV_TRANSPARENT) {
      steps += 1u;
      let col = vt_sheet_column(span, ray, span.t0, span.t1);
      let c = col.x + col.y + col.z + col.w;
      if (c > 0.0 && (dust_on > 0.0 || obs.counts_pad.z == 2u)) {
        if (m_cursor < min(span.t1, m_far)) {
          m_emis += star_gap(g.eye, g.dir, g.d_len, m_cursor, min(span.t1, m_far), m_tau, g.jit_x);
          m_cursor = min(span.t1, m_far);
        }
        let tm = span.t0 + g.jit_x * len;
        ks_interval(wg_id.x, li, span.t0, span.t1, c * dust_on, dv_froxel(tm) * c, tm);
      }
      continue;
    }
    if (m_cursor < min(span.t0, m_far)) {
      m_emis += star_gap(g.eye, g.dir, g.d_len, m_cursor, min(span.t0, m_far), m_tau, g.jit_x);
    }
    m_cursor = max(m_cursor, min(span.t1, m_far));
    let pc = vt_make_page_cache(page);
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
    var hi = 0u;
    while (t < t_end) {
      if (steps >= DV_MAX_STEPS) { break; }
      steps += 1u;
      let fp = span_fp(ray, t);
      let along = 1.4 * max(fp, dv_level_w(g.eye + g.dir * t));
      let step_t = max(min(along * inv_dlen, vert), fp * inv_dlen) * u_acc.cfg.y;
      let dt = min(step_t, t_end - t);
      while (hi < np && mhits.hit[hi].t < t + dt) {
        ks_hit_march(wg_id.x, li, mhits.hit[hi], dust_on, g.stars_on);
        hi += 1u;
      }
      let tm = t + g.jit_x * dt;
      let step_w = dt * g.d_len;
      let fpg = max(fp, u_acc.cfg.x * step_w);
      let pt = g.eye + g.dir * tm;
      let ms = vt_sample_march(s_n, s_sys, s_node, pt, fpg, mask, pc);
      vert = DV_STEP_V * max(vt_hint.z * vt_hint.y, 0.5 * vt_hint.x);
      let kd = ms.kd;
      var add = vec3f(0.0);
      if (g.stars_on) { add = (star_emis(pt, fpg) + ms.neb.x * neb_hii + ms.neb.y * neb_dig) * step_w; }
      if (kd > 0.0 && (dust_on > 0.0 || obs.counts_pad.z == 2u)) { add += dv_froxel(tm) * (kd * step_w); }
      if (kd > 0.0 || g.stars_on) {
        ks_interval(wg_id.x, li, t, t + dt, kd * step_w * dust_on, add, tm);
        if (g.k_term * m_tau > g.term_tau) { break; }
      }
      t += dt;
    }
    while (hi < np) {
      ks_hit_march(wg_id.x, li, mhits.hit[hi], dust_on, g.stars_on);
      hi += 1u;
    }
  }
  if (m_cursor < m_far && g.k_term * m_tau <= g.term_tau) {
    m_emis += star_gap(g.eye, g.dir, g.d_len, m_cursor, m_far, m_tau, g.jit_x);
  }
  ks_write_output(gid, wg_id.x, li, steps, g);
}
