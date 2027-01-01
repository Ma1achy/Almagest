// #import ../../../../core/math/integration/ray-step.wgsl
// #import ../../../../core/random/gradient.wgsl
// #import ../noise.wgsl
// source: 5e7786bb6 kinds/cosmos/birth-disc/belts/boiled.wgsl after photoreal/tools/objects/planet-discs-3/proplyd.py; astronomical units. Its disc is drawn by the march of the other discs
const BOILED_STEPS: u32 = 400u;

struct BoiledRay { from_star: vec3f, way: vec3f, at: f32, end: f32, seed: f32, reads: u32 }
var<private> boiled_rays: array<BoiledRay, CUSTOM_VOLS>;
var<private> boiled_steps: u32;
fn boiled_begin() { boiled_steps = 0u; }
fn boiled_reading(reading: u32) -> u32 { return select(0u, boiled_steps, reading == 2u); }
fn boiled_row(primOff: u32) -> u32 { return bitcast<vec4u>(prim_data[primOff + 3u]).w; }

fn boiled_span(slot: u32, primOff: u32, frameRay: vec3f, eyeF: vec3f, opaqueM: f32, seed: f32) -> vec2f {
  let row = boiled_row(primOff);
  let sun = volume_store[row];
  let place = volume_store[row + 1u];
  let au = volume_store[row + 6u].w;
  let from_star = (eyeF - place.xyz) * (prim_data[primOff + 1u].x / au);
  let from_middle = from_star + 0.42 * place.w * sun.xyz;
  let reach = 0.62 * place.w + 1.7 * sun.w;
  let b = dot(from_middle, frameRay);
  let past = from_middle - b * frameRay;
  let half2 = reach * reach - dot(past, past);
  if (half2 <= 0.0) { return vec2f(1.0, 0.0); }
  let near = max(-b - sqrt(half2), 1e-3);
  let end = min(-b + sqrt(half2), opaqueM / au);
  if (!(end > near)) { return vec2f(1.0, 0.0); }
  boiled_rays[slot] = BoiledRay(from_star, frameRay, near, end, seed, 0u);
  return vec2f(near, end) * au;
}

// how far a place lies outside the front, by the front's own width there: round towards the hot star, drawn out to a tail behind
fn boiled_outside(along: f32, aside: f32, wide: f32, tail: f32) -> f32 {
  if (along > 0.0) { return sqrt(along * along + aside * aside) / wide - 1.0; }
  let s = -along / tail;
  if (s >= 1.0) { return 1.0 + s; }
  let here = wide * pow(max(1.0 - pow(max(s, 0.0), 1.7), 0.0), 1.25) * (1.0 + 0.3 * s * (1.0 - s));
  return aside / max(here, 0.02 * wide) - 1.0;
}

fn boiled_go(slot: u32, primOff: u32, toM: f32, last: bool) -> VolumePart {
  let row = boiled_row(primOff);
  let sun = volume_store[row].xyz;
  let wide = volume_store[row].w;
  let tail = volume_store[row + 1u].w;
  let au = volume_store[row + 6u].w;
  let takes = volume_store[row + 6u].rgb;
  let key = i32(volume_store[row + 2u].w);
  let disc = volume_store[row + 3u].w;
  var ray = boiled_rays[slot];
  let to = min(toM / au, ray.end);
  var through = vec3f(1.0);
  var light = vec3f(0.0);
  var reads = 0u;
  while (ray.at < to) {
    let here = ray.from_star + ray.at * ray.way;
    let along0 = dot(here, sun);
    let out0 = boiled_outside(along0, sqrt(max(dot(here, here) - along0 * along0, 0.0)), wide, tail);
    var ds = clamp(0.22 * abs(out0), 0.014, 0.12) * wide;
    ds = max(ds, 0.02 * (ray.end - ray.at) * f32(ray.reads > 3u * BOILED_STEPS / 4u));
    ds = min(ray_step(ray.at, ds, 0.0), max(to - ray.at, RAY_LEAST_SHARE * abs(ray.at)));
    let p = ray.from_star + (ray.at + ds * fract(ray.seed + f32(ray.reads) * 0.61803399)) * ray.way;
    ray.at += ds;
    ray.reads += 1u;
    boiled_steps += 1u;
    let r = length(p) + 1e-6;
    let along = dot(p, sun);
    let aside = sqrt(max(r * r - along * along, 0.0));
    let rough = fbm(p / wide * 1.1, 4, key);
    let f = boiled_outside(along, aside, wide * (1.0 + (0.09 + 0.16 * clamp(-along / tail, 0.0, 1.0)) * rough), tail);
    let behind = exp(2.2 * min(along, 0.0) / tail);
    if (f >= 2.2) { continue; }
    reads += 1u;
    if (f > 0.0) {
      let facing = clamp((along / r + 0.3) / 1.3, 0.0, 1.0);
      let day = (pow(facing, 1.6) + 0.055 * behind) / wide * exp(0.8 * fbm(vec3f(along / wide * 0.7, aside / wide * 3.0 + rough, atan2(p.y, p.z) * 1.3), 4, key + 9));
      let shone = 7.0 * exp(-7.0 * f) * volume_store[row + 2u].rgb + 6.1 * (1.0 - exp(-30.0 * f)) * exp(-5.2 * f) * volume_store[row + 3u].rgb + 38.0 * exp(-38.0 * f) * volume_store[row + 4u].rgb;
      light += through * shone * day * ds;
      continue;
    }
    let depth = takes / wide * pow(min(disc / r, 1.0), 1.2) * exp(1.3 * rough) * ds;
    let taken = select(depth, 1.0 - exp(-depth), depth > vec3f(1e-3));
    let glow = 0.13 / wide * exp(14.0 * f) * (0.25 + 0.75 * behind) * ds * volume_store[row + 4u].rgb;
    light += through * (glow + taken * 0.55 * volume_store[row + 5u].rgb / (r * r + 9.0));
    through *= 1.0 - taken;
  }
  boiled_rays[slot] = ray;
  return VolumePart(light, through, reads);
}
