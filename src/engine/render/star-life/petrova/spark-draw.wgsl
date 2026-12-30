// #import ./spark-view.wgsl
// source: cloud/star-life petrova-spark-draw.wgsl (fine points and faceted out-of-focus lens bokeh discs).
@group(0) @binding(0) var<uniform> v: SparkView;
@group(0) @binding(1) var<storage, read> found: array<vec4f>;

struct SparkVertex {
  @builtin(position) at: vec4f,
  @location(0) off: vec2f,
  @location(1) @interpolate(flat) spot: vec4f,
  @location(2) @interpolate(flat) seed: u32,
}

fn spark_shade(u: vec2f, spot: vec4f, seed: u32) -> f32 {
  let R = spot.z;
  let area = 3.14159265 * (R * R + 1.125);
  if (R < 1.0) {
    return spot.w * exp(-dot(u, u) / (1.125 + R * R)) / area;
  }
  let turn = SPARK_TAU * u32_to_u01(sp_hash(seed + 1u));
  let cuts = 2u + u32(4.0 * u32_to_u01(sp_hash(seed + 2u)));
  let squash = 0.72 + 0.28 * u32_to_u01(sp_hash(seed + 3u));
  let c = cos(turn);
  let s = sin(turn);
  var edge = R - length(vec2f(u.x * c + u.y * s, (u.y * c - u.x * s) / squash));
  for (var k = 0u; k < cuts; k++) {
    let a = turn + SPARK_TAU * (f32(k) + 0.7 * u32_to_u01(sp_hash(seed + 10u + k))) / f32(cuts);
    edge = min(edge, R * (0.72 + 0.28 * u32_to_u01(sp_hash(seed + 20u + k))) - dot(u, vec2f(cos(a), sin(a))));
  }
  edge = min(edge, R * 1.02 - length(u + spot.xy * R * 0.55));
  let fill = smoothstep(0.0, 1.0, edge / (1.1 + 0.10 * R) + 0.5);
  let q = (edge - 0.10 * R) / (0.09 * R + 0.8);
  let rim = exp(-min(q * q, 60.0)) * R / (R + 2.0);
  let mottled = 1.0 + 0.28 * sin(u.x * 3.1 / R + 6.0 * u32_to_u01(sp_hash(seed + 5u))) * sin(u.y * 3.7 / R + 6.0 * u32_to_u01(sp_hash(seed + 6u))) + 0.16 * sin((u.x + u.y) * 7.0 / R + 6.0 * u32_to_u01(sp_hash(seed + 8u)));
  return spot.w * fill * (0.82 * mottled + 0.55 * rim) / area * 1.25;
}

@vertex
fn spark_corner(@builtin(vertex_index) corner: u32, @builtin(instance_index) i: u32) -> SparkVertex {
  let s = found[2u * i];
  let r = s.z + 3.25;
  let off = (vec2f(f32(corner & 1u), f32(corner >> 1u)) * 2.0 - 1.0) * r;
  let p = s.xy + off;
  let size = vec2f(v.up.w, v.ahead.w);
  var res: SparkVertex;
  res.at = vec4f(p.x / size.x * 2.0 - 1.0, 1.0 - p.y / size.y * 2.0, 0.5, 1.0);
  res.off = off;
  res.spot = vec4f((s.xy - 0.5 * size) / (0.5 * size.x), s.z, s.w);
  res.seed = u32(found[2u * i + 1u].x);
  return res;
}

@fragment
fn spark_pixel(i: SparkVertex) -> @location(0) vec4f {
  return vec4f(spark_shade(i.off, i.spot, i.seed), 0.0, 0.0, 0.0);
}
