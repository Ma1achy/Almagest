// #import ./blocks-helpers.wgsl

// source: legacy rock-look/rock-look/blocks.ts blocks
fn rock_blocks_eval(pos_m: vec3f, outline_d_m: f32, outline_grad: vec3f, pixel_m: f32, rec: array<f32, 32>) -> array<f32, 12> {
  let px0 = pos_m.x;
  let py0 = pos_m.y;
  let pz0 = pos_m.z;
  let ogx = outline_grad.x;
  let ogy = outline_grad.y;
  let ogz = outline_grad.z;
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

  let bench = rock_macro_benches(px0, py0, pz0, bench_m, back_m, dip, dip_way, pixel_m, seed);
  let far_blend = rock_step(0.20, 0.45, pixel_m / bed_m);
  let o_here = outline_d_m + select(0.0, bench.x * far_blend, abs(outline_d_m) < 2.0 * max(bench_m, 1.0));
  let half_m = 0.62 * bed_m * sqrt(wide * wide + long_r * long_r + 1.0) * select(1.0, 1.5, massive > 0.0);
  let reach_m = half_m + 0.6 * ragged_m + keep_m;
  let err_bound = bench.y + far_blend * (0.45 * ragged_m + 0.45 * back_m + 0.5 * bed_m);

  if (o_here > reach_m + 0.25 * bed_m) {
    let d_far = o_here - reach_m;
    return array<f32, 12>(d_far, d_far * 0.78, err_bound, 0.0, 0.0, 0.5, 0.5, 9.0, bed_m, 0.0, 0.0, 0.0);
  }
  if (o_here < -reach_m - back_m - ragged_m) {
    let d_in = max(o_here, -bed_m);
    return array<f32, 12>(d_in, abs(d_in) * 0.75, err_bound, 0.0, 0.0, 0.5, 0.5, 9.0, bed_m, 0.0, 0.0, 0.0);
  }
  if (far_blend >= 1.0) {
    return array<f32, 12>(o_here, abs(o_here) * 0.72, err_bound, 0.0, 0.0, 0.5, 0.5, 9.0, bed_m, 0.0, 0.0, 0.0);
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
    let lo = rock_line(k, seed + 2u, u_jit) * bed_m;
    let hi = rock_line(rock_bed_top(k, massive, seed), seed + 2u, u_jit) * bed_m;
    let thick = max(hi - lo, 0.05);
    let hard = rock_bit(rock_hash2(k, 11, seed), 10u);
    let la_m = wide * (0.45 * bed_m + 0.55 * thick) * select(1.0, 0.7, thick > 2.0 * bed_m);
    let lb_m = long_r * (0.45 * bed_m + 0.55 * thick);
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

        let a_center = 0.5 * (a0 + a1);
        let b_center = 0.5 * (b0 + b1) - 0.10 * (rock_bit(sb, 20u) - 0.5) * a_center;
        let c_center = 0.5 * (lo + hi);
        let p_c = (a_center - b_center * ca) * inv_sn2;
        let r_c = (b_center - a_center * ca) * inv_sn2;
        let mx = fr[0] * p_c + fr[3] * r_c + fr[6] * c_center;
        let my = fr[1] * p_c + fr[4] * r_c + fr[7] * c_center;
        let mz = fr[2] * p_c + fr[5] * r_c + fr[8] * c_center;
        let o_m = o_here + ogx * (mx - px0) + ogy * (my - py0) + ogz * (mz - pz0);

        var stands = rock_block_stands_raw(o_m, mx, my, mz, blk_id, hard, bed_m, back_m, ragged_m, keep_m, seed);
        if (stands) {
          stands = rock_block_supported_linear(
            i, j, k, mx, my, mz, blk_id, o_m, px0, py0, pz0, o_here, outline_grad,
            reach_m, bed_m, u_jit, massive, wide, long_r, back_m, ragged_m, keep_m, ca, inv_sn2, fr, seed
          );
        }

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
          let mc = c_center - c_coord;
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
          let p1x = pwx + dxm * e1;
          let p1y = pwy + dym * e1;
          let p1z = pwz + dzm * e1;
          cut_d = max(cut_d, o_here + ogx * (p1x - px0) + ogy * (p1y - py0) + ogz * (p1z - pz0) + own_off + rock_part3(p1x, p1y, p1z, bed_m, ragged_m, seed));
          let e2 = min(to_len, 0.28 * bed_m);
          let p2x = pwx + dxm * e2;
          let p2y = pwy + dym * e2;
          let p2z = pwz + dzm * e2;
          cut_d = max(cut_d, o_here + ogx * (p2x - px0) + ogy * (p2y - py0) + ogz * (p2z - pz0) + own_off + rock_part3(p2x, p2y, p2z, bed_m, ragged_m, seed));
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
  let safe_step = max(abs(d_final) * 0.72, 0.0);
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
