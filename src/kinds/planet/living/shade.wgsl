// What clouds do to the light on its way down; rings are in light_at already (kinds/ring/pass.wgsl). Places are from the ball's centre on the view's axes, km.
// Where the cloud passes are off, or a sun is not the one they are lit by, the weather map's mean cover stands in.

// Mean over a texel of the map: x the share of a sun's beam that comes straight through, y the share that comes down at all.
fn mean_cloud(p: vec3f, mu: f32) -> vec2f {
  let c = weather(life_ground(normalize(p)), 0).xyz;
  let clear = (1.0 - 0.8 * c.x) * (1.0 - 0.9 * c.y) * (1.0 - 0.35 * c.z);
  return vec2f(clear, mix(0.45, 1.0, clear));
}
fn shade_pass(p: vec3f, l: vec3f, k: u32) -> f32 {
  if (living.clouds != 1u || k > 0u || living.kind == 1u) { return 1.0; }
  return exp(-min(0.45 * living.veil.g * cloud_depth(p), 60.0));
}
// x: share of the beam that comes straight through; y: share that comes down at all, spread out below cloud (two streams, Meador and Weaver 1980, no loss).
fn cloud_over(p: vec3f, l: vec3f, k: u32) -> vec2f {
  if (living.kind == 1u) { return vec2f(1.0); }
  if (living.clouds != 1u || k > 0u) { return select(mean_cloud(p, 1.0), vec2f(1.0), living.clouds == 0u && living.wind.y > 0.5); }
  let mu = max(dot(normalize(p), l), 0.05);
  // The table holds the depth along the way to the sun; half the light goes on nearly straight.
  let slant = living.veil.g * cloud_depth(p);
  return vec2f(exp(-min(0.5 * slant, 60.0)), 1.0 / (1.0 + 0.11 * slant * mu));
}
// Where the march gives a ray up (kinds/planet/shaders/cloud-march.wgsl: 5.5 / Q2). Its planes hold what is left as halves, which end near a depth of 17: a ray that kept
// nothing is at least this deep. Bands that cloud hardly weakens need that depth; the disc of a sun, a million times brighter than the cloud, needs its nothing.
const CLOUD_ENDS = 34.6;
// What passes the cloud in each band, from what the planes hold.
fn cloud_veil(kept: f32) -> vec3f {
  let depth = mix(CLOUD_ENDS, -log(clamp(kept, 6e-8, 1.0)), smoothstep(6e-8, 2e-6, kept));
  return exp(-depth * living.veil.rgb);
}
// The clouds that water mirrors: their light, what passes them, and how far they are. In the picture they are the ones that are drawn; beside it the map's
// mean, lit as it is over there and not as it is here: a dark cloud over the eye does not darken the whole sky.
struct Mirrored { light: vec3f, veil: vec3f, place: f32 }
// spread: of the slopes that are not drawn, one way: they mirror a patch of the sky twice as wide, longer upwards than across.
fn cloud_mirror(b: Ball, p: vec3f, r: vec3f, spread: f32, f: Fall) -> Mirrored {
  var o = Mirrored(vec3f(0.0), vec3f(1.0), 1e30);
  if (living.clouds == 0u && living.wind.y > 0.5) { return o; }
  let up = normalize(p);
  let ru = max(dot(up, r), 0.05);
  var drawn = 0.0;
  if (living.clouds == 1u && r.z < -0.05) {
    let uv = 0.5 + r.xy / -r.z * view.focal / view.size;
    let rim = min(min(uv.x, 1.0 - uv.x), min(uv.y, 1.0 - uv.y));
    drawn = smoothstep(0.0, 0.1, rim);
    if (drawn > 0.0) {
      let across = vec2f(textureDimensions(t_cloud_place));
      let wide = max(2.0 * spread * view.focal / view.size, 1.0 / across);
      let rise = normalize(vec2f(up.x, up.y) + vec2f(0.0, 1e-6));   // up on the picture
      let side = vec2f(-rise.y, rise.x);
      var v = vec4f(0.0);
      var place = vec2f(0.0);
      for (var i = 0u; i < 5u; i++) {
        let o = array<vec2f, 5>(vec2f(0.0), vec2f(0.35, 1.0), vec2f(-0.35, 0.5), vec2f(0.2, -0.5), vec2f(-0.2, -1.0))[i];
        let at = clamp(uv + (side * o.x + rise * o.y) * wide, 0.5 / across, 1.0 - 0.5 / across);
        let one = textureSampleLevel(t_cloud, smooth_wrap, at, 0, 0.0);
        v += 0.2 * one;
        let much = max(1.0 - one.a, 0.0);
        place += much * vec2f(cloud_place(textureLoad(t_cloud_place, vec2u(at * across), 0).x), 1.0);
      }
      o.veil = cloud_veil(v.a);
      if (place.y > 1e-4) { o.place = place.x / place.y; o.light = v.rgb * cloud_suns(b, p + r * o.place) * (1.0 - o.veil) / max(1.0 - v.a, 1e-4) * living.spent.rgb; }
    }
  }
  if (drawn >= 1.0) { return o; }
  let away = min(1.5 / ru, 40.0);
  let q = p + r * away;
  let there = normalize(q);
  let c = weather(life_ground(there), 0).xyz;
  let share = clamp(1.0 - (1.0 - 0.8 * c.x) * (1.0 - 0.9 * c.y) * (1.0 - 0.3 * c.z), 0.0, 1.0) * (1.0 - exp(-4.0 * living.veil.g));
  var light = 0.5 * f.sky / PI_L;
  for (var k = 0u; k < min(view.sources, LIFE_SUNS); k++) {
    let l = light_at(BodyPoint(b.id, there, -1.0, 1.0), k);
    let mu = max(dot(there, l.dir), 0.0);
    light += l.light * air_beam(1.0, mu, b.radius) * life_down(1.0, mu) * mu * cloud_over(q, l.dir, k).y / PI_L;
  }
  o.light = mix(light * living.spent.rgb * share, o.light, drawn);
  o.veil = mix(vec3f(1.0 - share), o.veil, drawn);
  o.place = min(mix(away, min(o.place, 200.0), drawn), 200.0);
  return o;
}
// Light of the suns on the clouds, where the march took one of one unit: the first by its own light, others by what they add to a level layer.
fn cloud_suns(b: Ball, p: vec3f) -> vec3f {
  let up = normalize(p);
  let h = length(p) - b.radius;
  var o = vec3f(0.0);
  let first = max(dot(up, sun_way(BodyPoint(b.id, up, 0.0, h), 0u)), 0.05);
  for (var k = 0u; k < max(min(view.sources, LIFE_SUNS), 1u); k++) { let l = light_at(BodyPoint(b.id, up, -1.0, h), k); if (k == 0u) { o = l.light; continue; } o += l.light * min(max(dot(up, l.dir), 0.0) / first, 20.0); }
  return o;
}
fn cloud_place(v: u32) -> f32 { return exp2(f32(v >> 8u) / 16777215.0 * 36.0 - 10.0); }
// #import ./air/cloud-read.wgsl
// #import ./sea/waves.wgsl
// #import ./sea/water.wgsl
// #import ./giants/model.wgsl
