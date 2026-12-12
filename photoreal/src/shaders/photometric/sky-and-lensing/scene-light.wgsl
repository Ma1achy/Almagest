// #import ./bindings.wgsl
// #import ./hash.wgsl
// #import ./sky-geometry.wgsl

// Foreground radiance includes scattered light.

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
