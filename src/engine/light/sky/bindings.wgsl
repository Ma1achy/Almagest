// #import ../../points/shaders/splat-types.wgsl
// #import ../../volume/shaders/packed-light.wgsl

// Bind group 0 of the sky/compose pass: its two extra uniforms and every binding. Shared by all modules.

struct SkyLensExtraUniform {
  // vec4 0: x = lens_cx_px, y = lens_cy_px, z = comp_enable, w = comp_einstein_px
  lens_centre: vec4<f32>,
  // vec4 1: x = comp_cx_px, y = comp_cy_px, z = enable_lensed_source, w = source_scale_rad
  comp_and_src: vec4<f32>,
  // vec4 2: xyz = lensed_source_dir_world, w = source_redshift_z
  source_dir_z: vec4<f32>,
  // vec4 3: x = registered noise footprint, y = deep_field_density, z = show_crit_caustics, w = absolute Galactic latitude (degrees)
  wave_and_flags: vec4<f32>,
  // vec4 4: xyz = (lambda_r_um, lambda_g_um, lambda_b_um), w = lens_mode_id (0=single,1=quasar,2=cluster,3=double)
  band_lambdas_mode: vec4<f32>,
  // vec4 5: x = eta_z_primary, y = eta_inner_ratio, z = m_time_epoch, w = s_lens_px
  lens_cosmo_time: vec4<f32>,
  // vec4 6: x = compact background, y = cirrus_strength, z = tiled field ready, w = ccd_bleed
  sky_fx_cfg: vec4<f32>,
  // vec4 7: x = artefact_mode_id, y = source radiance (nMgy/arcsec²), z = galaxy_is_ellip, w = survey mode
  artefact_cfg: vec4<f32>,
  // vec4 8: x = Galactic foreground stars, y = space CCD dither sequence, z = bitmask of channels with no sky model, w = catalogue sky
  foreground_cfg: vec4<f32>,
}

@group(0) @binding(0) var<uniform> obs: ObsUniform;
@group(0) @binding(1) var<uniform> u_sky: SkyLensExtraUniform;
@group(0) @binding(2) var<storage, read> fg_emission: array<vec4<f32>>;
@group(0) @binding(3) var<storage, read> fg_trans: array<vec4<f32>>;
@group(0) @binding(4) var<storage,read> field: array<vec4f>;
@group(0) @binding(6) var t_turb3d: texture_3d<f32>;
@group(0) @binding(7) var s_turb3d: sampler;
@group(0) @binding(12) var<storage, read> telescope_flux: array<vec4<f32>>;
@group(0) @binding(14) var<storage, read> auto_exp_ro: array<f32>;
@group(0) @binding(15) var<uniform> u_cam_opt: CameraOpticsUniform;

// The star system in front (engine/body/shaders/trace.wgsl): its light, the share that passes, and per frame the
// galaxy's dust column and light between it and the eye.
@group(0) @binding(27) var layer_light: texture_2d<u32>;
@group(0) @binding(28) var layer_through: texture_2d<f32>;
@group(0) @binding(29) var layer_front: texture_2d<f32>;

// The first light in the picture's bands, nMgy a square arcsecond, behind everything (first-light.wgsl): one black point when no band shows it.
@group(0) @binding(30) var first_plane: texture_2d<f32>;
fn first_light(p_px: vec2f) -> vec3f {
  let n = vec2i(textureDimensions(first_plane));
  if (n.x < 2) { return vec3f(0.); }
  let at = p_px / obs.screen_cfg.xy * vec2f(n) - .5; let i = vec2i(floor(at)); let f = at - floor(at); let top = n - 1;
  let a = mix(textureLoad(first_plane, clamp(i, vec2i(0), top), 0), textureLoad(first_plane, clamp(i + vec2i(1, 0), vec2i(0), top), 0), f.x);
  let b = mix(textureLoad(first_plane, clamp(i + vec2i(0, 1), vec2i(0), top), 0), textureLoad(first_plane, clamp(i + 1, vec2i(0), top), 0), f.x);
  return mix(a, b, f.y).rgb;
}

// F + S_near + T L + through (M - F + S_far + T_all sky). `cut` is S_near + through (M + S_far) from the raster; `whole` adds the sky.
fn with_layer(p: vec2u, cut: vec3f, whole: vec3f) -> vec3f {
  let passes = textureLoad(layer_through, p, 0).rgb;
  let front = textureLoad(layer_front, vec2u(0), 0);
  let light = unpack_light(textureLoad(layer_light, p, 0).x);
  return cut + passes * (whole - cut) + (1. - passes) * front.yzw + exp(-obs.k_ext_flags.xyz * front.x) * light;
}

// The raster's light and dust column at a pixel.
fn raster_light(i: u32) -> vec4f {
  if (!packs_light(obs)) { return fg_emission[i]; }
  let pair = fg_emission[i>>1u];
  let own = select(pair.xy,pair.zw,(i&1u)==1u);
  return vec4f(unpack_light(bitcast<u32>(own.x)),own.y);
}

// One pixel of the telescope's image: a packed word on live frames.
fn telescope_pixel(i: u32) -> vec4f {
  if (packs_light(obs)) { return vec4f(unpack_light(bitcast<u32>(telescope_flux[i>>2u][i&3u])),0); }
  return telescope_flux[i];
}
