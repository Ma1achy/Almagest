// #import ./bindings.wgsl

@group(0) @binding(19) var continuum: texture_2d<u32>;

// Reconstruct only the sub-limit share before the common pupil PSF.
// A separable binomial kernel has unit DC gain. Reflect at pixel edges
// so the matrix is symmetric and even a corner deposit sums to one.
fn stellar_continuum(p: vec2i) -> vec3f {
  let size = vec2i(textureDimensions(continuum));
  let weights = array<f32,3>(6./16.,4./16.,1./16.);
  var light = vec3f(0);
  for (var y = -2; y <= 2; y++) {
    for (var x = -2; x <= 2; x++) {
      let q = p + vec2i(x,y);
      let r = max(q,-q-1);
      let addr = min(r,2*size-1-r);
      light += bitcast<vec3f>(textureLoad(continuum,addr,0).xyz) * weights[abs(x)] * weights[abs(y)];
    }
  }
  return light;
}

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
      var sample_rgb = max(fg_emission[sy_m * w_u + sx_m].xyz, vec3f(0));
      if (obs.counts_pad.z == 1u && obs.counts_pad.w == 0u) {
        sample_rgb += stellar_continuum(vec2i(i32(sx_m),i32(sy_m)));
      }
      mb_acc += sample_rgb * ws[k];
    }
    i_fg = mb_acc;
  }
  return i_fg;
}
