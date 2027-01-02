// source: OURS, fitted to 0.9 million rays dropped through seas of 1 to 4 m/s wind on beds 1.5 to 8 m deep: mean 0.91 to 0.99 and spread 0.5 to 0.65 as the rays give
const CLR_FOCUS_WIDTH = 2.83;
const CLR_FOCUS_LEAST = 0.2;

// source: Born & Wolf, geometrical optics. Snell ray displacement to a plane below the interface.
fn clr_wave_shift(wave: u32, atM: vec2f, depthM: f32, light: vec3f, index: f32, footprintM: f32) -> vec2f {
  let slope = clr_focus_surface(wave, atM, footprintM).xy;
  let normal = normalize(vec3f(-slope, 1.0));
  let cosine = dot(normal, light);
  let root = sqrt(index * index - 1.0 + cosine * cosine);
  let ray = light + normal * (root - cosine);
  return -depthM * ray.xy / ray.z;
}

// source: a normal tilted by t turns the light by t (n - 1) / n; the waves too short to draw blur what lies below as a disc would, and the longer waves that lie inside that blur join them.
fn clr_focus_blur(wave: u32, atM: vec2f, depthM: f32, index: f32, sharpM: f32) -> f32 {
  let throwM = CLR_FOCUS_WIDTH * depthM * (index - 1.0) / index;
  var blurM = sharpM;
  for (var step = 0u; step < 3u; step++) {
    blurM = length(vec2f(sharpM, throwM * sqrt(clr_focus_surface(wave, atM, blurM).z)));
  }
  return blurM;
}

// source: Born & Wolf, ray tube flux conservation. Central differences over the blur of the sun and of the waves too short to draw.
fn clr_wave_caustic(wave: u32, pointM: vec2f, depthM: f32, light: vec3f, index: f32, sharpM: f32) -> f32 {
  var atM = pointM + depthM * light.xy / sqrt(index * index - 1.0 + light.z * light.z);
  let blurM = clr_focus_blur(wave, atM, depthM, index, sharpM);
  let du = vec2f(0.5 * blurM, 0.0);
  let dv = du.yx;
  for (var step = 0u; step < 2u; step++) {
    atM = pointM - clr_wave_shift(wave, atM, depthM, light, index, blurM);
  }
  let a = clr_wave_shift(wave, atM + du, depthM, light, index, blurM);
  let b = clr_wave_shift(wave, atM - du, depthM, light, index, blurM);
  let c = clr_wave_shift(wave, atM + dv, depthM, light, index, blurM);
  let d = clr_wave_shift(wave, atM - dv, depthM, light, index, blurM);
  let x = vec2f(1.0, 0.0) + (a - b) / blurM;
  let y = vec2f(0.0, 1.0) + (c - d) / blurM;
  let area = x.x * y.y - x.y * y.x;
  return length(vec2f(1.0, CLR_FOCUS_LEAST)) / length(vec2f(area, CLR_FOCUS_LEAST));
}
