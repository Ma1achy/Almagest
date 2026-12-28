// source: photoreal/tools/objects/planet-discs-2/volume.py
// #import ../../../core/random/gradient.wgsl
fn hsh(i: i32, j: i32, k: i32, s: i32) -> u32 {
  let a = u32(i) * 1664525u + 1013904223u;
  let b = u32(j) * 1664525u + 1013904223u;
  let c = (u32(k) + u32(s) * 7919u) * 1664525u + 1013904223u;
  let x = a + b * c;
  let y = b + c * x;
  let z = c + x * y;
  return (x ^ (x >> 16u)) + (y ^ (y >> 16u)) * (z ^ (z >> 16u));
}

fn disc_weight(i: i32, j: i32, k: i32, s: i32) -> f32 {
  return f32(hsh(i, j, k, s)) / 4294967296.0;
}

fn disc_value(x: f32, y: f32, z: f32, wrap: i32, s: i32) -> f32 {
  let i = i32(floor(x)); let j = i32(floor(y)); let k = i32(floor(z));
  let u = noise_fade(x - floor(x)); let v = noise_fade(y - floor(y));
  let c = z - floor(z); let w = c * c * (3.0 - 2.0 * c);
  let j0 = ((j % wrap) + wrap) % wrap; let j1 = (j0 + 1) % wrap;
  var total = 0.0;
  for (var q = 0; q < 2; q++) {
    let left = mix(disc_weight(i, j0, k + q, s), disc_weight(i, j1, k + q, s), v);
    let right = mix(disc_weight(i + 1, j0, k + q, s), disc_weight(i + 1, j1, k + q, s), v);
    total += select(1.0 - w, w, q == 1) * mix(left, right, u);
  }
  return 2.0 * total - 1.0;
}

fn disc_sample(x: f32, y: f32, z: f32, wrap: i32, s: i32) -> f32 {
  let i = i32(floor(x)); let j = i32(floor(y)); let k = i32(floor(z));
  let a = x - floor(x); let b = y - floor(y); let c = z - floor(z);
  let u = noise_fade(a); let v = noise_fade(b); let w = noise_fade(c);
  var j0 = j; var j1 = j + 1;
  if (wrap > 0) {
    j0 = ((j0 % wrap) + wrap) % wrap;
    j1 = ((j1 % wrap) + wrap) % wrap;
  }
  var total = 0.0;
  for (var q = 0; q < 2; q++) {
    let cc = c - f32(q); let wc = select(1.0 - w, w, q == 1); let kk = k + q;
    let left = mix(noise_slope(hsh(i, j0, kk, s), a, b, cc), noise_slope(hsh(i, j1, kk, s), a, b - 1.0, cc), v);
    let right = mix(noise_slope(hsh(i + 1, j0, kk, s), a - 1.0, b, cc), noise_slope(hsh(i + 1, j1, kk, s), a - 1.0, b - 1.0, cc), v);
    total += wc * mix(left, right, u);
  }
  return total;
}

fn disc_layers(x: f32, y: f32, z: f32, start: i32, end: i32, s: i32) -> f32 {
  var total = 0.0; var amplitude = 1.0; var frequency = 1.0;
  for (var o = 0; o < end; o++) {
    if (o >= start) {
      let q = f32(o);
      total += amplitude * disc_sample(x * frequency + 5.2 * q, y * frequency + 1.3 * q, z * frequency + 7.7 * q, 0, s + o);
    }
    amplitude *= 0.58;
    frequency *= 2.03;
  }
  return total;
}

fn gnoise(p: vec3f, s: i32) -> f32 {
  return disc_sample(p.x, p.y, p.z, 0, s);
}
fn gnoise_round(p: vec3f, wrap: i32, s: i32) -> f32 {
  return disc_sample(p.x, p.y, p.z, wrap, s);
}
fn fbm(p: vec3f, o1: i32, s: i32) -> f32 {
  return disc_layers(p.x, p.y, p.z, 0, o1, s);
}
var<private> dice: u32;
fn cast_dice(texel: vec2u, pass_: u32) { dice = hsh(i32(texel.x), i32(texel.y), i32(pass_), 7); }
fn chance() -> f32 { dice = dice * 747796405u + 2891336453u; let w = ((dice >> ((dice >> 28u) + 4u)) ^ dice) * 277803737u; return f32(((w >> 22u) ^ w) >> 8u) / 16777216.0; }
