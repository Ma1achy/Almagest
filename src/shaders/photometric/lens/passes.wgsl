// What the things of the relativity study's fast passes share: its noise (noise.py: h3, u01, noise, fbm, ridge; the same whole numbers), and places in its tables of reflectance by wavelength.
fn sn_h(i: i32, j: i32, k: i32, s: i32) -> u32 {
  var h = (bitcast<u32>(i) * 0x8da6b343u) ^ (bitcast<u32>(j) * 0xd8163841u) ^ (bitcast<u32>(k) * 0xcb1ab31fu) ^ (bitcast<u32>(s) * 0x9e3779b1u);
  h = (h ^ (h >> 15u)) * 0x2c1b3c6du; h = (h ^ (h >> 12u)) * 0x297a2d39u; return h ^ (h >> 15u);
}
fn sn_u(i: i32, j: i32, k: i32, s: i32) -> f32 { return f32(sn_h(i, j, k, s)) * 2.3283064365386963e-10; }
fn sn_g(h: u32, p: vec3f) -> f32 { return dot(vec3f(f32(h & 1023u), f32((h >> 10u) & 1023u), f32((h >> 20u) & 1023u)) / 511.5 - 1.0, p); }
// wrap: cells after which it closes on itself in x; 0: never
fn sn_wrapped(q: vec3f, s: i32, wrap: i32) -> f32 {
  let f = floor(q); let i = vec3i(f); let p = q - f; let u = p * p * p * (p * (p * 6.0 - 15.0) + 10.0); var i0 = i.x; var i1 = i.x + 1; if (wrap > 0) { i0 = ((i0 % wrap) + wrap) % wrap; i1 = (i0 + 1) % wrap; }
  let a = mix(sn_g(sn_h(i0, i.y, i.z, s), p), sn_g(sn_h(i1, i.y, i.z, s), p - vec3f(1.0, 0.0, 0.0)), u.x); let b = mix(sn_g(sn_h(i0, i.y + 1, i.z, s), p - vec3f(0.0, 1.0, 0.0)), sn_g(sn_h(i1, i.y + 1, i.z, s), p - vec3f(1.0, 1.0, 0.0)), u.x);
  let c = mix(sn_g(sn_h(i0, i.y, i.z + 1, s), p - vec3f(0.0, 0.0, 1.0)), sn_g(sn_h(i1, i.y, i.z + 1, s), p - vec3f(1.0, 0.0, 1.0)), u.x); let e = mix(sn_g(sn_h(i0, i.y + 1, i.z + 1, s), p - vec3f(0.0, 1.0, 1.0)), sn_g(sn_h(i1, i.y + 1, i.z + 1, s), p - vec3f(1.0, 1.0, 1.0)), u.x);
  return mix(mix(a, b, u.y), mix(c, e, u.y), u.z) * 3.4;
}
fn sn_noise(q: vec3f, s: i32) -> f32 { return sn_wrapped(q, s, 0); }
// Octaves, their spread 1 together; n may be a fraction, so that detail fades in.
fn sn_fbm(q: vec3f, s: i32, n: f32, gain: f32, wrap0: i32) -> f32 {
  var p = q; var a = 1.0; var t = 0.0; var w = 0.0; var wrap = wrap0;
  for (var o = 0; f32(o) < n; o++) { t += min(1.0, n - f32(o)) * a * sn_wrapped(p, s + 131 * o, wrap); w += a * a; p = p * 2.0 + vec3f(0.0, 5.3, 9.1); wrap *= 2; a *= gain; }
  return t / sqrt(max(w, 1e-12));
}
// Threads: near 1 where the noise is nothing.
fn sn_ridge(q: vec3f, s: i32, n: i32, gain: f32, wrap0: i32) -> f32 {
  var p = q; var a = 1.0; var t = 0.0; var w = 0.0; var m = 1.0; var wrap = wrap0;
  for (var o = 0; o < n; o++) { var r = max(0.0, 1.0 - 0.8 * abs(sn_wrapped(p, s + 131 * o, wrap))); r *= r * m; t += a * r; w += a; m = min(1.0, 1.5 * r + 0.2); p = p * 2.0 + vec3f(0.0, 5.3, 9.1); wrap *= 2; a *= gain; }
  return t / w;
}
const ST_UM = array<f32, 22>(0.03, 0.1, 0.2, 0.3, 0.4, 0.47, 0.55, 0.65, 0.75, 0.89, 1.0, 1.15, 1.3, 1.4, 1.6, 1.75, 2.0, 2.3, 3.0, 5.0, 10.0, 1000.0);
// the entry before this wavelength, and how far it is to the next
fn sent_at(um: f32) -> vec2f { var i = 0; for (var k = 1; k < 21; k++) { if (um > ST_UM[k]) { i = k; } } return vec2f(f32(i), clamp(log(um / ST_UM[i]) / log(ST_UM[i + 1] / ST_UM[i]), 0.0, 1.0)); }
