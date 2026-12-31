// source: OURS, fitted to 0.9 million rays dropped through seas of 1 to 4 m/s wind on beds 1.5 to 8 m deep: mean 0.91 to 1.0 and spread 0.28 to 0.61 where the rays give 0.92 to 1.0 and 0.42 to 0.61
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

// source: Born & Wolf, ray tube flux conservation: the bed that a patch of surface lights, from the bend of the waves drawn over the blur
fn clr_wave_focus(wave: u32, pointM: vec2f, depthM: f32, light: vec3f, index: f32, blurM: f32) -> f32 {
  var atM = pointM + depthM * light.xy / sqrt(index * index - 1.0 + light.z * light.z);
  for (var step = 0u; step < 2u; step++) {
    atM = pointM - clr_wave_shift(wave, atM, depthM, light, index, blurM);
  }
  let within = sqrt(index * index - 1.0 + light.z * light.z);
  let bend = depthM * (within - light.z) / within * clr_focus_bend(wave, atM, blurM);
  let area = (1.0 + bend.x) * (1.0 + bend.y) - bend.z * bend.z;
  return length(vec2f(1.0, CLR_FOCUS_LEAST)) / length(vec2f(area, CLR_FOCUS_LEAST));
}

fn clr_wave_caustic(wave: u32, pointM: vec2f, depthM: f32, light: vec3f, index: f32, sharpM: f32) -> f32 {
  let atM = pointM + depthM * light.xy / sqrt(index * index - 1.0 + light.z * light.z);
  return clr_wave_focus(wave, pointM, depthM, light, index, clr_focus_blur(wave, atM, depthM, index, sharpM));
}
