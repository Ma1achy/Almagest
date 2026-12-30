// #import ../noise.wgsl

fn rock_bed_gone(k: i32, massive_share: f32, seed: u32) -> bool {
  return massive_share > 0.0 && rock_bit(rock_hash2(k, 21, seed), 0u) < massive_share;
}

fn rock_bed_bottom(k0: i32, massive_share: f32, seed: u32) -> i32 {
  var k = k0;
  for (var q: i32 = 0; q < 4; q++) {
    if (!rock_bed_gone(k, massive_share, seed)) {
      break;
    }
    k -= 1;
  }
  return k;
}

fn rock_bed_top(k0: i32, massive_share: f32, seed: u32) -> i32 {
  var k = k0 + 1;
  for (var q: i32 = 0; q < 4; q++) {
    if (!rock_bed_gone(k, massive_share, seed)) {
      break;
    }
    k += 1;
  }
  return k;
}

fn rock_row_seed(k: i32, jset: i32, seed: u32) -> u32 {
  let k_grp = i32(floor(f32(k) * 0.25));
  let grouped = rock_bit(rock_hash2(k_grp, jset, seed), 0u) < 0.6;
  let k_use = select(k + jset * 7, i32(floor(f32(k + jset * 7) * 0.25)), grouped);
  return rock_hash2(k_use, jset, seed + 1u);
}

fn rock_cross_seed(i: i32, k: i32, seed: u32) -> u32 {
  let r2 = rock_row_seed(k, 2, seed);
  let pick = select(0, i, rock_bit(rock_hash2(i, k, seed), 0u) < 0.45);
  return rock_hash_u(r2, u32(pick), 5u);
}

fn rock_part3(px: f32, py: f32, pz: f32, bed_m: f32, ragged_m: f32, seed: u32) -> f32 {
  return 0.147 * ragged_m * rock_noise3(px / (3.1 * bed_m), py / (3.1 * bed_m), pz / (2.2 * bed_m), seed + 95u)
    + rock_facets3(px, py, pz, 1.3 * bed_m, 0.45, seed + 96u, 0.7);
}

// source: legacy rock-look/rock-look/blocks.ts frame
fn rock_block_frame(way: f32, angle: f32, stand_v: bool, dip: f32, dip_way: f32) -> array<f32, 9> {
  let inv_d = 1.0 / sqrt(1.0 + dip * dip);
  var fcx = -dip * cos(dip_way) * inv_d;
  var fcy = -dip * sin(dip_way) * inv_d;
  var fcz = inv_d;
  var fax: f32 = 0.06;
  var fay: f32 = 0.03;
  var faz: f32 = 0.9977;
  var fbx = -sin(way);
  var fby = cos(way);
  var fbz = 0.06 * sin(way) - 0.03 * cos(way);
  if (stand_v) {
    fcx = cos(way);
    fcy = sin(way);
    fcz = -0.06 * cos(way) - 0.03 * sin(way);
  } else {
    let x1 = cos(way);
    let y1 = sin(way);
    let q1 = x1 * fcx + y1 * fcy;
    let tx1 = x1 - q1 * fcx;
    let ty1 = y1 - q1 * fcy;
    let tz1 = -q1 * fcz;
    let il1 = 1.0 / sqrt(tx1 * tx1 + ty1 * ty1 + tz1 * tz1);
    fax = tx1 * il1;
    fay = ty1 * il1;
    faz = tz1 * il1;
    let x2 = cos(way + angle);
    let y2 = sin(way + angle);
    let q2 = x2 * fcx + y2 * fcy;
    let tx2 = x2 - q2 * fcx;
    let ty2 = y2 - q2 * fcy;
    let tz2 = -q2 * fcz;
    let il2 = 1.0 / sqrt(tx2 * tx2 + ty2 * ty2 + tz2 * tz2);
    fbx = tx2 * il2;
    fby = ty2 * il2;
    fbz = tz2 * il2;
  }
  return array<f32, 9>(fax, fay, faz, fbx, fby, fbz, fcx, fcy, fcz);
}

// source: legacy rock-look/rock-look/blocks.ts here (center world coords of block i,j,k)
fn rock_block_center(
  i: i32,
  j: i32,
  k: i32,
  bed_m: f32,
  u_jit: f32,
  massive: f32,
  wide: f32,
  long_r: f32,
  ca: f32,
  inv_sn2: f32,
  fr: array<f32, 9>,
  seed: u32
) -> vec4f {
  let lo = rock_line(k, seed + 2u, u_jit) * bed_m;
  let hi = rock_line(rock_bed_top(k, massive, seed), seed + 2u, u_jit) * bed_m;
  let thick = max(hi - lo, 0.05);
  let hard = rock_bit(rock_hash2(k, 11, seed), 10u);
  let la_m = wide * (0.45 * bed_m + 0.55 * thick) * select(1.0, 0.7, thick > 2.0 * bed_m);
  let lb_m = long_r * (0.45 * bed_m + 0.55 * thick);
  let sa = rock_row_seed(k, 1, seed);
  let oa = rock_bit(sa, 0u);
  let sb = rock_cross_seed(i, k, seed);
  let ob = rock_bit(sb, 0u);
  let a_c = (0.5 * (rock_line(i, sa, 0.75) + rock_line(i + 1, sa, 0.75)) - oa) * la_m;
  let b_c = (0.5 * (rock_line(j, sb, 0.75) + rock_line(j + 1, sb, 0.75)) - ob) * lb_m - 0.10 * (rock_bit(sb, 20u) - 0.5) * a_c;
  let c_c = 0.5 * (lo + hi);
  let p_c = (a_c - b_c * ca) * inv_sn2;
  let r_c = (b_c - a_c * ca) * inv_sn2;
  let mx = fr[0] * p_c + fr[3] * r_c + fr[6] * c_c;
  let my = fr[1] * p_c + fr[4] * r_c + fr[7] * c_c;
  let mz = fr[2] * p_c + fr[5] * r_c + fr[8] * c_c;
  return vec4f(mx, my, mz, hard);
}

// source: legacy rock-look/rock-look/blocks.ts here (raw stands predicate at block center)
fn rock_block_stands_raw(
  o_m: f32,
  mx: f32,
  my: f32,
  mz: f32,
  blk_id: u32,
  hard: f32,
  bed_m: f32,
  back_m: f32,
  ragged_m: f32,
  keep_m: f32,
  seed: u32
) -> bool {
  let soft_back = back_m * (1.0 - hard);
  let cond1 = o_m + soft_back + ragged_m * (0.42 * rock_noise3(mx / (3.1 * bed_m), my / (3.1 * bed_m), mz / (2.2 * bed_m), seed + 95u) + 0.14 * (rock_bit(blk_id, 0u) - 0.5)) < keep_m;
  if (!cond1) {
    return false;
  }
  let b20 = rock_bit(blk_id, 20u);
  return o_m + soft_back * 0.8 - bed_m * (0.05 + 0.4 * b20 * b20) + rock_part3(mx, my, mz, bed_m, ragged_m, seed) < keep_m - 0.15 * bed_m;
}

// source: legacy rock-look/rock-look/blocks.ts here (block index holding world point X,Y,Z)
fn rock_block_index_at(
  px: f32,
  py: f32,
  pz: f32,
  bed_m: f32,
  u_jit: f32,
  massive: f32,
  wide: f32,
  long_r: f32,
  fr: array<f32, 9>,
  seed: u32
) -> vec3i {
  let a = px * fr[0] + py * fr[1] + pz * fr[2];
  let b = px * fr[3] + py * fr[4] + pz * fr[5];
  let c = px * fr[6] + py * fr[7] + pz * fr[8];
  let k2 = rock_bed_bottom(rock_stretch(c / bed_m, seed + 2u, u_jit), massive, seed);
  let lo = rock_line(k2, seed + 2u, u_jit) * bed_m;
  let hi = rock_line(rock_bed_top(k2, massive, seed), seed + 2u, u_jit) * bed_m;
  let thick = max(hi - lo, 0.05);
  let la_m = wide * (0.45 * bed_m + 0.55 * thick) * select(1.0, 0.7, thick > 2.0 * bed_m);
  let lb_m = long_r * (0.45 * bed_m + 0.55 * thick);
  let sa = rock_row_seed(k2, 1, seed);
  let oa = rock_bit(sa, 0u);
  let m_c = 0.5 * (lo + hi);
  let a2 = a + (c - m_c) * 0.36 * (rock_bit(sa, 10u) - 0.5);
  let i2 = rock_stretch(a2 / la_m + oa, sa, 0.75);
  let sb = rock_cross_seed(i2, k2, seed);
  let ob = rock_bit(sb, 0u);
  let b2 = b + (c - m_c) * 0.30 * (rock_bit(sb, 10u) - 0.5) + 0.10 * (rock_bit(sb, 20u) - 0.5) * a2;
  let j2 = rock_stretch(b2 / lb_m + ob, sb, 0.75);
  return vec3i(i2, j2, k2);
}

fn rock_block_back_holds_linear(
  cur_i: i32,
  cur_j: i32,
  cur_k: i32,
  cur_x: f32,
  cur_y: f32,
  cur_z: f32,
  cur_id: u32,
  px0: f32,
  py0: f32,
  pz0: f32,
  o_here: f32,
  og: vec3f,
  reach_m: f32,
  bed_m: f32,
  u_jit: f32,
  massive: f32,
  wide: f32,
  long_r: f32,
  back_m: f32,
  ragged_m: f32,
  keep_m: f32,
  ca: f32,
  inv_sn2: f32,
  fr: array<f32, 9>,
  seed: u32
) -> bool {
  let g_xy = sqrt(og.x * og.x + og.y * og.y);
  if (rock_bit(cur_id, 10u) >= 0.6 || g_xy <= 0.5) {
    return false;
  }
  let inv_g = 1.0 / g_xy;
  for (var step_n: i32 = 1; step_n <= 14; step_n++) {
    let ux = cur_x - og.x * inv_g * f32(step_n) * 0.3 * bed_m;
    let uy = cur_y - og.y * inv_g * f32(step_n) * 0.3 * bed_m;
    let o_b = o_here + og.x * (ux - px0) + og.y * (uy - py0) + og.z * (cur_z - pz0);
    let o_ba = o_b + og.z * 1.5 * bed_m;
    if (!(o_b < -0.25 * bed_m && o_ba < 0.0)) {
      return false;
    }
    let idx2 = rock_block_index_at(ux, uy, cur_z, bed_m, u_jit, massive, wide, long_r, fr, seed);
    if (idx2.x != cur_i || idx2.y != cur_j || idx2.z != cur_k) {
      let bid = rock_hash3(idx2.x, idx2.y, idx2.z, seed + 9u);
      let bc = rock_block_center(idx2.x, idx2.y, idx2.z, bed_m, u_jit, massive, wide, long_r, ca, inv_sn2, fr, seed);
      let bo = o_here + og.x * (bc.x - px0) + og.y * (bc.y - py0) + og.z * (bc.z - pz0);
      if (!rock_block_stands_raw(bo, bc.x, bc.y, bc.z, bid, bc.w, bed_m, back_m, ragged_m, keep_m, seed)) {
        return false;
      }
      if (bo < -reach_m - back_m - ragged_m) {
        return true;
      }
      for (var dn: i32 = 1; dn <= 14; dn++) {
        let uidx = rock_block_index_at(bc.x, bc.y, bc.z - f32(dn) * 0.3 * bed_m, bed_m, u_jit, massive, wide, long_r, fr, seed);
        if (uidx.x != idx2.x || uidx.y != idx2.y || uidx.z != idx2.z) {
          let uid = rock_hash3(uidx.x, uidx.y, uidx.z, seed + 9u);
          let uc = rock_block_center(uidx.x, uidx.y, uidx.z, bed_m, u_jit, massive, wide, long_r, ca, inv_sn2, fr, seed);
          let uo = o_here + og.x * (uc.x - px0) + og.y * (uc.y - py0) + og.z * (uc.z - pz0);
          return rock_block_stands_raw(uo, uc.x, uc.y, uc.z, uid, uc.w, bed_m, back_m, ragged_m, keep_m, seed);
        }
      }
      return true;
    }
  }
  return false;
}

// source: legacy rock-look/rock-look/blocks.ts here (non-recursive support check using linearized outline)
fn rock_block_supported_linear(
  i: i32,
  j: i32,
  k: i32,
  mx: f32,
  my: f32,
  mz: f32,
  blk_id: u32,
  o_m: f32,
  px0: f32,
  py0: f32,
  pz0: f32,
  o_here: f32,
  og: vec3f,
  reach_m: f32,
  bed_m: f32,
  u_jit: f32,
  massive: f32,
  wide: f32,
  long_r: f32,
  back_m: f32,
  ragged_m: f32,
  keep_m: f32,
  ca: f32,
  inv_sn2: f32,
  fr: array<f32, 9>,
  seed: u32
) -> bool {
  if (o_m < -reach_m - back_m - ragged_m) {
    return true;
  }
  var cur_i = i;
  var cur_j = j;
  var cur_k = k;
  var cur_x = mx;
  var cur_y = my;
  var cur_z = mz;
  var cur_id = blk_id;
  var cur_o = o_m;

  for (var depth: i32 = 0; depth < 10; depth++) {
    if (cur_o < -reach_m - back_m - ragged_m) {
      return true;
    }
    var found_under = false;
    var under_ok = false;
    var u_i = cur_i;
    var u_j = cur_j;
    var u_k = cur_k;
    var u_x = cur_x;
    var u_y = cur_y;
    var u_z = cur_z;
    var u_id = cur_id;
    var u_o = cur_o;

    for (var step_n: i32 = 1; step_n <= 14; step_n++) {
      let idx2 = rock_block_index_at(cur_x, cur_y, cur_z - f32(step_n) * 0.3 * bed_m, bed_m, u_jit, massive, wide, long_r, fr, seed);
      if (idx2.x != cur_i || idx2.y != cur_j || idx2.z != cur_k) {
        found_under = true;
        u_i = idx2.x;
        u_j = idx2.y;
        u_k = idx2.z;
        u_id = rock_hash3(u_i, u_j, u_k, seed + 9u);
        let uc = rock_block_center(u_i, u_j, u_k, bed_m, u_jit, massive, wide, long_r, ca, inv_sn2, fr, seed);
        u_x = uc.x;
        u_y = uc.y;
        u_z = uc.z;
        u_o = o_here + og.x * (u_x - px0) + og.y * (u_y - py0) + og.z * (u_z - pz0);
        under_ok = rock_block_stands_raw(u_o, u_x, u_y, u_z, u_id, uc.w, bed_m, back_m, ragged_m, keep_m, seed);
        break;
      }
    }
    if (!found_under) {
      return true;
    }
    if (under_ok) {
      if (rock_block_back_holds_linear(
        cur_i, cur_j, cur_k, cur_x, cur_y, cur_z, cur_id, px0, py0, pz0, o_here, og,
        reach_m, bed_m, u_jit, massive, wide, long_r, back_m, ragged_m, keep_m, ca, inv_sn2, fr, seed
      )) {
        return true;
      }
      cur_i = u_i;
      cur_j = u_j;
      cur_k = u_k;
      cur_x = u_x;
      cur_y = u_y;
      cur_z = u_z;
      cur_id = u_id;
      cur_o = u_o;
      continue;
    }
    return rock_block_back_holds_linear(
      cur_i, cur_j, cur_k, cur_x, cur_y, cur_z, cur_id, px0, py0, pz0, o_here, og,
      reach_m, bed_m, u_jit, massive, wide, long_r, back_m, ragged_m, keep_m, ca, inv_sn2, fr, seed
    );
  }
  return true;
}

// source: legacy rock-look/rock-look/sides.ts benches
fn rock_macro_benches(px: f32, py: f32, pz: f32, bench_m: f32, back_m: f32, dip: f32, dip_way: f32, pixel_m: f32, seed: u32) -> vec2f {
  if (bench_m <= 0.5) {
    return vec2f(0.0, 0.0);
  }
  let vis = rock_step(1.2, 3.0, bench_m / max(pixel_m, 1e-4));
  let amp = min(0.42 * bench_m, 1.2 + 1.8 * back_m);
  if (vis <= 0.0) {
    return vec2f(0.0, 0.45 * amp);
  }
  let z_w = pz + dip * (px * cos(dip_way) + py * sin(dip_way)) + 0.5 * rock_noise2(px / (7.0 * bench_m), py / (7.0 * bench_m), seed + 751u);
  let k = rock_stretch(z_w / bench_m, seed + 750u, 0.70);
  let lo = rock_line(k, seed + 750u, 0.70);
  let hi = rock_line(k + 1, seed + 750u, 0.70);
  let u = z_w / bench_m;
  let edge_u = min(u - lo, hi - u);
  let own_h = rock_bit(rock_hash2(k, 11, seed + 750u), 0u);
  let next_h = rock_bit(rock_hash2(k + select(1, -1, (u - lo) < (hi - u)), 11, seed + 750u), 0u);
  let blend = rock_step(0.0, 0.10, edge_u);
  let h_eff = mix(0.5 * (own_h + next_h), own_h, blend);
  let d_bench = vis * (amp * (h_eff - 0.45) + rock_facets3(px, py, pz, 1.6 * bench_m, 0.28, seed + 752u, 0.7));
  return vec2f(d_bench, (1.0 - vis) * 0.45 * amp);
}

// source: legacy rock-look/rock-look/blocks.ts close-up surface facets & 3-octave roughness
fn rock_blocks_surface_detail(pos_m: vec3f, d_in: f32, bed_m: f32, rough_m: f32, fresh_f: f32, pixel_m: f32, seed: u32) -> f32 {
  var d_val = d_in;
  if (d_val < 5.0 * rough_m + 0.05 * bed_m) {
    var lf = 0.45 * bed_m;
    let lean_f = min(0.10, 3.0 * rough_m) * fresh_f;
    for (var q2: i32 = 0; q2 < 4; q2++) {
      if (lf <= 5.0 * pixel_m) {
        break;
      }
      d_val += rock_step(5.0, 12.0, lf / max(pixel_m, 1e-5)) * rock_facets3(pos_m.x, pos_m.y, pos_m.z, lf, lean_f, seed + 70u + u32(q2), 0.25);
      lf *= 0.34;
    }
    var ln = 0.2 * min(1.0, bed_m);
    var am = 0.5 * rough_m * pow(ln, 0.8);
    for (var q3: i32 = 0; q3 < 3; q3++) {
      if (ln <= 3.0 * pixel_m) {
        break;
      }
      d_val += am * rock_noise3(pos_m.x / ln + f32(q3) * 5.0, pos_m.y / ln, pos_m.z / ln, seed + 60u + u32(q3));
      ln *= 0.45;
      am *= 0.53;
    }
  }
  return d_val;
}
