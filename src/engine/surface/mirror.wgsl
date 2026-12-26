// Still water, sea and pool alike: the ray that the water sends on (kinds/planet/living/shaders/world.wgsl `mirrored`) goes into what is there. First the picture already drawn, land
// and things by their distance; then the things' own bodies, also those outside the picture (rays.wgsl); where neither is met the sky's light stays, which the
// spheres' trace has put there. Follows on what item-light.wgsl names, on it, and on packed-light. The whole picture is written anew: nothing is read that is written.
@group(0) @binding(5) var<storage, read> pool: array<u32>;   // the list of rays.ts
@group(1) @binding(0) var<uniform> mirror_now: vec4u;   // x: things in the list, y: first row, z: rows
@group(1) @binding(1) var drawn_light: texture_2d<u32>;
@group(1) @binding(2) var drawn_dist: texture_2d<f32>;
@group(1) @binding(3) var water_mirror: texture_2d<u32>;
@group(1) @binding(4) var out_light: texture_storage_2d<r32uint, write>;
@group(1) @binding(5) var body_dist: texture_2d<f32>;   // of the spheres alone
fn ray_count() -> u32 { return min(mirror_now.x, arrayLength(&pool) / RAY_WORDS); }

// The upper edge of what is mirrored may be lost by one step: a 48th of the ray's way on the screen, a little more at its end.
const MIRROR_STEPS = 48u;
const MIRROR_HALVES = 5u;

fn mirror_way(w: u32) -> vec3f { return unfolded(vec2f(f32(w & 4095u), f32((w >> 12u) & 4095u)) / 4095.0 * 2.0 - 1.0); }
// Where a point of view space lies in the picture, pixels.
fn mirror_pixel(p: vec3f) -> vec2f { return p.xy / -p.z * view.focal + 0.5 * view.size; }
fn mirror_len(q: vec2f) -> f32 { return length(vec3f((q - 0.5 * view.size) / view.focal, -1.0)); }

struct InPicture { q: vec2u, share: f32 }
// The ray against the picture's distances, km. Even steps on the screen, where 1 / z is straight.
fn mirror_drawn(p: vec3f, way: vec3f, id: vec2u) -> InPicture {
  var none = InPicture(vec2u(0u), 0.0);
  var end = 20.0;
  if (way.z > 0.0) { end = min(end, 0.98 * -p.z / way.z); }   // stay before the eye
  let e = p + way * end;
  let a = mirror_pixel(p);
  let b = mirror_pixel(e);
  let line = b - a;
  // Cut at the picture's edge.
  var most = 1.0;
  for (var k = 0u; k < 2u; k++) {
    if (line[k] > 0.0) { most = min(most, (view.size[k] - 0.5 - a[k]) / line[k]); }
    if (line[k] < 0.0) { most = min(most, (0.5 - a[k]) / line[k]); }
  }
  let pixels = length(line) * most;
  if (pixels < 1.5) { return none; }
  // The first step is between one and two pixels, each longer than the last, so that what stands at the bank is not passed.
  let grow = max(1.0, log(pixels) / log(f32(MIRROR_STEPS)));
  let own = fract(52.9829189 * fract(0.06711056 * f32(id.x) + 0.00583715 * f32(id.y)));
  var before = 0.0;
  for (var i = 0u; i < MIRROR_STEPS; i++) {
    var s = most * pow((f32(i) + 0.5 + own * 0.5) / f32(MIRROR_STEPS), grow);
    var low = before;
    before = s;
    let hit = mirror_behind(a, line, p.z, e.z, s);
    if (hit <= 0.0) { continue; }
    // Halved until the edge is found; what lies far before the ray there is not met but passed behind.
    for (var k = 0u; k < MIRROR_HALVES; k++) { let mid = 0.5 * (low + s); if (mirror_behind(a, line, p.z, e.z, mid) > 0.0) { s = mid; } else { low = mid; } }
    let q = a + line * s;
    let z = 1.0 / mix(1.0 / p.z, 1.0 / e.z, s);
    let deep = mirror_behind(a, line, p.z, e.z, s);
    let z0 = 1.0 / mix(1.0 / p.z, 1.0 / e.z, low);
    let thick = 2.0 * abs(z - z0) * mirror_len(q) + 0.0003 + 0.004 * abs(z);
    if (deep > thick) { continue; }
    if (textureLoad(water_mirror, vec2u(q), 0).x != 0u) { continue; }   // water does not hide the way of its own ray
    let edge = min(min(q.x, view.size.x - q.x), min(q.y, view.size.y - q.y)) / (0.04 * view.size.y);
    return InPicture(vec2u(q), clamp(edge, 0.0, 1.0));
  }
  return none;
}
// How far the ray is behind what is drawn there, km; 0: before it, or nothing is there.
fn mirror_behind(a: vec2f, line: vec2f, z0: f32, z1: f32, s: f32) -> f32 {
  let q = clamp(a + line * s, vec2f(0.0), view.size - 1.0);
  let at = textureLoad(drawn_dist, vec2u(q), 0).x;
  if (at <= 0.0) { return 0.0; }
  return max(-1.0 / mix(1.0 / z0, 1.0 / z1, s) * mirror_len(q) - at, 0.0);
}

// Light of a thing of the list where the ray meets it: its mean matter in the light there.
fn mirror_thing(h: ThingHit, p: vec3f, way: vec3f) -> vec3f {
  let one = ray_read(h.row * RAY_WORDS);
  let b = balls[one.body];
  let at = p + way * h.t;
  let up = normalize(at / 1000.0 - b.dir * b.dist);
  var it: Head;
  it.x = vec3f(1.0, 0.0, 0.0); it.y = vec3f(0.0, 1.0, 0.0); it.z = vec3f(0.0, 0.0, 1.0);
  it.up = up; it.body = one.body; it.kelvin = 285.0;
  let m = mat_at(one.mat, at, h.n, one.across, Cause(0.0, 0.5, dot(h.n, up), 0.0));
  return item_light(it, m, (at + h.n * one.across) / 1000.0, max(length(at / 1000.0 - b.dir * b.dist) - b.radius, 0.0), way);
}

// The world whose surface or air a place is nearest to.
fn mirror_world(p: vec3f) -> u32 {
  var world = 0u;
  var least = 1e30;
  for (var i = 0u; i < arrayLength(&balls); i++) { let off = abs(length(p - balls[i].dir * balls[i].dist) - balls[i].radius); if (off < least) { least = off; world = i; } }
  return world;
}
// What a world sends up from the place under a normal: its mean ground, in suns and sky.
fn mirror_ground(world: u32, up: vec3f) -> vec3f {
  let b = balls[world];
  if (b.star > 0.5) { return vec3f(0.0); }
  var on = vec3f(0.0);
  for (var k = 0u; k < min(view.sources, 8u); k++) {
    let l = light_at(BodyPoint(world, up, 0.0, 0.0), k);
    let rise = dot(up, l.dir);
    if (has_air(world)) { on += l.light * air_beam(0.0, rise, b.radius) * max(rise, 0.0) + l.soft * air_sky(0.0, rise); } else { on += l.light * max(rise, 0.0); }
  }
  return b.albedo * on / 3.14159265;
}
// Radiance that comes along `way` to a place p, km from the eye, from the open sky or the world below. told: the even sky's light that was drawn there for these shares: what is less than an open place has is hidden there
// by walls, and hides this as well.
fn mirror_open(p: vec3f, way: vec3f, d: vec3f, told: vec3f, shares: vec3f) -> vec3f {
  let world = mirror_world(p);
  let b = balls[world];
  let from_ = p - b.dir * b.dist;
  let r = length(from_);
  let up = from_ / r;
  let along = dot(from_, way);
  let q = along * along - (r - b.radius) * (r + b.radius);
  let hits = along < 0.0 && q > 0.0;
  let t = max(-along - sqrt(max(q, 0.0)), 0.0);
  var seen = vec3f(0.0);
  if (hits) { seen = mirror_ground(world, normalize(from_ + way * t)); }
  let below = mirror_ground(world, up);
  var sky = vec3f(0.0);
  if (has_air(world)) {
    let haze = air_on(b, from_, way, 0.0, select(1e30, t, hits));
    seen = seen * haze.soft + haze.light;
    let h = max(r - b.radius, 0.0);
    for (var k = 0u; k < min(view.sources, 8u); k++) { let l = light_at(BodyPoint(world, up, -1.0, h), k); sky += l.soft * air_sky(h, dot(up, l.dir)); }
  }
  let tilt = 0.5 + 0.5 * dot(normalize(way - d), up);
  let dip = min(b.radius / r, 1.0);
  let even = sky * tilt / 3.14159265 + below * (1.0 - tilt) * dip * dip;
  return seen * clamp(dot(told, vec3f(1.0)) / max(dot(shares * even, vec3f(1.0)), 1e-30), 0.0, 1.0);
}

@compute @workgroup_size(8, 8) fn water_mirrors(@builtin(global_invocation_id) id0: vec3u) {
  let id = vec2u(id0.x, id0.y + mirror_now.y);
  if (id0.y >= mirror_now.z || any(vec2f(id) >= view.size)) { return; }
  let word = textureLoad(drawn_light, id, 0).x;
  let water = textureLoad(water_mirror, id, 0);
  let far = textureLoad(drawn_dist, id, 0).x;
  var out = word;
  // Where a thing stands before the water the pixel is the thing's.
  let own = textureLoad(body_dist, id, 0).x;
  if (water.x != 0u && far > 0.0 && far > own * 0.9999) {
    let root = f32(water.x >> 24u) / 255.0;
    let share = root * root;
    var shares = vec3f(share);
    let q = vec2f(id) + 0.5;
    let len = mirror_len(q);
    let d = vec3f((q - 0.5 * view.size) / view.focal, -1.0) / len;
    let p = d * far;
    let way = mirror_way(water.x);
    let unit_ = view.omega / (len * len * len);
    let seen = mirror_drawn(p, way, id);
    var light = vec3f(0.0);
    var hidden = 0.0;
    if (seen.share > 0.0) {
      let there = mirror_len(vec2f(seen.q) + 0.5);
      let k = there / len;
      light = seen.share * unpack_light(textureLoad(drawn_light, seen.q, 0).x) * k * k * k;
      hidden = seen.share;
    }
    if (hidden < 1.0 && ray_count() > 0u) {
      let world = mirror_world(p);   // whose surface this pixel is on
      let b = balls[world];
      let h = things_hit(p * 1000.0, way, normalize(p - b.dir * b.dist), world, 20000.0);
      if (h.t >= 0.0) { let w = (1.0 - hidden) * h.share; light += w * mirror_thing(h, p * 1000.0, way) * unit_; hidden += w; }
    }
    if (hidden > 0.0) { out = pack_light(max(unpack_light(word) - hidden * unpack_light(water.y), vec3f(0.0)) + shares * light); }
  }
  textureStore(out_light, id, vec4u(out, 0u, 0u, 0u));
}
