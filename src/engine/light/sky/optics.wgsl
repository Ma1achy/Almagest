// #import ./bindings.wgsl

// Optional camera-velocity flight motion blur on linear foreground radiance (OFF by default: mb_v == (0, 0))
fn optics_motion_blur(i_fg_in: vec3<f32>, p_px: vec2<f32>, w_u: u32, h_u: u32) -> vec3<f32> {
  var i_fg = i_fg_in;
  let mb_v = u_cam_opt.opt2.xy;
  if (dot(mb_v, mb_v) > 0.35) {
    var mb_acc = i_fg * 0.36;
    let taps = array<f32, 4>(-1.0, -0.45, 0.45, 1.0);
    let ws = array<f32, 4>(0.12, 0.20, 0.20, 0.12);
    for (var k: u32 = 0u; k < 4u; k = k + 1u) {
      let sx_m = u32(clamp(i32(round(p_px.x + mb_v.x * taps[k])), 0, i32(w_u) - 1));
      let sy_m = u32(clamp(i32(round(p_px.y + mb_v.y * taps[k])), 0, i32(h_u) - 1));
      let sample_rgb = max(raster_light(sy_m * w_u + sx_m).xyz, vec3f(0));
      mb_acc += sample_rgb * ws[k];
    }
    i_fg = mb_acc;
  }
  return i_fg;
}
