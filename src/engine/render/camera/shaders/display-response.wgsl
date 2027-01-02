// #import ../../shaders/srgb.wgsl
// source: cloud/early-universe film.py (develop), cloud/cmb eye.py (film)
fn display_response(linear_rgb: vec3f, tone: vec4f, curve: vec4f) -> vec3f {
  var rgb = linear_rgb;
  let exposure = tone.x;
  let sat = tone.y;
  let peak_leak = tone.z;
  let lum_leak = tone.w;

  let lum = dot(rgb, vec3f(0.21, 0.72, 0.07));
  rgb = max(vec3f(lum) + (rgb - vec3f(lum)) * sat, vec3f(0.0));

  let peak = max(rgb.x, max(rgb.y, rgb.z));
  let y709 = rec709_luma(rgb);
  rgb = (rgb * (1.0 - peak_leak - lum_leak) + peak_leak * peak + lum_leak * y709) * exposure;

  var mapped = vec3f(0.0);
  let exp_a = curve.x;
  let exp_b = curve.y;
  let pow_gamma = curve.z;
  let pow_half = curve.w;
  if (pow_half > 0.0) {
    let pw = pow(max(rgb, vec3f(0.0)), vec3f(pow_gamma));
    mapped = pw / (pw + vec3f(pow_half));
  } else {
    mapped = clamp(1.0 - exp(-rgb * (1.0 + exp_a * rgb) / (1.0 + exp_b * rgb)), vec3f(0.0), vec3f(1.0));
  }

  return mapped;
}
