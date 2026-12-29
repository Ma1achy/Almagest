// Shared by every planet pass. Lengths in km. The local frame stands on the sea-level point under the camera:
// x east, y north, z up, so single precision holds to a millimetre near the eye. The CPU makes every offset in doubles.
struct PlanetPage {
  e: vec4f,      // page axes in the local frame; w: the local origin along that axis from the planet's centre, km
  n: vec4f,
  c: vec4f,
  k: vec4f,      // texel km, half width km, layer, 1 if resident
}
struct Octave { frac: vec4f, cell: vec4i }   // frac.xyz + local * frac.w; cell.xyz whole cells, cell.w seed
struct Planet {
  eye: vec4f,    // camera, w: radius of the planet
  right: vec4f,  // per pixel of the full picture, w: cloud top km
  up: vec4f,     // per pixel, w: radians per pixel
  fwd: vec4f,    // w: altitude km
  star: vec4f,   // toward the star, w: air top km above the ground
  size: vec4f,   // full width, height, cloud width, height
  frame: vec4u,  // frame number, cell of the pattern x, y, pages
  jitter: vec4f, // sub-pixel offset x, y; quality; scale of cloud pixel
  axis: mat3x4f, // rows: body axes in the local frame (x, y, spin)
  // last frame, in the present local frame
  p_eye: vec4f, p_right: vec4f, p_up: vec4f, p_fwd: vec4f,
  light: vec4f,  // light volume: side, slices, first slice to renew, count
  tune: vec4f,   // history kept 0..1, far steps, shadow steps, debug
  pages: array<PlanetPage, 4>,
  billow: array<Octave, 8>,
  coarse: array<Octave, 24>,
  sub: vec4f,    // sub-pixel offset of this frame's ground and air, x, y
}
@group(0) @binding(0) var<uniform> P: Planet;
@group(0) @binding(1) var s_lin: sampler;      // clamp
@group(0) @binding(2) var s_rep: sampler;      // repeat
const PI = 3.14159265;

/// Height over the sphere, km, without losing the metres.
fn height_of(p: vec3f) -> f32 {
  let R = P.eye.w; let q = dot(p.xy, p.xy) + p.z * (p.z + 2.0 * R);
  return q / (sqrt(max(q + R * R, 1.0)) + R);
}
fn up_at(p: vec3f) -> vec3f { return normalize(vec3f(p.xy, p.z + P.eye.w)); }
/// Where a ray from o meets the sphere of height h: near and far distance; near > far when it misses.
fn meet(o: vec3f, d: vec3f, h: f32) -> vec2f {
  let R = P.eye.w; let c = vec3f(o.xy, o.z + R); let b = dot(c, d); let a = o.z;
  var q: f32;
  if (abs(a) < 2000.0 && dot(o.xy, o.xy) < 1e4) { q = b * b - (dot(o.xy, o.xy) + (a - h) * (a + h + 2.0 * R)); }
  else { let m = length(c - d * b); q = (R + h - m) * (R + h + m); }
  if (q <= 0.0) { return vec2f(1.0, -1.0); }
  let s = sqrt(q); let cc = dot(o.xy, o.xy) + (a - h) * (a + h + 2.0 * R);
  if (b < 0.0) { return vec2f(cc / (-b + s), -b + s); }
  return vec2f(-b - s, -cc / (b + s));
}
fn ray_dir(px: vec2f) -> vec3f { return normalize(P.fwd.xyz + P.right.xyz * (px.x - 0.5 * P.size.x) - P.up.xyz * (px.y - 0.5 * P.size.y)); }

fn hash3(c: vec3i, s: u32) -> u32 {
  var h = (bitcast<u32>(c.x) * 0x8da6b343u) ^ (bitcast<u32>(c.y) * 0xd8163841u) ^ (bitcast<u32>(c.z) * 0xcb1ab31fu) ^ (s * 0x9e3779b9u);
  h ^= h >> 15u; h *= 0x2c1b3c6du; h ^= h >> 12u; h *= 0x297a2d39u; return h ^ (h >> 15u);
}
fn hash01(a: vec2u, s: u32) -> f32 { return f32(hash3(vec3i(vec2i(a), 0), s) >> 8u) / 16777216.0; }
fn corner(c: vec3i, s: u32, f: vec3f) -> f32 { let h = hash3(c, s); return dot(vec3f(vec3u(h, h >> 10u, h >> 20u) & vec3u(1023u)) * (2.0 / 1023.0) - 1.0, f); }
/// Gradient noise of planet-clouds/noise.rs, bit for bit but for rounding.
fn noise3(cell: vec3i, x: vec3f, s: u32) -> f32 {
  let w = x * x * x * (x * (x * 6.0 - 15.0) + 10.0); let o = vec2i(0, 1);
  let a = mix(corner(cell, s, x), corner(cell + o.yxx, s, x - vec3f(o.yxx)), w.x);
  let b = mix(corner(cell + o.xyx, s, x - vec3f(o.xyx)), corner(cell + o.yyx, s, x - vec3f(o.yyx)), w.x);
  let c = mix(corner(cell + o.xxy, s, x - vec3f(o.xxy)), corner(cell + o.yxy, s, x - vec3f(o.yxy)), w.x);
  let d = mix(corner(cell + o.xyy, s, x - vec3f(o.xyy)), corner(cell + o.yyy, s, x - vec3f(1.0)), w.x);
  return 3.52 * mix(mix(a, b, w.y), mix(c, d, w.y), w.z);
}
fn octave(i: u32, body: vec3f) -> f32 { let o = P.coarse[i]; let q = o.frac.xyz + body * o.frac.w; let f = floor(q); return noise3(o.cell.xyz + vec3i(f), q - f, u32(o.cell.w)); }
fn to_body(p: vec3f) -> vec3f { return vec3f(dot(P.axis[0].xyz, p), dot(P.axis[1].xyz, p), dot(P.axis[2].xyz, p)); }
fn cdf(x: f32) -> f32 { return 1.0 / (1.0 + exp(-1.5976 * x - 0.07056 * x * x * x)); }
/// Distance and number of samples in 32 bits: 24 of a logarithm (one part in 800,000), 8 of count.
fn pack_place(t: f32, age: f32) -> u32 { return (u32(clamp((log2(max(t, 1e-3)) + 10.0) / 36.0, 0.0, 0.9999999) * 16777215.0) << 8u) | u32(clamp(age, 0.0, 255.0)); }
fn place_of(v: u32) -> f32 { return exp2(f32(v >> 8u) / 16777215.0 * 36.0 - 10.0); }
fn age_of(v: u32) -> f32 { return f32(v & 255u); }
