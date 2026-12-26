// A map of a world on the world itself, over the finished picture (engine/gpu/world-map.ts). Its colours are labels, not light: they come from the flat map, in its steps.
struct Laid {
  size: vec2f, focal: f32, share: f32,   // the picture, pixels; how much of the map covers it
  middle: vec3f, radius: f32,            // of the ball from the eye, km: right, down, back
  x: vec3f, slack: f32,                  // the ball's own axes on those of the picture; how far off its round what is seen may lie, radii
  y: vec3f, spare_y: f32,
  z: vec3f, spare_z: f32,
}
@group(0) @binding(0) var<uniform> laid: Laid;
@group(0) @binding(1) var way: texture_2d<f32>;      // km along the ray, 0: nothing
@group(0) @binding(2) var flat_map: texture_2d<f32>; // north up, as wide as twice its height
const PI_M = 3.14159265;

@vertex fn map_full(@builtin(vertex_index) k: u32) -> @builtin(position) vec4f {
  return vec4f(f32((k << 1u) & 2u) * 2.0 - 1.0, 1.0 - f32(k & 2u) * 2.0, 0.0, 1.0);
}
@fragment fn map_over(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let n = vec2f(textureDimensions(way));
  let km = textureLoad(way, vec2i(clamp(pos.xy / laid.size * n, vec2f(0.0), n - 1.0)), 0).x;
  let p = normalize(vec3f((pos.xy - 0.5 * laid.size) / laid.focal, -1.0)) * km - laid.middle;
  let r = length(p);
  // Its ground, its clouds and its sea lie near its round; a moon before it does not, and neither does the sky.
  if (km <= 0.0 || abs(r / laid.radius - 1.0) > laid.slack) { discard; }
  let d = vec3f(dot(p, laid.x), dot(p, laid.y), dot(p, laid.z)) / r;
  let u = vec2f(atan2(d.y, d.x) / (2.0 * PI_M) + 0.5, 0.5 - asin(clamp(d.z, -1.0, 1.0)) / PI_M);
  let m = vec2f(textureDimensions(flat_map));
  return vec4f(textureLoad(flat_map, vec2i(clamp(u * m, vec2f(0.0), m - 1.0)), 0).rgb, laid.share);
}
