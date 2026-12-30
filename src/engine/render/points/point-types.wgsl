// #import ../../../generated/shaders/constants.gen.wgsl

struct TileProjectedPrim {
  mu_qmax: vec4<f32>,
  a_row0: vec4<f32>,
  a_row1: vec4<f32>,
  a_row2: vec4<f32>,
  flux_arch: vec4<f32>, // source: Gaussian normalisation F_obs_nmgy / (2π × base256² × sx′ × sy′ × sz′)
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
  layer_cfg: vec4f,
}

fn has_layer(obs: ObsUniform) -> bool { return obs.layer_cfg.x > .5; }
fn packs_light(obs: ObsUniform) -> bool { return (u32(obs.low_down.w)&2u) != 0u; }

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

fn galaxy_flux(log_amp: f32, share: vec4f) -> vec3f { return softplus_f32(log_amp) * share.xyz; }
