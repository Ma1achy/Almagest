// What clouds do to the light on its way down; rings are in light_at already (body/ring.wgsl). Places are from the ball's centre on the view's axes, km.
// Where the cloud passes are off, or a sun is not the one they are lit by, the weather map's mean cover stands in.

// Mean over a texel of the map: x the share of a sun's beam that comes straight through, y the share that comes down at all.
fn mean_cloud(p: vec3f, mu: f32) -> vec2f {
  let c = weather(life_ground(normalize(p)), 0).xyz;
  let clear = (1.0 - 0.8 * c.x) * (1.0 - 0.9 * c.y) * (1.0 - 0.35 * c.z);
  return vec2f(clear, mix(0.45, 1.0, clear));
}
fn shade_pass(p: vec3f, l: vec3f, k: u32) -> f32 {
  if (living.clouds == 0u || k > 0u || living.kind == 1u) { return 1.0; }
  return exp(-min(0.45 * living.veil.g * cloud_depth(p), 60.0));
}
// x: share of the beam that comes straight through; y: share that comes down at all, spread out below cloud (two streams, Meador and Weaver 1980, no loss).
fn cloud_over(p: vec3f, l: vec3f, k: u32) -> vec2f {
  if (living.kind == 1u) { return vec2f(1.0); }
  if (living.clouds == 0u || k > 0u) { return select(mean_cloud(p, 1.0), vec2f(1.0), living.clouds == 0u && living.wind.y > 0.5); }
  let mu = max(dot(normalize(p), l), 0.05);
  // The table holds the depth along the way to the sun; half the light goes on nearly straight.
  let slant = living.veil.g * cloud_depth(p);
  return vec2f(exp(-min(0.5 * slant, 60.0)), 1.0 / (1.0 + 0.11 * slant * mu));
}
// The mirrored sky's clouds: their share there and their light, from the map's mean.
fn cloud_mirror(p: vec3f, r: vec3f, f: Fall) -> vec4f {
  if (living.clouds == 0u && living.wind.y > 0.5) { return vec4f(0.0); }
  let up = normalize(p);
  let c = weather(life_ground(normalize(p + r * min(3.0 / max(dot(up, r), 0.05), 60.0))), 0).xyz;
  let share = clamp(1.0 - (1.0 - 0.8 * c.x) * (1.0 - 0.9 * c.y) * (1.0 - 0.3 * c.z), 0.0, 1.0);
  var light = f.sky / PI_L;
  for (var k = 0u; k < min(view.sources, LIFE_SUNS); k++) { light += f.beams[k] * max(dot(up, f.ways[k]), 0.0) * 0.18; }
  return vec4f(light * living.spent.rgb, share * (1.0 - exp(-4.0 * living.veil.g)));
}
// Light of the suns on the clouds, where the march took one of one unit: the first by its own light, others by what they add to a level layer.
fn cloud_suns(b: Ball, p: vec3f) -> vec3f {
  let up = normalize(p);
  let h = length(p) - b.radius;
  var o = light_at(BodyPoint(b.id, up, -1.0, h), 0u).light;
  let first = max(dot(up, sun_way(BodyPoint(b.id, up, 0.0, h), 0u)), 0.05);
  for (var k = 1u; k < min(view.sources, LIFE_SUNS); k++) { let l = light_at(BodyPoint(b.id, up, -1.0, h), k); o += l.light * min(max(dot(up, l.dir), 0.0) / first, 20.0); }
  return o;
}
fn cloud_place(v: u32) -> f32 { return exp2(f32(v >> 8u) / 16777215.0 * 36.0 - 10.0); }
// #import ./cloud-read.wgsl
// #import ./waves.wgsl
// #import ./giant.wgsl
