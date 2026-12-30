// source: Born & Wolf, geometrical optics. Snell ray displacement to a plane below the interface.
fn clr_wave_shift(wave: u32, atM: vec2f, depthM: f32, light: vec3f, index: f32, footprintM: f32) -> vec2f {
  let slope = clr_focus_slope(wave, atM, footprintM);
  let normal = normalize(vec3f(-slope, 1.0));
  let cosine = dot(normal, light);
  let root = sqrt(index * index - 1.0 + cosine * cosine);
  let ray = light + normal * (root - cosine);
  return -depthM * ray.xy / ray.z;
}

// source: Born & Wolf, ray tube flux conservation. Central differences over one projected pixel.
fn clr_wave_caustic(wave: u32, pointM: vec2f, depthM: f32, light: vec3f, index: f32, footprintM: f32) -> f32 {
  let du = vec2f(0.5 * footprintM, 0.0);
  let dv = du.yx;
  var atM = pointM + depthM * light.xy / sqrt(index * index - 1.0 + light.z * light.z);
  for (var step = 0u; step < 2u; step++) {
    atM = pointM - clr_wave_shift(wave, atM, depthM, light, index, footprintM);
  }
  let a = clr_wave_shift(wave, atM + du, depthM, light, index, footprintM);
  let b = clr_wave_shift(wave, atM - du, depthM, light, index, footprintM);
  let c = clr_wave_shift(wave, atM + dv, depthM, light, index, footprintM);
  let d = clr_wave_shift(wave, atM - dv, depthM, light, index, footprintM);
  let x = vec2f(1.0, 0.0) + (a - b) / footprintM;
  let y = vec2f(0.0, 1.0) + (c - d) / footprintM;
  let area = abs(x.x * y.y - x.y * y.x);
  let pixelSr = footprintM * footprintM / (depthM * depthM);
  return 1.0 / max(area, pixelSr / CLR_PI);
}
