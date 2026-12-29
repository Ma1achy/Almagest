// Far stars in the filter's band, as the study laid them: each shared among four pixels by where it falls (scene_arc.py: stars).
struct Sky { right: vec4f, up: vec4f, ahead: vec4f, size: vec4f }        // axes of the picture; w of the first: focal length in pixels; pixels
@group(0) @binding(0) var<uniform> sky: Sky;
@group(0) @binding(1) var<storage, read> stars: array<vec4f>;            // direction, light
struct StarOut { @builtin(position) at: vec4f, @location(0) @interpolate(flat) spot: vec3f }
@vertex fn star_corner(@builtin(vertex_index) corner: u32, @builtin(instance_index) i: u32) -> StarOut {
  let s = stars[i]; let z = dot(s.xyz, sky.ahead.xyz); var o: StarOut; o.at = vec4f(2.0, 2.0, 0.0, 1.0); if (z < 0.05) { return o; }
  let at = 0.5 * sky.size.xy + sky.right.w / z * vec2f(dot(s.xyz, sky.right.xyz), -dot(s.xyz, sky.up.xyz)) + 0.5;
  let p = at + vec2f(f32(corner & 1u), f32(corner >> 1u)) * 2.0 - 1.0; o.at = vec4f(p.x / sky.size.x * 2.0 - 1.0, 1.0 - p.y / sky.size.y * 2.0, 0.5, 1.0); o.spot = vec3f(at, s.w); return o;
}
@fragment fn star_pixel(i: StarOut) -> @location(0) vec4f { let w = max(1.0 - abs(i.at.xy - i.spot.xy), vec2f(0.0)); return vec4f(0.0, 0.0, i.spot.z * w.x * w.y, 0.0); }
