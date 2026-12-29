// Noise and cells of the stars' surfaces, line by line from cloud/stars-look-3 (stars-look/base.h). Shared by star-sun.wgsl and star-giant.wgsl.
struct SunCell { e: f32, d: f32, id: f32, phase: f32 }
fn sn_sq(x: f32) -> f32 { return x * x; }
fn sn_smooth(a: f32, b: f32, x: f32) -> f32 { let t = clamp((x - a) / (b - a), 0.0, 1.0); return t * t * (3.0 - 2.0 * t); }
fn sn_hash(i: i32, j: i32, k: i32, s: u32) -> u32 {
  var h = (u32(i) * 0x8da6b343u) ^ (u32(j) * 0xd8163841u) ^ (u32(k) * 0xcb1ab31fu) ^ (s * 0x9e3779b1u);
  h ^= h >> 15u; h *= 0x2c1b3c6du; h ^= h >> 12u; h *= 0x297a2d39u; return h ^ (h >> 15u);
}
fn sn_01(h: u32) -> f32 { return f32(h >> 8u) * (1.0 / 16777216.0); }
fn sn_corner(i: i32, j: i32, k: i32, s: u32, x: f32, y: f32, z: f32) -> f32 {
  let h = sn_hash(i, j, k, s);
  return (f32(h & 1023u) * (2.0 / 1023.0) - 1.0) * x + (f32((h >> 10u) & 1023u) * (2.0 / 1023.0) - 1.0) * y + (f32((h >> 20u) & 1023u) * (2.0 / 1023.0) - 1.0) * z;
}
fn sn_noise(p: vec3f, s: u32) -> f32 {
  let f = floor(p); let i = i32(f.x); let j = i32(f.y); let k = i32(f.z); let q = p - f; let w = q * q * q * (q * (q * 6.0 - 15.0) + 10.0);
  let a = mix(sn_corner(i, j, k, s, q.x, q.y, q.z), sn_corner(i + 1, j, k, s, q.x - 1.0, q.y, q.z), w.x); let b = mix(sn_corner(i, j + 1, k, s, q.x, q.y - 1.0, q.z), sn_corner(i + 1, j + 1, k, s, q.x - 1.0, q.y - 1.0, q.z), w.x);
  let c = mix(sn_corner(i, j, k + 1, s, q.x, q.y, q.z - 1.0), sn_corner(i + 1, j, k + 1, s, q.x - 1.0, q.y, q.z - 1.0), w.x); let d = mix(sn_corner(i, j + 1, k + 1, s, q.x, q.y - 1.0, q.z - 1.0), sn_corner(i + 1, j + 1, k + 1, s, q.x - 1.0, q.y - 1.0, q.z - 1.0), w.x);
  return mix(mix(a, b, w.y), mix(c, d, w.y), w.z) * 5.2;
}
fn sn_fbm(at: vec3f, s: u32, oct: u32, gain: f32) -> f32 {
  var p = at; var a = 1.0; var t = 0.0; var n = 0.0;
  for (var o = 0u; o < oct; o++) { t += a * sn_noise(p, s + 101u * o); n += a * a; p = p * 2.03 + vec3f(17.1, 5.3, 9.7); a *= gain; }
  return t / sqrt(n);
}
// Several noises from one call each time. How many is data to a compiler, or it would lay out as many copies of the noise.
fn sn_noise3(p: vec3f, s: u32) -> vec3f {
  var at = array<vec3f, 3>(p, p + vec3f(31.7, 5.1, 0.0), p + vec3f(0.0, 47.3, 11.9)); var seeds = vec3u(s, s + 7u, s + 13u); var o = vec3f(0.0);
  for (var i = 0u; i < select(3u, 0u, p.x > 1e30); i++) { o[i] = sn_noise(at[i], seeds[i]); }
  return o;
}
// bright ridges: 1 on the zero sheets of noise
fn sn_ridge(at: vec3f, s: u32, oct: u32, gain: f32, sharp: f32) -> f32 {
  var p = at; var a = 1.0; var t = 0.0; var n = 0.0; var w = 1.0;
  for (var o = 0u; o < oct; o++) { var r = max(0.0, 1.0 - abs(sn_noise(p, s + 131u * o)) * sharp); r = r * r * r * w; t += a * r; n += a; w = min(1.0, r * 1.6 + 0.15); p = p * 2.07 + vec3f(3.1, 11.3, 7.7); a *= gain; }
  return t / n;
}
fn sn_cells(p: vec3f, s: u32, t: f32) -> SunCell {
  let f = vec3i(floor(p)); var a = 9.0; var b = 9.0; var c = SunCell(0.0, 0.0, 0.0, 0.0);
  for (var x = -1; x <= 1; x++) { for (var y = -1; y <= 1; y++) { for (var z = -1; z <= 1; z++) {
    let h0 = sn_hash(f.x + x, f.y + y, f.z + z, s); let u = t + sn_01(h0); let g = floor(u); let age = u - g; let h = sn_hash(f.x + x, f.y + y, f.z + z, s + 31u + u32(i32(g)) * 977u); let h2 = (h * 0x9e3779b1u) ^ (h >> 13u);
    let q = vec3f(f32(x + f.x) + sn_01(h) - p.x, f32(y + f.y) + sn_01(h * 0x2c1b3c6du) - p.y, f32(z + f.z) + sn_01(h2 * 0x297a2d39u) - p.z);
    let r = 0.42 * pow(max(sin(3.14159265 * age), 0.0), 0.6) * (0.45 + 0.75 * sn_01(h2)); let d = length(q) - r + 0.30;
    if (d < a) { b = a; a = d; c.id = sn_01(h2 * 0x8da6b343u); c.phase = age; c.d = length(q); } else if (d < b) { b = d; }
  } } }
  c.e = b - a; return c;
}
