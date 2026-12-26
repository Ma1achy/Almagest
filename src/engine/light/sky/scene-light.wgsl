// #import ./bindings.wgsl
// #import ./hash.wgsl
// #import ./sky-geometry.wgsl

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
