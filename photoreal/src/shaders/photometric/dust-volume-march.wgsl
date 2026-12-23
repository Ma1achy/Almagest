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
// field filter as a fraction of the sample spacing; cfg.y = step length scale (1 marches
// every step; the reconstruction may take fewer samples).
// walk: the fine dust walk (ks_walk). x = most dust samples a step, y = share of the picture's error each
// sample may carry (ks_walk_n), z = most samples a pixel footprint of ray,
// w = its step length against the plain march's. Rays through several systems at
// once take the plain march (ks_denseN).
struct DvAcc {
  jit: vec4<f32>,
  cfg: vec4<f32>,
  walk: vec4<f32>,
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
// ... and, with it, the thin gas's ionising light there over the diffuse layer's own (hii_shine).
var<private> dv_ion: f32 = 1.0;
var<private> dv_fr: vec2f;
var<private> dv_fr_uv: vec2f;
var<private> dv_fr_log: vec2f;
fn dv_froxel(t: f32) -> Light {
  let a = max(t + obs.screen_cfg.z, dv_fr.x);
  let w = log2(a) * dv_fr_log.x + dv_fr_log.y;
  return l_froxel(vec3f(dv_fr_uv, w));
}

// #light-layers begin
fn l_ext() -> Light { return obs.k_ext_flags.xyz; }
fn l_froxel(uvw: vec3f) -> Light { let f = textureSampleLevel(t_froxel, s_lv, uvw, 0.0); dv_ion = f.w; return f.xyz; }
fn l_cluster(tag: u32) -> Light { return cluster_sed[2u * tag].xyz; }
// Per 1e6 Lsun r: the three nebular line groups (0-2) and young stars (3); then dust albedo (4) and asymmetry (5).
fn l_nebula(i: u32) -> Light { return vt_tables[select(HII_COLOUR + i, i - 3u, i > 3u)].xyz; }
// ... and the lines of the last of the light, [S II] and [O I].
fn l_rim() -> Light { return vec3f(vt_tables[HII_COLOUR].w, vt_tables[HII_COLOUR + 1u].w, vt_tables[HII_COLOUR + 2u].w); }
// Phase function of dust, times 4 pi.
fn l_phase(mu: f32) -> Light { return b_phase(vt_tables[2].xyz, mu); }
// Componentwise operations.
fn l_mul(a: Light, b: Light) -> Light { return a * b; }
fn l_mix(a: Light, b: Light, u: f32) -> Light { return mix(a, b, u); }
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
fn b_floor(a: vec3f) -> vec3f { return max(a, vec3f(1e-30)); }
// Transmittance of column x.
fn b_attn(k: vec3f, x: f32, cap: f32) -> vec3f { return exp(-min(k * x, vec3f(cap))); }
// Mean transmittance inside an interval of optical depth x; step_t = exp(-x).
fn b_self(x: vec3f, step_t: vec3f) -> vec3f {
  let small = vec3f(1.0) - 0.5 * x + (x * x) * 0.16666667;
  let safe_x = max(x, vec3f(1e-4));
  return select((vec3f(1.0) - step_t) / safe_x, small, x < vec3f(1e-3));
}

// The finest level holding light bricks (volume/host.ts VT_LIGHT_LEVEL; a unit test pins it).
const DV_LIGHT_LEVEL: i32 = 1;
// The H II regions whose light reaches this block of 8 x 8 cells.
const DV_NEAR: u32 = 256u;
var<workgroup> dv_near_n: atomic<u32>;
var<workgroup> dv_near: array<u32, 256>;
struct DvRay { eye: vec3f, dir: vec3f, d_len: f32 }
fn dv_cell_ray(xy: vec2f) -> DvRay {
  let focal = obs.reserved0.y;
  let d_v = vec3f((2.0 * xy * u_acc.cfg.z - vec2f(obs.cam_r0.w, obs.cam_r1.w)) / focal, -1.0);
  let pan = vec3f(obs.inv_cam_r0.w, obs.inv_cam_r1.w, obs.inv_cam_r2.w);
  let o_v = vec3f(d_v.xy * obs.screen_cfg.z, 0.0);
  return DvRay(pan + vec3f(dot(obs.inv_cam_r0.xyz, o_v), dot(obs.inv_cam_r1.xyz, o_v), dot(obs.inv_cam_r2.xyz, o_v)),
    vec3f(dot(obs.inv_cam_r0.xyz, d_v), dot(obs.inv_cam_r1.xyz, d_v), dot(obs.inv_cam_r2.xyz, d_v)), length(d_v));
}
@compute @workgroup_size(8, 8, 1)
fn light_froxel(@builtin(global_invocation_id) g: vec3<u32>, @builtin(workgroup_id) wg: vec3<u32>, @builtin(local_invocation_index) li: u32) {
  let dims = textureDimensions(out_froxel);
  let shift = obs.screen_cfg.z;
  let r = dv_froxel_range();
  let a0 = r.x * pow(r.y / r.x, f32(g.z) / f32(dims.z));
  let a1 = r.x * pow(r.y / r.x, (f32(g.z) + 1.0) / f32(dims.z));
  // Width of a cell over its distance from the eye.
  let width = 2.0 * u_acc.cfg.z / obs.reserved0.y;
  let regions = vt_tables[6];
  {
    let mid = dv_cell_ray(8.0 * vec2f(wg.xy) + 4.0);
    let at = mid.eye + mid.dir * (0.5 * (a0 + a1) - shift);
    let size = 0.5 * (a1 - a0) * mid.d_len + 6.0 * width * a1 * mid.d_len;
    for (var i = li; i < u32(regions.y); i += 64u) {
      let row = u32(regions.x) + HII_ROWS * i;
      let c = vt_tables[row + 8u];
      let sys = u32(vt_tables[row + 9u].y);
      if (length(vt_to_local(sys, at) - c.xyz) < c.w / vt_tables[row + 9u].x + size * vt_local_per_world(sys)) {
        let k = atomicAdd(&dv_near_n, 1u);
        if (k < DV_NEAR) { dv_near[k] = row; }
      }
    }
  }
  workgroupBarrier();
  if (any(g >= dims)) { return; }
  let focal = obs.reserved0.y;
  let ray = dv_cell_ray(vec2f(g.xy) + 0.5);
  let d_len = ray.d_len;
  let dir = ray.dir;
  let eye = ray.eye;
  let a = r.x * pow(r.y / r.x, (f32(g.z) + 0.5) / f32(dims.z));
  let p = eye + dir * (a - shift);
  let fp = a * d_len * 2.0 / focal;
  var j = vec3f(0.0);
  var dust: array<f32, 4>;
  // The thin gas near a region takes its leaked photons from what the whole layer of its galaxy has of them.
  var taken = 0.0;
  var most = -1.0;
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
    // The regions' light near them is in their galaxy's groups too: those give up what the regions' own light scatters.
    let owned = vt_tables[vt_systems[s].tables.x + VT_SYS_HII];
    let fine = smoothstep(1.0, 2.5, owned.y / (width * a * d_len * vt_local_per_world(s)));
    var all = vec3f(0.0);
    for (var i = 0u; i < min(u32(vt_tables[2].w), 8u); i++) { all += vt_tables[vt_systems[s].tables.y + 2u * i + 1u].xyz; }
    vt_smooth_left = 1.0 - min(vt_tables[HII_COLOUR + 3u].xyz * owned.z / max(all, vec3f(1e-30)), vec3f(0.5)) * fine;
    // Every overlapping system's light groups light the dust here (a per-sample
    // read took only the span's first system's).
    j += vt_emit3(x, dir, fp, VT_LIGHT);
    let k = vt_gas_at(s, n, pl, max(fpl, 0.01), vt_slow(s, n, pl, max(fpl, 0.01))).k;
    dust[s] = k.x + k.y + k.z;
    // One number a cell: where galaxies overlap, the one with the most gas there.
    if (dust[s] > most) { most = dust[s]; taken = owned.x * fine; }
  }
  var near = vec3f(0.0);
  var halo = 0.0;
  for (var i = 0u; i < min(atomicLoad(&dv_near_n), DV_NEAR); i++) {
    let row = dv_near[i];
    let c = vt_tables[row + 8u];
    let own = vt_tables[row + 9u];
    let sys = u32(own.y);
    let o = vt_to_local(sys, eye - dir * shift);
    let d = vt_dir_to_local(sys, dir) * own.x;
    let far = length(o - c.xyz) * own.x;
    let half = 0.5 * width * a * length(d);
    // Too small for the cells: it is part of the disc's smooth light from here.
    let fade = smoothstep(1.0, 2.5, c.w / (width * max(far, 1e-9)));
    if (fade <= 0.0) { continue; }
    let per_world = length(d) / d_len;
    let v = hii_shine(row, (o - c.xyz) * own.x + a * d, d, a0 - a, a1 - a, half, dust[sys] / per_world,
      vt_tables[row].x / max(far * 2.0 / focal, 1e-9), per_world);
    near += fade * v.xyz;
    halo += fade * v.w;
  }
  j += near * vt_tables[0].xyz * vt_tables[0].w * vt_tables[1].xyz;
  let ion = 1.0 - taken + halo / (1.0 + halo / HII_HALO_MAX);
  textureStore(out_froxel, g, vec4f(j, ion));
}

// Luminance moments of the emission over depth: sum w, w t, w t^2. Moments
// are about dv_ref (the ray's entry), so the variance keeps f32 precision
// when the column is thin against its distance.
var<private> dv_mom: vec3<f32>;
var<private> dv_ref: f32;
fn dv_lum(c: vec3f) -> f32 { return (c.x + c.y + c.z) / 3.0; }
fn dv_moment(c: Light, t: f32) {
  let w = dv_lum(l_show(c));
  let x = t - dv_ref;
  dv_mom += vec3f(w, w * x, w * x * x);
}

// Unresolved starlight (band emissivity per unit volume) at p, filtered to
// the footprint fp.
fn star_emis(p: vec3f, fp: f32) -> Light {
  var j=l_zero();
  for(var i=0u;i<u32(clips[0].cfg.z);i++){
    stellar_sys=i;
    let q=local_position(i,p);
    let lw=length(clips[i].lv[0].xyz);
    if(all(abs(q)<=vec3f(clips[i].cfg.w))){j+=star_local(q,fp*lw)*lw*lw*lw;}
  }
  return j;
}
fn star_local(p: vec3f, fp: f32) -> Light {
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
// A walk ends even where a place on the ray is not a number, which is never past the end: after so many spans, and after so many
// calls of vt_next that found none in 256 tries.
const DV_MAX_SPANS: u32 = 4096u;
const DV_MAX_IDLE: u32 = 16u;
// A step cut short by a cell edge goes on in the next cell: 'left' is its
// remaining length in ray t. Restarting there would put neighbouring rays on
// one sampling pattern, which aliases against the tightly wound dust near the
// centre as vertical ripples (frame averaging keeps them). Joining a short
// remainder to the next step would be a jump that draws a visible edge.
fn dv_plan(step_t: f32, left: f32) -> f32 {
  return select(step_t, clamp(left, 0.05 * step_t, step_t), left > 0.0);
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
fn star_gap(eye: vec3f, dir: vec3f, d_len: f32, begin: f32, end: f32, tau: f32, jitter: f32) -> Light {
  if (end <= begin) { return l_zero(); }
  let fp_rate = 2. * d_len / obs.reserved0.y;
  let gap_trans = m_trans;
  var j = l_zero();
  var t = begin;
  for (var i = 0u; i < DV_MAX_STEPS && t < end; i++) {
    let fp = max(t + obs.screen_cfg.z, 0.) * fp_rate;
    let step = max(2. * occ_grow(tau) * dv_level_w(eye+dir*t) / d_len, fp / d_len) * u_acc.cfg.y;
    let dt = min(step, end - t);
    let tm = t + jitter * dt;
    let add = star_emis(eye + dir * tm, max(fp, u_acc.cfg.x * dt * d_len)) * (dt * d_len);
    j += add;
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
var<private> m_trans: Light;
// Spectra of the recombination and diffuse gas light.
var<private> gas_hii: Light;
var<private> gas_dig: Light;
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
var<private> m_eye: vec3f;
var<private> m_dir: vec3f;
var<private> m_dlen: f32;
var<private> m_jit: f32;

// Transparent intervals integrate stars as a gap up to their back face.
// Dense spans handle the leading gap once and carry stars in each step.
fn m_interval(a: f32, b: f32, dtau: f32, add: Light, tm: f32, stars_inline: bool) {
  let k_ext = l_ext();
  if (!stars_inline && m_cursor < min(b, m_far)) {
    m_emis += star_gap(m_eye, m_dir, m_dlen, m_cursor, min(b, m_far), m_tau, m_jit);
    m_cursor = min(b, m_far);
  }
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
  if (tag >= VT_GLOW_HII) { return hii_lines(tag - VT_GLOW_HII, vec4f(vec3f(1.0), HII_RIM_MEAN)); }
  return l_cluster(tag);
}
// Clusters' light between the last call and t1: a compact complex has a
// normalized Gaussian chord and its own catalogue SED.
// wisp: density structure of the ionised gas here; a region too small or far for its map still shows it.
fn m_glow(hits: ptr<function, VtMarchHits>, t1: f32, wisp: f32) -> Light {
  var j = l_zero();
  for (var i = 0u; i < (*hits).glows; i++) {
    let g = (*hits).glow[i];
    let at = vt_gauss_cdf(t1 - g.t, 1.0 / g.rate);
    if (at > g.at) { j += m_glow_colour(g.tag) * (g.val * (at - g.at) * select(1.0, wisp, g.tag >= VT_GLOW_HII && g.tag != VT_GLOW_YOUNG)); }
    (*hits).glow[i].at = at;
  }
  return j;
}

// A named cloud: a screen at its closest approach.
fn m_screen(tc: f32, dtau: f32) {
  if (dtau <= 0.0) { return; }
  m_trans = l_mul(m_trans, l_attn(l_ext(), dtau, 60.0));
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
  m_trans = l_attn(l_zero(), 0.0, 60.0);
  m_lvl = -1;
  m_emis = l_zero();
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
    let k_ext = l_ext();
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
    var left = 0.0;
    if (walk) {
      let fp_rate = d_len * pix;
      var ray = VtRay(eye, near, dir, 1e20, shift * fp_rate, fp_rate, jit.x, 0.0);
      var cur = vt_begin(ray);
      let k_hi = l_hi(k_ext);
      // Light comes from the froxel (dv_froxel): no light bricks per sample.
      let mask = VT_DUST | VT_GAMER | select(0u, VT_NEB, stars_on);
      gas_hii = l_peak(0u);
      gas_dig = l_peak(3u);
      var mhits: VtMarchHits;
      var walked = 0u;
      var idle = 0u;
      loop {
        if (steps >= DV_MAX_STEPS || walked >= DV_MAX_SPANS || k_term * m_tau > term_tau) { break; }
        walked += 1u;
        let span = vt_next(&cur, false);
        if (span.n == 0u) {
          idle += 1u;
          if (span.t1 >= ray.t1 || idle >= DV_MAX_IDLE) { break; }
          continue;
        }
        let len = span.t1 - span.t0;
        vt_prims_march(span, ray, &mhits);
        gk_begin(span, ray);
        let np = mhits.n;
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
          var glow = l_zero();
          if (stars_on) { glow = m_glow(&mhits, span.t1, 1.0); }
          if (c > 0.0 && (dust_on > 0.0 || obs.counts_pad.z == 2u)) {
            let tm = span.t0 + jit.x * len;
            m_interval(span.t0, span.t1, c * dust_on, dv_froxel(tm) * c + glow, tm, false);
          } else if (l_any(glow)) {
            m_interval(span.t0, span.t1, 0.0, glow, 0.5 * (span.t0 + span.t1), true);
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
          let plan = dv_plan(step_t, left);
          let dt = min(plan, t_end - t);
          left = plan - dt;
          while (hi < np && mhits.hit[hi].t < t + dt) {
            m_screen(mhits.hit[hi].t, mhits.hit[hi].val * dust_on);
            hi += 1u;
          }
          let tm = t + jit.x * dt;
          let step_w = dt * d_len;
          let fpg = max(fp, u_acc.cfg.x * step_w);
          let pt = eye + dir * tm;
          let ms = vt_sample_march(s_n, s_sys, s_node, pt, fpg, mask, pc);
          vert = DV_STEP_V * max(vt_hint.z * vt_hint.y, 0.5 * vt_hint.x);
          let kd = ms.kd;
          var add = l_zero();
          let fr = dv_froxel(tm);
          if (stars_on) { add = (star_emis(pt, fpg) + ms.neb.x * gas_hii + ms.neb.y * dv_ion * gas_dig) * step_w + m_glow(&mhits, t + dt, vt_wisp); }
          if (kd > 0.0 && (dust_on > 0.0 || obs.counts_pad.z == 2u)) { add += fr * (kd * step_w); }
          if (kd > 0.0 || stars_on) {
            m_interval(t, t + dt, kd * step_w * dust_on, add, tm, true);
            if (k_term * m_tau > term_tau) { break; }
          }
          t += dt;
        }
        while (hi < np) {
          m_screen(mhits.hit[hi].t, mhits.hit[hi].val * dust_on);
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
  l_store(vec2<i32>(gid.xy), ot, m_emis);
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
  let k_term = dv_termination_rate(l_ext(), column);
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
  m_trans = l_attn(l_zero(), 0.0, 60.0);
  m_lvl = -1;
  m_emis = l_zero();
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
fn ks_node_hits_prim(node_idx: u32, ol: vec3f, dl: vec3f, t0: f32, t1: f32, fp0: f32, fp_rate: f32, lw: f32) -> bool {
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
    if (kind == VT_PRIM_HII) {
      let row = u32(q.params.x);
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
    if (kind != VT_PRIM_CLOUD && kind != VT_PRIM_CLUSTER) { continue; }
    let m = q.rows;
    let oc = ol - q.centre;
    let u0 = vec3f(dot(oc, m[0]), dot(oc, m[1]), dot(oc, m[2]));
    let v = vec3f(dot(dl, m[0]), dot(dl, m[1]), dot(dl, m[2]));
    let vv = max(dot(v, v), 1e-30);
    let ts = -dot(u0, v) / vv;
    let wq = u0 + ts * v;
    // A cloud is a screen at closest approach; a cluster shines along its chord.
    let qq = dot(wq, wq);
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

fn ks_screen(tile_wg: u32, li: u32, tc: f32, dtau: f32) {
  if (dtau <= 0.0) { return; }
  m_trans = l_mul(m_trans, l_attn(l_ext(), dtau, 60.0));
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
  var ot = vec4f(tau, l_show(m_emis));
  if (select(0u, obs.counts_pad.w, obs.counts_pad.z == 1u) == 3u) {
    let lum = dv_lum(l_show(m_emis));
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
  l_store(vec2<i32>(gid), ot, m_emis);
  let m = dv_mom.yz / max(dv_mom.x, 1e-30);
  let sd = sqrt(max(m.y - m.x * m.x, 0.0));
  textureStore(out_d, vec2<i32>(gid), select(vec4f(0.0), vec4f(dv_ref + m.x, sd, dv_mom.x * emis_scale, 0.0), dv_mom.x > 0.0));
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

fn ks_star_ps_scale(q: vec3f, u: vec3f, re: f32, flat: f32, n_idx: f32, bn: f32, slope: f32) -> f32 {
  let inv_f = 1.0 / max(flat, 0.1);
  let inv_r = 1.0 / max(re, 1e-4);
  let a = vec3f(q.xy, q.z * inv_f) * inv_r;
  let v = vec3f(u.xy, u.z * inv_f) * inv_r;
  let vv = dot(v, v);
  if (vv <= 1e-24) { return 1e20; }
  let R = max(length(a), 0.1);
  let V = sqrt(vv);
  let alpha = slope + (bn / max(n_idx, 0.5)) * pow(R, 1.0 / max(n_idx, 0.5));
  return R / (V * sqrt(alpha * alpha + 2.0 * alpha));
}

// Stateless outer stellar gap: skips intergalactic voids between per-galaxy clip boxes
// and integrates smooth outer Prugniel-Simien halos/bulges with curvature-bounded 2-point GL.
// Zero persistent var<private> arrays live across any dust march loop.
fn ks_star_gap_outer(eye: vec3f, dir: vec3f, d_len: f32, begin: f32, end: f32, tau: f32, jitter: f32) -> Light {
  if (end <= begin) { return l_zero(); }
  let n = u32(clips[0].cfg.x);
  let n_gal = min(u32(clips[0].cfg.z), 4u);
  var gt0 = vec4f(1.0);
  var gt1 = vec4f(0.0);
  for (var g = 0u; g < n_gal; g++) {
    let a = local_position(g, eye);
    let u = vec3f(dot(dir, clips[g].lv[0].xyz), dot(dir, clips[g].lv[1].xyz), dot(dir, clips[g].lv[2].xyz));
    let di = 1.0 / select(u, vec3f(1e-12), abs(u) < vec3f(1e-12));
    let lo = (-clips[g].cfg.w - a) * di;
    let hi = (clips[g].cfg.w - a) * di;
    let en = min(lo, hi);
    let ex = max(lo, hi);
    let ta = max(begin, max(en.x, max(en.y, en.z)));
    let tb = min(end, min(ex.x, min(ex.y, ex.z)));
    if (tb > ta) { gt0[g] = ta; gt1[g] = tb; }
  }
  let fp_rate = 2.0 * d_len / obs.reserved0.y;
  let atten = l_attn(l_ext(), tau, 60.0);
  let grow = 2.0 * occ_grow(tau);
  let inv_dlen = 1.0 / d_len;
  var j = l_zero();
  var t = begin;
  for (var i = 0u; i < DV_MAX_STEPS && t < end; i++) {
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
        let qt = local_position(g, eye + dir * t);
        let qe = local_position(g, eye + dir * seg_end);
        let ug = vec3f(dot(dir, clips[g].lv[0].xyz), dot(dir, clips[g].lv[1].xyz), dot(dir, clips[g].lv[2].xyz));
        let h = max(0.01, clips[g].disc.w);
        let r_max = max(length(qt.xy), length(qe.xy));
        let rw = max(r_max - 1.0, 0.0);
        let wmax = abs(clips[g].shape.z) * 0.1 * rw * rw;
        let z_guard = wmax + 14.0 * h + 0.15;
        let halo = clips[g].halo;
        let r_halo = length(vec3f(qt.xy, qt.z / max(halo.y, 0.2))) / max(halo.x, 0.1);
        if (abs(qt.z) <= z_guard || r_halo < 0.6) { smooth_outer = false; break; }
        if (qt.z > z_guard && ug.z < -1e-9) {
          t_lim = min(t_lim, t + (z_guard - qt.z) / ug.z);
        } else if (qt.z < -z_guard && ug.z > 1e-9) {
          t_lim = min(t_lim, t + (-z_guard - qt.z) / ug.z);
        }
        let fit_h = clips[g].halo_fit;
        var lh = ks_star_ps_scale(qt, ug, halo.x, halo.y, halo.z, fit_h.x, fit_h.y);
        let s_try = min(3.0 * lh, t_lim - t);
        let ah = vec3f(qt.xy, qt.z / max(halo.y, 0.2));
        let vh = vec3f(ug.xy, ug.z / max(halo.y, 0.2));
        let vhv = dot(vh, vh);
        if (vhv > 1e-24 && dot(ah, vh) < 0.0) {
          let sc = clamp(-dot(ah, vh) / vhv, 0.0, s_try);
          lh = min(lh, ks_star_ps_scale(qt + ug * sc, ug, halo.x, halo.y, halo.z, fit_h.x, fit_h.y));
        }
        l_char = min(l_char, lh);
        let bulge = clips[g].bulge;
        if (bulge.w < 0.999) {
          let re = max(0.025, bulge.x);
          let flat = max(0.2, bulge.y);
          let fit_b = clips[g].spheroid.xyz;
          var lb = ks_star_ps_scale(qt, ug, re, flat, bulge.z, fit_b.x, fit_b.y);
          let ab = vec3f(qt.xy, qt.z / flat);
          let vb = vec3f(ug.xy, ug.z / flat);
          let vbv = dot(vb, vb);
          if (vbv > 1e-24 && dot(ab, vb) < 0.0) {
            let sc = clamp(-dot(ab, vb) / vbv, 0.0, min(3.0 * lb, t_lim - t));
            lb = min(lb, ks_star_ps_scale(qt + ug * sc, ug, re, flat, bulge.z, fit_b.x, fit_b.y));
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
  let bc = vt_block_column_dense(span, ray, ta, tb, pure_halo, g.stars_on);
  let c = bc.x;
  var add = l_zero();
  var tm = ta + g.jit_x * (tb - ta);
  if (pure_halo && span.n == 1u) {
    let sys = span.sys[0];
    let hc = vt_halo_chord(sys, vt_to_local(sys, ray.o), vt_dir_to_local(sys, ray.d));
    let ha = max(ta, hc.x);
    let hb = min(tb, hc.y);
    if (hb > ha) { tm = ha + g.jit_x * (hb - ha); }
  }
  let fr = dv_froxel(tm);
  if (g.stars_on) { add = bc.y * gas_hii + bc.z * dv_ion * gas_dig; }
  if (c > 0.0 && (dust_on > 0.0 || obs.counts_pad.z == 2u)) { add += fr * c; }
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
          let k_ext = l_ext();
          let k_hi = l_hi(k_ext);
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
                  if (ks_node_hits_prim(c_node, ol, dl, t, t1, g.fp0, g.fp_rate, lw)) { any_prims = true; break; }
                  if (!any_dense) {
                    let owner = nd.dust & VT_SLOT_MASK;
                    let kmax = unpack2x16float(nd.kappa).y * lw;
                    var light_ok = owner != VT_NO_SLOT && kmax * (t1 - t) * g.d_len * k_hi * DV_PHI_MAX * max(dust_on, 1.0) < DV_TRANSPARENT;
                    if (!light_ok && (nd.dust & VT_BOUNDED) != 0u) {
                      let ray1 = VtRay(g.eye, g.near, g.dir, 1e20, g.fp0, g.fp_rate, g.jit_x, 0.0);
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
  let n = vt_locate(sys, *at, ol + dl * tq, lev);
  *at = n;
  if (n == VT_NONE) { return max(min(t_out, tq + vt_edge(vt_systems[sys].root_lo.w) / max(length(dl), 1e-30)), tq); }
  return max(min(vt_exit(vt_nodes[n], ol, dl), t_out), tq);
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
  let k_ext = l_ext();
  let ns = vt_frame.epoch.z;
  var sw = array<f32, 5>(g.near, g.near, g.near, g.near, g.near);
  // Column views and scenes with more systems than the sums below hold keep all noise.
  if (obs.counts_pad.z == 2u || ns > 4u) { sw = array<f32, 5>(1e30, 1e30, 1e30, 1e30, 1e30); }
  let eps = KS_FAR_EPS / f32(max(ns, 1u));
  let dust = max(obs.flux_cfg.w, 0.0) * g.d_len;
  var light = l_zero();
  var sum_s = array<f32, 4>(0.0, 0.0, 0.0, 0.0);
  var sum_d = array<Light, 4>(l_zero(), l_zero(), l_zero(), l_zero());
  for (var pass_i = 0u; pass_i < 2u; pass_i++) {
    for (var s = 0u; s < min(ns, 4u); s++) {
      let tt = vt_slab(s, g.eye, g.dir);
      let t_in = max(tt.x, g.near);
      let t_out = tt.y;
      if (t_out <= t_in) { continue; }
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
            if (kind == VT_PRIM_HII && vt_tables[u32(q.params.x) + 1u].z > 0.0) {
              // A mapped region keeps the noise that shaped it.
              let oc3 = ol - q.centre;
              let a3 = max(dot(dl, dl), 1e-30);
              let b3 = dot(oc3, dl);
              let disc3 = b3 * b3 - a3 * (dot(oc3, oc3) - q.params.z * q.params.z);
              if (disc3 > 0.0 && b3 < 0.0) {
                let fp3 = (g.fp0 - g.fp_rate * b3 / a3) * vt_local_per_world(s);
                if (vt_tables[u32(q.params.x)].x > 3.0 * fp3 * q.params.y) {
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
          let col = vt_sheet_column_dense1(s, node, g.eye, g.dir, g.fp0, g.fp_rate, a, a + dt) * dust;
          let trans = l_attn(k_ext, tau + 0.5 * col, 30.0);
          let j_dust = dv_froxel(a + 0.5 * dt) * (col / max(obs.flux_cfg.w, 1e-6));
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
  let k_ext = l_ext();
  let k_hi = l_hi(k_ext);
  let dust_on = obs.flux_cfg.w;
  let d_scale = k_hi * max(dust_on, 1.0);
  gas_hii = l_peak(0u);
  gas_dig = l_peak(3u);
  var steps = 0u;
  let walk = vt_frame.epoch.z > 0u && (g.stars_on || dust_on > 0.0 || obs.counts_pad.z == 2u);
  if (walk) {
    let ray = VtRay(g.eye, g.near, g.dir, 1e20, g.fp0, g.fp_rate, g.jit_x, 0.0);
    var cur = vt_begin(ray);
    if (cur.n_inst == 0u && m_cursor >= m_far) { return; }
    var walked = 0u;
    var idle = 0u;
    loop {
      if (steps >= DV_MAX_STEPS || walked >= DV_MAX_SPANS || g.k_term * m_tau > g.term_tau) { break; }
      walked += 1u;
      let span = vt_next(&cur, false);
      if (span.n == 0u) {
        idle += 1u;
        if (span.t1 >= ray.t1 || idle >= DV_MAX_IDLE) { break; }
        continue;
      }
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
          let ph0 = b0.tau_disc * d_scale < 1e-5 && (!g.stars_on || b0.neb_max < 1e-6);
          ks_emit_blocks(wg_id.x, li, g, span, ray, span.t0, span.t1, n0, ph0, dust_on);
          continue;
        }
      }
      steps += 1u;
      let c = vt_sheet_column_dense1(span.sys[0], span.node[0], g.eye, g.dir, g.fp0, g.fp_rate, span.t0, span.t1);
      if (c > 0.0 && (dust_on > 0.0 || obs.counts_pad.z == 2u)) {
        if (m_cursor < min(span.t1, m_far)) {
          m_emis += ks_star_gap_outer(g.eye, g.dir, g.d_len, m_cursor, min(span.t1, m_far), m_tau, g.jit_x);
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
    m_emis += ks_star_gap_outer(g.eye, g.dir, g.d_len, m_cursor, m_far, m_tau, g.jit_x);
  }
  ks_write_output(gid, wg_id.x, li, steps, g);
}

// Starlight varies slowly against the dust, so one jittered point serves
// this many steps. Averaged over the jitter that is exact; interpolating
// between fixed points is not, across a thin disc.
const KS_STAR_STEPS: u32 = 2u;

// ------------------------------------------------------------ fine dust walk
// Light varies slowly along a ray, dust fast. A step evaluates light at its two
// ends (the next step reuses one) and interpolates it; in between it reads only
// dust: the gas maps and the noise, as often as the picture needs (ks_walk_n).
// false: the plain march, one sample of everything a step (comparisons).
const KS_WALK: bool = true;
struct KsLight {
  star: Light, // starlight a unit volume
  fr: Light,   // scattered light and dust glow a unit of dust
  slow: VtSlow,
  ion: f32,    // the thin gas's ionising light (dv_ion)
  dust: f32,   // dust a unit length before the noise, for the sample count
}
// Longest step (ray t) that follows a gathered cloud.
fn gk_span_step(sys: u32, p: vec3f, dir: vec3f) -> f32 {
  if (gk_n == 0u) { return 1e30; }
  return gk_step(vt_to_local(sys, p)) / max(length(vt_dir_to_local(sys, dir)), 1e-30);
}
fn ks_knot(sys: u32, node: u32, g: KsGeom, t: f32, fp: f32) -> KsLight {
  let p = g.eye + g.dir * t;
  var e = l_zero();
  if (g.stars_on) { e = star_emis(p, fp); }
  let pl = vt_to_local(sys, p);
  let fpl = max(fp, vt_frame.pix.y) * vt_local_per_world(sys);
  let slow = vt_slow(sys, node, pl, fpl);
  let k = vt_gas_at(sys, node, pl, fpl, slow).k;
  let fr = dv_froxel(t);
  return KsLight(e, fr, slow, dv_ion, (k.x * gk_move(pl, fpl).dense + k.y) * obs.flux_cfg.w * g.d_len);
}
// The walk's step from the plain march's. It starts short at the camera and grows
// with distance: the light there is kept in slices of log distance, and through
// thick dust the first few steps are all that is seen. scale: walk.w, or 1 where a
// compact source shines on the ray, whose place in the dust a long step blurs.
fn ks_walk_step(plain: f32, scale: f32, t: f32) -> f32 { return min(plain * scale, max(0.25 * plain, 0.5 * t)); }
// Dust samples in a step of smooth optical depth dtau. What a step's noise can
// change in the picture is about k dtau e^(-k tau), k the opacity of whichever
// shown band has most; samples go in proportion, one each walk.y of it. So they
// thin out behind dark dust, but only as the clearest band darkens, and where
// there is little dust. Samples closer than the pixel is wide (span: the step in
// pixel footprints) see the same dust. A power of two, so that a slow camera
// keeps a ray's samples in place and only now and then doubles or halves them.
fn ks_walk_n(dtau: f32, span: f32) -> f32 {
  let w = u_acc.walk;
  let k = l_ext();
  let n = l_hi(l_mul(k, l_attn(k, m_tau, 60.0))) * dtau / w.y;
  return exp2(round(log2(clamp(min(n, w.z * span), 1.0, min(w.x, 64.0)))));
}
// Mean dust of a step inside a region (n reads of the pattern, the mean gas of its middle); sets hii_dust to the pattern's mean.
fn ks_region_dust(sys: u32, node: u32, g: KsGeom, t: f32, dt: f32, fp: f32, n: f32) -> f32 {
  let lw = vt_local_per_world(sys);
  let d = vt_dir_to_local(sys, g.dir);
  let h = dt / n;
  let fpl = max(max(fp, u_acc.cfg.x * h * g.d_len), vt_frame.pix.y) * lw;
  let mid = vt_to_local(sys, g.eye) + d * (t + 0.5 * dt);
  vt_sys_row = vt_systems[sys].tables.x;
  let gas = vt_gas_at(sys, node, mid, fpl, vt_slow(sys, node, mid, fpl));
  var phi = vec2f(0.0);
  for (var i = 0.0; i < n; i += 1.0) {
    let s = (i + g.jit_x) * h - 0.5 * dt;
    phi += vt_noise_at(sys, mid + d * s, gas.up + d.z * s, fpl, gas.k);
  }
  phi /= n;
  hii_dust = phi.x;
  return gas.k.x * phi.x + gas.k.y * phi.y + gas.k.z;
}
// One step [t, t + dt] between light a and b, `glow` the compact sources' light
// in it. False: the ray is dark.
fn ks_walk(tile_wg: u32, li: u32, sys: u32, node: u32, g: KsGeom, a: KsLight, b: KsLight, glow: Light, t: f32, dt: f32, fp: f32, fade: vec2f) -> bool {
  let lw = vt_local_per_world(sys);
  let o = vt_to_local(sys, g.eye);
  let d = vt_dir_to_local(sys, g.dir);
  let dust = obs.flux_cfg.w;
  let n = ks_walk_n(max(a.dust, b.dust) * dt, dt * g.d_len / max(fp, 1e-30));
  let h = dt / n;
  let fpl = max(max(fp, u_acc.cfg.x * h * g.d_len), vt_frame.pix.y) * lw;
  vt_sys_row = vt_systems[sys].tables.x;
  for (var i = 0.0; i < n; i += 1.0) {
    let ta = t + i * h;
    let hi = min(h, t + dt - ta);
    if (hi <= 0.0) { break; }
    let hw = hi * g.d_len;
    let tm = ta + g.jit_x * hi;
    let u = (tm - t) / dt;
    let pl = o + d * tm;
    let gas = vt_gas_at(sys, node, pl, fpl, VtSlow(mix(a.slow.row, b.slow.row, u), mix(a.slow.halo, b.slow.halo, u)));
    vt_noise = ks_noise(fade, tm);
    let phi = vt_noise_at(sys, pl, gas.up, fpl, gas.k);
    let kd = gas.k.x * phi.x + gas.k.y * phi.y + gas.k.z;
    var add = l_mix(a.star, b.star, u) + l_mix(a.fr, b.fr, u) * kd;
    vt_wisp = vt_ion_clumps(phi.x, 1000.0 * fpl / max(gas.dig, 1e-9));
    if (g.stars_on) { add += (gas.neb.x * gas_hii + gas.neb.y * mix(a.ion, b.ion, u) * gas_dig) * vt_wisp; }
    ks_interval(tile_wg, li, ta, ta + hi, kd * hw * dust, add * hw + glow * (hi / dt), tm);
    if (g.k_term * m_tau > g.term_tau) { return false; }
  }
  return true;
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
    let b = min(tt.y, 1e20);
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
    let k_ext = l_ext();
    let k_hi = l_hi(k_ext);
    let dust_on = obs.flux_cfg.w;
    let mask = VT_DUST | VT_GAMER | select(0u, VT_NEB, g.stars_on);
    let inv_dlen = 1.0 / g.d_len;
    gas_hii = l_peak(0u);
    gas_dig = l_peak(3u);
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
            m_emis += ks_star_gap_outer(g.eye, g.dir, g.d_len, m_cursor, min(s_t1, m_far), m_tau, g.jit_x);
            m_cursor = min(s_t1, m_far);
          }
          let tm = s_t0 + g.jit_x * len;
          ks_interval(wg_id.x, li, s_t0, s_t1, c * dust_on, dv_froxel(tm) * c, tm);
        }
        continue;
      }
      if (m_cursor < min(s_t0, m_far)) {
        m_emis += ks_star_gap_outer(g.eye, g.dir, g.d_len, m_cursor, min(s_t0, m_far), m_tau, g.jit_x);
      }
      m_cursor = max(m_cursor, min(s_t1, m_far));
      let pc = vt_make_page_cache(page);
      var t = s_t0;
      vt_sys_row = vt_systems[sys].tables.x;
      var vert = m_sheet_step(sys, ol + dl * t, dl, max(g.fp0 + g.fp_rate * t, 0.0) * lw);
      var held = 0u;
      var j_star = l_zero();
      let fade = ks_fade(tile_id);
      var gas = 0.0;
      var knot: KsLight;
      if (KS_WALK) { knot = ks_knot(sys, c_node, g, t, max(g.fp0 + g.fp_rate * t, 0.0)); }
      while (t < s_t1) {
        if (steps >= DV_MAX_STEPS) { break; }
        steps += 1u;
        let fp = max(g.fp0 + g.fp_rate * t, 0.0);
        let along = 1.4 * max(fp, dv_level_w(g.eye + g.dir * t)) * ks_far_step(fade, t, gas);
        var step_t = max(min(along * inv_dlen, vert), fp * inv_dlen) * u_acc.cfg.y;
        if (KS_WALK) { step_t = ks_walk_step(step_t, u_acc.walk.w, t); }
        let plan = dv_plan(step_t, left);
        let dt = min(plan, s_t1 - t);
        left = plan - dt;
        if (KS_WALK) {
          let next = ks_knot(sys, c_node, g, t + dt, max(fp, 0.12 * dt * g.d_len));
          if (!ks_walk(wg_id.x, li, sys, c_node, g, knot, next, l_zero(), t, dt, fp, fade)) { break; }
          vert = m_sheet_step(sys, ol + dl * (t + dt), dl, 0.0);
          knot = next;
          t += dt;
          continue;
        }
        let tm = t + g.jit_x * dt;
        let step_w = dt * g.d_len;
        let fpg = max(fp, u_acc.cfg.x * step_w);
        let pt = g.eye + g.dir * tm;
        vt_noise = ks_noise(fade, tm);
        let ms = vt_sample_dense1(sys, c_node, pt, fpg, mask, pc);
        let fr = dv_froxel(tm);
        vert = DV_STEP_V * max(vt_hint.z * vt_hint.y, 0.5 * vt_hint.x);
        let kd = ms.kd;
        var add = l_zero();
        if (g.stars_on && held == 0u) {
          let dg = min(plan + step_t * f32(KS_STAR_STEPS - 1u), s_t1 - t);
          let tg = t + g.jit_x * dg;
          j_star = star_emis(g.eye + g.dir * tg, max(fp, u_acc.cfg.x * dg * g.d_len));
        }
        held = select(held + 1u, 0u, held + 1u == KS_STAR_STEPS);
        if (g.stars_on) {
          let j_gas = ms.neb.x * gas_hii + ms.neb.y * dv_ion * gas_dig;
          gas = ks_gas_share(j_gas, j_star);
          add = (j_star + j_gas) * step_w;
        }
        if (kd > 0.0 && (dust_on > 0.0 || obs.counts_pad.z == 2u)) { add += fr * (kd * step_w); }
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
  let k_ext = l_ext();
  let k_hi = l_hi(k_ext);
  let dust_on = obs.flux_cfg.w;
  let mask = VT_DUST | VT_GAMER | select(0u, VT_NEB, g.stars_on);
  let inv_dlen = 1.0 / g.d_len;
  gas_hii = l_peak(0u);
  gas_dig = l_peak(3u);
  world_direction = g.dir;
  let ray = VtRay(g.eye, g.near, g.dir, 1e20, g.fp0, g.fp_rate, g.jit_x, 0.0);
  var cur = vt_begin(ray);
  if (cur.n_inst == 0u && m_cursor >= m_far) { return; }
  var steps = 0u;
  var left = 0.0;
  var walked = 0u;
  var idle = 0u;
  loop {
    if (steps >= DV_MAX_STEPS || walked >= DV_MAX_SPANS || g.k_term * m_tau > g.term_tau) { break; }
    walked += 1u;
    let span = vt_next(&cur, false);
    if (span.n == 0u) {
      idle += 1u;
      if (span.t1 >= ray.t1 || idle >= DV_MAX_IDLE) { break; }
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
          m_emis += ks_star_gap_outer(g.eye, g.dir, g.d_len, m_cursor, min(span.t1, m_far), m_tau, g.jit_x);
          m_cursor = min(span.t1, m_far);
        }
        let tm = span.t0 + g.jit_x * len;
        ks_interval(wg_id.x, li, span.t0, span.t1, c * dust_on, dv_froxel(tm) * c, tm);
      }
      continue;
    }
    if (m_cursor < min(span.t0, m_far)) {
      m_emis += ks_star_gap_outer(g.eye, g.dir, g.d_len, m_cursor, min(span.t0, m_far), m_tau, g.jit_x);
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
    var held = 0u;
    var j_star = l_zero();
    let fade = ks_fade(tile_id);
    var gas = 0.0;
    while (t < t_end) {
      if (steps >= DV_MAX_STEPS) { break; }
      steps += 1u;
      let fp = max(g.fp0 + g.fp_rate * t, 0.0);
      let along = 1.4 * max(fp, dv_level_w(g.eye + g.dir * t)) * ks_far_step(fade, t, gas);
      let step_t = max(min(along * inv_dlen, vert), fp * inv_dlen) * u_acc.cfg.y;
      let plan = dv_plan(step_t, left);
      let dt = min(plan, t_end - t);
      left = plan - dt;
      let tm = t + g.jit_x * dt;
      let step_w = dt * g.d_len;
      let fpg = max(fp, u_acc.cfg.x * step_w);
      let pt = g.eye + g.dir * tm;
      vt_noise = ks_noise(fade, tm);
      let ms = vt_sample_dense(s_n, s_sys, s_node, pt, fpg, mask, pc);
      let fr = dv_froxel(tm);
      vert = DV_STEP_V * max(vt_hint.z * vt_hint.y, 0.5 * vt_hint.x);
      let kd = ms.kd;
      var add = l_zero();
      if (g.stars_on && held == 0u) {
        let dg = min(plan + step_t * f32(KS_STAR_STEPS - 1u), t_end - t);
        let tg = t + g.jit_x * dg;
        j_star = star_emis(g.eye + g.dir * tg, max(fp, u_acc.cfg.x * dg * g.d_len));
      }
      held = select(held + 1u, 0u, held + 1u == KS_STAR_STEPS);
      if (g.stars_on) {
        let j_gas = ms.neb.x * gas_hii + ms.neb.y * dv_ion * gas_dig;
        gas = ks_gas_share(j_gas, j_star);
        add = (j_star + j_gas) * step_w;
      }
      if (kd > 0.0 && (dust_on > 0.0 || obs.counts_pad.z == 2u)) { add += fr * (kd * step_w); }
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
  let tile_id = ks_tile_id(3u, wg_id.x);
  let g = ks_ray_geom(gid);
  let k_ext = l_ext();
  let k_hi = l_hi(k_ext);
  let dust_on = obs.flux_cfg.w;
  let mask = VT_DUST | VT_GAMER | select(0u, VT_NEB, g.stars_on);
  let inv_dlen = 1.0 / g.d_len;
  gas_hii = l_peak(0u);
  gas_dig = l_peak(3u);
  world_direction = g.dir;
  let ray = VtRay(g.eye, g.near, g.dir, 1e20, g.fp0, g.fp_rate, g.jit_x, 0.0);
  var cur = vt_begin(ray);
  if (cur.n_inst == 0u && m_cursor >= m_far) { return; }
  var steps = 0u;
  var left = 0.0;
  var mhits: VtMarchHits;
  var walked = 0u;
  var idle = 0u;
  loop {
    if (steps >= DV_MAX_STEPS || walked >= DV_MAX_SPANS || g.k_term * m_tau > g.term_tau) { break; }
    walked += 1u;
    let span = vt_next(&cur, false);
    if (span.n == 0u) {
      idle += 1u;
      if (span.t1 >= ray.t1 || idle >= DV_MAX_IDLE) { break; }
      continue;
    }
    let len = span.t1 - span.t0;
    vt_prims_march(span, ray, &mhits);
    let np = mhits.n;
    gk_begin(span, ray);
    let nh = select(0u, hii_begin(span, ray), g.stars_on || dust_on > 0.0);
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
      if (c > 0.0 && (dust_on > 0.0 || obs.counts_pad.z == 2u)) {
        if (m_cursor < min(span.t1, m_far)) {
          m_emis += star_gap(g.eye, g.dir, g.d_len, m_cursor, min(span.t1, m_far), m_tau, g.jit_x);
          m_cursor = min(span.t1, m_far);
        }
        let tm = span.t0 + g.jit_x * len;
        ks_interval(wg_id.x, li, span.t0, span.t1, c * dust_on, dv_froxel(tm) * c + glow, tm);
      } else if (l_any(glow)) {
        ks_interval(wg_id.x, li, span.t0, span.t1, 0.0, glow, 0.5 * (span.t0 + span.t1));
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
    vert = min(vert, gk_span_step(s_sys.x, g.eye + g.dir * t, g.dir));
    var hi = 0u;
    var held = 0u;
    var j_star = l_zero();
    let fade = ks_fade(tile_id);
    var gas = 0.0;
    var near_t = select(1e30, hii_limit(ray, t), nh > 0u);
    var knot: KsLight;
    // Regions take the plain step; the dust before, between and behind them takes the fine walk, as it does off them.
    let walks = KS_WALK && s_n == 1u;
    var gap = select(1e30, hii_ahead(t), nh > 0u);
    var kept = false;
    var seen = 0.0;
    while (t < t_end) {
      if (steps >= DV_MAX_STEPS) { break; }
      steps += 1u;
      let fp = span_fp(ray, t);
      let along = 1.4 * max(fp, dv_level_w(g.eye + g.dir * t)) * ks_far_step(fade, t, gas);
      var step_t = max(min(along * inv_dlen, min(vert, near_t)), fp * inv_dlen) * u_acc.cfg.y;
      let walk = walks && gap > 0.0;
      if (walk && !kept) { knot = ks_knot(s_sys.x, s_node.x, g, t, fp); kept = true; }
      if (walk) { step_t = ks_walk_step(step_t, select(u_acc.walk.w, min(u_acc.walk.w, 1.0), mhits.glows > 0u), t); }
      let plan = dv_plan(step_t, left);
      let dt = min(min(plan, t_end - t), select(1e30, gap, gap > 0.0));
      left = plan - dt;
      while (hi < np && mhits.hit[hi].t < t + dt) {
        ks_screen(wg_id.x, li, mhits.hit[hi].t, mhits.hit[hi].val * dust_on);
        hi += 1u;
      }
      if (walk) {
        let next = ks_knot(s_sys.x, s_node.x, g, t + dt, max(fp, 0.12 * dt * g.d_len));
        var glow = l_zero();
        if (g.stars_on) { glow = m_glow(&mhits, t + dt, vt_wisp); }
        if (!ks_walk(wg_id.x, li, s_sys.x, s_node.x, g, knot, next, glow, t, dt, fp, fade)) { break; }
        vert = min(m_sheet_step(s_sys.x, vt_to_local(s_sys.x, g.eye + g.dir * (t + dt)), vt_dir_to_local(s_sys.x, g.dir), 0.0), gk_span_step(s_sys.x, g.eye + g.dir * (t + dt), g.dir));
        knot = next;
        t += dt;
        if (nh > 0u) { gap = hii_ahead(t); near_t = hii_limit(ray, t); if (gap <= 1e-6 * t) { gap = 0.0; kept = false; } }
        continue;
      }
      let tm = t + g.jit_x * dt;
      let step_w = dt * g.d_len;
      let fpg = max(fp, u_acc.cfg.x * step_w);
      let pt = g.eye + g.dir * tm;
      vt_noise = ks_noise(fade, tm);
      let ms = vt_sample_march(s_n, s_sys, s_node, pt, fpg, mask, pc);
      let fr = dv_froxel(tm);
      vert = DV_STEP_V * max(vt_hint.z * vt_hint.y, 0.5 * vt_hint.x);
      var kd = ms.kd;
      var add = l_zero();
      var near = HiiLight(l_zero(), 0.0, 1.0, l_zero());
      if (nh > 0u) {
        hii_dust = vt_phi;
        // Inside a region the pattern is read as often as the walk reads it; the fronts and the mean gas once a step. The
        // light takes the same mean: one read a step would leave dots in lit clumps.
        let subs = select(1.0, ks_walk_n(seen * dt, step_w / max(fp, 1e-30)), walks);
        if (subs > 1.0) { kd = ks_region_dust(s_sys.x, s_node.x, g, t, dt, fp, subs); vt_phi = hii_dust; }
        near = hii_step(ray, t, t + dt, kd);
        gap = hii_ahead(t + dt);
        kept = false;
        seen = kd / clamp(hii_dust, 0.1, 10.0) * dust_on * g.d_len;
        near_t = hii_limit(ray, t + dt);
        kd = kd * near.keep + near.dust / max(step_w, 1e-30);
      }
      if (g.stars_on && held == 0u) {
        let dg = min(plan + step_t * f32(KS_STAR_STEPS - 1u), t_end - t);
        let tg = t + g.jit_x * dg;
        j_star = star_emis(g.eye + g.dir * tg, max(fp, u_acc.cfg.x * dg * g.d_len));
      }
      held = select(held + 1u, 0u, held + 1u == KS_STAR_STEPS);
      if (g.stars_on) {
        let j_gas = ms.neb.x * gas_hii + ms.neb.y * dv_ion * gas_dig;
        gas = ks_gas_share(j_gas, j_star);
        add = (j_star + j_gas) * step_w + m_glow(&mhits, t + dt, vt_wisp) + near.add + near.sca * min(dust_on, 1.0);
      }
      if (kd > 0.0 && (dust_on > 0.0 || obs.counts_pad.z == 2u)) { add += fr * (kd * step_w); }
      if (kd > 0.0 || g.stars_on) {
        ks_interval(wg_id.x, li, t, t + dt, kd * step_w * dust_on, add, tm);
        if (g.k_term * m_tau > g.term_tau) { break; }
      }
      t += dt;
    }
    while (hi < np) {
      ks_screen(wg_id.x, li, mhits.hit[hi].t, mhits.hit[hi].val * dust_on);
      hi += 1u;
    }
  }
  if (m_cursor < m_far && g.k_term * m_tau <= g.term_tau) {
    m_emis += star_gap(g.eye, g.dir, g.d_len, m_cursor, m_far, m_tau, g.jit_x);
  }
  ks_write_output(gid, wg_id.x, li, steps, g);
}
