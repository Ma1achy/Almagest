// #import ./placement.wgsl

// source: legacy rock-look/rock-look/blocks.ts here, what holds a block up, asked of the outline its caller gives
fn rock_block_find_back(
  cur_i: i32,
  cur_j: i32,
  cur_k: i32,
  cur_x: f32,
  cur_y: f32,
  cur_z: f32,
  cur_id: u32,
  cur_o: f32,
  bed_m: f32,
  u_jit: f32,
  massive: f32,
  wide: f32,
  long_r: f32,
  fr: array<f32, 9>,
  seed: u32
) -> vec4i {
  if (rock_bit(cur_id, 10u) >= 0.6) {
    return vec4i(0, 0, 0, 0);
  }
  let e = 0.1 * bed_m;
  let gx = (rock_field_outline(vec3f(cur_x + e, cur_y, cur_z)) - cur_o) / e;
  let gy = (rock_field_outline(vec3f(cur_x, cur_y + e, cur_z)) - cur_o) / e;
  let g_xy = sqrt(gx * gx + gy * gy);
  if (g_xy <= 0.5) {
    return vec4i(0, 0, 0, 0);
  }
  let inv_g = 1.0 / g_xy;
  for (var step_n: i32 = 1; step_n <= 14; step_n++) {
    let ux = cur_x - gx * inv_g * f32(step_n) * 0.3 * bed_m;
    let uy = cur_y - gy * inv_g * f32(step_n) * 0.3 * bed_m;
    let o_b = rock_field_outline(vec3f(ux, uy, cur_z));
    let o_ba = rock_field_outline(vec3f(ux, uy, cur_z + 1.5 * bed_m));
    if (!(o_b < -0.25 * bed_m && o_ba < 0.0)) {
      return vec4i(0, 0, 0, 0);
    }
    let idx2 = rock_block_index_at(ux, uy, cur_z, bed_m, u_jit, massive, wide, long_r, fr, seed);
    if (idx2.x != cur_i || idx2.y != cur_j || idx2.z != cur_k) {
      return vec4i(idx2.x, idx2.y, idx2.z, 1);
    }
  }
  return vec4i(0, 0, 0, 0);
}

fn rock_block_supported(
  i: i32,
  j: i32,
  k: i32,
  mx: f32,
  my: f32,
  mz: f32,
  blk_id: u32,
  o_m: f32,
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
  var prev_i = i;
  var prev_j = j;
  var prev_k = k;

  for (var depth: i32 = 0; depth < 16; depth++) {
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

    for (var step_n: i32 = rock_block_way_down(cur_i, cur_j, cur_k, cur_x, cur_y, cur_z, bed_m, u_jit, massive, wide, long_r, fr, seed); step_n <= 14; step_n++) {
      let idx2 = rock_block_index_at(cur_x, cur_y, cur_z - f32(step_n) * 0.3 * bed_m, bed_m, u_jit, massive, wide, long_r, fr, seed);
      if (idx2.x != cur_i || idx2.y != cur_j || idx2.z != cur_k) {
        found_under = true;
        u_i = idx2.x;
        u_j = idx2.y;
        u_k = idx2.z;
        if (u_i == prev_i && u_j == prev_j && u_k == prev_k) {
          under_ok = false;
          break;
        }
        u_id = rock_hash3(u_i, u_j, u_k, seed + 9u);
        let uc = rock_block_center(u_i, u_j, u_k, bed_m, u_jit, massive, wide, long_r, ca, inv_sn2, fr, seed);
        u_x = uc.x;
        u_y = uc.y;
        u_z = uc.z;
        u_o = rock_field_outline(vec3f(u_x, u_y, u_z));
        under_ok = rock_block_stands_raw(u_o, u_x, u_y, u_z, u_id, uc.w, bed_m, back_m, ragged_m, keep_m, seed);
        break;
      }
    }
    if (!found_under) {
      return true;
    }
    if (under_ok) {
      prev_i = cur_i; prev_j = cur_j; prev_k = cur_k;
      cur_i = u_i; cur_j = u_j; cur_k = u_k;
      cur_x = u_x; cur_y = u_y; cur_z = u_z;
      cur_id = u_id; cur_o = u_o;
      continue;
    }
    let bk = rock_block_find_back(
      cur_i, cur_j, cur_k, cur_x, cur_y, cur_z, cur_id, cur_o,
      bed_m, u_jit, massive, wide, long_r, fr, seed
    );
    if (bk.w == 0 || (bk.x == prev_i && bk.y == prev_j && bk.z == prev_k)) {
      return false;
    }
    let b_id = rock_hash3(bk.x, bk.y, bk.z, seed + 9u);
    let bc = rock_block_center(bk.x, bk.y, bk.z, bed_m, u_jit, massive, wide, long_r, ca, inv_sn2, fr, seed);
    let b_o = rock_field_outline(vec3f(bc.x, bc.y, bc.z));
    if (!rock_block_stands_raw(b_o, bc.x, bc.y, bc.z, b_id, bc.w, bed_m, back_m, ragged_m, keep_m, seed)) {
      return false;
    }
    prev_i = cur_i; prev_j = cur_j; prev_k = cur_k;
    cur_i = bk.x; cur_j = bk.y; cur_k = bk.z;
    cur_x = bc.x; cur_y = bc.y; cur_z = bc.z;
    cur_id = b_id; cur_o = b_o;
  }
  return true;
}

// source: legacy rock-look/rock-look/blocks.ts blocks, over the outline its caller gives as fn rock_field_outline(p: vec3f) -> f32
// source: measured against steps of an eighth of a pixel: as many pixels agree at 1.0 as at 0.44
const ROCK_BLOCK_STEP: f32 = 0.9;

fn rock_blocks_eval(pos_m: vec3f, pixel_m: f32, rec: array<f32, 32>) -> array<f32, 12> {
  let px0 = pos_m.x;
  let py0 = pos_m.y;
  let pz0 = pos_m.z;
  let seed = u32(rec[0]);
  let bed_m = max(rec[1], 0.08);
  let uneven = rec[2];
  let massive = rec[3];
  let wide = max(rec[4], 0.5);
  let long_r = max(rec[5], 0.5);
  let way = rec[6];
  let angle = clamp(rec[7], 0.35, 2.75);
  let stand_v = rec[8] > 0.5;
  let dip = rec[9];
  let dip_way = rec[10];
  let back_m = rec[11];
  let ragged_m = rec[12];
  let keep_m = rec[13];
  let open_m = rec[14];
  let worn_m = rec[15];
  let rough_m = rec[16];
  let fresh_f = rec[17];
  let bench_m = rec[31];

  let outline_d_m = rock_field_outline(pos_m);
  let bench = rock_macro_benches(px0, py0, pz0, bench_m, back_m, dip, dip_way, pixel_m, seed);
  let far_blend = rock_step(0.20, 0.45, pixel_m / bed_m);
  let o_here = outline_d_m + select(0.0, bench.x * far_blend, abs(outline_d_m) < 2.0 * max(bench_m, 1.0));
  let half_m = 0.62 * bed_m * sqrt(wide * wide + long_r * long_r + 1.0) * select(1.0, 1.5, massive > 0.0);
  let reach_m = half_m + 0.6 * ragged_m + keep_m;
  let err_bound = bench.y + far_blend * (0.45 * ragged_m + 0.45 * back_m + 0.5 * bed_m);

  if (o_here > reach_m + 0.25 * bed_m) {
    let d_far = o_here - reach_m;
    return array<f32, 12>(d_far, d_far * 0.39, err_bound, 0.0, 0.0, 0.5, 0.5, 9.0, bed_m, 0.0, 0.0, 0.0);
  }
  if (o_here < -reach_m - back_m - ragged_m) {
    let d_in = max(o_here, -bed_m);
    return array<f32, 12>(d_in, abs(d_in) * 0.38, err_bound, 0.0, 0.0, 0.5, 0.5, 9.0, bed_m, 0.0, 0.0, 0.0);
  }
  if (far_blend >= 1.0) {
    return array<f32, 12>(o_here, abs(o_here) * 0.36, err_bound, 0.0, 0.0, 0.5, 0.5, 9.0, bed_m, 0.0, 0.0, 0.0);
  }

  let fr = rock_block_frame(way, angle, stand_v, dip, dip_way);
  let ca = select(cos(angle), 0.0, stand_v);
  let sn = select(sin(angle), 1.0, stand_v);
  let inv_sn2 = 1.0 / max(sn * sn, 0.05);

  let w_amp = 0.05 * bed_m;
  let w_freq = 0.23 / bed_m;
  let pwx = px0 + w_amp * rock_noise3(px0 * w_freq, py0 * w_freq, pz0 * w_freq, seed + 91u);
  let pwy = py0 + w_amp * rock_noise3(px0 * w_freq + 7.0, py0 * w_freq, pz0 * w_freq, seed + 92u);
  let pwz = pz0 + 0.7 * w_amp * rock_noise3(px0 * w_freq * 0.6, py0 * w_freq * 0.6, pz0 * w_freq + 5.0, seed + 93u);
  let a_base = pwx * fr[0] + pwy * fr[1] + pwz * fr[2];
  let b_base = pwx * fr[3] + pwy * fr[4] + pwz * fr[5];
  let c_coord = pwx * fr[6] + pwy * fr[7] + pwz * fr[8];
  let u_jit = uneven * 0.9;
  let k0 = rock_bed_bottom(rock_stretch(c_coord / bed_m, seed + 2u, u_jit), massive, seed);
  let k1 = rock_bed_top(k0, massive, seed);
  let c_mid = c_coord / bed_m - 0.5 * (rock_line(k0, seed + 2u, u_jit) + rock_line(k1, seed + 2u, u_jit));
  let parted = select(0.0, rock_part3(pwx, pwy, pwz, bed_m, ragged_m, seed), abs(o_here) < reach_m);
  let slit = 0.5 * open_m;

  var best: f32 = 9e9;
  var inside_own = false;
  var h_id: u32 = 0u;
  var h_bed: i32 = k0;
  var h_hard: f32 = 0.5;
  var h_up: f32 = 0.5;
  var h_thick: f32 = bed_m;
  var h_edge: f32 = 9.0;

  for (var kk: i32 = 0; kk < 2; kk++) {
    var k = k0;
    if (kk == 1) {
      k = select(rock_bed_bottom(k0 - 1, massive, seed), k1, c_mid > 0.0);
    }
    let row = rock_block_row(k, bed_m, u_jit, massive, wide, long_r, seed);
    let lo = row.x;
    let hi = row.y;
    let la_m = row.z;
    let lb_m = row.w;
    let thick = max(hi - lo, 0.05);
    let hard = rock_bit(rock_hash2(k, 11, seed), 10u);
    let sa = rock_row_seed(k, 1, seed);
    let oa = rock_bit(sa, 0u);
    let a_val = a_base + (c_coord - 0.5 * (lo + hi)) * 0.36 * (rock_bit(sa, 10u) - 0.5);
    let i0 = rock_stretch(a_val / la_m + oa, sa, 0.75);
    let a_mid = a_val / la_m + oa - 0.5 * (rock_line(i0, sa, 0.75) + rock_line(i0 + 1, sa, 0.75));
    let i_step = select(-1, 1, a_mid > 0.0);

    for (var ii: i32 = 0; ii < 2; ii++) {
      let i = i0 + ii * i_step;
      let a0 = (rock_line(i, sa, 0.75) - oa) * la_m;
      let a1 = (rock_line(i + 1, sa, 0.75) - oa) * la_m;
      let sb = rock_cross_seed(i, k, seed);
      let ob = rock_bit(sb, 0u);
      let b_val = b_base + (c_coord - 0.5 * (lo + hi)) * 0.30 * (rock_bit(sb, 10u) - 0.5) + 0.10 * (rock_bit(sb, 20u) - 0.5) * a_val;
      let j0 = rock_stretch(b_val / lb_m + ob, sb, 0.75);
      let b_mid = b_val / lb_m + ob - 0.5 * (rock_line(j0, sb, 0.75) + rock_line(j0 + 1, sb, 0.75));
      let j_step = select(-1, 1, b_mid > 0.0);

      for (var jj: i32 = 0; jj < 2; jj++) {
        let j = j0 + jj * j_step;
        let b0 = (rock_line(j, sb, 0.75) - ob) * lb_m;
        let b1 = (rock_line(j + 1, sb, 0.75) - ob) * lb_m;
        let blk_id = rock_hash3(i, j, k, seed + 9u);

        let ha0 = rock_hash_u(u32(i), sa, 1u);
        let ha1 = rock_hash_u(u32(i + 1), sa, 1u);
        let hb0 = rock_hash_u(u32(j), sb, 1u);
        let hb1 = rock_hash_u(u32(j + 1), sb, 1u);
        let sa0 = slit * select(0.5 + 1.6 * rock_bit(ha0, 15u), 0.12, rock_bit(ha0, 5u) < 0.62);
        let sa1 = slit * select(0.5 + 1.6 * rock_bit(ha1, 15u), 0.12, rock_bit(ha1, 5u) < 0.62);
        let sb0 = slit * select(0.5 + 1.6 * rock_bit(hb0, 15u), 0.12, rock_bit(hb0, 5u) < 0.62);
        let sb1 = slit * select(0.5 + 1.6 * rock_bit(hb1, 15u), 0.12, rock_bit(hb1, 5u) < 0.62);
        let u_box = max(a0 - a_val + sa0, a_val - a1 + sa1);
        let v_box = max(b0 - b_val + sb0, b_val - b1 + sb1);
        let t_box = max(lo - c_coord, c_coord - hi) + slit * 0.6;
        let wear_r = worn_m * (1.5 - hard);
        let is_own = (kk == 0 && ii == 0 && jj == 0);

        let b20 = rock_bit(blk_id, 20u);
        let own_off = back_m * (1.0 - hard) * 0.8 - bed_m * (0.05 + 0.4 * b20 * b20);
        let pb = u_box + wear_r;
        let qb = v_box + wear_r;
        let rb = t_box + wear_r;
        let mpb = max(pb, 0.0);
        let mqb = max(qb, 0.0);
        let mrb = max(rb, 0.0);
        let d_box = sqrt(mpb * mpb + mqb * mqb + mrb * mrb) + min(max(pb, max(qb, rb)), 0.0) - wear_r;
        var cut_d = o_here + own_off + parted;
        let near0 = max(d_box, cut_d);
        if (!is_own && near0 >= best) {
          continue;
        }

        var state = rock_block_known(blk_id);
        if (state == 0.0) {
          let a_center = 0.5 * (a0 + a1);
          let b_center = 0.5 * (b0 + b1) - 0.10 * (rock_bit(sb, 20u) - 0.5) * a_center;
          let c_center = 0.5 * (lo + hi);
          let p_c = (a_center - b_center * ca) * inv_sn2;
          let r_c = (b_center - a_center * ca) * inv_sn2;
          let mx = fr[0] * p_c + fr[3] * r_c + fr[6] * c_center;
          let my = fr[1] * p_c + fr[4] * r_c + fr[7] * c_center;
          let mz = fr[2] * p_c + fr[5] * r_c + fr[8] * c_center;
          let o_m = rock_field_outline(vec3f(mx, my, mz));
          var stood = rock_block_stands_raw(o_m, mx, my, mz, blk_id, hard, bed_m, back_m, ragged_m, keep_m, seed);
          if (stood) {
            stood = rock_block_supported(
              i, j, k, mx, my, mz, blk_id, o_m,
              reach_m, bed_m, u_jit, massive, wide, long_r, back_m, ragged_m, keep_m, ca, inv_sn2, fr, seed
            );
          }
          state = rock_block_keep(blk_id, select(2.0, 1.0, stood));
        }
        let stands = state == 1.0;

        if (is_own) {
          h_id = blk_id;
          h_bed = k;
          h_hard = hard;
          h_up = clamp((c_coord - lo) / thick, 0.0, 1.0);
          h_thick = thick;
          let near1 = -max(u_box, max(v_box, t_box));
          let near2 = -max(min(u_box, v_box), min(max(u_box, v_box), t_box));
          h_edge = select(near1, near2, near1 < 3.0 * rough_m + 0.02);
          inside_own = stands;
        }
        if (!stands) {
          continue;
        }

        if (near0 < best && near0 < 0.1 * bed_m && cut_d > -0.35 * bed_m) {
          let ma = 0.5 * (a0 + a1) - a_val;
          let mb = 0.5 * (b0 + b1) - b_val;
          let mc = 0.5 * (lo + hi) - c_coord;
          let gp = (ma - mb * ca) * inv_sn2;
          let gr = (mb - ma * ca) * inv_sn2;
          let tmx = fr[0] * gp + fr[3] * gr + fr[6] * mc;
          let tmy = fr[1] * gp + fr[4] * gr + fr[7] * mc;
          let tmz = fr[2] * gp + fr[5] * gr + fr[8] * mc;
          let to_len = max(sqrt(tmx * tmx + tmy * tmy + tmz * tmz), 1e-6);
          let inv_to = 1.0 / to_len;
          let dxm = tmx * inv_to;
          let dym = tmy * inv_to;
          let dzm = tmz * inv_to;
          let e1 = min(to_len, 0.12 * bed_m);
          let p1 = vec3f(pwx + dxm * e1, pwy + dym * e1, pwz + dzm * e1);
          cut_d = max(cut_d, rock_field_outline(p1) + own_off + rock_part3(p1.x, p1.y, p1.z, bed_m, ragged_m, seed));
          let e2 = min(to_len, 0.28 * bed_m);
          let p2 = vec3f(pwx + dxm * e2, pwy + dym * e2, pwz + dzm * e2);
          cut_d = max(cut_d, rock_field_outline(p2) + own_off + rock_part3(p2.x, p2.y, p2.z, bed_m, ragged_m, seed));
        }
        let dd = max(d_box, cut_d);
        if (dd < best) {
          best = dd;
          if ((kk != 0 || ii != 0 || jj != 0) && !inside_own) {
            h_id = blk_id;
            h_bed = k;
            h_hard = hard;
            h_up = clamp((c_coord - lo) / thick, 0.0, 1.0);
            h_thick = thick;
          }
        }
      }
    }
  }

  let cap_d = max(o_here - reach_m, 0.3 * bed_m * min(1.0, min(wide, long_r)));
  let d_raw = min(best, cap_d);
  let d_val = rock_blocks_surface_detail(pos_m, d_raw, bed_m, rough_m, fresh_f, pixel_m, seed);
  let d_final = select(d_val * 0.8, d_val + (o_here - d_val) * far_blend, far_blend > 0.0);
  let safe_step = abs(d_final) * ROCK_BLOCK_STEP;
  let fresh_share = select(0.0, 0.65 * (1.0 - rock_bit(h_id, 15u) / 0.14), rock_bit(h_id, 15u) < 0.14);
  return array<f32, 12>(
    d_final,
    safe_step,
    err_bound,
    f32(h_id & 16777215u),
    f32(u32(h_bed) & 16777215u),
    h_hard,
    h_up,
    max(0.0, h_edge),
    h_thick,
    fresh_share,
    0.0,
    0.0
  );
}
