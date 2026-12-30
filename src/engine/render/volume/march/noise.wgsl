// #import ../../../../core/random/lattice.wgsl
// #import ../../../../core/random/gradient.wgsl

fn volHash(i: vec3i, seed: u32) -> u32 {
  return lattice_weather(u32(i.x), u32(i.y), u32(i.z), seed);
}

fn volCorner(i: vec3i, offset: vec3i, local: vec3f, seed: u32) -> f32 {
  let c = i + offset;
  let d = local - vec3f(offset);
  return noise_slope(volHash(c, seed), d.x, d.y, d.z);
}

// source: Perlin (2002) gradient noise over shared lattice_weather; scaled to unit variance.
fn volNoise(p: vec3f, seed: u32) -> f32 {
  let f = floor(p);
  let i = vec3i(f);
  let v = p - f;
  let w = vec3f(noise_fade(v.x), noise_fade(v.y), noise_fade(v.z));
  let a = mix(volCorner(i, vec3i(0, 0, 0), v, seed), volCorner(i, vec3i(1, 0, 0), v, seed), w.x);
  let b = mix(volCorner(i, vec3i(0, 1, 0), v, seed), volCorner(i, vec3i(1, 1, 0), v, seed), w.x);
  let c = mix(volCorner(i, vec3i(0, 0, 1), v, seed), volCorner(i, vec3i(1, 0, 1), v, seed), w.x);
  let d = mix(volCorner(i, vec3i(0, 1, 1), v, seed), volCorner(i, vec3i(1, 1, 1), v, seed), w.x);
  return 1.38 * mix(mix(a, b, w.y), mix(c, d, w.y), w.z);
}

fn volFbm(p: vec3f, octaves: u32, gain: f32, seed: u32) -> f32 {
  var total = 0.0;
  var weight = 1.0;
  var norm = 0.0;
  var q = p;
  for (var k = 0u; k < octaves; k++) {
    total += weight * volNoise(q, seed + k * 17u);
    norm += weight * weight;
    q = q * 2.03 + vec3f(1.7, -2.3, 0.9);
    weight *= gain;
  }
  return total / sqrt(max(norm, 1e-6));
}

// source: planet-clouds noise.rs Block[0] Worley F1 cauliflower domes; clamped at excluded-cell distance 0.72 for C0 continuity.
fn volBillow(p: vec3f, seed: u32) -> f32 {
  let base = vec3i(floor(p - vec3f(0.5)));
  var minD2 = 0.5184;
  for (var dz = 0; dz <= 1; dz++) {
    for (var dy = 0; dy <= 1; dy++) {
      for (var dx = 0; dx <= 1; dx++) {
        let cell = base + vec3i(dx, dy, dz);
        let h = volHash(cell, seed);
        let jitter = vec3f(
          f32(h & 1023u),
          f32((h >> 10u) & 1023u),
          f32((h >> 20u) & 1023u),
        ) * (0.56 / 1023.0) + vec3f(0.22);
        let delta = vec3f(cell) + jitter - p;
        minD2 = min(minD2, dot(delta, delta));
      }
    }
  }
  return (0.55 - sqrt(minD2)) * 1.48;
}

// source: 3x3 Worley F1 and F2 in plane for cellular cloud decks and stratocumulus domes.
fn volCells2d(p: vec2f, seed: u32) -> vec2f {
  let base = vec2i(floor(p));
  var f1 = 9.0;
  var f2 = 9.0;
  for (var dy = -1; dy <= 1; dy++) {
    for (var dx = -1; dx <= 1; dx++) {
      let cell = base + vec2i(dx, dy);
      let h = volHash(vec3i(cell.x, cell.y, 0), seed);
      let pt = vec2f(cell) + vec2f(f32(h & 1023u), f32((h >> 10u) & 1023u)) * (0.85 / 1023.0) + vec2f(0.075);
      let d = length(pt - p);
      if (d < f1) {
        f2 = f1;
        f1 = d;
      } else if (d < f2) {
        f2 = d;
      }
    }
  }
  return vec2f(f1, f2);
}

fn volSoftPositive(value: f32, variance: f32) -> f32 {
  if (variance < 1e-6) { return max(value, 0.0); }
  let sigma = sqrt(variance);
  let x = value / sigma;
  if (x > 5.0) { return value; }
  if (x < -5.0) { return 0.0; }
  // source: Gaussian expectation E[max(0, X)] for X ~ N(value, variance); normal CDF logistic fit from planet-clouds noise.rs.
  let cdf = 1.0 / (1.0 + exp(-1.5976 * x - 0.07056 * x * x * x));
  return sigma * 0.39894228 * exp(-0.5 * x * x) + value * cdf;
}
