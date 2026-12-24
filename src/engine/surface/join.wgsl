// Join: the spheres' three planes with the light of the things put in, and what they hide taken out (light.wgsl made that light).
// Where nothing stands the spheres' words go through untouched.
struct Eye { size: vec2f, focal: f32, near: f32, top: f32, height: f32, pad0: f32, pad1: f32 }
@group(0) @binding(0) var<uniform> eye: Eye;
@group(0) @binding(1) var body_light: texture_2d<u32>;
@group(0) @binding(2) var body_through: texture_2d<f32>;
@group(0) @binding(3) var body_dist: texture_2d<f32>;
@group(0) @binding(4) var seen_what: texture_multisampled_2d<u32>;
@group(0) @binding(5) var seen_depth: texture_depth_multisampled_2d;
@group(0) @binding(6) var layer_light: texture_storage_2d<r32uint, write>;
@group(0) @binding(7) var layer_through: texture_storage_2d<rgba8unorm, write>;
@group(0) @binding(8) var layer_dist: texture_storage_2d<r32float, write>;
@group(0) @binding(9) var<storage, read> strip_light: array<u32>;

@compute @workgroup_size(8, 8) fn items_join(@builtin(global_invocation_id) id: vec3u) {
  let q = vec2u(id.x, id.y + u32(eye.top));
  if (id.y >= u32(eye.height) || any(vec2f(q) >= eye.size)) { return; }
  let word = textureLoad(body_light, q, 0).x;
  let passes = textureLoad(body_through, q, 0);
  let far = textureLoad(body_dist, q, 0).x;
  var count = 0.0;
  var depth = 0.0;
  for (var s = 0; s < 4; s++) {
    if (textureLoad(seen_what, vec2i(id.xy), s).x == 0u) { continue; }
    count += 0.25;
    depth = max(depth, textureLoad(seen_depth, vec2i(id.xy), s));
  }
  if (count == 0.0) {
    textureStore(layer_light, q, vec4u(word, 0u, 0u, 0u));
    textureStore(layer_through, q, passes);
    textureStore(layer_dist, q, vec4f(far, 0.0, 0.0, 0.0));
    return;
  }
  let p = (vec2f(q) + 0.5 - 0.5 * eye.size) / eye.focal;
  let t = eye.near / max(depth, 1e-37) * sqrt(1.0 + dot(p, p)) / 1000.0;
  let nearer = far <= 0.0 || t < far;
  let left = passes.rgb * (1.0 - count);
  let own = strip_light[id.y * u32(eye.size.x) + q.x];
  var light = unpack_light(word) * select(1.0, 1.0 - count, nearer);
  if (own != 0u) { light += unpack_light(own); }
  textureStore(layer_light, q, vec4u(pack_light(light), 0u, 0u, 0u));
  textureStore(layer_through, q, vec4f(left, 1.0 - dot(left, vec3f(1.0 / 3.0))));
  textureStore(layer_dist, q, vec4f(select(far, t, nearer), 0.0, 0.0, 0.0));
}
