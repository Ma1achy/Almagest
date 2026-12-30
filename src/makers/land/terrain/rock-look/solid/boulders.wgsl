// #import ./noise.wgsl

// source: legacy rock-look/rock-look/boulders.ts boulders
fn rock_boulders_eval(
  pos_m: vec3f,
  ground_h_m: f32,
  ground_grad_xy: vec2f,
  pixel_m: f32,
  sizes_m: vec3f,
  covers: vec3f,
  worn_share: f32,
  rough_share: f32,
  seed: u32
) -> vec4f {
  let px0 = pos_m.x;
  let py0 = pos_m.y;
  let pz0 = pos_m.z;
  let ggx = ground_grad_xy.x;
  let ggy = ground_grad_xy.y;
  let up_m = pz0 - ground_h_m;
  var best: f32 = 1e9;
  var hit_id: u32 = 0u;
  var hit_size: f32 = 0.0;

  for (var k: i32 = 0; k < 3; k++) {
    let size_m = select(select(sizes_m.z, sizes_m.y, k == 1), sizes_m.x, k == 0);
    let cover = select(select(covers.z, covers.y, k == 1), covers.x, k == 0);
    if (size_m < 3.0 * pixel_m || cover <= 0.002) {
      continue;
    }
    if (up_m > 1.3 * size_m) {
      best = min(best, up_m - 1.1 * size_m);
      continue;
    }
    let grid_m = size_m * 1.05;
    let i0 = i32(floor(px0 / grid_m));
    let j0 = i32(floor(py0 / grid_m));
    best = min(best, 0.45 * size_m);

    for (var dj: i32 = -1; dj <= 1; dj++) {
      for (var di: i32 = -1; di <= 1; di++) {
        let ci = i0 + di;
        let cj = j0 + dj;
        let h = rock_hash2(ci, cj, seed + u32(31 * k));
        if (rock_bit(h, 20u) >= cover) {
          continue;
        }
        let ha = rock_hash_u(h, 1u, 3u);
        let hb = rock_hash_u(h, 2u, 3u);
        let lx = (f32(ci) + 0.5 + 0.7 * (rock_bit(h, 0u) - 0.5)) * grid_m;
        let ly = (f32(cj) + 0.5 + 0.7 * (rock_bit(h, 10u) - 0.5)) * grid_m;
        let s0 = 0.5 * size_m * (0.62 + 0.38 * rock_bit(ha, 0u));
        let e0 = s0;
        let e1 = s0 * (0.60 + 0.35 * rock_bit(ha, 10u));
        let e2 = s0 * (0.38 + 0.35 * rock_bit(ha, 20u));
        let rad = sqrt(e0 * e0 + e1 * e1 + e2 * e2);

        let nrx = -ggx + 0.8 * (rock_bit(hb, 0u) - 0.5);
        let nry = -ggy + 0.8 * (rock_bit(hb, 10u) - 0.5);
        let n_inv = 1.0 / sqrt(nrx * nrx + nry * nry + 1.0);
        let nux = nrx * n_inv;
        let nuy = nry * n_inv;
        let nuz = n_inv;
        let lz = ground_h_m + ggx * (lx - px0) + ggy * (ly - py0) + e2 * (0.55 + 0.3 * rock_bit(hb, 5u)) * nuz;
        let relx = px0 - lx;
        let rely = py0 - ly;
        let relz = pz0 - lz;
        let dist_c = sqrt(relx * relx + rely * rely + relz * relz) - rad;
        if (dist_c > best) {
          continue;
        }
        if (dist_c > 0.3 * size_m) {
          best = min(best, dist_c);
          continue;
        }

        let ang = ROCK_TAU * rock_bit(hb, 20u);
        let c_a = cos(ang);
        let s_a = sin(ang);
        let inv_nz = 1.0 / (1.0 + nuz);
        let axx = 1.0 - nux * nux * inv_nz;
        let axy = -nux * nuy * inv_nz;
        let axz = -nux;
        let bxx = axy;
        let bxy = 1.0 - nuy * nuy * inv_nz;
        let bxz = -nuy;
        let u = (axx * c_a + bxx * s_a) * relx + (axy * c_a + bxy * s_a) * rely + (axz * c_a + bxz * s_a) * relz;
        let v = (bxx * c_a - axx * s_a) * relx + (bxy * c_a - axy * s_a) * rely + (bxz * c_a - axz * s_a) * relz;
        let w = nux * relx + nuy * rely + nuz * relz;

        let rw = worn_share * size_m;
        let bp = abs(u) - e0 + rw;
        let bq = abs(v) - e1 + rw;
        let bt = abs(w) - e2 + rw;
        let mbp = max(bp, 0.0);
        let mbq = max(bq, 0.0);
        let mbt = max(bt, 0.0);
        var d_s = sqrt(mbp * mbp + mbq * mbq + mbt * mbt) + min(max(bp, max(bq, bt)), 0.0) - rw;
        for (var nc: i32 = 0; nc < 3; nc++) {
          let hw = rock_hash_u(ha, u32(nc), 5u);
          let phi = ROCK_TAU * rock_bit(hw, 0u);
          let cz = 0.9 * (rock_bit(hw, 10u) - 0.3);
          let cr = sqrt(max(0.0, 1.0 - cz * cz));
          let cx = cr * cos(phi);
          let cy = cr * sin(phi);
          let lim = (abs(cx) * e0 + abs(cy) * e1 + abs(cz) * e2) * (0.62 + 0.3 * rock_bit(hw, 20u));
          let cut_p = u * cx + v * cy + w * cz - lim;
          if (cut_p > d_s) {
            d_s = cut_p;
          }
        }
        if (d_s < 0.12 * size_m) {
          let rl = 0.3 * size_m;
          d_s += rough_share * size_m * (rock_noise3(px0 / rl, py0 / rl, pz0 / rl, ha & 255u) + 0.45 * rock_noise3(px0 / rl * 2.3, py0 / rl * 2.3, pz0 / rl * 2.3, 7u));
        }
        if (d_s < best) {
          best = d_s;
          hit_id = ha;
          hit_size = size_m;
        }
      }
    }
  }
  let d_scaled = best * 0.85;
  return vec4f(d_scaled, max(abs(d_scaled) * 0.78, 0.0), f32(hit_id & 16777215u), hit_size);
}

// source: Golombek et al. (2021) cumulative rock area cover F_k(D) = k * exp(-q * D), q = 1.79 + 0.152 / k
fn rock_golombek_cover(diameter_m: f32, total_cover: f32) -> f32 {
  let k = clamp(total_cover, 0.0, 0.85);
  if (k <= 1e-5) {
    return 0.0;
  }
  let q = 1.79 + 0.152 / max(k, 0.005);
  return k * exp(-q * max(diameter_m, 0.0));
}

// source: Golombek et al. (2021) sub-pixel unresolved stone area F_k(0) - F_k(pixel_m)
fn rock_subpixel_stone_cover(pixel_m: f32, total_cover: f32) -> f32 {
  let k = clamp(total_cover, 0.0, 0.85);
  return max(0.0, k - rock_golombek_cover(pixel_m, k));
}

// source: Olano & Baker (2010) LEAN roughness variance accumulation across unresolved sub-pixel scales
fn rock_subpixel_roughness(base_rough: f32, pixel_m: f32, bed_m: f32, rough_m: f32, fresh_f: f32, sub_stone_cover: f32) -> f32 {
  var sigma2 = 0.22 * clamp(sub_stone_cover, 0.0, 1.0);
  var lf = 0.45 * max(bed_m, 0.08);
  let lean_f = min(0.10, 3.0 * max(rough_m, 0.005)) * clamp(fresh_f, 0.0, 1.0);
  for (var q: i32 = 0; q < 4; q++) {
    let resolved = rock_step(5.0, 12.0, lf / max(pixel_m, 1e-5));
    sigma2 += (1.0 - resolved) * lean_f * lean_f * 1.6;
    lf *= 0.34;
  }
  return clamp(sqrt(base_rough * base_rough + 2.0 * sigma2), 0.04, 1.0);
}

// source: Jensen et al. (1999) thin water film total internal reflection (r_e = 0.066, r_i = 0.47)
fn rock_wet_film_albedo(albedo: vec3f, wet_share: f32) -> vec3f {
  let w = clamp(wet_share, 0.0, 1.0);
  let wet_col = ((1.0 - 0.066) * (1.0 - 0.47) * albedo) / max(vec3f(1.0) - 0.47 * albedo, vec3f(0.05));
  return mix(albedo, wet_col, w);
}
