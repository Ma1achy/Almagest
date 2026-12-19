// #import ./splat-types.wgsl
// #import ./dust-volume-common.wgsl
// #import ./dust-field.wgsl

// Half-resolution front-to-back march of the dust clipmap. Per texel it
// writes eight depths: where the dust starts, where the cumulative V-band
// optical depth reaches k/7 of its total (k = 1..6) and where it ends, plus
// the total tau_V and the dust emission attenuated by the dust in front.
// Quantiles of the ray's own column keep tau(t) continuous in the total,
// so neighbouring pixels never switch between different depth profiles.
// The raster reads these to give every splat the dust transmittance at its
// own depth. Depths are axial (view z) relative to the rebased origin
// (u = t - shift, obs.screen_cfg.z), so they keep f32 precision for a
// distant eye exactly as the raster's own axial offsets do.

@group(0) @binding(0) var<uniform> obs: ObsUniform;
@group(0) @binding(1) var<uniform> clip: DustClip;
@group(0) @binding(2) var<uniform> u_vol: VolumetricUniform;
@group(0) @binding(3) var t_l0: texture_3d<f32>;
@group(0) @binding(4) var t_l1: texture_3d<f32>;
@group(0) @binding(5) var t_l2: texture_3d<f32>;
@group(0) @binding(6) var t_l3: texture_3d<f32>;
@group(0) @binding(7) var t_l4: texture_3d<f32>;
@group(0) @binding(8) var t_l5: texture_3d<f32>;
@group(0) @binding(9) var s_lv: sampler;
@group(0) @binding(10) var<storage, read> star_peak: array<u32, 32>;
@group(0) @binding(12) var out_a: texture_storage_2d<rgba32float, write>;
@group(0) @binding(13) var out_b: texture_storage_2d<rgba32float, write>;
@group(0) @binding(14) var out_t: texture_storage_2d<rgba32float, write>;
@group(0) @binding(15) var<storage, read> occupancy: array<u32>;
@group(0) @binding(16) var<storage, read> peak: array<u32, 8>;
@group(0) @binding(17) var<uniform> u_dust_field: DustFieldParams;
@group(0) @binding(18) var t_dust_tile: texture_3d<f32>;
@group(0) @binding(19) var s_dust_tile: sampler;
// Scattered light per level: direction moment F (rgb) and luminance S (a).
@group(0) @binding(20) var t_m0: texture_3d<f32>;
@group(0) @binding(21) var t_m1: texture_3d<f32>;
@group(0) @binding(22) var t_m2: texture_3d<f32>;
@group(0) @binding(23) var t_m3: texture_3d<f32>;
@group(0) @binding(24) var t_m4: texture_3d<f32>;
@group(0) @binding(25) var t_m5: texture_3d<f32>;
// Temporal accumulation (DustVolume.encode). xyz = this frame's point of
// the R3 sequence (step, x, y in [0, 1)), rotated per texel by dv_jitter;
// w = weight of this frame in the running mean (1 for the first frame
// after a change, which the spatial pass then resolves).
@group(0) @binding(26) var<uniform> u_acc: vec4<f32>;
@group(0) @binding(27) var prev_a: texture_2d<f32>;
@group(0) @binding(28) var prev_b: texture_2d<f32>;
@group(0) @binding(29) var prev_t: texture_2d<f32>;
// 64 x 64 tiled blue-noise ranks, two u16 per word, row-major
// (tools/bake-blue-noise.py).
@group(0) @binding(30) var<uniform> u_blue: array<vec4<u32>, 512>;

// dust-field.wgsl host: the baked tile (repeat, trilinear, 7 mips) and the
// raster's differential-rotation backtrace (eddy_shear table in u_vol).
fn dust_tile(uvw: vec3f, lod: f32) -> vec4f {
  return textureSampleLevel(t_dust_tile, s_dust_tile, uvw, lod);
}

fn dust_shear(r: f32) -> vec2f {
  let u = clamp(15. * sqrt(r / max(u_vol.dust_ism.w, 1e-6)), 0., 15.);
  let i = min(u32(u), 14u);
  let j = i + 1u;
  let a = u_vol.dust_shear[i / 4u][i % 4u];
  let b = u_vol.dust_shear[j / 4u][j % 4u];
  return vec2f(u_vol.dust_winding * mix(a, b, u - f32(i)), .5 * u * abs(b - a));
}

// This frame's jitter for one texel: the frame's low-discrepancy point
// rotated per texel (Cranley-Patterson), so each texel's 16 accumulated
// frames stay stratified. The pixel offsets rotate by the texel's place in a
// 2 x 2 tile (4 points of the same R3 sequence), whose period-2 error the
// first frame's 3 x 3 tent (dust-volume-spatial.wgsl) weights equally (1 2 1
// per axis gives each parity 2). The step offset rotates by a tiled
// blue-noise mask instead: with one offset per tile parity, every ray in a
// row put its samples at the same place in the step, and the error of
// sampling the gas grid lined up into horizontal streaks. Blue noise spreads
// the offsets over any 3 x 3, which the tent averages, and leaves the rest
// as fine grain with no lattice.
fn dv_jitter(g: vec2<u32>) -> vec3<f32> {
  let i = f32((g.x & 1u) + 2u * (g.y & 1u));
  let r = fract(vec3<f32>(0.8191725, 0.6710436, 0.5497005) * i);
  let k = (g.y % 64u) * 64u + g.x % 64u;
  let rank = (u_blue[k / 8u][(k / 2u) % 4u] >> (16u * (k % 2u))) & 0xffffu;
  let blue = (f32(rank) + 0.5) / 4096.0;
  return fract(u_acc.xyz + vec3<f32>(blue, r.y, r.z));
}

// Per level: stored emission back to emissivity (resolve's DV_EMIT_STORE scale).
var<private> dv_inv_store: array<f32, 6>;

// Absolute crossing levels recorded during the march (0.002 * 1.5^j).
const DV_CROSS: u32 = 24u;
fn dv_cross_level(j: u32) -> f32 { return 0.002 * pow(1.5, f32(j)); }
const DV_MAX_STEPS: u32 = 1024u;

fn dv_level(l: u32, p: vec3<f32>) -> vec4<f32> {
  return dv_level_raw(l, p) * vec4<f32>(1.0, vec3<f32>(dv_inv_store[min(l, 5u)]));
}

fn dv_level_raw(l: u32, p: vec3<f32>) -> vec4<f32> {
  let u = dv_uvw(l, p);
  switch l {
    case 0u: { return textureSampleLevel(t_l0, s_lv, u, 0.0); }
    case 1u: { return textureSampleLevel(t_l1, s_lv, u, 0.0); }
    case 2u: { return textureSampleLevel(t_l2, s_lv, u, 0.0); }
    case 3u: { return textureSampleLevel(t_l3, s_lv, u, 0.0); }
    case 4u: { return textureSampleLevel(t_l4, s_lv, u, 0.0); }
    default: {
      let z = clamp(u.z * .5, .5/128., 63.5/128.);
      return textureSampleLevel(t_l5, s_lv, vec3f(u.xy,z), 0.);
    }
  }
}

var<private> star_inv_store: array<f32, 6>;

// Clamp to texel centres on both sides of the atlas seam.
fn dv_aux(l: u32, p: vec3f, stars: bool) -> vec4f {
  let uv = dv_coords(l, p, stars);
  let z = clamp(uv.z, 0.5 / f32(DV_NZ), 1.0 - 0.5 / f32(DV_NZ));
  let u = vec3f(uv.xy, 0.5 * z + select(0., 0.5, stars));
  var m: vec4<f32>;
  switch l {
    case 0u: { m = textureSampleLevel(t_m0, s_lv, u, 0.0); }
    case 1u: { m = textureSampleLevel(t_m1, s_lv, u, 0.0); }
    case 2u: { m = textureSampleLevel(t_m2, s_lv, u, 0.0); }
    case 3u: { m = textureSampleLevel(t_m3, s_lv, u, 0.0); }
    case 4u: { m = textureSampleLevel(t_m4, s_lv, u, 0.0); }
    default: { m = textureSampleLevel(t_m5, s_lv, u, 0.0); }
  }
  return m * select(dv_inv_store[l], star_inv_store[l], stars);
}

// Emissivity toward the viewer. The deposit stores J (emission plus
// scattered light with the phase function's mean of 1) and, for the
// scattered part, its luminance S and the moment F of its light
// directions (dust-volume-deposit.wgsl). The scattered fraction S/lum(J)
// takes phase_draine_hg along F with g |F|/S. Exact only for one light and
// single scattering; otherwise the lobes (second order at 0.55 g, several
// light directions) collapse into one that keeps the first angular moment,
// with the band-mean scattered fraction applied to every band.
fn dv_phase(j: vec3<f32>, m: vec4<f32>, ray: vec3<f32>) -> vec3<f32> {
  let lum = (j.x + j.y + j.z) / 3.0;
  if (m.w <= 0.0 || lum <= 0.0) { return j; }
  let a = clamp(m.w / lum, 0.0, 1.0);
  let fl = length(m.xyz);
  let c = select(0.0, dot(m.xyz, ray) / fl, fl > 0.0);
  let g = u_vol.hg_g_cnt.xyz * clamp(fl / m.w, 0.0, 1.0);
  let ph = vec3<f32>(phase_draine_hg(c, g.x), phase_draine_hg(c, g.y), phase_draine_hg(c, g.z));
  return j * ((1.0 - a) + a * ph);
}

// 1 well inside level l, fading to 0 over the outer few voxels.
fn dv_inside(l: u32, p: vec3<f32>, stars: bool) -> f32 {
  let u = abs(dv_coords(l, p, stars) * 2.0 - 1.0);
  let m = max(u.x, max(u.y, u.z));
  return 1.0 - smoothstep(0.86, 0.96, m);
}

// Continuous level: the finest level holding p whose voxel is no finer
// than the footprint. Returns (level, blend to the next coarser).
fn dv_lambda(p: vec3<f32>, footprint: f32, stars: bool) -> f32 {
  let n = u32(clip.cfg.x);
  var lc = f32(n);
  for (var l = 0u; l < n; l++) {
    let c = dv_inside(l, p, stars);
    if (c > 0.0) { lc = f32(l) + 1.0 - c; break; }
  }
  return max(lc, log2(max(footprint / clip.lv[0].w, 1e-6)));
}

fn dv_sample(lambda: f32) -> vec2<f32> {
  return vec2<f32>(floor(lambda), lambda - floor(lambda));
}

// Least-opaque-band extinction rate of this ray (dv_termination_rate).
var<private> occ_k: f32;
// The stellar step grows fourfold as that band's transmittance falls from
// 1/4 to 1/16: whatever lies behind contributes at most that fraction.
fn occ_grow(tau: f32) -> f32 { return clamp(0.25 * exp(occ_k * tau), 1., 4.); }

// Integrate the stellar field along the very same ray. A dust step
// supplies its optical depth increment, empty bricks and the parts above
// the gas supply zero. Subdivide long gaps to resolve stellar voxels.
// The stellar emissivity is isotropic and independent of GAMER contrast.
fn star_segment(eye: vec3f, dir: vec3f, d_len: f32, begin: f32, end: f32,
                tau: f32, dtau: f32, jitter: f32) -> vec3f {
  if (end <= begin) { return vec3f(0); }
  let n = u32(clip.cfg.x);
  let k = obs.k_ext_flags.xyz;
  let fp_rate = 2. * d_len / obs.reserved0.y;
  let xy_speed = length(dir.xy);
  var j = vec3f(0);
  var t = begin;
  for (var i = 0u; i < DV_MAX_STEPS && t < end; i++) {
    let fp = max(t + obs.screen_cfg.z, 0.) * fp_rate;
    let q = abs(eye + dir*t);
    let xy = max(q.x,q.y);
    // The z span grows as 2^level through level three, then as
    // 2^(2*level-3). Invert that growth before blending the grids.
    let base = 61.44*clip.lv[0].w;
    let height = log2(max(1e-6, 4.*q.z/base));
    let depth = min(height, .5*(height+3.));
    let level = clamp(ceil(max(log2(max(1e-6,xy/base)),depth)),0.,f32(n-1u));
    let radius = max(xy,2.*q.z/dv_aspect(u32(level),true));
    let edge = radius/(64.*clip.lv[u32(level)].w);
    let lam = max(level + smoothstep(.86,.96,edge),log2(max(1e-6,fp/clip.lv[0].w)));
    let l = min(u32(lam), n - 1u);
    let speed = max(xy_speed, abs(dir.z)/dv_aspect(l,true));
    // Clear gaps take two voxels per jittered sample. The accumulated
    // frames stratify it, so the converged mean still integrates the
    // trilinear field; a step never falls below one footprint.
    let step = max(select(1., 2., dtau == 0.) * occ_grow(tau) * clip.lv[l].w / speed, fp / d_len);
    let dt = min(step, end - t);
    let p = eye + dir * (t + jitter * dt);
    var light = dv_aux(l, p, true).yzw;
    let blend = clamp(lam - f32(l), 0., 1.);
    if (blend > 0.) {
      var coarse = vec3f(0);
      if (l + 1u < n) { coarse = dv_aux(l + 1u, p, true).yzw; }
      light = mix(light, coarse, blend);
    }
    if (dtau == 0.) {
      j += light * (dt * d_len);
      t += dt;
      continue;
    }
    let rate = dtau / (end - begin);
    let tr = exp(-k * (tau + rate * (t - begin)));
    j += light * tr * self_atten_phi(k * (rate * dt)) * (dt * d_len);
    t += dt;
  }
  return select(j, j * exp(-k*tau), dtau == 0.);
}

// Named clouds (clip.clouds): each is a Gaussian 1-30 pc across, under the
// finest voxel, so its column along the ray is integrated exactly,
// tau = (tau_V0 / s_min) |dir| sqrt(2 pi) e^(-q_min / 2) / (sqrt(2 pi) |M dir|)
// with M the rows axis_k / sigma_k, and it enters the march as a screen at
// its closest approach. The field modulates it by its own detail under the
// cloud's size (fine octaves over the field filtered to the cloud), so the
// cloud keeps its measured mean column and gains the field's texture.
struct DvCloudHits {
  t: array<f32, DV_CLOUDS>,
  tau: array<f32, DV_CLOUDS>,
  n: u32,
}

fn dv_cloud_hits(eye: vec3<f32>, dir: vec3<f32>, d_len: f32, t_lo: f32, t_hi: f32, fp_per_t: f32) -> DvCloudHits {
  var h: DvCloudHits;
  h.n = 0u;
  if (obs.flux_cfg.w == 0.0) { return h; }
  let nc = min(u32(clip.cfg.w), DV_CLOUDS);
  for (var i = 0u; i < nc; i++) {
    let c = clip.clouds[4u * i];
    let m = mat3x3<f32>(clip.clouds[4u * i + 1u].xyz, clip.clouds[4u * i + 2u].xyz, clip.clouds[4u * i + 3u].xyz);
    // u(t) = M (eye + t dir - c); WGSL matrices are column-major, so M v is v * m.
    let u0 = (eye - c.xyz) * m;
    let v = dir * m;
    let vv = max(dot(v, v), 1e-30);
    let ts = -dot(u0, v) / vv;
    let q = max(dot(u0, u0) - dot(u0, v) * dot(u0, v) / vv, 0.0);
    if (q > 30.0 || ts <= t_lo || ts >= t_hi) { continue; }
    let p = eye + ts * dir;
    // The cloud's size along its widest axis: 1 / smallest row norm.
    let s_big = 1.0 / sqrt(min(dot(m[0], m[0]), min(dot(m[1], m[1]), dot(m[2], m[2]))));
    let fp = max(ts, 0.0) * fp_per_t;
    // Half the field's log contrast: a cloud is one realisation, and its
    // measured column is a 2 deg median, not the mean of a lognormal tail.
    // Large angular envelopes already have structure measured on
    // two-degree scales from the Sun. Add finer fluctuations only.
    let fine = max(fp, 0.02 * s_big);
    let beam = tan(radians(2.0)) * distance(c.xyz, clip.cav[0].xyz);
    let coarse = max(fine, min(2.0 * s_big, beam));
    // Finer structure inside the measured envelope: the GAMER field
    // filtered at the fine footprint over its expectation at the coarse
    // one. Both are conditional means of one field, so the ratio averages
    // to 1 over the coarse cell and the measured column is kept.
    // Half the log contrast (see above): the square root of the unit-mean
    // ratio keeps the cloud's median column (what the 2 deg measurement
    // gives) and lowers its mean, as a median under a lognormal should.
    let pair = dust_pair(p, vec2f(fine, coarse));
    let detail = sqrt(clamp(pair.x / max(pair.y, 1e-3), 0.0, 16.0));
    let col = c.w * d_len * exp(-0.5 * q) / sqrt(vv) * detail;
    // Insertion by depth.
    var j = h.n;
    while (j > 0u && h.t[j - 1u] > ts) {
      h.t[j] = h.t[j - 1u];
      h.tau[j] = h.tau[j - 1u];
      j -= 1u;
    }
    h.t[j] = ts;
    h.tau[j] = col;
    h.n += 1u;
  }
  return h;
}

// The column is independent of the observing filters. Radiance can
// terminate only when even the least opaque band is dark.
fn dv_termination_rate(k_ext: vec3f, column: bool) -> f32 {
  return select(min(k_ext.x, min(k_ext.y, k_ext.z)), 0.0, column);
}
// Optical depth in that band where radiance ends: transmittance e^-7
// (0.09%), against e^-11 before. The displayed 8-bit image keeps 99.9% of
// pixels within 2 levels on every harness path. With the longer stellar
// steps, e^-6 moved the Milky Way Halpha lock (0,90) past its bound. The
// raster-stage readbacks that report tau_V (tauV, emissionNoDust, lineHa)
// keep the deeper e^-11.
fn dv_termination_tau() -> f32 {
  return select(7.0, 11.0, obs.counts_pad.z == 2u && (obs.counts_pad.w & 0xffu) == 1u);
}

// First row of this dispatch. A march longer than one submit's GPU budget
// runs as row bands (DustVolume.encode); a whole march is band 0 at row 0.
@group(1) @binding(0) var<uniform> band: vec4<u32>;

// A shallow group keeps rays at similar disc latitudes together.
// Match the march dispatch in DustVolume.encode.
@compute @workgroup_size(16, 2, 1)
fn main(@builtin(global_invocation_id) local_gid: vec3<u32>) {
  let gid = vec3<u32>(local_gid.x, local_gid.y + band.x, local_gid.z);
  let dims = textureDimensions(out_t);
  if (gid.x >= dims.x || gid.y >= dims.y) { return; }
  var knots = array<f32, 8>(0., 0., 0., 0., 0., 0., 0., 0.);
  var cross: array<f32, 24>;
  var start = 0.0;
  var finish = 0.0;
  var k = 0u;
  var threshold = dv_cross_level(0u);
  var tau = 0.0;
  var emis = vec3<f32>(0.0);
  // Optical depth above the last crossing level and its depth moment: the
  // final interval ends where linear growth would put that centroid, so the
  // knots stay continuous as the total passes a crossing level. (The last
  // step with any dust ended it before; a trace of distant dust moved the
  // upper knots by kiloparsecs, drawing tau contours across the starlight.)
  var tail_m = 0.0;
  var tail_c = 0.0;
  let n = u32(clip.cfg.x);
  if (clip.cfg.y > 0.5 && n > 0u) {
    let focal = obs.reserved0.y;
    let jit = dv_jitter(gid.xy);
    let xp = f32(gid.x) * 2.0 + 2.0 * jit.y;
    let yp = f32(gid.y) * 2.0 + 2.0 * jit.z;
    let d_v = vec3<f32>((xp - obs.cam_r0.w) / focal, (yp - obs.cam_r1.w) / focal, -1.0);
    let d_len = length(d_v);
    let dir = vec3<f32>(dot(obs.inv_cam_r0.xyz, d_v), dot(obs.inv_cam_r1.xyz, d_v), dot(obs.inv_cam_r2.xyz, d_v));
    let shift = obs.screen_cfg.z;
    let pan = vec3<f32>(obs.inv_cam_r0.w, obs.inv_cam_r1.w, obs.inv_cam_r2.w);
    let o_v = vec3<f32>(d_v.xy * shift, 0.0);
    let eye = pan + vec3<f32>(dot(obs.inv_cam_r0.xyz, o_v), dot(obs.inv_cam_r1.xyz, o_v), dot(obs.inv_cam_r2.xyz, o_v));
    // Slab test against the coarsest level (axial parameter t).
    let top = clip.lv[n - 1u];
    let lo = top.xyz;
    let hi = top.xyz + dv_size(n - 1u);
    let inv = 1.0 / select(dir, vec3<f32>(1e-12), abs(dir) < vec3<f32>(1e-12));
    let ta = (lo - eye) * inv;
    let tb = (hi - eye) * inv;
    var t0 = max(max(min(ta.x, tb.x), min(ta.y, tb.y)), min(ta.z, tb.z));
    let t1 = min(min(max(ta.x, tb.x), max(ta.y, tb.y)), max(ta.z, tb.z));
    t0 = max(t0, obs.reserved0.z - shift);
    let k_ext = obs.k_ext_flags.xyz;
    let ray = dir / d_len;
    let column = obs.counts_pad.z == 2u && (obs.counts_pad.w & 0x100u) != 0u;
    let k_term = dv_termination_rate(k_ext, column);
    let term_tau = dv_termination_tau();
    occ_k = k_term;
    let pix = 2.0 / focal; // half-resolution footprint per unit range
    let dz = abs(dir.z) / d_len;
    let sb = dv_grid(n - 1u, true);
    let sa = (sb.xyz - eye) * inv;
    let se = (sb.xyz + dv_cell(n - 1u, true) * vec3f(128,128,64) - eye) * inv;
    let enter = min(sa, se);
    let leave = max(sa, se);
    var cursor = max(obs.reserved0.z - shift, max(enter.x, max(enter.y, enter.z)));
    let far = min(leave.x, min(leave.y, leave.z));
    var star_max = 12. * bitcast<f32>(star_peak[7]);
    var e_max = 0.0;
    for (var j = n; j > 0u; j--) {
      let w = clip.lv[j - 1u].w;
      e_max = max(e_max, bitcast<f32>(peak[j - 1u]) / (w * w * w * dv_zr(j - 1u)));
      star_max = max(star_max, bitcast<f32>(star_peak[j - 1u]) / (w * w * w * dv_aspect(j - 1u, true)));
      star_inv_store[j - 1u] = max(star_max, 1e-30) / DV_EMIT_STORE;
      dv_inv_store[j - 1u] = max(e_max, 1e-30) / DV_EMIT_STORE;
    }
    if (column || star_max == 0. || (obs.counts_pad.z == 1u && obs.counts_pad.w == 6u)) { cursor = far; }
    let hits = dv_cloud_hits(eye, dir, d_len, t0, t1, d_len * pix);
    // Merge halo quadrature nodes, named clouds and adaptive disc steps
    // in depth order. Even above the gas slab and across empty bricks
    // every interval shares the stellar cursor and the same tau knots.
    let extent = halo_extent(u_vol.hii_if_tint.w, u_vol.ambient_cfg.w);
    let origin = eye - u_vol.ambient_cfg.xyz;
    let ro = origin / extent;
    let rd = dir / extent;
    let aa = dot(rd,rd);
    let ab = dot(ro,rd);
    let disc = ab*ab - aa*(dot(ro,ro)-1.);
    let root = sqrt(max(0.,disc));
    let begin = max((-ab-root)/aa, obs.reserved0.z-shift);
    let width = max(0., (-ab+root)/aa - begin) / 16.;
    let halo_on = obs.flux_cfg.w > 0. && (u_vol.cfg0.w > 0. || u_vol.ambient_cfg.w > 0.);
    var remaining = select(0u,16u,halo_on && width > 0.);
    // Cache the two front depths. A long run of disc steps before
    // the next event need not index the private cloud array again.
    let exhausted = 1e30;
    var ht = select(exhausted, begin + jit.x*width, remaining > 0u);
    var ct = select(exhausted, hits.t[0], hits.n > 0u);
    let unit = star_inv_store[n - 1u];
    var ci = 0u;
    if (t1 > t0 || remaining > 0u) {
      var t = t0;
      for (var i = 0u; i < DV_MAX_STEPS; i++) {
        let boundary = select(1e29, t, t < t1);
        while (min(ct,ht) < boundary) {
          let halo = ht < ct;
          let tc = min(ct,ht);
          var dtau = 0.;
          var scatter = vec3f(0);
          if (halo) {
            let q = (origin + tc*dir)/extent;
            let cell = clamp((q+1.)*vec3f(48,48,16),vec3f(.5),vec3f(95.5,95.5,31.5));
            let uv = (cell+vec3f(0,0,64))/128.;
            let gas = textureSampleLevel(t_l5, s_lv, uv, 0.);
            let moment = textureSampleLevel(t_l5, s_lv, uv + vec3f(0,0,.25), 0.);
            let ds = width*d_len;
            dtau = gas.x*ds;
            scatter = dv_phase(gas.yzw, moment, ray) * (unit*ds);
            remaining -= 1u;
            ht = select(exhausted, ht + width, remaining > 0u);
          } else {
            dtau = hits.tau[ci];
            ci += 1u;
            ct = exhausted;
            if (ci < hits.n) { ct = hits.t[ci]; }
          }
          if (dtau <= 0.0) { continue; }
          if (cursor < min(tc, far)) {
            emis += star_segment(eye, dir, d_len, cursor, min(tc, far), tau, 0., jit.x);
            cursor = tc;
          }
          if (halo) {
            emis += scatter * exp(-k_ext*tau) * self_atten_phi(k_ext*dtau);
          }
          let next = tau + dtau;
          if (tau <= 0.0) { start = tc; }
          let k0 = k;
          while (k < DV_CROSS && next >= threshold) {
            cross[k] = tc;
            k += 1u;
            threshold = dv_cross_level(k);
          }
          if (k > k0) {
            tail_m = next - dv_cross_level(k - 1u);
            tail_c = tail_m * tc;
          } else {
            tail_m += dtau;
            tail_c += dtau * tc;
          }
          finish = max(finish, tc);
          tau = next;
        }
        if (t >= t1 || k_term * tau > term_tau) { break; }
        let p = eye + t * dir;
        let fp = max(t + shift, 0.0) * d_len * pix;
        let lam = dv_lambda(p, fp, false);
        let ls = dv_sample(lam);
        let l = u32(ls.x);
        if (l >= n) {
          // In the fade margin of the coarsest box: nothing to sample yet.
          t += clip.lv[n - 1u].w / d_len;
          continue;
        }
        let vox = clip.lv[l].w;
        // Jump to the exit of an empty brick.
        let bu = dv_uvw(l, p) * vec3<f32>(f32(DV_BRICKS_XY), f32(DV_BRICKS_XY), f32(DV_BRICKS_Z));
        let bc = clamp(vec3<i32>(floor(bu)), vec3<i32>(0), vec3<i32>(i32(DV_BRICKS_XY) - 1, i32(DV_BRICKS_XY) - 1, i32(DV_BRICKS_Z) - 1));
        // Near the Sun individual atomic packets undersample the wall.
        // Use the continuous phase mixture within one cavity radius in
        // the disc, fading back to packets by two. Empty packet bricks
        // here still contain diffuse gas.
        let local = clip.solar[2].y > 0.0 && (obs.flux_cfg.w > 0.0 || obs.counts_pad.z == 2u);
        let radius = clip.cav[0].w;
        let nearby = local && distance(p.xy, clip.cav[0].xy) < 2.0 * radius + vox;
        if (!nearby && occupancy[dv_brick_index(l, bc)] == 0u) {
          let bsize = dv_vox(l) * f32(DV_BRICK);
          let blo = clip.lv[l].xyz + vec3<f32>(bc) * bsize;
          let bound = select(blo, blo + bsize, dir > vec3<f32>(0.0));
          let tx = (bound - p) * inv;
          let exit = min(tx.x, min(tx.y, tx.z));
          t += max(exit, 0.0) + 0.05 * vox * dv_zr(l) / d_len;
          continue;
        }
        // World step: 1.4 voxels along the ray (z voxels are finer), never
        // much below the pixel footprint. Every ray steps from its entry
        // into the coarsest box; the sample inside each step is jittered
        // (below). Snapping to a global lattice instead cost 15x: every
        // change of level or footprint left a sliver step.
        // 1.4 voxels along the axis the ray crosses fastest: z voxels are
        // 16x finer, so a ray climbing at a few degrees must not skip them.
        let base_w = max(1.4 * vox / max(sqrt(1.0 - dz * dz), dz / dv_zr(l)), fp);
        // Accumulated frames sample each segment at a jittered point
        // (stratified over the frames), so their mean resolves the column
        // along the ray at the step over the frame count.
        let ps = p + (jit.x - 0.5) * (base_w / d_len) * dir;
        var s = dv_level(l, ps);
        var sm = dv_aux(l, ps, false);
        if (ls.y > 0.0) {
          let up = l + 1u < n;
          s = mix(s, select(vec4<f32>(0.0), dv_level(l + 1u, ps), up), ls.y);
          sm = mix(sm, select(vec4<f32>(0.0), dv_aux(min(l + 1u, n - 1u), ps, false), up), ls.y);
        }
        var blend = 0.0;
        var diffuse = 0.0;
        if (nearby) {
          blend = 1.0 - smoothstep(radius, 2.0 * radius, distance(ps.xy, clip.cav[0].xy));
          let z = abs(ps.z - clip.solar[2].x) * clip.solar[1];
          let e = exp(-1.813799364 * z.xyz);
          let profile = 4.0 * e / ((1.0 + e) * (1.0 + e));
          diffuse = dot(clip.solar[0], vec4f(profile, exp(-z.w)));
        }
        let occupied = diffuse > 0.0 || s.x > 0.0 || any(s.yzw > vec3<f32>(0.0));
        let lattice = select(1.6, 1.0, occupied) * base_w / d_len;
        let dt = lattice;
        let step_w = dt * d_len;
        if (occupied) {
          // The field is filtered to a fraction of the step where that is
          // wider than the footprint. The first frame (one sample per step,
          // resolved by the spatial tent) keeps an eighth; the accumulated
          // frames, which stratify each step into 16 samples, a thirty-third,
          // so the mean resolves the field along the ray four times finer.
          let footprint = max(fp, select(0.03, 0.12, u_acc.w >= 1.0) * step_w);
          let cavity = dv_cavity(ps);
          if (cavity == 0.) { t += dt; continue; }
          let wall = select(1e20, max(footprint, radius * clip.cav[1].w), blend > 0.);
          let pair = dust_pair(ps, vec2f(footprint, wall));
          let f = pair.x * cavity;
          var density = s.x * f;
          if (blend > 0.0 && f > 0.) {
            // The local profile already resolves the shell. Retain only
            // fluctuations below its measured thickness (35 pc), so the
            // large modes cannot evacuate the reconstructed wall again.
            let detail = f / max(1e-3, pair.y);
            density = mix(density, diffuse * detail, blend);
          }
          // In an empty part of the local bubble leave the stellar
          // interval open. The next occupied step integrates the gap.
          if (f == 0.) { t += dt; continue; }
          let dtau = density * step_w * obs.flux_cfg.w;
          // Keep a monotone integration boundary as the adaptive step
          // changes. Account for skipped empty bricks before mixing.
          let front = min(t - 0.5 * dt, far);
          let back = min(t + 0.5 * dt, far);
          if (cursor < front) {
            emis += star_segment(eye, dir, d_len, cursor, front, tau, 0., jit.x);
            cursor = front;
          }
          if (cursor < back) {
            emis += star_segment(eye, dir, d_len, cursor, back, tau, dtau, jit.x);
            cursor = back;
          }
          let tr = exp(-k_ext * tau);
          let half_step = exp(-0.5 * k_ext * dtau);
          emis += tr * half_step * dv_phase(s.yzw, sm, ray) * (f * step_w);
          let next = tau + dtau;
          if (tau <= 0.0 && dtau > 0.0) { start = t - 0.5 * dt; }
          let k0 = k;
          while (k < DV_CROSS && next >= threshold) {
            let a = (threshold - tau) / max(dtau, 1e-12);
            cross[k] = t - 0.5 * dt + a * dt;
            k += 1u;
            threshold = dv_cross_level(k);
          }
          if (k > k0) {
            tail_m = next - dv_cross_level(k - 1u);
            tail_c = tail_m * 0.5 * (cross[k - 1u] + t + 0.5 * dt);
          } else {
            tail_m += dtau;
            tail_c += dtau * t;
          }
          if (dtau > 0.0) { finish = t + 0.5 * dt; }
          tau = next;
          if (k_term * tau > term_tau) { break; }
        }
        t += dt;
      }
    }
    if (cursor < far && k_term * tau <= term_tau) {
      emis += star_segment(eye, dir, d_len, cursor, far, tau, 0., jit.x);
    }
    // Radiance ended early. Splats behind still need the column that the
    // e^-11 march gave them, or bright stars show through the lane: carry
    // the rest up to that depth as a screen where the march stopped.
    let deep = 11.0 / max(k_term, 1e-12);
    if (k_term * tau > term_tau && tau < deep) {
      let k0 = k;
      while (k < DV_CROSS && deep >= threshold) {
        cross[k] = finish;
        k += 1u;
        threshold = dv_cross_level(k);
      }
      if (k > k0) {
        tail_m = deep - dv_cross_level(k - 1u);
        tail_c = tail_m * finish;
      } else {
        tail_m += deep - tau;
        tail_c += (deep - tau) * finish;
      }
      tau = deep;
    }
    // The deposit is per unit source area.
    emis *= obs.flux_cfg.y / (d_len * d_len * d_len);
    // Depth at each seventh of the column, interpolating the crossings.
    let tail_lo = select(start, cross[max(k, 1u) - 1u], k > 0u);
    let tail_end = clamp(2.0 * tail_c / max(tail_m, 1e-20) - tail_lo, tail_lo, max(finish, tail_lo));
    let end = select(finish, tail_end, tail_m > 0.0);
    knots[0] = start;
    knots[7] = end;
    for (var q = 1u; q < 7u; q++) {
      let goal = tau * f32(q) / 7.0;
      var lo_tau = 0.0;
      var lo_t = start;
      var hi_tau = tau;
      var hi_t = end;
      for (var j = 0u; j < k; j++) {
        let lv = dv_cross_level(j);
        if (lv <= goal) { lo_tau = lv; lo_t = cross[j]; }
        else { hi_tau = lv; hi_t = cross[j]; break; }
      }
      knots[q] = mix(lo_t, hi_t, clamp((goal - lo_tau) / max(hi_tau - lo_tau, 1e-12), 0.0, 1.0));
    }
  }
  var ka = vec4<f32>(knots[0], knots[1], knots[2], knots[3]);
  var kb = vec4<f32>(knots[4], knots[5], knots[6], knots[7]);
  var ot = vec4<f32>(tau, emis);
  let w = u_acc.w;
  if (w < 1.0) {
    // Running mean of tau and emission; the depths are column-weighted, as
    // the raster blends neighbouring texels (an empty frame has no depths).
    let pt = textureLoad(prev_t, vec2<i32>(gid.xy), 0);
    let wp = (1.0 - w) * pt.x;
    let wc = w * tau;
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
}
