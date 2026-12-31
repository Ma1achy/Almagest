var<private> bundleSlope: vec4f;
var<private> brushVariance: f32;
struct MirrorView {
  direction: vec3f,
  along: vec3f,
  spread: vec2f,
}
fn mirrorView(s: Skin, shape: vec3f, eye: vec3f) -> MirrorView {
  let axis = flat_of(vec3f(0.0), shape).u;
  var n = vec3f(s.n);
  if (s.coat > 0.5) { n = vec3f(s.coat_n); }
  let r = select(s.rough, mix(s.rough, s.coat_rough, s.coat), s.coat > 0.0);
  let along = normalize(axis - n * dot(n, axis));
  let widths = vec2f(sqrt(max(LEAST_ROUGH * LEAST_ROUGH, r * r - brushVariance)), r);
  return MirrorView(2.0 * dot(n, eye) * n - eye, along, widths);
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

// source: visibility cone about the zenith, a cap of the open share of the half sphere ends at height 1 - open, softened as the horizon is above
fn openShare(view: MirrorView, up: vec3f, open: f32) -> f32 {
  let above = dot(view.direction, up) - (1.0 - open);
  let height = dot(view.direction, up);
  let width = horizonWidth(view, up);
  return 0.5 + 0.5 * above / sqrt(above * above + width * width - height * height);
}

fn groundRay(view: MirrorView, up: vec3f) -> vec3f {
  // source: conditional first moment of the Trowbridge-Reitz marginal below the horizon
  let horizontal = view.direction - dot(view.direction, up) * up;
  return normalize(horizontal - horizonWidth(view, up) * up);
}

// source: cosine-weighted hemisphere split between upper sky dome and warm bounced ground radiance
fn hemisphereAmbient(n: vec3f, up: vec3f, skyLight: vec3f, groundRadiance: vec3f) -> vec3f {
  let skyPart = 0.5 + 0.5 * dot(n, up);
  return skyLight * skyPart + groundRadiance * (3.14159265 * (1.0 - skyPart));
}

// source: old engine/surface/more.ts HOLLOW, what the walls of a hollow give back of the light that comes in by its mouth, the open share of the sky
const HOLLOW_SENT = 0.45;
fn hollowSent(open: f32) -> vec3f {
  let hidden = 1.0 - open;
  return vec3f(hidden * HOLLOW_SENT * open / (1.0 - HOLLOW_SENT * hidden));
}
// source: Goudriaan 1977, Crop micrometeorology, leaves that send on a share of the light let as much down as black leaves would at the root of 1 - share of their density
fn leavesSent(open: f32, leaf: vec3f) -> vec3f { return pow(vec3f(max(open, 1e-4)), sqrt(1.0 - leaf)) - max(open, 1e-4); }

struct Around { front: vec3f, behind: vec3f, walls: vec3f }
fn aroundThing(n: vec3f, up: vec3f, open: f32, sent: vec3f, skyLight: vec3f, levelLight: vec3f, groundRadiance: vec3f) -> Around {
  let walls = levelLight * sent;
  return Around(open * hemisphereAmbient(n, up, skyLight, groundRadiance) + walls, open * hemisphereAmbient(-n, up, skyLight, groundRadiance) + walls, walls);
}

// source: geometric series for diffuse multi-bounce inter-reflection inside a cavity of sky visibility open
fn cavityBounce(open: f32, albedo: vec3f) -> vec3f {
  let o = clamp(open, 0.0, 1.0);
  if (o == 0.0) { return vec3f(0.0); }
  return o / (o + (1.0 - o) * (1.0 - albedo));
}

fn matterSurroundings(s: Skin, eye: vec3f, sky: vec3f, reflected: vec3f, behind: vec3f) -> vec3f {
  let cosine = max(dot(s.n, eye), 1e-3);
  let coatCos = max(dot(s.coat_n, eye), 1e-3);
  let coatF = s.coat * (WATER_FRONT + (1.0 - WATER_FRONT) * mirror_grow(coatCos));
  let coatPass = 1.0 - coatF;
  let parts = skyParts(s, cosine);
  let mirror = parts.reflected * coatPass + vec3f(coatF);
  let diffuse = parts.diffuse * coatPass * sky / 3.14159265;
  let cavity = cavityBounce(s.open, s.sent);

  return cavity * diffuse + s.open * mirror * reflected + matter_sky_behind(s, behind * 3.14159265, eye);
}
