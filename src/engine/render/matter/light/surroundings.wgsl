var<private> bundleSlope: vec4f;
var<private> brushVariance: f32;
struct MirrorView {
  direction: vec3f,
  along: vec3f,
  spread: vec2f,
}
fn mirrorView(s: Skin, shape: vec3f, eye: vec3f) -> MirrorView {
  let axis = flat_of(vec3f(0.0), shape).u;
  let along = normalize(axis - s.n * dot(s.n, axis));
  let widths = vec2f(sqrt(max(LEAST_ROUGH * LEAST_ROUGH, s.rough * s.rough - brushVariance)), s.rough);
  return MirrorView(2.0 * dot(s.n, eye) * s.n - eye, along, widths);
}

fn horizonWidth(view: MirrorView, up: vec3f) -> f32 {
  // source: marginal of the Trowbridge-Reitz slope distribution, reflection doubles the angle
  let tilt = dot(view.along, up);
  let spread = length(view.spread * vec2f(tilt, sqrt(max(0.0, 1.0 - tilt * tilt))));
  let height = dot(view.direction, up);
  return sqrt(height * height + 4.0 * spread * spread);
}

fn skyShare(view: MirrorView, up: vec3f) -> f32 {
  return 0.5 + 0.5 * dot(view.direction, up) / horizonWidth(view, up);
}

fn groundRay(view: MirrorView, up: vec3f) -> vec3f {
  // source: conditional first moment of the Trowbridge-Reitz marginal below the horizon
  let horizontal = view.direction - dot(view.direction, up) * up;
  return normalize(horizontal - horizonWidth(view, up) * up);
}

fn matterSurroundings(s: Skin, eye: vec3f, sky: vec3f, reflected: vec3f, behind: vec3f) -> vec3f {
  let cosine = dot(s.n, eye);
  let mirror = mirror_metal(s, cosine) + mirror_glass(s, cosine);
  let diffuse = s.sent * past_front(s, cosine) * sky / 3.14159265;
  return s.open * (diffuse + mirror * reflected) + matter_sky_behind(s, behind * 3.14159265, eye);
}
