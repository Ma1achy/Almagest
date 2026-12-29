// The inside of a giant (deep/march.wgsl drew it) over what the trace drew behind it, for the eye is in it or close over it.
struct DeepSeen { size: vec2f, part: f32, omega: f32, focal: f32, pad0: f32, pad1: f32, pad2: f32 }   // part: how far it has taken over from the ball drawn from space; omega: solid angle of the middle pixel, times the light that the picture is told over
@group(0) @binding(0) var<uniform> deep_seen: DeepSeen;
@group(0) @binding(1) var deep_drawn: texture_2d_array<f32>;
@group(0) @binding(2) var behind_light: texture_2d<u32>;
@group(0) @binding(3) var behind_through: texture_2d<f32>;
@group(0) @binding(4) var behind_dist: texture_2d<f32>;
@group(0) @binding(5) var over_light: texture_storage_2d<r32uint, write>;
@group(0) @binding(6) var over_through: texture_storage_2d<rgba8unorm, write>;
@group(0) @binding(7) var over_dist: texture_storage_2d<r32float, write>;
@compute @workgroup_size(8, 8)
fn deep_over(@builtin(global_invocation_id) place: vec3u) {
  let id = place.xy;
  if (any(vec2f(id) >= deep_seen.size)) { return; }
  let part = deep_seen.part;
  let l = textureLoad(deep_drawn, id, 0, 0);
  let t = textureLoad(deep_drawn, id, 1, 0);
  let len = length(vec3f((vec2f(id) + 0.5 - 0.5 * deep_seen.size) / deep_seen.focal, 1.0));
  let pass_on = mix(vec3f(1.0), t.rgb, part);
  let behind = unpack_light(textureLoad(behind_light, id, 0).x);
  let through = textureLoad(behind_through, id, 0).rgb * pass_on;
  textureStore(over_light, id, vec4u(pack_light(behind * pass_on + part * l.rgb * deep_seen.omega / (len * len * len)), 0u, 0u, 0u));
  textureStore(over_through, id, vec4f(through, 1.0 - dot(through, vec3f(1.0 / 3.0))));
  textureStore(over_dist, id, vec4f(select(textureLoad(behind_dist, id, 0).x, l.w, part > 0.5 && t.w < 0.5), 0.0, 0.0, 0.0));
}
