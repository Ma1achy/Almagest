// Loose things on the wind (loose.wgsl), added to the points of light of a strip.
struct Eye { size: vec2f, focal: f32, near: f32, top: f32, height: f32, white: f32, pad1: f32 }
struct Drawn { head: vec4u, rows: array<vec4f> }
@group(0) @binding(0) var<uniform> eye: Eye;
@group(0) @binding(1) var<storage, read> drawn: Drawn;
@group(0) @binding(2) var body_through: texture_2d<f32>;
@group(0) @binding(3) var body_dist: texture_2d<f32>;
@group(0) @binding(4) var seen_what: texture_multisampled_2d<u32>;
@group(0) @binding(5) var seen_depth: texture_depth_multisampled_2d;

struct Stroke {
  @builtin(position) at: vec4f,
  @location(0) @interpolate(flat) ends: vec4f,
  @location(1) @interpolate(flat) bare: vec4f,    // light; share of the pixels under it
  @location(2) @interpolate(flat) hazed: vec4f,   // light; width, pixels
  @location(3) @interpolate(flat) far: vec2f,     // m straight ahead; m
}
struct Spread { @location(0) light: vec4f, @location(1) cover: vec4f }

@vertex fn loose_corner(@builtin(vertex_index) v: u32, @builtin(instance_index) i: u32) -> Stroke {
  let ends = drawn.rows[4u * i];
  let bare = drawn.rows[4u * i + 1u];
  let hazed = drawn.rows[4u * i + 2u];
  let edge = 0.5 * hazed.w + 1.0;
  let lo = floor(min(ends.xy, ends.zw) - edge);
  let hi = ceil(max(ends.xy, ends.zw) + edge);
  let corner = mix(lo, hi, vec2f(vec2u(v & 1u, v >> 1u)));
  return Stroke(vec4f(2.0 * corner.x / eye.size.x - 1.0, 1.0 - 2.0 * (corner.y - eye.top) / eye.height, 0.0, 1.0), ends, bare, hazed, drawn.rows[4u * i + 3u].xy);
}
@fragment fn loose_pixel(s: Stroke) -> Spread {
  let here = vec2i(s.at.xy);
  let q = here + vec2i(0, i32(eye.top));
  let o = s.at.xy + vec2f(0.0, eye.top) - s.ends.xy;
  let along = s.ends.zw - s.ends.xy;
  let k = clamp(dot(o, along) / max(dot(along, along), 1e-6), 0.0, 1.0);
  let part = s.bare.w * (1.0 - smoothstep(0.5 * s.hazed.w - 0.6, 0.5 * s.hazed.w + 0.6, length(o - k * along)));
  if (part <= 0.0) { discard; }
  let far = textureLoad(body_dist, q, 0).x;
  let km = s.far.y / 1000.0;
  let behind = far > 0.0 && km >= far;
  let passes = textureLoad(body_through, q, 0).rgb;
  var open = 0.0;
  var over = 0.0;
  for (var j = 0; j < 4; j++) {
    if (textureLoad(seen_what, here, j).x == 0u) { open += 0.25; }
    else if (eye.near / max(textureLoad(seen_depth, here, j), 1e-37) >= s.far.x) { open += 0.25; over += 0.25; }
  }
  // Light of a pixel is its brightness times its angle.
  let p = (vec2f(q) + 0.5 - 0.5 * eye.size) / eye.focal;
  let slant = 1.0 + dot(p, p);
  let light = select(s.hazed.rgb, s.bare.rgb * passes, behind) * part * open / (eye.focal * eye.focal * slant * sqrt(slant) * eye.white);
  return Spread(vec4f(min(light, vec3f(6e4)), 0.0), vec4f(select(part, 0.0, behind) * open, part * open, part * over, part * open * log2(km)));
}
