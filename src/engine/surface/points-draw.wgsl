// Points of light in a strip, each spread over 4 x 4 pixels as the spheres' own are (engine/body/shaders/trace.wgsl): the sum over the pixels does not depend on where between
// them it lies. They are added up, so their order does not matter. Follows on the head and POINT, with `pool` the rows of the points.
struct Eye { size: vec2f, focal: f32, near: f32, top: f32, height: f32, white: f32, pad1: f32 }
@group(0) @binding(0) var<uniform> eye: Eye;
@group(0) @binding(1) var<storage, read> pool: array<u32>;
@group(0) @binding(2) var body_through: texture_2d<f32>;
@group(0) @binding(3) var body_dist: texture_2d<f32>;
@group(0) @binding(4) var seen_what: texture_multisampled_2d<u32>;
@group(0) @binding(5) var seen_depth: texture_depth_multisampled_2d;

struct Spot {
  @builtin(position) at: vec4f,
  @location(0) @interpolate(flat) middle: vec2f,
  @location(1) @interpolate(flat) bare: vec3f,
  @location(2) @interpolate(flat) hazed: vec3f,
  @location(3) @interpolate(flat) far: vec3f,    // m straight ahead; m; pixels it covers in the middle of the picture
  @location(4) @interpolate(flat) own: u32,      // its mesh among the heads, from 1; 0: not drawn
}
struct Spread { @location(0) light: vec4f, @location(1) cover: vec4f }

@vertex fn point_corner(@builtin(vertex_index) v: u32, @builtin(instance_index) i: u32) -> Spot {
  let row = i * POINT_WORDS;
  let at = head_read(row).at;
  let p = point_read(row);
  let middle = 0.5 * eye.size + eye.focal * at.xy / -at.z;
  let corner = floor(middle) + vec2f(vec2u(v & 1u, v >> 1u)) * 6.0 - 2.5;
  var o: Spot;
  o.at = vec4f(2.0 * corner.x / eye.size.x - 1.0, 1.0 - 2.0 * (corner.y - eye.top) / eye.height, 0.0, 1.0);
  o.middle = middle;
  o.bare = p.bare * p.share;
  o.hazed = p.hazed * p.share;
  o.far = vec3f(-at.z, length(at), p.omega * p.share * eye.focal * eye.focal);
  o.own = p.own;
  return o;
}

fn spline(offset: f32) -> f32 {
  let x = abs(offset);
  let tail = max(0.0, 2.0 - x);
  return select(tail * tail * tail, 4.0 - x * x * (6.0 - 3.0 * x), x < 1.0) / 6.0;
}

@fragment fn point_pixel(s: Spot) -> Spread {
  let here = vec2i(s.at.xy);
  let q = here + vec2i(0, i32(eye.top));
  let o = s.at.xy + vec2f(0.0, eye.top) - s.middle;
  let part = spline(o.x) * spline(o.y);
  let far = textureLoad(body_dist, q, 0).x;
  let km = s.far.y / 1000.0;
  let behind = far > 0.0 && km >= far;
  let passes = textureLoad(body_through, q, 0).rgb;
  var open = 0.0;
  var over = 0.0;
  for (var k = 0; k < 4; k++) {
    let what = textureLoad(seen_what, here, k).x;
    if (what == 0u || what == s.own) { open += 0.25; }
    else if (eye.near / max(textureLoad(seen_depth, here, k), 1e-37) >= s.far.x) { open += 0.25; over += 0.25; }
  }
  // An angle covers more pixels away from the middle, for they are smaller there.
  let p = (vec2f(q) + 0.5 - 0.5 * eye.size) / eye.focal;
  let slant = 1.0 + dot(p, p);
  let cover = min(s.far.z * slant * sqrt(slant), 30.0) * part;
  let light = select(s.hazed, s.bare * passes, behind) * part * open / eye.white;
  return Spread(vec4f(min(light, vec3f(6e4)), 0.0), vec4f(select(cover, 0.0, behind) * open, cover * open, cover * over, cover * open * log2(km)));
}
