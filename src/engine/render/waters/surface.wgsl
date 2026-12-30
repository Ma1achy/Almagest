// #import ./mirror.wgsl
struct WaterAt {
  up: vec3f, depthM: f32,
  normal: vec3f, spread: f32,
  sun: vec3f, ior: f32,
  beam: vec3f, foam: f32,
  sky: vec3f, fresh: f32,
  extinction: vec3f, ice: f32,
  deep: vec3f,
}
struct WaterSeen { light: vec3f, lets: vec3f }
var<private> sky_now: vec3f;
fn sky_toward(d: vec3f, wide: f32) -> vec3f { return sky_now; }

const WATER_PI = 3.14159265;
// source: IAU 2015 nominal solar radius over one astronomical unit
const SUN_DISC_RAD = 0.00465;

fn water_east(up: vec3f) -> vec3f { return normalize(cross(select(vec3f(0.0, 0.0, 1.0), vec3f(1.0, 0.0, 0.0), abs(up.z) > 0.9), up)); }

// source: cloud/ocean-2 render.rs froth, without the lace's lumps
fn water_froth(w: WaterAt, n: vec3f) -> vec3f {
  let mu = max(dot(n, w.sun), 0.0) * 0.7 + 0.3 * max(dot(w.up, w.sun), 0.0);
  let albedo = clamp(0.32 + 0.26 * w.fresh + 0.10 * w.foam, 0.08, 0.85);
  return (w.beam * max(mu, 0.15) * step(0.0, dot(w.up, w.sun)) + w.sky) * albedo / WATER_PI;
}
// source: cloud/ocean-2 render.rs floe, snow not yet wetted blue
fn water_floe(w: WaterAt) -> vec3f {
  let albedo = vec3f(0.86, 0.87, 0.885);
  let mu = max(dot(w.normal, w.sun), 0.0);
  let nz = dot(w.normal, w.up);
  return albedo / WATER_PI * (w.beam * mu + w.sky * (0.5 + 0.5 * nz) + 0.3 * albedo * w.sky * (1.0 - nz));
}
fn water_below_beam(w: WaterAt) -> vec3f {
  let high = max(dot(w.up, w.sun), 0.0);
  return w.beam * high * (1.0 - fresnel(high, w.ior)) + 0.94 * w.sky;
}
// The slope of the path under water of light that meets the flat surface at this cosine.
fn water_below_cos(c: f32, ior: f32) -> f32 { return sqrt(max(1.0 - (1.0 - c * c) / (ior * ior), 0.05)); }

// What leaves a point of the surface toward an eye above it, and the share of the bed's own light that still comes through.
fn water_above(w: WaterAt, toEye: vec3f) -> WaterSeen {
  let east = water_east(w.up);
  let north = cross(w.up, east);
  sky_now = w.sky / WATER_PI;
  let half_ = 0.5 * w.spread;
  let m = water_mirror(w.up, w.normal, -toEye, vec3f(half_, half_, 0.0), w.ior, w.sun, w.beam, vec3f(1.0), SUN_DISC_RAD, east, north);
  let mirrored = m.w;
  let downCos = water_below_cos(max(dot(w.up, w.sun), 0.05), w.ior);
  let outCos = water_below_cos(max(dot(w.up, toEye), 0.05), w.ior);
  let lets = exp(-w.extinction * w.depthM * (1.0 / downCos + 1.0 / outCos));
  let body = w.deep * water_below_beam(w) / WATER_PI * (1.0 - mirrored) / (w.ior * w.ior) * (1.0 - lets);
  var light = m.rgb + body;
  var through = (1.0 - mirrored) * lets;
  let cover = clamp(w.foam, 0.0, 1.0);
  light = mix(light, water_froth(w, w.normal), cover);
  through *= 1.0 - cover;
  let ice = clamp(w.ice, 0.0, 1.0);
  light = mix(light, water_floe(w), ice);
  through *= 1.0 - ice;
  return WaterSeen(light, through);
}

// The same surface from under it: a bright circle of sky above, and beyond it the water mirrored in itself. eyeM is the length of water to the eye.
fn water_under(w: WaterAt, toEye: vec3f, eyeM: f32) -> WaterSeen {
  let d = -toEye;
  var n = w.normal;
  if (dot(n, d) < 0.0) { n = -n; }
  let c = clamp(dot(n, d), 0.0, 1.0);
  let back = fresnel(c, 1.0 / w.ior);
  let inside = w.deep * water_below_beam(w) / WATER_PI;
  var light = back * inside;
  if (back < 1.0) {
    let exit_ = refract(d, -n, w.ior);
    var through = w.sky / WATER_PI;
    let wide = 0.0033 + 1.2 * sqrt(0.5 * w.spread);
    let off = 1.0 - dot(exit_, w.sun);
    if (off < 12.0 * wide * wide) { through += w.beam * exp(-off / (wide * wide)) / (WATER_PI * wide * wide); }
    light += (1.0 - back) * w.ior * w.ior * through * (1.0 - clamp(w.ice, 0.0, 1.0));
  }
  light = mix(light, inside, clamp(w.foam, 0.0, 1.0) * 0.5);
  let keep = exp(-w.extinction * eyeM);
  return WaterSeen(light * keep + inside * (1.0 - keep), vec3f(0.0));
}
