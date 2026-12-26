// Join: the spheres' three planes with the light of the things put in, and what they hide taken out (light.wgsl made that light).
// Where nothing stands the spheres' words go through untouched. Follows on packed-light, body/light, light/view-struct, light/view and
// one of two texts that give `thing_shown` and `points_on`: no-points.wgsl, or points-join.wgsl when something is so far that it is a point.
struct Eye { size: vec2f, focal: f32, near: f32, top: f32, height: f32, white: f32, all: f32, sea: vec4f }
@group(1) @binding(0) var<uniform> eye: Eye;
@group(1) @binding(1) var body_light: texture_2d<u32>;
@group(1) @binding(2) var body_through: texture_2d<f32>;
@group(1) @binding(3) var body_dist: texture_2d<f32>;
@group(1) @binding(4) var seen_what: texture_multisampled_2d<u32>;
@group(1) @binding(5) var seen_depth: texture_depth_multisampled_2d;
@group(1) @binding(6) var layer_light: texture_storage_2d<r32uint, write>;
@group(1) @binding(7) var layer_through: texture_storage_2d<rgba8unorm, write>;
@group(1) @binding(8) var layer_dist: texture_storage_2d<r32float, write>;
// The fourth storage texture here: more than four no device has to give.
@group(1) @binding(14) var layer_sun: texture_storage_2d<r32float, write>;   // the strongest sun's part of the light, second band, for touch.wgsl; one texel where that does not run
@group(1) @binding(9) var<storage, read> strip_light: array<u32>;
@group(1) @binding(13) var water_mirror: texture_2d<u32>;

@group(0) @binding(0) var<uniform> sun_view: SunView;
@group(0) @binding(5) var sun_depth: texture_depth_2d_array;
@group(0) @binding(6) var sun_near: sampler_comparison;

// The share of its light that bare ground keeps in the shadow of things, while the trace of the spheres does not ask for it itself (engine/body/thingsun.ts; its shader is still being
// made, or was refused): `most.z` is 1 then and only then, so that no light is taken twice. The strongest sun's part is worked out again here as for level ground, which
// is only right without air, and in light that is sent back, not given off.
fn ground_keeps(p: vec3f) -> f32 {
  if (sun_view.most.z < 0.5) { return 1.0; }
  let b = balls[u32(sun_view.most.y)];
  let up = normalize(p / 1000.0 - b.dir * b.dist);
  let share = view_share(p, up, sun_view.src);
  if (share >= 1.0) { return 1.0; }
  var all = 0.0;
  var one = 0.0;
  for (var k = 0u; k < min(arrayLength(&sources), 8u); k++) {
    let l = light_at(BodyPoint(b.id, up, 0.0, 0.0), k);
    let e = dot(l.light, vec3f(1.0)) * max(dot(up, l.dir), 0.0);
    all += e;
    if (k == sun_view.src) { one = e; }
  }
  return 1.0 - (1.0 - share) * one / max(all, 1e-30);
}

@compute @workgroup_size(8, 8) fn items_join(@builtin(global_invocation_id) id: vec3u) {
  let q = vec2u(id.x, id.y + u32(eye.top));
  if (id.y >= u32(eye.height) || any(vec2f(q) >= eye.size)) { return; }
  let word = textureLoad(body_light, q, 0).x;
  let passes = textureLoad(body_through, q, 0);
  // Of the ground's light, how much is the strongest sun's; not said while the trace does not ask for the shade of things.
  let straight = select(passes.a, 0.0, passes.a >= 0.999);
  let far = textureLoad(body_dist, q, 0).x;
  var count = 0.0;
  var depth = 0.0;
  var films = 0.0;   // as light.wgsl has them: what is behind is seen through them
  for (var s = 0; s < 4; s++) {
    let what = textureLoad(seen_what, vec2i(id.xy), s);
    if (what.x == 0u) { continue; }
    if ((what.z & 32768u) != 0u) { films += 1.0; continue; }
    count += 0.25 * thing_shown(what.x);
    depth = max(depth, textureLoad(seen_depth, vec2i(id.xy), s));
  }
  if (films > 0.0) { count = min(count * 4.0 / max(4.0 - films, 1.0), 1.0); }
  let clear = pow(0.95, films);
  let ray = vec3f((vec2f(q) + 0.5 - 0.5 * eye.size) / eye.focal, -1.0);
  var keeps = 1.0;
  // Only where the ground covers the pixel whole: over the edge there is no one place.
  if (count < 1.0 && far > 0.0 && far < 4.0 && all(passes.rgb <= vec3f(0.0))) { keeps = ground_keeps(normalize(ray) * far * 1000.0); }
  let point = points_on(vec2i(id.xy), eye.white);
  if (count == 0.0 && films == 0.0 && point.hides <= 0.0) {
    // Beams in mist take light away and hide nothing.
    let same = keeps >= 1.0 && all(point.light == vec3f(0.0));
    textureStore(layer_light, q, vec4u(select(pack_light(max(unpack_light(word) * keeps + point.light, vec3f(0.0))), word, same), 0u, 0u, 0u));
    textureStore(layer_through, q, passes);
    textureStore(layer_sun, q, vec4f(straight, 0.0, 0.0, 0.0));
    textureStore(layer_dist, q, vec4f(far, 0.0, 0.0, 0.0));
    return;
  }
  let t = eye.near / max(depth, 1e-37) * length(ray) / 1000.0;
  let nearer = count > 0.0 && (far <= 0.0 || t < far);
  let left = passes.rgb * max(1.0 - count - point.hides, 0.0) * clear;
  let at = 2u * (id.y * u32(eye.size.x) + q.x);
  let own = strip_light[at];
  var light = unpack_light(word) * keeps * max(select(1.0, 1.0 - count, nearer) - point.before, 0.0) * clear;
  if (!nearer && count > 0.0 && far > 0.0) {
    // It stands in water: the light from within the water that comes from behind it is gone. In deep water that is what its depth leaves, over a bed near by all of it.
    let u = under_at(vec2i(q));
    if (u.lets > 0.0) { light = max(light - count * unpack_light(u.within) * (1.0 - (1.0 - under_leaves(eye.sea.rgb, (t - far) * 1000.0, u)) * (1.0 - under_leaves(eye.sea.rgb, u.bed, u))), vec3f(0.0)); }
  }
  if (own != 0u) { light += unpack_light(own) * max(1.0 - point.over, 0.0); }
  light += point.light;
  textureStore(layer_light, q, vec4u(pack_light(max(light, vec3f(0.0))), 0u, 0u, 0u));
  // Nobody reads the share hidden where a thing is nearest: there it says what a sound meets (senses.wgsl).
  let heard = strip_light[at + 1u] & 7u;
  textureStore(layer_through, q, vec4f(left, select(1.0 - dot(left, vec3f(1.0 / 3.0)), f32(heard) / 255.0, nearer)));
  let ground_kept = keeps * max(select(1.0, 1.0 - count, nearer) - point.before, 0.0) * clear;
  let sunny = straight * unpack_light(word).y * ground_kept + bitcast<f32>(strip_light[2u * u32(eye.all) + at / 2u]) * max(1.0 - point.over, 0.0);
  textureStore(layer_sun, q, vec4f(clamp(sunny / max(light.y, 1e-30), 0.0, 0.99), 0.0, 0.0, 0.0));
  textureStore(layer_dist, q, vec4f(select(select(far, point.km, far <= 0.0), t, nearer), 0.0, 0.0, 0.0));
}
