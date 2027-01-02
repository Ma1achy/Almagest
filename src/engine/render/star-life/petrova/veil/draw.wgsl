// #import ./view.wgsl
// source: cloud/star-life petrova-veil-draw.wgsl (half-clear sheets brightening at grazing folds).
@group(0) @binding(0) var<uniform> v: VeilView;
@group(0) @binding(1) var<storage, read> net: array<vec4f>;

const THIN = 0.07;

struct VeilVertex {
  @builtin(position) at: vec4f,
  @location(0) place: vec3f,
  @location(1) normal: vec3f,
  @location(2) light: f32,
}

fn veil_at(c: u32, i: i32, j: i32) -> vec3f {
  let r = u32(clamp(i, 0, i32(v.net.x) - 1));
  let k = u32(clamp(j, 0, i32(v.net.y) - 1));
  return net[(c * u32(v.net.x) + r) * u32(v.net.y) + k].xyz;
}

fn veil_normal(c: u32, i: i32, j: i32) -> vec3f {
  let n = cross(veil_at(c, i + 1, j) - veil_at(c, i - 1, j), veil_at(c, i, j + 1) - veil_at(c, i, j - 1));
  return n / max(length(n), 1e-20);
}

fn veil_shade(place: vec3f, normal: vec3f, light: f32, cx: f32, cy: f32, eye: vec3f) -> f32 {
  let far = length(place);
  let d = place / far;
  let c = dot(normal, d) / max(length(normal), 1e-6);
  let b = dot(eye, d);
  let h = b * b - dot(eye, eye) + 1.0;
  if (h > 0.0 && b < 0.0 && -b - sqrt(h) < far) { return 0.0; }
  let thick = THIN + 0.22 * exp(-far / 2.2);
  return light / sqrt(c * c + thick * thick + 1.2 * (cx * cx + cy * cy));
}

@vertex
fn veil_corner(@builtin(vertex_index) vertex: u32) -> VeilVertex {
  // source: OURS, all strips in one, the first and last corner of each twice; as many instances the software renderer needs gigabytes
  let span = 2u * u32(v.net.y) + 2u;
  let strip = vertex / span;
  let corner = clamp(vertex % span, 1u, span - 2u) - 1u;
  let rows = u32(v.net.x) - 1u;
  let c = strip / rows;
  let i = i32(strip % rows + (corner & 1u));
  let j = i32(corner >> 1u);
  let p = net[(c * u32(v.net.x) + u32(i)) * u32(v.net.y) + u32(j)];
  var res: VeilVertex;
  let z = dot(p.xyz, v.ahead.xyz);
  let nearClip = 0.02;
  res.at = vec4f(dot(p.xyz, v.right.xyz) * v.right.w / v.up.w, dot(p.xyz, v.up.xyz) * v.right.w / v.ahead.w, z - nearClip, z);
  res.place = p.xyz;
  res.normal = veil_normal(c, i, j);
  res.light = p.w;
  return res;
}

@fragment
fn veil_pixel(i: VeilVertex) -> @location(0) vec4f {
  let far = length(i.place);
  let d = i.place / far;
  let c = dot(i.normal, d) / max(length(i.normal), 1e-6);
  let cx = dpdx(c);
  let cy = dpdy(c);
  return vec4f(veil_shade(i.place, i.normal, i.light, cx, cy, v.eye.xyz), 0.0, 0.0, 0.0);
}
