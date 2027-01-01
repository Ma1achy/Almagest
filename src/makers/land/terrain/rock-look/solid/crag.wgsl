// #import ./noise.wgsl
// #import ./blocks/placement.wgsl

// source: ESTIMATE, measured against steps of an eighth of a pixel: how much of the way to a joint is taken, how far past it in pixels, and how much of the chips' shifts is allowed for
const ROCK_FACE: f32 = 0.8;
const ROCK_HOP: f32 = 0.25;
const ROCK_JOLT: f32 = 0.7;
const ROCK_CHIPS: i32 = 4;
// the third wave is the first one left to the second pass: 0.4 squared
const ROCK_FIRST_WAVE: f32 = 0.16;

// What may bring a joint nearer than it lies, as x, y, z: the way in metres to where the next chip begins to blend in, how far in metres the chips' shifts differ, and how much of that comes with each metre.
fn rock_joint_reach(off_m: f32, slope: f32, s: vec3f) -> f32 {
  let way = ROCK_FACE * off_m;
  return max(min(way / slope, s.x), max((way - s.y) / slope, way / (slope + s.z)));
}

// The way along a ray to where it meets one of two joints, one behind it and one before it. A joint that the ray leaves behind matters as long as a chip's shift may bring it back. With no ray asked for (slope above 1) the nearer of both counts.
fn rock_joint_way(back_m: f32, front_m: f32, slope: f32, s: vec3f) -> f32 {
  if (slope > 1.5) {
    return rock_joint_reach(min(back_m, front_m), 1.0, s);
  }
  let steep = max(abs(slope), 0.02);
  let ahead = rock_joint_reach(select(back_m, front_m, slope > 0.0), steep, s);
  let behind_m = ROCK_FACE * select(front_m, back_m, slope > 0.0);
  let behind = select(1e9, max(s.x, behind_m / max(s.z - steep, 1e-3)), behind_m < s.y);
  return min(ahead, behind);
}

// source: legacy crags/crags/src/mass.rs Mass::stand, Mass::block, Mass::bent and Mass::at_near, over the outline its caller gives as fn rock_field_outline(p: vec3f) -> f32 and along the ray it gives as fn rock_ray_way() -> vec3f, zero where there is none
fn rock_crag_eval(pos_m: vec3f, pixel_m: f32, rec: array<f32, 32>) -> array<f32, 12> {
  let px0 = pos_m.x;
  let py0 = pos_m.y;
  let pz0 = pos_m.z;
  let seed = u32(rec[0]);
  let bed_m = max(rec[1], 0.16);
  let massive = rec[3];
  let shape_a = max(rec[4], 0.5);
  let shape_b = max(rec[5], 0.5);
  let strike0 = rec[6];
  let strike1 = rec[6] + rec[7];
  let dip = rec[9];
  let dip_way = rec[10];
  let eaten = clamp(rec[11] / max(bed_m, 0.25), 0.0, 1.2);
  let open_share = clamp(rec[14] * 10.0, 0.0, 0.42);
  let wear_ratio = clamp(rec[15] / max(bed_m, 0.25), 0.01, 0.16);
  let wavy = clamp(rec[16] * 1.4, 0.012, 0.065);
  let fold_amp = rec[22];
  let fold_wave = max(rec[23], 30.0);
  let big_m = max(rec[25], 8.0);
  let order = clamp(rec[26], 0.15, 0.95);
  let keep_base = clamp(rec[27], 0.12, 0.60);
  let luck_base = clamp(rec[28], 0.06, 0.26);
  let calm = rec[29];
  let chip_share = clamp(rec[30], 0.03, 0.18);

  let shape_c = clamp(bed_m / max(0.8, sqrt(shape_a * shape_b)), 0.24, 1.9);
  let shape_len = max(sqrt(shape_a * shape_a + shape_b * shape_b + shape_c * shape_c), 1.0);
  let wide_wear = clamp(0.06 + 0.10 * wear_ratio / 0.08, 0.05, 0.16);
  let shape_bound = 0.62 * max(shape_len * 1.3, 1.45);
  let open_flag = select(0.0, 1.0, open_share > 0.0);

  var cur_l = big_m;
  var rest_pre: f32 = 1.0;
  var b_total: f32 = 0.0;
  var unresolved: f32 = 0.0;
  for (var li: i32 = 0; li < 14; li++) {
    if (cur_l <= 0.002) {
      break;
    }
    let q_r = min(cur_l, 10.0) / 10.0;
    let kp = rest_pre * keep_base * pow(q_r, max(calm, 0.0) * 1.5);
    rest_pre -= kp;
    let lk = luck_base * cur_l * select(pow(cur_l / 10.0, -0.25), pow(q_r, calm), cur_l < 10.0);
    let wr = wear_ratio * cur_l * pow(q_r, 0.5 * calm) * select(1.0, 10.0 / cur_l, cur_l > 10.0);
    unresolved += select(0.0, 0.35 * lk, cur_l <= pixel_m);
    b_total += kp * cur_l * shape_bound + lk * select(2.0, 1.0, cur_l > 20.0) + wr + 0.10 * cur_l * open_flag;
    cur_l *= 0.44;
  }
  let reach_m = b_total + eaten * 2.0 + chip_share * 4.2 * 3.0;
  let outline_d_m = rock_field_outline(pos_m);
  let m0 = -outline_d_m;
  if (abs(m0) > reach_m) {
    let safe_far = max(0.38 * (abs(m0) - reach_m) + 0.35, 0.55 * (abs(m0) - reach_m));
    return array<f32, 12>(outline_d_m, safe_far, 0.12 * big_m, 0.0, 0.0, 0.5, 0.5, 9.0, bed_m, 0.0, 0.0, 0.0);
  }

  let hop_m = ROCK_HOP * pixel_m;
  let way = rock_ray_way();
  let marched = any(way != vec3f(0.0));
  let broken = min(2.0, exp(1.9 * rock_vec_noise3(px0 / 120.0, py0 / 120.0, pz0 / 120.0, seed + 77u).x + rock_vec_noise3(px0 / 37.0, py0 / 37.0, pz0 / 37.0, seed + 78u).x - 0.15));
  let flat_c = clamp(shape_c, 0.35, 1.0);
  let chip_amp = chip_share * (0.45 + 0.55 * broken);
  let chip_near = rock_step(reach_m * 0.72, 0.22 * reach_m, abs(m0));
  // source: legacy crags/crags/src/mass.rs at_near: chips and waves move a face by less than their own depth, so the large blocks are asked first, and the rest only where a face may be near
  var moved_m: f32 = 2.0 * chip_amp * chip_near * 4.2 / (1.0 - 0.47);
  for (var wl: f32 = 34.0 * ROCK_FIRST_WAVE; wl > 0.3; wl *= 0.40) {
    moved_m += wavy * pow(wl, 0.85);
  }
  var qx = px0;
  var qy = py0;
  var qz = pz0;
  var wl: f32 = 34.0;
  for (var pass_n: i32 = 0; pass_n < 2; pass_n++) {
    let whole = pass_n == 1;
    for (var wi: i32 = select(0, 2, whole); wi < select(2, 6, whole); wi++) {
      let kw = rock_step(1.6, 4.0, wl / max(pixel_m, 1e-4));
      if (kw <= 0.0) {
        break;
      }
      let vn = rock_vec_noise3(px0 / wl, py0 / wl, pz0 / wl, seed * 17u + 900u + u32(wi));
      let w_sc = wavy * pow(wl, 0.85) * kw;
      qx += vn.x * w_sc;
      qy += vn.y * w_sc;
      qz += vn.z * w_sc;
      wl *= 0.40;
    }
    var chip_free: f32 = 1e9;
    var jolts: f32 = 0.0;
    var bends: f32 = 0.0;
    if (whole && chip_near > 0.0) {
      var cl: f32 = 4.2;
      for (var ci: i32 = 0; ci < ROCK_CHIPS; ci++) {
        if (cl < 2.2 * pixel_m || cl < 0.03) {
          break;
        }
        let kc = rock_step(2.2, 4.0, cl / max(pixel_m, 1e-4)) * chip_near;
        let cv = crag_chip_vec(px0 / cl, py0 / cl, pz0 / (cl * flat_c), seed + 610u + u32(cl * 1000.0));
        let c_sc = chip_amp * cl * kc;
        qx += cv[0] * c_sc;
        qy += cv[1] * c_sc;
        qz += cv[2] * c_sc;
        chip_free = min(chip_free, cv[3] * cl * flat_c);
        jolts += cv[4] * c_sc * cv[4] * c_sc;
        // source: the blend of crag_chip_vec, 1.5 / 0.14 at its steepest, over a difference of two distances that grows by two at most, and half of it on either side
        let bend = 10.7 * chip_amp * kc * cv[4] / flat_c;
        bends += bend * bend;
        cl *= 0.47;
      }
    }

    let up_strat = rock_strat_height_m(vec3f(qx, qy, qz), dip, dip_way, fold_amp, fold_wave, seed);
    let k_bed = rock_bed_bottom(rock_stretch(up_strat / bed_m, seed + 2u, 0.82), massive, seed);
    let k_bed_next = rock_bed_top(k_bed, massive, seed);
    let b_lo = rock_line(k_bed, seed + 2u, 0.82) * bed_m;
    let b_hi = rock_line(k_bed_next, seed + 2u, 0.82) * bed_m;
    let b_thick = max(b_hi - b_lo, 0.08);
    let b_id = crag_hash(k_bed, 7, 1, seed);
    let b_hard = clamp(0.20 + 0.75 * crag_bit(b_id, 1u), 0.05, 0.98);
    let b_up = clamp((up_strat - b_lo) / b_thick, 0.0, 1.0);
    let e_bed = min(up_strat - b_lo, b_hi - up_strat);
    let shift = vec3f(chip_free, ROCK_JOLT * sqrt(jolts), ROCK_JOLT * sqrt(bends));
    var rise: f32 = 2.0;
    if (marched) {
      let step_m = 0.1 * bed_m;
      rise = (rock_strat_height_m(vec3f(qx, qy, qz) + step_m * way, dip, dip_way, fold_amp, fold_wave, seed) - up_strat) / step_m;
    }

    let step_b = pow(min(broken * 0.75, 1.0), 1.0 + 1.5 * max(calm, 0.0));
    let nb_len = sqrt(dip * dip + 1.0);
    let nbx = dip * cos(dip_way) / nb_len;
    let nby = dip * sin(dip_way) / nb_len;
    let nbz = 1.0 / nb_len;

    var v_sum: f32 = 0.0;
    var rest: f32 = 1.0;
    var min_edge: f32 = 9.0;
    var hit_blk: u32 = b_id;
    var face_w: array<f32, 16>;
    var face_c: array<f32, 16>;
    var nf: i32 = 0;

    if (eaten > 0.0) {
      let kb = rock_step(1.2, 3.0, b_thick / max(pixel_m, 1e-4));
      let k_adj = select(k_bed_next, rock_bed_bottom(k_bed - 1, massive, seed), (up_strat - b_lo) < (b_hi - up_strat));
      let adj_hard = clamp(0.20 + 0.75 * crag_bit(crag_hash(k_adj, 7, 1, seed), 1u), 0.05, 0.98);
      let bed_h = mix(0.5 * (b_hard + adj_hard), b_hard, rock_step(0.0, max(1.2 * pixel_m, 0.02), e_bed));
      v_sum -= eaten * min(b_thick, 3.0) * (0.55 - bed_h) * kb;
      v_sum -= 0.10 * eaten * min(b_thick, 1.0) * kb * max(0.0, 1.0 - e_bed / (0.06 + 0.10 * b_thick));
      min_edge = select(min_edge, min(min_edge, e_bed), kb > 0.0);
      face_w[0] = rock_joint_way(up_strat - b_lo, b_hi - up_strat, clamp(rise, -1.5, 1.5) + select(0.5, 0.0, marched), shift);
      // source: the two lines above, for the thickest bed this law can lay beside this one
      face_c[0] = 0.50 * eaten * min(bed_m * select(1.9, 5.0, massive > 0.0), 3.0);
      nf = 1;
    }

    var l_cur = big_m;
    var rest_lv: f32 = 1.0;
    var b_rem = b_total;
    for (var lv: i32 = 0; lv < 14; lv++) {
      if (l_cur <= 0.002 || l_cur <= pixel_m || (!whole && b_rem < moved_m)) {
        break;
      }
      let q_r = min(l_cur, 10.0) / 10.0;
      let kp_lv = rest_lv * keep_base * pow(q_r, max(calm, 0.0) * 1.5);
      rest_lv -= kp_lv;
      let lk_lv = luck_base * l_cur * select(pow(l_cur / 10.0, -0.25), pow(q_r, calm), l_cur < 10.0);
      let wr_lv = wear_ratio * l_cur * pow(q_r, 0.5 * calm) * select(1.0, 10.0 / l_cur, l_cur > 10.0);
      let lv_term = kp_lv * l_cur * shape_bound + lk_lv * select(2.0, 1.0, l_cur > 20.0) + wr_lv + 0.10 * l_cur * open_flag;
      b_rem = max(0.0, b_rem - lv_term);
      let kv = rock_step(1.0, 2.2, l_cur / max(pixel_m, 1e-4));
      let lv_seed = seed * 31u + 100u + u32(lv);
      let turn_amp = (1.0 - order) * 1.2 + 0.10;
      let h_lv = crag_hash(lv, 5, 1, seed + 19u);
      let turn = (crag_bit(h_lv, 1u) - 0.5) * 2.0 * turn_amp;
      let a0_ang = strike0 + turn;
      let a1_ang = strike1 + turn + (crag_bit(h_lv, 2u) - 0.5) * 0.25;
      let tcx = nbx + 0.5 * (crag_bit(h_lv, 3u) - 0.5) * turn_amp;
      let tcy = nby + 0.5 * (crag_bit(h_lv, 4u) - 0.5) * turn_amp;
      let tcz = nbz;
      let icl = 1.0 / sqrt(tcx * tcx + tcy * tcy + tcz * tcz);
      let gcx = tcx * icl;
      let gcy = tcy * icl;
      let gcz = tcz * icl;
      let vax = -sin(a0_ang);
      let vay = cos(a0_ang);
      let vaz = (crag_bit(h_lv, 5u) - 0.5) * 0.35;
      let da_c = (vax * gcx + vay * gcy + vaz * gcz) * 0.85;
      let tax = vax - gcx * da_c;
      let tay = vay - gcy * da_c;
      let taz = vaz - gcz * da_c;
      let ial = 1.0 / sqrt(tax * tax + tay * tay + taz * taz);
      let gax = tax * ial;
      let gay = tay * ial;
      let gaz = taz * ial;
      let vbx = -sin(a1_ang);
      let vby = cos(a1_ang);
      let vbz = (crag_bit(h_lv, 6u) - 0.5) * 0.35;
      let db_c = (vbx * gcx + vby * gcy + vbz * gcz) * 0.85;
      let tbx = vbx - gcx * db_c;
      let tby = vby - gcy * db_c;
      let tbz = vbz - gcz * db_c;
      let ibl = 1.0 / sqrt(tbx * tbx + tby * tby + tbz * tbz);
      let gbx = tbx * ibl;
      let gby = tby * ibl;
      let gbz = tbz * ibl;

      let pick = rock_vec_noise3(qx * (0.23 / l_cur), qy * (0.23 / l_cur), qz * (0.23 / l_cur), lv_seed + 3u).x * 0.9 + 0.5;
      var m_x = qx;
      var m_y = qy;
      var m_z = qz;
      var e_blk: f32 = l_cur;
      var h_blk: u32 = lv_seed;
      var gap_val: f32 = 0.0;
      var lk_val: f32 = 0.0;
      var joint_m: f32 = 1e9;

      if (pick < order - 0.42 * max(broken - 0.8, 0.0)) {
        let sz = shape_c * l_cur;
        let rz = crag_row(up_strat / sz, 0.9, lv_seed);
        let zn = i32(rz.x);
        let k1 = crag_hash(zn, 1, 1, lv_seed);
        let bk1 = crag_bit(k1, 7u);
        let sx = shape_a * l_cur * (0.62 + 0.95 * bk1 * bk1);
        let x_off = 7.0 * crag_bit(k1, 2u);
        let q_a = qx * gax + qy * gay + qz * gaz;
        let rx = crag_row(q_a / sx + x_off, 0.85, k1);
        let xn = i32(rx.x);
        let k2 = crag_hash(zn, xn, 2, lv_seed);
        let bk2 = crag_bit(k2, 7u);
        let sy = shape_b * l_cur * (0.62 + 0.95 * bk2 * bk2);
        let y_off = 9.0 * crag_bit(k2, 3u);
        let q_b = qx * gbx + qy * gby + qz * gbz;
        let ry = crag_row(q_b / sy + y_off, 0.85, k2);
        let yn = i32(ry.x);

        let ez = min(rz.y, rz.z) * sz;
        let ex = min(rx.y, rx.z) * sx;
        let ey = min(ry.y, ry.z) * sy;
        e_blk = min(ez, min(ex, ey));
        let sa = select(2.0, dot(way, vec3f(gax, gay, gaz)), marched);
        let sb = select(2.0, dot(way, vec3f(gbx, gby, gbz)), marched);
        joint_m = min(rock_joint_way(rx.y * sx, rx.z * sx, sa, shift), rock_joint_way(ry.y * sy, ry.z * sy, sb, shift));
        joint_m = min(joint_m, rock_joint_way(rz.y * sz, rz.z * sz, clamp(rise, -1.5, 1.5) + select(0.5, 0.0, marched), shift));
        let d_z = (rz.w - up_strat / sz) * sz;
        let d_x = (rx.w - q_a / sx - x_off) * sx;
        let d_y = (ry.w - q_b / sy - y_off) * sy;
        m_x = qx + gcx * d_z + gax * d_x + gbx * d_y;
        m_y = qy + gcy * d_z + gay * d_x + gby * d_y;
        m_z = qz + gcz * d_z + gaz * d_x + gbz * d_y;
        h_blk = crag_hash(yn, xn, zn, lv_seed);

        let ramp_w = max(1.2 * pixel_m, 0.004);
        let l_own = crag_luck(h_blk, 1u);
        if (e_blk < ramp_w) {
          var nx_n = xn;
          var ny_n = yn;
          var nz_n = zn;
          if (ex <= ey && ex <= ez) {
            nx_n = select(xn + 1, xn - 1, rx.y < rx.z);
          } else if (ey <= ez) {
            ny_n = select(yn + 1, yn - 1, ry.y < ry.z);
          } else {
            nz_n = select(zn + 1, zn - 1, rz.y < rz.z);
          }
          let l_nbr = crag_luck(crag_hash(ny_n, nx_n, nz_n, lv_seed), 1u);
          lk_val = mix(0.5 * (l_own + l_nbr), l_own, rock_step(0.0, ramp_w, e_blk));
        } else {
          lk_val = l_own;
        }

        let b_j = select(xn + 1, xn, rx.y < rx.z);
        let d_j = min(rx.y, rx.z);
        let jh = crag_hash(b_j, zn, 6, lv_seed);
        if (crag_bit(jh, 1u) < open_share) {
          let bj2 = crag_bit(jh, 2u);
          let w_g = 0.004 + 0.05 * bj2 * bj2;
          gap_val = clamp(1.0 - d_j / max(w_g * sx, 1e-6), 0.0, 1.0);
        }
      } else {
        let sh_z = max(shape_c, 0.5);
        let ux = (qx * gax + qy * gay + qz * gaz) / l_cur;
        let uy = (qx * gbx + qy * gby + qz * gbz) / l_cur;
        let uz = (qx * gcx + qy * gcy + qz * gcz) / (l_cur * sh_z);
        let along = vec3f(dot(way, vec3f(gax, gay, gaz)), dot(way, vec3f(gbx, gby, gbz)), dot(way, vec3f(gcx, gcy, gcz)) / sh_z) / l_cur;
        let pr = crag_poly(ux, uy, uz, along, lv_seed + 1u);
        let dx = pr[0] - ux;
        let dy = pr[1] - uy;
        let dz = pr[2] - uz;
        m_x = qx + (gax * dx + gbx * dy) * l_cur + gcx * (dz * l_cur * sh_z);
        m_y = qy + (gay * dx + gby * dy) * l_cur + gcy * (dz * l_cur * sh_z);
        m_z = qz + (gaz * dx + gbz * dy) * l_cur + gcz * (dz * l_cur * sh_z);
        e_blk = pr[3] * l_cur * min(sh_z, 1.0);
        if (marched) {
          let slope = clamp(e_blk / max(pr[5], 1e-4), 0.05, 1.0);
          joint_m = rock_joint_way(e_blk, pr[5] * slope, slope, shift);
        } else {
          joint_m = rock_joint_way(e_blk, e_blk, 2.0, shift);
        }
        h_blk = u32(pr[4]);
        lk_val = crag_luck(h_blk, 1u) * rock_step(0.0, max(1.2 * pixel_m, 0.004), e_blk);
      }

      let dm = -rock_field_outline(vec3f(m_x, m_y, m_z));
      let keep_eff = kp_lv * kv * select(step_b, 1.0, l_cur > 20.0);
      rest -= keep_eff;
      let soft_eff = select(broken, 1.0, l_cur > 20.0);
      let air_damp = select(1.0, rock_step(-0.30 * l_cur, 0.15 * l_cur, dm), lk_val > 0.0);
      v_sum += keep_eff * dm + soft_eff * kv * lk_lv * lk_val * air_damp;

      let x_wear = 1.0 - e_blk / (wide_wear * l_cur);
      if (x_wear > 0.0) {
        v_sum -= kv * wr_lv * x_wear * x_wear;
      }
      if (gap_val > 0.0) {
        v_sum -= kv * 0.10 * l_cur * gap_val;
      }

      face_w[nf] = joint_m;
      // the blocks of each size have joints of their own: beyond one of them only the share of its own size is another
      face_c[nf] = lv_term;
      nf += 1;

      let cur_sum = v_sum + rest * m0;
      let sign_smooth = clamp(cur_sum / max(0.04 * l_cur, pixel_m), -1.0, 1.0);
      v_sum += kv * 0.75 * min(e_blk, 0.4 * l_cur) * sign_smooth;

      let all_cur = v_sum + rest * m0;
      let m_cur = abs(all_cur);
      min_edge = min(min_edge, e_blk);
      if (l_cur >= 2.0 && l_cur <= 14.0) {
        hit_blk = h_blk;
      }
      if (m_cur > b_rem * 1.05) {
        break;
      }
      l_cur *= 0.44;
    }

    // what is left open moves the sum by no more than b_rem, and a step may end just past the nearest joint: the faces of blocks are the faces of the rock
    let all_v = v_sum + rest * m0;
    let m_end = abs(all_v);
    var safe_out = select(m_end * 0.5, (m_end - b_rem) * 0.55, m_end > b_rem * 1.05 && b_rem > 0.0);
    for (var fi: i32 = 0; fi < nf; fi++) {
      // a step may end just past a joint. The chips of each size point their own way, so their shifts add as the steps of a random walk do
      safe_out = min(safe_out, max(face_w[fi] + hop_m, 0.40 * (m_end - 2.0 * face_c[fi])));
    }
    if (!whole) {
      safe_out = min(safe_out, (m_end - b_rem) * 0.55) - moved_m;
      if (safe_out < 2.0 * pixel_m + 0.1 * moved_m) {
        continue;
      }
    }
    let fresh_share = select(0.0, 0.65 * (1.0 - crag_bit(hit_blk, 21u) / 0.14), crag_bit(hit_blk, 21u) < 0.14);
    return array<f32, 12>(
      -all_v,
      max(safe_out, 0.0),
      unresolved,
      f32(hit_blk & 16777215u),
      f32(b_id & 16777215u),
      b_hard,
      b_up,
      max(0.0, min_edge),
      b_thick,
      fresh_share,
      0.0,
      0.0
    );
  }
  return array<f32, 12>(outline_d_m, 0.0, unresolved, 0.0, 0.0, 0.5, 0.5, 9.0, bed_m, 0.0, 0.0, 0.0);
}
