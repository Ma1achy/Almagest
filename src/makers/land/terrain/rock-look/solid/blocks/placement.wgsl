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

// source: legacy rock-look/rock-look/blocks.ts bedOf: foot and head of a bed, then the length of its blocks along both joint sets
fn rock_block_row(k: i32, bed_m: f32, u_jit: f32, massive: f32, wide: f32, long_r: f32, seed: u32) -> vec4f {
  let lo = rock_line(k, seed + 2u, u_jit) * bed_m;
  let hi = rock_line(rock_bed_top(k, massive, seed), seed + 2u, u_jit) * bed_m;
  let thick = max(hi - lo, 0.05);
  let span = 0.45 * bed_m + 0.55 * thick;
  return vec4f(lo, hi, wide * span * select(1.0, 0.7, thick > 2.0 * bed_m), long_r * span);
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
  let row = rock_block_row(k, bed_m, u_jit, massive, wide, long_r, seed);
  let lo = row.x;
  let hi = row.y;
  let la_m = row.z;
  let lb_m = row.w;
  let hard = rock_bit(rock_hash2(k, 11, seed), 10u);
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
  let row = rock_block_row(k2, bed_m, u_jit, massive, wide, long_r, seed);
  let lo = row.x;
  let hi = row.y;
  let la_m = row.z;
  let lb_m = row.w;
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

// What is known of a block: 1 it stands, 2 it has fallen, 0 not asked yet. A ray asks the same few blocks at every step: the ground's shader keeps the answers, see ../kept.wgsl.
// #place blocks-begin
fn rock_block_known(id: u32) -> f32 {
  return 0.0;
}

fn rock_block_keep(id: u32, state: f32) -> f32 {
  return state;
}
// #place blocks-end

// The steps of 0.3 beds straight down that stay inside a block for certain: its three pairs of faces are planes, so where a line leaves them is known.
fn rock_block_way_down(
  i: i32, j: i32, k: i32, x: f32, y: f32, z: f32,
  bed_m: f32, u_jit: f32, massive: f32, wide: f32, long_r: f32, fr: array<f32, 9>, seed: u32
) -> i32 {
  let row = rock_block_row(k, bed_m, u_jit, massive, wide, long_r, seed);
  let sa = rock_row_seed(k, 1, seed);
  let sb = rock_cross_seed(i, k, seed);
  let mid = 0.5 * (row.x + row.y);
  let c = x * fr[6] + y * fr[7] + z * fr[8];
  let lean_a = 0.36 * (rock_bit(sa, 10u) - 0.5);
  let lean_b = 0.30 * (rock_bit(sb, 10u) - 0.5);
  let skew = 0.10 * (rock_bit(sb, 20u) - 0.5);
  let a = x * fr[0] + y * fr[1] + z * fr[2] + (c - mid) * lean_a;
  let b = x * fr[3] + y * fr[4] + z * fr[5] + (c - mid) * lean_b + skew * a;
  let down_a = fr[2] + fr[8] * lean_a;
  let down_b = fr[5] + fr[8] * lean_b + skew * down_a;
  let oa = rock_bit(sa, 0u);
  let ob = rock_bit(sb, 0u);
  let way_a = select(a - (rock_line(i, sa, 0.75) - oa) * row.z, a - (rock_line(i + 1, sa, 0.75) - oa) * row.z, down_a < 0.0) / select(max(down_a, 1e-4), min(down_a, -1e-4), down_a < 0.0);
  let way_b = select(b - (rock_line(j, sb, 0.75) - ob) * row.w, b - (rock_line(j + 1, sb, 0.75) - ob) * row.w, down_b < 0.0) / select(max(down_b, 1e-4), min(down_b, -1e-4), down_b < 0.0);
  let way_c = select(c - row.x, c - row.y, fr[8] < 0.0) / select(max(fr[8], 1e-4), min(fr[8], -1e-4), fr[8] < 0.0);
  let way = min(way_a, min(way_b, way_c));
  return clamp(i32(floor(way / (0.3 * bed_m) - 0.01)) + 1, 1, 15);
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
