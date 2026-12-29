// A spark in the picture: a fine point, or out of focus the disc the lens makes of it: cut edges, a paler rim, a mottled middle, and toward the picture's edge narrowed by the lens' own rim. Light a pixel. Needs SparkView, sp_hash and sp_01 of petrova-sparks.wgsl.
@group(0) @binding(0) var<uniform> v: SparkView;
@group(0) @binding(1) var<storage, read> found: array<vec4f>;
struct SparkOut { @builtin(position) at: vec4f, @location(0) off: vec2f, @location(1) @interpolate(flat) spot: vec4f, @location(2) @interpolate(flat) seed: u32 }
@vertex fn spark_corner(@builtin(vertex_index) corner: u32, @builtin(instance_index) i: u32) -> SparkOut {
  let s = found[2u * i]; let r = s.z + 3.25; let off = (vec2f(f32(corner & 1u), f32(corner >> 1u)) * 2.0 - 1.0) * r; let p = s.xy + off; let size = vec2f(v.up.w, v.ahead.w); var o: SparkOut;
  o.at = vec4f(p.x / size.x * 2.0 - 1.0, 1.0 - p.y / size.y * 2.0, 0.5, 1.0); o.off = off; o.spot = vec4f((s.xy - 0.5 * size) / (0.5 * size.x), s.z, s.w); o.seed = u32(found[2u * i + 1u].x); return o;
}
@fragment fn spark_pixel(i: SparkOut) -> @location(0) vec4f {
  let R = i.spot.z; let u = i.off; let area = 3.14159265 * (R * R + 1.125); if (R < 1.0) { return vec4f(i.spot.w * exp(-dot(u, u) / (1.125 + R * R)) / area, 0.0, 0.0, 0.0); }
  let turn = TAU * sp_01(sp_hash(i.seed + 1u)); let cuts = 2u + u32(4.0 * sp_01(sp_hash(i.seed + 2u))); let flat_ = 0.72 + 0.28 * sp_01(sp_hash(i.seed + 3u)); let c = cos(turn); let s = sin(turn);
  var edge = R - length(vec2f(u.x * c + u.y * s, (u.y * c - u.x * s) / flat_));
  for (var k = 0u; k < cuts; k++) { let a = turn + TAU * (f32(k) + 0.7 * sp_01(sp_hash(i.seed + 10u + k))) / f32(cuts); edge = min(edge, R * (0.72 + 0.28 * sp_01(sp_hash(i.seed + 20u + k))) - dot(u, vec2f(cos(a), sin(a)))); }
  edge = min(edge, R * 1.02 - length(u + i.spot.xy * R * 0.55)); let fill = smoothstep(0.0, 1.0, edge / (1.1 + 0.10 * R) + 0.5); let q = (edge - 0.10 * R) / (0.09 * R + 0.8); let rim = exp(-min(q * q, 60.0)) * R / (R + 2.0);
  let mottled = 1.0 + 0.28 * sin(u.x * 3.1 / R + 6.0 * sp_01(sp_hash(i.seed + 5u))) * sin(u.y * 3.7 / R + 6.0 * sp_01(sp_hash(i.seed + 6u))) + 0.16 * sin((u.x + u.y) * 7.0 / R + 6.0 * sp_01(sp_hash(i.seed + 8u)));
  return vec4f(i.spot.w * fill * (0.82 * mottled + 0.55 * rim) / area * 1.25, 0.0, 0.0, 0.0);
}
