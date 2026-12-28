// source: cloud/early-universe noise.py
// #import ../../../../core/random/gradient.wgsl
fn early_hash(i: i32, j: i32, k: i32, s: i32) -> u32 {
  let sum = u32(i) * 374761393u + u32(j) * 668265263u + u32(k) * 2147483647u + u32(s) * 1274126177u;
  let first = (sum ^ (sum >> 13u)) * 1274126177u;
  let second = (first ^ (first >> 16u)) * 2246822519u;
  return second ^ (second >> 13u);
}

fn hash(p: vec3i, s: i32) -> u32 {
  return early_hash(p.x, p.y, p.z, s);
}

fn early_sample(x: f32, y: f32, z: f32, s: i32) -> f32 {
  let i = i32(floor(x)); let j = i32(floor(y)); let k = i32(floor(z));
  let fx = x - floor(x); let fy = y - floor(y); let fz = z - floor(z);
  let u = noise_fade(fx); let v = noise_fade(fy); let w = noise_fade(fz);
  var total = 0.0;
  for (var corner = 0; corner < 8; corner++) {
    let a = corner & 1; let b = (corner >> 1u) & 1; let c = corner >> 2u;
    let weight = mix(1.0 - u, u, f32(a)) * mix(1.0 - v, v, f32(b)) * mix(1.0 - w, w, f32(c));
    let h = early_hash(i + a, j + b, k + c, s);
    total += weight * noise_slope(h, fx - f32(a), fy - f32(b), fz - f32(c));
  }
  return total;
}

fn early_layers(px: f32, py: f32, pz: f32, s: i32, octaves: f32, gain: f32, ridged: bool) -> f32 {
  var x = px; var y = py; var z = pz;
  var amplitude = 1.0; var total = 0.0; var weight = 0.0; var previous = 1.0;
  for (var o = 0; o < i32(ceil(octaves)); o++) {
    var value = early_sample(x, y, z, s + o);
    if (ridged) {
      let peak = 1.0 - min(1.0, abs(value) * 2.2);
      value = peak * peak * previous;
      previous = min(1.0, value * 1.8);
      weight += amplitude;
    } else {
      weight += amplitude * amplitude * 0.075;
    }
    total += amplitude * min(1.0, octaves - f32(o)) * value;
    let next_x = 1.6 * y + 1.2 * z + 7.1;
    let next_y = -1.6 * x + 0.72 * y - 0.96 * z + 3.7;
    z = -1.2 * x - 0.96 * y + 1.28 * z + 1.3;
    x = next_x; y = next_y;
    amplitude *= gain;
  }
  return total / select(sqrt(weight), weight, ridged);
}

fn fbm(q: vec3f, s: i32, octaves: f32, gain: f32) -> f32 {
  return early_layers(q.x, q.y, q.z, s, octaves, gain, false);
}
fn ridge(q: vec3f, s: i32, octaves: f32, gain: f32) -> f32 {
  return early_layers(q.x, q.y, q.z, s, octaves, gain, true);
}
