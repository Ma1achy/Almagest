// Contact shadows: the last bit of the way to the strongest sun, walked in the picture that is already joined. The sun view (light/view.wgsl) starts off a surface by some of its texels, or that
// surface would shade itself, so the foot of a stem, the crack under a ledge and what is thinner than a texel throw nothing there. This walks as far as that view is blind, and a few texels on;
// what it shades twice is dark already. How much of a pixel's light is that sun's comes beside the light (join.wgsl): only that is taken away, never the sky's.
// Follows on packed-light, body/light, body/air, light/view-struct and light/view. COUNTS: 5 reads a sunlit pixel, and at most 24 more where the way is longer than a pixel.
struct Eye { size: vec2f, focal: f32, near: f32, top: f32, height: f32, white: f32, pad1: f32, sea: vec4f }
struct View { size: vec2f, focal: f32, omega: f32, balls: u32, sources: u32, near: f32, pad: f32, sea: vec4f }   // as in item-light.wgsl: what the air asks
@group(0) @binding(0) var<uniform> eye: Eye;
@group(0) @binding(12) var<uniform> view: View;
@group(0) @binding(13) var<uniform> sun_view: SunView;
@group(0) @binding(14) var sun_depth: texture_depth_2d_array;
@group(0) @binding(16) var sun_near: sampler_comparison;
@group(1) @binding(0) var joined_light: texture_2d<u32>;
@group(1) @binding(1) var joined_through: texture_2d<f32>;
@group(1) @binding(2) var joined_dist: texture_2d<f32>;    // km
@group(1) @binding(4) var joined_sun: texture_2d<f32>;     // the sun's part of each pixel
@group(1) @binding(3) var out_light: texture_storage_2d<r32uint, write>;

const TOUCH_STEPS = 24u;
const TOUCH_PIXELS = 48.0;   // no way is walked farther on the screen
fn touch_ray(q: vec2f) -> vec3f { return vec3f((q - 0.5 * eye.size) / eye.focal, -1.0); }
fn touch_far(q: vec2i) -> f32 { return 1000.0 * textureLoad(joined_dist, clamp(q, vec2i(0), vec2i(eye.size) - 1), 0).x; }
// The place seen in a pixel, m from the eye.
fn touch_place(q: vec2i) -> vec3f { return normalize(touch_ray(vec2f(q) + 0.5)) * touch_far(q); }
// The normal of what is seen, from the nearer neighbour each way: over an edge the other one is another thing.
fn touch_normal(q: vec2i, p: vec3f) -> vec3f {
  let r = touch_place(q + vec2i(1, 0)) - p; let l = p - touch_place(q - vec2i(1, 0));
  let d = touch_place(q + vec2i(0, 1)) - p; let u = p - touch_place(q - vec2i(0, 1));
  let n = cross(select(l, r, dot(r, r) < dot(l, l)), select(u, d, dot(d, d) < dot(u, u)));
  return normalize(select(n, -n, dot(n, p) > 0.0) + vec3f(0.0, 0.0, 1e-20));
}
// Share of a light that gets to p through what the picture shows close by. way: to the light; reach: m; at: the pixel.
fn touch_share(p: vec3f, way: vec3f, reach: f32, at: vec2i) -> f32 {
  var long = reach;
  if (way.z > 0.0) { long = min(long, 0.5 * -p.z / way.z); }
  let e = p + way * long;
  let a = p.xy / -p.z * eye.focal + 0.5 * eye.size;
  let line = e.xy / -e.z * eye.focal + 0.5 * eye.size - a;
  let pixels = length(line);
  if (pixels < 1.5) { return 1.0; }
  let most = min(1.0, TOUCH_PIXELS / pixels);
  let steps = min(u32(ceil(pixels * most)), TOUCH_STEPS);
  let footprint = length(p) / eye.focal;
  var share = 1.0;
  var last = at;
  var run = 0.0;       // m that the ray has been behind something without a break
  let stride = pixels * most / f32(steps) * footprint;
  for (var i = 1u; i <= steps; i++) {
    let s = most * f32(i) / f32(steps);
    let q = vec2i(floor(a + line * s));
    if (any(q < vec2i(0)) || any(q >= vec2i(eye.size))) { break; }
    if (all(q == last)) { continue; }
    last = q;
    // Along the screen 1 / z runs straight. How far behind what is seen there the ray passes, m.
    let z = 1.0 / mix(1.0 / p.z, 1.0 / e.z, s);
    let ray = touch_ray(vec2f(q) + 0.5);
    let behind = -z * length(ray) - touch_far(q);
    let gone = length(ray * -z - p);
    // The surface itself rises towards the eye by less than this. Nothing tells how thick a thing is: it is taken as about as thick as it is wide along the way, so that a stem before the
    // ray throws no shadow behind itself, and a ledge does.
    let least = 0.3 * footprint + 0.01 * gone;
    run = select(0.0, run + stride, behind > least);
    let thick = footprint + 0.7 * run;
    if (behind > least && behind < thick) { share = min(share, 1.0 - smoothstep(least, 2.0 * least, behind) * (1.0 - smoothstep(0.75, 1.0, s))); }
    if (share < 0.02) { return 0.0; }
  }
  return share;
}
// How far the sun view is blind at p, m, and three texels on.
fn touch_reach(p: vec3f, up: f32) -> f32 {
  for (var k = 0u; k < 3u; k++) {
    let square = sun_view.squares[k];
    let at = vec2f(dot(p, sun_view.x), dot(p, sun_view.y)) - square.xy;
    if (max(abs(at.x), abs(at.y)) < 0.97 * square.w) {
      let texel = 2.0 * square.w / SUN_TEXELS;
      return texel * (3.0 + (0.7 + 1.5 * sqrt(max(1.0 - up * up, 0.0))) / max(up, 0.15));
    }
  }
  return 0.0;
}
// The sun's part of a pixel in each band, from its part in the second: beam over sky, by the air there. Without air all else is as grey as the sun's light.
fn touch_parts(p: vec3f, part: f32) -> vec3f {
  let b = balls[u32(sun_view.most.y)];
  if (!has_air(u32(sun_view.most.y))) { return vec3f(part); }
  let from_ = p / 1000.0 - b.dir * b.dist;
  let up = normalize(from_);
  let h = max(length(from_) - b.radius, 0.0);
  let l = light_at(BodyPoint(b.id, up, -1.0, h), sun_view.src);
  let ratio = l.whole * air_beam(h, dot(up, l.dir), b.radius) / max(l.soft * air_sky(h, dot(up, l.dir)) * select(vec3f(1.0), heaps_share(), heaps_there(u32(sun_view.most.y))), vec3f(1e-30));
  let odds = part / (1.0 - part) * ratio / max(ratio.y, 1e-30);
  return odds / (vec3f(1.0) + odds);
}

@compute @workgroup_size(8, 8) fn touch(@builtin(global_invocation_id) id: vec3u) {
  let q = vec2u(id.x, id.y + u32(eye.top));
  if (id.y >= u32(eye.height) || any(vec2f(q) >= eye.size)) { return; }
  let word = textureLoad(joined_light, q, 0).x;
  let through = textureLoad(joined_through, q, 0);
  let far = textureLoad(joined_dist, q, 0).x;
  let part = textureLoad(joined_sun, q, 0).x;
  var out = word;
  if (sun_view.src != 0xffffffffu && all(through.rgb <= vec3f(0.0)) && part > 0.035 && far > 0.0 && far < 1.4) {
    let at = vec2i(q);
    let p = touch_place(at);
    let n = touch_normal(at, p);
    let up = dot(n, sun_view.z);
    if (up > 0.02) {
      let share = touch_share(p, sun_view.z, touch_reach(p, up), at);
      if (share < 1.0) { out = pack_light(unpack_light(word) * (vec3f(1.0) - (1.0 - share) * touch_parts(p, part))); }
    }
  }
  textureStore(out_light, q, vec4u(out, 0u, 0u, 0u));
}
