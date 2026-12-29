// Join neighbouring segments of a set: exact on the same ray.
@group(0) @binding(0) var<uniform> u: vec4f;  // xyz k_ext, w = segments per group
@group(0) @binding(1) var seg: texture_2d_array<f32>;
@group(0) @binding(2) var dist: texture_2d_array<f32>;
@group(0) @binding(3) var out_seg: texture_storage_2d_array<rgba32float, write>;
@group(0) @binding(4) var out_dist: texture_storage_2d_array<r32float, write>;
fn lum(c: vec3f) -> f32 { return (c.x + c.y + c.z) / 3.0; }
@compute @workgroup_size(8, 8)
fn main(@builtin(global_invocation_id) id: vec3u) {
  let g = vec2i(id.xy);
  if (any(g >= vec2i(textureDimensions(seg)))) { return; }
  let G = i32(u.w);
  var behind = vec3f(0.0);
  for (var k = 16 / G - 1; k >= 0; k--) {
    var E = vec3f(0.0); var tau = 0.0; var m = vec2f(0.0);
    for (var j = (k + 1) * G - 1; j >= k * G; j--) {
      let c = textureLoad(seg, g, j, 0);
      let T = exp(-u.xyz * c.w);
      let w = lum(c.xyz) + lum((1.0 - T) * behind);
      let r = textureLoad(dist, g, j, 0).x;
      // Everything farther is seen through this segment.
      m = m * lum(T) + vec2f(w, w * min(r, 1e6)) * select(0.0, 1.0, r < 1e29);
      E = c.xyz + T * E;
      behind = c.xyz + T * behind;
      tau += c.w;
    }
    textureStore(out_seg, g, k, vec4f(E, tau));
    textureStore(out_dist, g, k, vec4f(select(1e30, m.y / max(m.x, 1e-30), m.x > 0.0), 0.0, 0.0, 0.0));
  }
}
