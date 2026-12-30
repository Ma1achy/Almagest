// #import ../../../core/random/lattice.wgsl

fn g_hash(x: i32, y: i32, z: i32, seed: u32) -> u32 {
  return lattice_terrain(bitcast<u32>(x), bitcast<u32>(y), bitcast<u32>(z), seed);
}

fn g_unit(h: u32, salt: u32) -> f32 {
  let w = lattice_mix(h ^ (salt * 0x9e3779b1u));
  return f32(w >> 8u) * (1.0 / 16777216.0);
}

fn g_bell(h: u32, salt: u32) -> f32 {
  return g_unit(h, salt) + g_unit(h, salt + 17u) - 1.0;
}

fn g_shows(scale_m: f32, fp_m: f32) -> f32 {
  return smoothstep(1.5, 4.0, scale_m / max(fp_m, 1e-6));
}

fn g_smin(a: f32, b: f32, k: f32) -> f32 {
  if (k <= 0.0) { return min(a, b); }
  let h = max(k - abs(a - b), 0.0) / k;
  return min(a, b) - h * h * k * 0.25;
}

fn g_smax(a: f32, b: f32, k: f32) -> f32 {
  if (k <= 0.0) { return max(a, b); }
  let h = max(k - abs(a - b), 0.0) / k;
  return max(a, b) + h * h * k * 0.25;
}

fn g_grad3(h: u32, f: vec3f) -> f32 {
  let k = h & 15u;
  let u = select(f.y, f.x, k < 8u);
  let v = select(select(f.z, f.x, k == 12u || k == 14u), f.y, k < 4u);
  let a = select(u, -u, (k & 1u) != 0u);
  let b = select(v, -v, (k & 2u) != 0u);
  return a + b;
}

// source: Perlin 2002 quintic gradient noise
fn g_gn3(p: vec3f, seed: u32) -> f32 {
  let ip = floor(p);
  let f = p - ip;
  let u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  let i = vec3i(ip);
  let n000 = g_grad3(g_hash(i.x, i.y, i.z, seed), f);
  let n100 = g_grad3(g_hash(i.x + 1, i.y, i.z, seed), f - vec3f(1.0, 0.0, 0.0));
  let n010 = g_grad3(g_hash(i.x, i.y + 1, i.z, seed), f - vec3f(0.0, 1.0, 0.0));
  let n110 = g_grad3(g_hash(i.x + 1, i.y + 1, i.z, seed), f - vec3f(1.0, 1.0, 0.0));
  let n001 = g_grad3(g_hash(i.x, i.y, i.z + 1, seed), f - vec3f(0.0, 0.0, 1.0));
  let n101 = g_grad3(g_hash(i.x + 1, i.y, i.z + 1, seed), f - vec3f(1.0, 0.0, 1.0));
  let n011 = g_grad3(g_hash(i.x, i.y + 1, i.z + 1, seed), f - vec3f(0.0, 1.0, 1.0));
  let n111 = g_grad3(g_hash(i.x + 1, i.y + 1, i.z + 1, seed), f - vec3f(1.0, 1.0, 1.0));
  let nx00 = mix(n000, n100, u.x);
  let nx10 = mix(n010, n110, u.x);
  let nx01 = mix(n001, n101, u.x);
  let nx11 = mix(n011, n111, u.x);
  return mix(mix(nx00, nx10, u.y), mix(nx01, nx11, u.y), u.z);
}

fn g_gn2(p: vec2f, seed: u32) -> f32 {
  return g_gn3(vec3f(p.x, p.y, 0.5), seed);
}

fn g_fbm3(p: vec3f, gain: f32, fp_norm: f32, seed: u32) -> f32 {
  var total = 0.0;
  var amp = 1.0;
  var norm = 0.0;
  var freq = 1.0;
  for (var o = 0u; o < 6u; o++) {
    let w = smoothstep(0.18, 0.55, 1.0 / max(fp_norm * freq, 1e-5));
    if (w <= 0.0) { break; }
    total += amp * w * g_gn3(p * freq + vec3f(f32(o) * 13.7, f32(o) * 7.3, f32(o) * 19.1), seed + o * 31u);
    norm += amp;
    amp *= gain;
    freq *= 2.03;
  }
  return total / max(norm, 1e-4);
}

fn g_ridge3(p: vec3f, gain: f32, octaves: u32, seed: u32) -> f32 {
  var total = 0.0;
  var amp = 1.0;
  var norm = 0.0;
  var freq = 1.0;
  for (var o = 0u; o < 5u; o++) {
    if (o >= octaves) { break; }
    let r = 1.0 - abs(g_gn3(p * freq, seed + o * 37u));
    total += amp * r * r;
    norm += amp;
    amp *= gain;
    freq *= 2.07;
  }
  return total / max(norm, 1e-4);
}

// source: photo-real/src/noise.rs (facet), broken planar rock faces via Voronoi plane bisectors
fn g_facet3(p: vec3f, jitter: f32, seed: u32) -> f32 {
  let ip = floor(p);
  let i = vec3i(ip);
  var best1 = 1e9;
  var best2 = 1e9;
  var id1 = 0u;
  for (var dz = -1; dz <= 1; dz++) {
    for (var dy = -1; dy <= 1; dy++) {
      for (var dx = -1; dx <= 1; dx++) {
        let c = i + vec3i(dx, dy, dz);
        let h = g_hash(c.x, c.y, c.z, seed);
        let q = vec3f(c) + vec3f(0.5) + jitter * 0.45 * vec3f(g_unit(h, 1u) - 0.5, g_unit(h, 2u) - 0.5, g_unit(h, 3u) - 0.5);
        let d = dot(p - q, p - q);
        if (d < best1) {
          best2 = best1;
          best1 = d;
          id1 = h;
        } else if (d < best2) {
          best2 = d;
        }
      }
    }
  }
  let edge = sqrt(best2) - sqrt(best1);
  return (g_unit(id1, 4u) - 0.5) * 1.4 - 0.35 * exp(-edge * 6.0);
}

struct Cell2 { d1: f32, edge: f32, id: u32, delta: vec2f }

fn g_cell2(p: vec2f, jitter: f32, seed: u32) -> Cell2 {
  let ip = floor(p);
  let i = vec2i(ip);
  var d1 = 1e9;
  var d2 = 1e9;
  var id1 = 0u;
  var delta1 = vec2f(0.0);
  for (var dy = -1; dy <= 1; dy++) {
    for (var dx = -1; dx <= 1; dx++) {
      let c = i + vec2i(dx, dy);
      let h = g_hash(c.x, c.y, 17, seed);
      let q = vec2f(c) + vec2f(0.5) + jitter * 0.45 * vec2f(g_unit(h, 1u) - 0.5, g_unit(h, 2u) - 0.5);
      let diff = p - q;
      let d = dot(diff, diff);
      if (d < d1) {
        d2 = d1;
        d1 = d;
        id1 = h;
        delta1 = diff;
      } else if (d < d2) {
        d2 = d;
      }
    }
  }
  let r1 = sqrt(d1);
  let r2 = sqrt(d2);
  return Cell2(r1, r2 - r1, id1, delta1);
}

fn g_facet2(p: vec2f, jitter: f32, seed: u32) -> f32 {
  let c = g_cell2(p, jitter, seed);
  let val = (g_unit(c.id, 4u) - 0.5) * 1.15;
  let soft_bevel = smoothstep(0.0, 0.16, c.edge);
  return val * soft_bevel - 0.24 * exp(-c.edge * 5.5);
}

// source: photo-real/src/rock.rs (row), jittered 1D joint row
fn g_row(x: f32, jit: f32, seed: u32) -> vec4f {
  let i = floor(x);
  let e0 = i + jit * (g_unit(g_hash(i32(i), 13, 0, seed), 1u) - 0.5);
  let e1 = (i + 1.0) + jit * (g_unit(g_hash(i32(i + 1.0), 13, 0, seed), 1u) - 0.5);
  var a = e0;
  var b = e1;
  var n = i;
  if (x < a) {
    b = a;
    a = (i - 1.0) + jit * (g_unit(g_hash(i32(i - 1.0), 13, 0, seed), 1u) - 0.5);
    n = i - 1.0;
  } else if (x > b) {
    a = b;
    b = (i + 2.0) + jit * (g_unit(g_hash(i32(i + 2.0), 13, 0, seed), 1u) - 0.5);
    n = i + 1.0;
  }
  return vec4f(n, x - a, b - x, b - a);
}
