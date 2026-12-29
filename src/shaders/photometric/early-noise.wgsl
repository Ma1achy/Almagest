// Noise of the early universe's marches, by line from cloud/early-universe noise.py: slopes on a seeded lattice, sums of them, and threads where they cross zero. Before first-gas.wgsl and young.wgsl.
fn hash(p: vec3i, s: i32) -> u32 {
  var h = u32(p.x) * 374761393u + u32(p.y) * 668265263u + u32(p.z) * 2147483647u + u32(s) * 1274126177u;
  h = (h ^ (h >> 13u)) * 1274126177u; h = (h ^ (h >> 16u)) * 2246822519u; return h ^ (h >> 13u);
}
fn slope(h0: u32, p: vec3f) -> f32 {
  let h = h0 & 15u; let u = select(p.y, p.x, h < 8u); let w = select(select(p.z, p.x, h == 12u || h == 14u), p.y, h < 4u);
  return select(-u, u, (h & 1u) == 0u) + select(-w, w, (h & 2u) == 0u);
}
fn perlin(p: vec3f, s: i32) -> f32 {
  let i = vec3i(floor(p)); let f = p - floor(p); let u = f * f * f * (f * (f * 6. - 15.) + 10.); var t = 0.;
  for (var c = 0; c < 8; c++) { let o = vec3i(c & 1, (c >> 1) & 1, c >> 2); let w = mix(1. - u, u, vec3f(o)); t += w.x * w.y * w.z * slope(hash(i + o, s), f - vec3f(o)); }
  return t;
}
fn turn(p: vec3f) -> vec3f { return vec3f(1.6 * p.y + 1.2 * p.z + 7.1, -1.6 * p.x + .72 * p.y - .96 * p.z + 3.7, -1.2 * p.x - .96 * p.y + 1.28 * p.z + 1.3); }
fn fbm(q: vec3f, s: i32, octaves: f32, gain: f32) -> f32 {
  var p = q; var a = 1.; var t = 0.; var w = 0.;
  for (var o = 0; o < i32(ceil(octaves)); o++) { t += a * min(1., octaves - f32(o)) * perlin(p, s + o); w += a * a * .075; p = turn(p); a *= gain; }
  return t / sqrt(w);
}
fn ridge(q: vec3f, s: i32, octaves: f32, gain: f32) -> f32 {
  var p = q; var a = 1.; var t = 0.; var w = 0.; var c = 1.;
  for (var o = 0; o < i32(ceil(octaves)); o++) { var r = 1. - min(1., abs(perlin(p, s + o)) * 2.2); r = r * r * c; t += a * min(1., octaves - f32(o)) * r; w += a; c = min(1., r * 1.8); p = turn(p); a *= gain; }
  return t / w;
}
