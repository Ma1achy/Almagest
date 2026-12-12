// #import ./bindings.wgsl
// #import ./hash.wgsl
// #import ./sky-geometry.wgsl

// Foreground radiance includes both scattered light and surface brightness fluctuations.

// 4-Tap Optical-Depth-Guided Bilateral Upsample of Half-Res 3D Crepuscular God-Rays + Sub-Voxel Dust Silhouettes!
fn scene_godray_upsample(
  i_fg_in: vec3<f32>,
  p_px: vec2<f32>,
  tau_v: f32,
  t_fg: vec3<f32>,
  godray_str: f32,
) -> vec3<f32> {
  var i_fg = i_fg_in;
  let gr_dims = textureDimensions(t_godray_half);
  let max_gr = vec2<i32>(i32(gr_dims.x) - 1, i32(gr_dims.y) - 1);
  let gr_f = p_px * 0.5 - vec2<f32>(0.5);
  let gr_i0 = vec2<i32>(floor(gr_f));
  let gr_fr = clamp(gr_f - floor(gr_f), vec2<f32>(0.0), vec2<f32>(1.0));

  let c00 = clamp(gr_i0, vec2<i32>(0), max_gr);
  let c10 = clamp(gr_i0 + vec2<i32>(1, 0), vec2<i32>(0), max_gr);
  let c01 = clamp(gr_i0 + vec2<i32>(0, 1), vec2<i32>(0), max_gr);
  let c11 = clamp(gr_i0 + vec2<i32>(1, 1), vec2<i32>(0), max_gr);

  let g00 = textureLoad(t_godray_half, c00, 0);
  let g10 = textureLoad(t_godray_half, c10, 0);
  let g01 = textureLoad(t_godray_half, c01, 0);
  let g11 = textureLoad(t_godray_half, c11, 0);

  let w00 = (1.0 - gr_fr.x) * (1.0 - gr_fr.y) * exp(-abs(g00.w - tau_v) * 1.45);
  let w10 = gr_fr.x * (1.0 - gr_fr.y) * exp(-abs(g10.w - tau_v) * 1.45);
  let w01 = (1.0 - gr_fr.x) * gr_fr.y * exp(-abs(g01.w - tau_v) * 1.45);
  let w11 = gr_fr.x * gr_fr.y * exp(-abs(g11.w - tau_v) * 1.45);
  let w_sum = w00 + w10 + w01 + w11;

  var gr_samp = vec4<f32>(0.0);
  if (w_sum > 1e-5) {
    gr_samp = (g00 * w00 + g10 * w10 + g01 * w01 + g11 * w11) / w_sum;
  } else {
    gr_samp = mix(mix(g00, g10, gr_fr.x), mix(g01, g11, gr_fr.x), gr_fr.y);
  }

  // Sub-voxel full-res dust silhouette preservation (stamps crisp 1440x900 turbulent pillar silhouettes onto shafts!)
  let t_grid_est = exp(-min(gr_samp.w * obs.k_ext_flags.xyz, vec3<f32>(20.0)));
  let m_sil = clamp(t_fg / max(t_grid_est, vec3<f32>(0.14)), vec3<f32>(0.22), vec3<f32>(1.05));
  i_fg = i_fg + gr_samp.xyz * m_sil * godray_str;
  return i_fg;
}

  // World-Locked 3D Tonry & Schneider (1988) Poisson SBF micro-star granulation on old spheroids & S5 nuclear bulges!
  // Silhouetted cleanly behind foreground dark dust (`t_fg`), giving S5 Galactic Centre views (`roman_30`) rich micro-star texture!
fn scene_sbf_grain(i_fg_in: vec3<f32>, p_px: vec2<f32>, t_fg: vec3<f32>, seed: u32, sbf_str: f32) -> vec3<f32> {
  var i_fg = i_fg_in;
  let fg_sum = i_fg.x + i_fg.y + i_fg.z;
  if (fg_sum > 2e-4) {
    let ellip_w = u_sky.artefact_cfg.z;
    // Warm stellar bulge gate (active on warm golden-amber bulge light in S2..S5 without adding noise to blue H II nebulae)
    let warm_gate = clamp((i_fg.x / max(i_fg.z * 1.05 + 1e-4, 1e-4)) - 0.62, 0.0, 1.0);
    let sbf_gate = max(ellip_w, warm_gate * 0.65 * clamp(0.35 + 0.65 * t_fg.x, 0.0, 1.0));
    if (sbf_gate > 0.02) {
      let dir_sbf = pixel_to_world_dir(p_px);
      let sbf_off = seed_offset_uvw(seed ^ 0x31415926u);
      let n_sbf1 = textureSampleLevel(t_turb3d, s_turb3d, dir_sbf * 14.5 + sbf_off, 0.0).w - 0.5;
      let n_sbf2 = textureSampleLevel(t_turb3d, s_turb3d, dir_sbf * 41.0 + sbf_off * 1.63, 0.0).z - 0.5;
      let zoom_fade = smoothstep(0.7, 2.5, u_sky.wave_and_flags.w);
      let grain = (0.55 * n_sbf1 + 0.45 * n_sbf2) * sbf_str * sbf_gate * (0.048 + 0.095 * zoom_fade);
      let sqrt_i = sqrt(max(i_fg, vec3<f32>(1e-6)));
      i_fg = max(i_fg + sqrt_i * vec3<f32>(1.16, 0.97, 0.74) * grain, vec3<f32>(0.0));
    }
  }
  return i_fg;
}

// Foreground line fluence, after lensing and before the common telescope PSF.
// Add the pixel box variance so even a sub-pixel defocus samples continuously.
fn satellite_trail(p: vec2<f32>, seed: u32) -> vec3<f32> {
  let h = pcg3d_sky(seed + 401u,19u,73u);
  let angle = 0.42 + 0.75*u32_to_u01(h.x);
  let direction = vec2<f32>(cos(angle),sin(angle));
  let anchor = obs.screen_cfg.xy * (0.39 + 0.22*vec2<f32>(u32_to_u01(h.y),u32_to_u01(h.z)));
  let d = dot(p-anchor,vec2<f32>(-direction.y,direction.x));
  let defocus = u_cam_opt.opt2.z;
  let sigma = sqrt(defocus*defocus + 1.0/12.0);
  if (abs(d) > 4.0*sigma) { return vec3<f32>(0); }
  let phase = dot(p-anchor,direction)*0.029 + 6.2831853*u32_to_u01(h.z);
  let tumble = 0.55 + 0.34*cos(phase) + 0.11*sin(2.2*phase);
  let glint = pow(max(cos(phase+0.8),0.0),36.0);
  let profile = 0.39894228/sigma * exp(-0.5*d*d/(sigma*sigma));
  return vec3<f32>(profile*(0.075*tumble+0.14*glint));
}
