// Noise of photoreal/tools/objects/planet-discs-2/volume.py (hsh, grad, gnoise, fbm), line by line; its twin is kinds/young-disc/core/src/noise.rs.
fn hsh(i: i32, j: i32, k: i32, s: i32) -> u32 {
  var x = bitcast<u32>(i) * 1664525u + 1013904223u;
  var y = bitcast<u32>(j) * 1664525u + 1013904223u;
  var z = bitcast<u32>(k + s * 7919) * 1664525u + 1013904223u;
  x += y * z; y += z * x; z += x * y;
  x ^= x >> 16u; y ^= y >> 16u; z ^= z >> 16u;
  return x + y * z;
}
fn grad(whole: u32, a: f32, b: f32, c: f32) -> f32 {
  let h = whole & 15u;
  let u = select(b, a, h < 8u);
  let v = select(select(c, a, h == 12u || h == 14u), b, h < 4u);
  return select(-u, u, (h & 1u) == 0u) + select(-v, v, (h & 2u) == 0u);
}
fn gnoise(p: vec3f, s: i32) -> f32 {
  let f0 = floor(p); let a = p - f0; let i = vec3i(f0);
  let f = a * a * a * (a * (a * 6.0 - 15.0) + 10.0);
  var o = 0.0;
  for (var q = 0; q < 2; q++) {
    let cc = a.z - f32(q); let wc = select(1.0 - f.z, f.z, q == 1); let kk = i.z + q;
    o += wc * mix(mix(grad(hsh(i.x, i.y, kk, s), a.x, a.y, cc), grad(hsh(i.x, i.y + 1, kk, s), a.x, a.y - 1.0, cc), f.y),
      mix(grad(hsh(i.x + 1, i.y, kk, s), a.x - 1.0, a.y, cc), grad(hsh(i.x + 1, i.y + 1, kk, s), a.x - 1.0, a.y - 1.0, cc), f.y), f.x);
  }
  return o;
}
// The same, going round in y after `wrap` cells.
fn gnoise_round(p: vec3f, wrap: i32, s: i32) -> f32 {
  let f0 = floor(p); let a = p - f0; let i = vec3i(f0);
  let j0 = ((i.y % wrap) + wrap) % wrap; let j1 = (((i.y + 1) % wrap) + wrap) % wrap;
  let f = a * a * a * (a * (a * 6.0 - 15.0) + 10.0);
  var o = 0.0;
  for (var q = 0; q < 2; q++) {
    let cc = a.z - f32(q); let wc = select(1.0 - f.z, f.z, q == 1); let kk = i.z + q;
    o += wc * mix(mix(grad(hsh(i.x, j0, kk, s), a.x, a.y, cc), grad(hsh(i.x, j1, kk, s), a.x, a.y - 1.0, cc), f.y),
      mix(grad(hsh(i.x + 1, j0, kk, s), a.x - 1.0, a.y, cc), grad(hsh(i.x + 1, j1, kk, s), a.x - 1.0, a.y - 1.0, cc), f.y), f.x);
  }
  return o;
}
fn fbm(p: vec3f, o1: i32, s: i32) -> f32 {
  var a = 0.0; var amp = 1.0; var f = 1.0;
  for (var o = 0; o < o1; o++) {
    a += amp * gnoise(p * f + vec3f(5.2, 1.3, 7.7) * f32(o), s + o);
    amp *= 0.58; f *= 2.03;
  }
  return a;
}
// Chance of its own for each texel and pass.
var<private> dice: u32;
fn cast_dice(texel: vec2u, pass_: u32) { dice = hsh(i32(texel.x), i32(texel.y), i32(pass_), 7); }
fn chance() -> f32 { dice = dice * 747796405u + 2891336453u; let w = ((dice >> ((dice >> 28u) + 4u)) ^ dice) * 277803737u; return f32(((w >> 22u) ^ w) >> 8u) / 16777216.0; }
