// The depth of the spheres and their ground, where they cover a pixel whole, before the things are drawn. Elsewhere nothing is in the way.
struct Eye { size: vec2f, focal: f32, near: f32, top: f32, height: f32, pad0: f32, pad1: f32 }
@group(0) @binding(0) var<uniform> eye: Eye;
@group(0) @binding(1) var body_through: texture_2d<f32>;
@group(0) @binding(2) var body_dist: texture_2d<f32>;
@group(0) @binding(3) var water_mirror: texture_2d<u32>;

@vertex fn ground_corner(@builtin(vertex_index) v: u32) -> @builtin(position) vec4f {
  return vec4f(f32(v & 1u) * 4.0 - 1.0, f32(v >> 1u) * 4.0 - 1.0, 0.0, 1.0);
}
@fragment fn ground_depth(@builtin(position) at: vec4f) -> @builtin(frag_depth) f32 {
  let q = vec2i(at.xy + vec2f(0.0, eye.top));
  // Water hides nothing by itself: what stands in it is before its bed.
  let t = textureLoad(body_dist, q, 0).x * 1000.0 + under_at(q).bed;
  let passes = textureLoad(body_through, q, 0).rgb;
  if (textureLoad(body_dist, q, 0).x <= 0.0 || any(passes > vec3f(0.0))) { return 0.0; }
  let p = (vec2f(q) + 0.5 - 0.5 * eye.size) / eye.focal;
  return clamp(eye.near / t * sqrt(1.0 + dot(p, p)), 0.0, 1.0);
}
