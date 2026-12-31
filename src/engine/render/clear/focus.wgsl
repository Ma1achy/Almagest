// source: Born & Wolf, geometrical optics. Snell ray displacement to a plane below the interface.
fn clr_wave_shift(wave: u32, atM: vec2f, depthM: f32, light: vec3f, index: f32, footprintM: f32) -> vec2f {
  let slope = clr_focus_slope(wave, atM, footprintM);
  let normal = normalize(vec3f(-slope, 1.0));
  let cosine = dot(normal, light);
  let root = sqrt(index * index - 1.0 + cosine * cosine);
  let ray = light + normal * (root - cosine);
  return -depthM * ray.xy / ray.z;
}

// source: Born & Wolf, ray tube flux conservation. Two steps toward the place at the surface, then central differences over one projected pixel; one loop, so that the waves stand once in a program.
fn clr_wave_caustic(wave: u32, pointM: vec2f, depthM: f32, light: vec3f, index: f32, footprintM: f32) -> f32 {
  var atM = pointM + depthM * light.xy / sqrt(index * index - 1.0 + light.z * light.z);
  var x = vec2f(1.0, 0.0);
  var y = vec2f(0.0, 1.0);
  for (var step = 0u; step < 6u; step++) {
    let side = select(-1.0, 1.0, (step & 1u) == 0u);
    var asideM = vec2f(0.0);
    if (step == 2u || step == 3u) { asideM.x = 0.5 * side * footprintM; }
    if (step >= 4u) { asideM.y = 0.5 * side * footprintM; }
    let shift = clr_wave_shift(wave, atM + asideM, depthM, light, index, footprintM);
    if (step < 2u) { atM = pointM - shift; }
    if (step == 2u || step == 3u) { x += side * shift / footprintM; }
    if (step >= 4u) { y += side * shift / footprintM; }
  }
  let area = abs(x.x * y.y - x.y * y.x);
  let pixelSr = footprintM * footprintM / (depthM * depthM);
  return 1.0 / max(area, pixelSr / CLR_PI);
}
