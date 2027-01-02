// source: cloud/star-life petrova-stars.wgsl (scene_arc.py stars).
struct SkyView {
  right: vec4f,
  up: vec4f,
  ahead: vec4f,
  size: vec4f,
}

@group(0) @binding(0) var<uniform> sky: SkyView;
@group(0) @binding(1) var<storage, read> stars: array<vec4f>;

struct StarVertex {
  @builtin(position) at: vec4f,
  @location(0) @interpolate(flat) spot: vec3f,
}

fn star_project(s: vec4f) -> vec3f {
  let z = dot(s.xyz, sky.ahead.xyz);
  if (z < 0.05) { return vec3f(-1e9, -1e9, 0.0); }
  let at = 0.5 * sky.size.xy + sky.right.w / z * vec2f(dot(s.xyz, sky.right.xyz), -dot(s.xyz, sky.up.xyz)) + 0.5;
  return vec3f(at, s.w);
}

fn star_share(pixelAt: vec2f, spot: vec3f) -> f32 {
  let w = max(1.0 - abs(pixelAt - spot.xy), vec2f(0.0));
  return spot.z * w.x * w.y;
}

@vertex
fn star_corner(@builtin(vertex_index) corner: u32, @builtin(instance_index) i: u32) -> StarVertex {
  let spot = star_project(stars[i]);
  var res: StarVertex;
  res.at = vec4f(2.0, 2.0, 0.0, 1.0);
  if (spot.z <= 0.0) { return res; }
  let p = spot.xy + vec2f(f32(corner & 1u), f32(corner >> 1u)) * 2.0 - 1.0;
  res.at = vec4f(p.x / sky.size.x * 2.0 - 1.0, 1.0 - p.y / sky.size.y * 2.0, 0.5, 1.0);
  res.spot = spot;
  return res;
}

@fragment
fn star_pixel(i: StarVertex) -> @location(0) vec4f {
  return vec4f(0.0, 0.0, star_share(i.at.xy, i.spot), 0.0);
}
