// #import ../../generated/shaders/constants.gen.wgsl
// #import ../../generated/shaders/abi.gen.wgsl

const VOLUME_STELLAR = 6u;
const VOLUME_CLUSTER = 7u;

const MIN_SPLAT_SCALE = 0.008;

const SHORT_SORT_LIMIT = 64u;
const TILE_PRIM_INDEX_MASK: u32 = (1u << TILE_PRIM_INDEX_BITS) - 1u;

fn pack_tile_entry(depth13: u32, prim_idx: u32) -> u32 {
  return (min(depth13, 8190u) << TILE_PRIM_INDEX_BITS) | (prim_idx & TILE_PRIM_INDEX_MASK);
}

const DEFERRED_TILE: u32 = 0xffffffffu;
const SORT_GROUPS_X: u32 = 32768u;

fn tile_entry(depth: u32, idx: u32, slots: u32) -> u32 {
  return select(pack_tile_entry(depth, idx), idx, wide_tile_indices(slots));
}

fn splat_scores(sp: RadiativeSplat3D) -> vec4<f32> {
  return vec4<f32>(unpack2x16float(sp.spec01), unpack2x16float(sp.spec23));
}

struct SplatResidual {
  dpos_da: vec4<f32>,
  dscale_dtau: vec4<f32>,
  dquat: vec4<f32>,
  du_flags: vec4<f32>,
}

struct TileProjectedPrim {
  mu_qmax: vec4<f32>,
  a_row0: vec4<f32>,
  a_row1: vec4<f32>,
  a_row2: vec4<f32>,
  flux_arch: vec4<f32>, // xyz = F_obs_nmgy / (2*pi*base256^2*sx'*sy'*sz'); w = bitcast<f32>(arch | (flags << 8) | (log2_q8 << 24))
}

struct ObsUniform {
  cam_r0: vec4<f32>,
  cam_r1: vec4<f32>,
  cam_r2: vec4<f32>,
  inv_cam_r0: vec4<f32>,
  inv_cam_r1: vec4<f32>,
  inv_cam_r2: vec4<f32>,
  screen_cfg: vec4<f32>,
  flux_cfg: vec4<f32>,
  tile_cfg: vec4<f32>,
  k_ext_flags: vec4<f32>,
  lens_cfg0: vec4<f32>,
  display_weights: vec4<f32>,
  reserved0: vec4<f32>,
  lens_cfg1: vec4<f32>,
  sky_cfg: vec4<f32>,
  counts_pad: vec4<u32>,
  low_origin: vec4f,
  low_right: vec4f,
  low_down: vec4f,
  layer_cfg: vec4f, // x = 1 with a star system in front (engine/body/shaders/trace.wgsl), y = scene units per km, z = where the stars start
}

fn composes_empty(obs: ObsUniform) -> bool { return (u32(obs.low_down.w)&1u) != 0u; }
fn has_layer(obs: ObsUniform) -> bool { return obs.layer_cfg.x > .5; }
fn packs_light(obs: ObsUniform) -> bool { return (u32(obs.low_down.w)&2u) != 0u; }

fn camera_eye_world_3d(obs: ObsUniform) -> vec3<f32> {
  let ref_orig = vec3<f32>(obs.inv_cam_r0.w, obs.inv_cam_r1.w, obs.inv_cam_r2.w);
  let d_eye = obs.screen_cfg.z;
  return ref_orig + d_eye * obs.cam_r2.xyz;
}

fn unpack_u_scores(yz: vec2<f32>) -> vec4<f32> {
  let lo = unpack2x16float(bitcast<u32>(yz.x));
  let hi = unpack2x16float(bitcast<u32>(yz.y));
  return vec4<f32>(lo.x, lo.y, hi.x, hi.y);
}

fn softplus_f32(x: f32) -> f32 {
  if (x > 20.0) {
    return x;
  }
  let e = exp(x);
  if (x < -8.0) {
    return e * (1.0 + e * (-0.5 + e / 3.0));
  }
  return log(1.0 + e);
}

fn encode_view_depth13(z: f32, shift: f32) -> u32 {
  let lg = (clamp(log2(max(shift-z,6e-5)), -14.,7.5)+14.)*380.8;
  let linear = clamp(16.-z,0.,32.)*255.8;
  return clamp(u32(round(mix(lg,linear,smoothstep(0.,12.,shift)))),1u,8189u);
}

fn unpack_tile_i16(word16: u32) -> i32 {
  return i32(word16 & 0xffffu) - 32768;
}

fn conic_row_tile_span_i32(
  utx0: i32,
  utx1: i32,
  uty0: i32,
  uty1: i32,
  ty: i32,
  tiles_x_i: i32,
  b_word: u32,
) -> vec2<i32> {
  let lo_clamp = max(utx0, 0);
  let hi_clamp = min(utx1, tiles_x_i - 1);
  if (lo_clamp > hi_clamp) {
    return vec2<i32>(1, 0);
  }
  let has_conic = (b_word & 4u) != 0u;
  if (!has_conic || (uty1 - uty0) < 4 || (utx1 - utx0) < 4) {
    return vec2<i32>(lo_clamp, hi_clamp);
  }
  let rho_q = (b_word >> 8u) & 0xfffu;
  let rho = clamp((f32(rho_q) - 2048.0) / 2048.0, -0.992, 0.992);
  let cy_t = 0.5 * f32(uty0 + uty1 + 1);
  let ey_t = max(0.5 * f32(uty1 - uty0 + 1), 0.5);
  let cx_t = 0.5 * f32(utx0 + utx1 + 1);
  let ex_t = max(0.5 * f32(utx1 - utx0 + 1), 0.5);

  let yh0 = clamp((f32(ty) - 0.42 - cy_t) / ey_t, -1.0, 1.0);
  let yh1 = clamp((f32(ty + 1) + 0.42 - cy_t) / ey_t, -1.0, 1.0);
  let om_r2 = max(1.0 - rho * rho, 0.0);

  let yh_lo = clamp(-rho, yh0, yh1);
  let yh_hi = clamp(rho, yh0, yh1);
  let xh_lo = rho * yh_lo - sqrt(max(om_r2 * (1.0 - yh_lo * yh_lo), 0.0));
  let xh_hi = rho * yh_hi + sqrt(max(om_r2 * (1.0 - yh_hi * yh_hi), 0.0));

  let pad_t = 0.85;
  let r0 = i32(floor(cx_t + xh_lo * ex_t - pad_t));
  let r1 = i32(floor(cx_t + xh_hi * ex_t + pad_t));
  let c0 = max(r0, lo_clamp);
  let c1 = min(max(r1, r0), hi_clamp);
  return vec2<i32>(c0, c1);
}

fn erf_approx_f32(x: f32) -> f32 {
  let ax = abs(x);
  let t = 1.0 / (1.0 + 0.3275911 * ax);
  let poly = (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t;
  let y = 1.0 - poly * exp(-min(ax * ax, 80.0));
  return select(-y, y, x >= 0.0);
}

fn wide_tile_indices(slots: u32) -> bool {
  return slots > (1u << TILE_PRIM_INDEX_BITS);
}

struct CameraOpticsUniform {
  // x = camera optics flag, y = significance aperture (arcsec), z = enable_ccd_bleed (1 only for CCD), w = tonemap_mode (0=survey, 1=ACES, 2=Ideal, 3=Cinematic)
  opt0: vec4<f32>,
  opt1: vec4<f32>,
  // x = motion_blur_dx_px, y = motion_blur_dy_px, z = satellite defocus sigma in pixels, w = encoding (0 SDR, 1 extended, 2 PQ)
  opt2: vec4<f32>,
  opt3: vec4<f32>,
  conversion: vec4<f32>,
  background: vec4<f32>,
  sampling: vec4<f32>,
  press: vec4<f32>,
  frame: u32,
  dark: f32,
  legacy_rgb: f32,
  digital_crop: f32,
  p3: f32,
  chroma: f32,
  vis: f32,
  detail: f32,
  exposure: vec4f, // base f-number, base shutter, survey stretch, physical program (2 = Ideal Auto)
  band_gain: vec4f,
  band_read: vec4f,
  band_well: vec4f,
  band_dark: vec4f,
  channel_exposure: vec4f,
}

fn nuclear_point(m: u32) -> bool {
  return meta_archetype(m) == ARCHETYPE_POINT_STAR &&
    meta_component(m) == COMPONENT_BULGE && meta_class_id(m) == 2u;
}

fn population_member(m: u32) -> bool {
  return meta_archetype(m) == ARCHETYPE_POINT_STAR &&
    meta_provenance(m) == PROVENANCE_PROCEDURAL_SUB_PSF_LOD &&
    (meta_flags(m) & FLAGS_IS_FOREGROUND_STAR) == 0u;
}

fn galaxy_flux(log_amp: f32, share: vec4f) -> vec3f { return softplus_f32(log_amp) * share.xyz; }
