// From a place in the picture to its ray: the one function for every kernel of the march. Part of dust-volume-march.wgsl.
struct PixelRay {
  eye: vec3f,      // where the ray's t is 0, from the rebased origin
  dir: vec3f,      // one unit of depth long along the view
  d_len: f32,      // length of dir
  slope: vec2f,    // the ray in the camera's own axes, per unit of depth
}
// xp: full-resolution pixels. A page of its own origin adds u_acc.at to the eye.
fn pixel_ray(xp: vec2f) -> PixelRay {
  let d_v = vec3f((xp - vec2f(obs.cam_r0.w, obs.cam_r1.w)) / obs.reserved0.y, -1.0);
  let o_v = vec3f(d_v.xy * obs.screen_cfg.z, 0.0);
  return PixelRay(vec3f(dot(obs.inv_cam_r0.xyz, o_v), dot(obs.inv_cam_r1.xyz, o_v), dot(obs.inv_cam_r2.xyz, o_v)),
    vec3f(dot(obs.inv_cam_r0.xyz, d_v), dot(obs.inv_cam_r1.xyz, d_v), dot(obs.inv_cam_r2.xyz, d_v)), length(d_v), d_v.xy);
}
