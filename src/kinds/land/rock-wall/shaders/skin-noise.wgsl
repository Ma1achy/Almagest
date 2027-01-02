// #import ../../../../makers/land/terrain/rock-look/solid/noise.wgsl

// source: legacy rock-look/land-kinds/lib.ts f2, f3, c2, c3, bed
fn rock_f2_oct(x0: f32, y0: f32, scale_m: f32, hurst: f32, fp: f32, seed: u32, octs: i32) -> f32 {
  var sum: f32 = 0.0;
  var amp: f32 = 1.0;
  var l = scale_m;
  var x = x0;
  var y = y0;
  let g = pow(0.4796, hurst);
  for (var k: i32 = 0; k < octs; k++) {
    if (l <= 2.0 * fp) {
      break;
    }
    let w = rock_step(2.0, 3.4, l / max(fp, 1e-6));
    sum += amp * w * rock_noise2(x / l + f32(k) * 17.3, y / l - f32(k) * 9.1, seed + u32(k));
    let t = x;
    x = 0.8 * x - 0.6 * y;
    y = 0.6 * t + 0.8 * y;
    l *= 0.4796;
    amp *= g;
  }
  return sum;
}

fn rock_f3_oct(x0: f32, y0: f32, z0: f32, scale_m: f32, hurst: f32, fp: f32, seed: u32, octs: i32) -> f32 {
  var sum: f32 = 0.0;
  var amp: f32 = 1.0;
  var l = scale_m;
  var x = x0;
  var y = y0;
  var z = z0;
  let g = pow(0.4796, hurst);
  for (var k: i32 = 0; k < octs; k++) {
    if (l <= 2.0 * fp) {
      break;
    }
    let w = rock_step(2.0, 3.4, l / max(fp, 1e-6));
    sum += amp * w * rock_noise3(x / l + f32(k) * 17.3, y / l - f32(k) * 9.1, z / l + f32(k) * 5.7, seed + u32(k));
    let t = x;
    x = 0.8 * x - 0.6 * z;
    z = 0.6 * t + 0.8 * z;
    l *= 0.4796;
    amp *= g;
  }
  return sum;
}

fn rock_c2_cell(x: f32, y: f32, seed: u32, jit: f32) -> vec4f {
  let i0 = i32(floor(x));
  let j0 = i32(floor(y));
  var da: f32 = 1e9;
  var db: f32 = 1e9;
  var ax: f32 = 0.0;
  var ay: f32 = 0.0;
  var bx: f32 = 0.0;
  var by: f32 = 0.0;
  var ia: u32 = 0u;
  for (var q: i32 = -1; q <= 1; q++) {
    for (var p: i32 = -1; p <= 1; p++) {
      let h = rock_hash2(i0 + p, j0 + q, seed);
      let dx = f32(i0 + p) + 0.5 + jit * (rock_bit(h, 0u) - 0.5) - x;
      let dy = f32(j0 + q) + 0.5 + jit * (rock_bit(h, 10u) - 0.5) - y;
      let d = dx * dx + dy * dy;
      if (d < da) {
        db = da; bx = ax; by = ay;
        da = d; ax = dx; ay = dy; ia = h;
      } else if (d < db) {
        db = d; bx = dx; by = dy;
      }
    }
  }
  let d1 = sqrt(da);
  let e = (db - da) / max(2.0 * sqrt((ax - bx) * (ax - bx) + (ay - by) * (ay - by)), 1e-6);
  let cid = rock_hash_u(ia, 1u, 7u);
  return vec4f(d1, sqrt(db), e, f32(cid & 16777215u));
}

fn rock_c3_cell(x: f32, y: f32, z: f32, seed: u32) -> vec4f {
  let i0 = i32(floor(x - 0.5));
  let j0 = i32(floor(y - 0.5));
  let k0 = i32(floor(z - 0.5));
  var da: f32 = 1e9;
  var db: f32 = 1e9;
  var ia: u32 = 0u;
  for (var r: i32 = 0; r < 2; r++) {
    for (var q: i32 = 0; q < 2; q++) {
      for (var p: i32 = 0; p < 2; p++) {
        let h = rock_hash3(i0 + p, j0 + q, k0 + r, seed);
        let dx = f32(i0 + p) + 0.5 + 0.62 * (rock_bit(h, 0u) - 0.5) - x;
        let dy = f32(j0 + q) + 0.5 + 0.62 * (rock_bit(h, 10u) - 0.5) - y;
        let dz = f32(k0 + r) + 0.5 + 0.62 * (rock_bit(h, 20u) - 0.5) - z;
        let d = dx * dx + dy * dy + dz * dz;
        if (d < da) {
          db = da; da = d; ia = h;
        } else if (d < db) {
          db = d;
        }
      }
    }
  }
  let d1 = sqrt(da);
  let d2 = sqrt(db);
  let cid = rock_hash_u(ia, 1u, 7u);
  return vec4f(d1, d2, 0.5 * (d2 - d1), f32(cid & 16777215u));
}

fn rock_bed_eval(z: f32, l: f32, seed: u32) -> vec3f {
  let u = z / l;
  let k = rock_stretch(u, seed, 0.65);
  let a = rock_line(k, seed, 0.65);
  let b = rock_line(k + 1, seed, 0.65);
  let t = clamp((u - a) / max(b - a, 0.05), 0.0, 1.0);
  let e = min(u - a, b - u);
  let bid = rock_hash2(k, 7, seed);
  return vec3f(f32(bid & 16777215u), t, e);
}

// source: legacy crags/photo-real/src/noise.rs bell, grain, fbm
fn rock_crag_bell(h: u32, k: u32) -> f32 {
  return (crag_bit(h, k) + crag_bit(h, k + 1u) + crag_bit(h, k + 2u) - 1.5) * 1.15;
}

fn rock_crag_fbm3(px: f32, py: f32, pz: f32, gain: f32, fp: f32, seed: u32) -> f32 {
  var sum: f32 = 0.0;
  var amp: f32 = 1.0;
  var l: f32 = 1.0;
  for (var i: i32 = 0; i < 6; i++) {
    if (l < 2.0 * fp) {
      break;
    }
    let w = rock_step(2.0, 4.0, l / max(fp, 1e-5));
    sum += w * amp * crag_gn(px / l, py / l, pz / l, seed + u32(i));
    l *= 0.5;
    amp *= gain;
  }
  return sum;
}

fn rock_crag_grain(pos: vec3f, top_l: f32, fp: f32, seed: u32) -> f32 {
  var sum: f32 = 0.0;
  var amp: f32 = 0.28;
  var l = top_l;
  for (var i: i32 = 0; i < 7; i++) {
    if (l < 2.0 * fp) {
      break;
    }
    let w = rock_step(2.0, 4.0, l / max(fp, 1e-5));
    sum += w * amp * crag_gn(pos.x / l, pos.y / l, pos.z / l, seed + u32(i));
    l *= 0.5;
    amp *= 0.72;
  }
  return sum;
}

// source: legacy crags/crags/src/mass.rs chips
fn rock_crag_chips(px: f32, py: f32, pz: f32, seed: u32) -> f32 {
  let ix = i32(floor(px));
  let iy = i32(floor(py));
  let iz = i32(floor(pz));
  var best: f32 = 9.0;
  var ox: f32 = 0.0;
  var oy: f32 = 0.0;
  var oz: f32 = 0.0;
  var best_h: u32 = 0u;
  let inv = 0.9 / 1023.0;
  for (var c: i32 = -1; c <= 1; c++) {
    for (var q: i32 = -1; q <= 1; q++) {
      for (var a: i32 = -1; a <= 1; a++) {
        let h = crag_hash(ix + a, iy + q, iz + c, seed);
        let dx = px - f32(ix + a) - (0.05 + inv * f32(h & 1023u));
        let dy = py - f32(iy + q) - (0.05 + inv * f32((h >> 10u) & 1023u));
        let dz = pz - f32(iz + c) - (0.05 + inv * f32((h >> 20u) & 1023u));
        let l = dx * dx + dy * dy + dz * dz;
        if (l < best) {
          best = l; ox = dx; oy = dy; oz = dz; best_h = h;
        }
      }
    }
  }
  return (crag_bit(best_h, 4u) - 0.5)
    + 2.6 * (ox * (crag_bit(best_h, 5u) - 0.5) + oy * (crag_bit(best_h, 6u) - 0.5) + oz * (crag_bit(best_h, 7u) - 0.5));
}
