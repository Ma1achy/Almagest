// source: IEC 61966-2-1:1999; ITU-R BT.709 primaries with D65 (0.3127, 0.3290)
const REC709_LUMA = vec3f(0.212639006, 0.715168679, 0.072192315);

fn rec709_luma(rgb: vec3f) -> f32 {
  return dot(rgb, REC709_LUMA);
}

fn linear_to_srgb_scalar(linear: f32) -> f32 {
  let v = clamp(linear, 0.0, 1.0);
  return select(1.055 * pow(max(v, 0.0031308), 1.0 / 2.4) - 0.055, 12.92 * v, v <= 0.0031308);
}

fn linear_to_srgb(linear: vec3f) -> vec3f {
  let v = clamp(linear, vec3f(0.0), vec3f(1.0));
  let lo = vec3f(0.0031308);
  return select(1.055 * pow(max(v, lo), vec3f(1.0 / 2.4)) - 0.055, 12.92 * v, v <= lo);
}

fn srgb_to_linear_scalar(encoded: f32) -> f32 {
  let v = clamp(encoded, 0.0, 1.0);
  return select(pow((v + 0.055) / 1.055, 2.4), v / 12.92, v <= 0.04045);
}

fn srgb_to_linear(encoded: vec3f) -> vec3f {
  let v = clamp(encoded, vec3f(0.0), vec3f(1.0));
  return select(pow((v + 0.055) / 1.055, vec3f(2.4)), v / 12.92, v <= vec3f(0.04045));
}
