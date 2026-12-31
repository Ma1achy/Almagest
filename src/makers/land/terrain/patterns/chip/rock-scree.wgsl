// Written by tools/build/law/write.mjs from patterns/lands; change it there.
fn law_hash(x: i32, y: i32, z: i32, s: i32) -> i32 { return bitcast<i32>(lattice_terrain(bitcast<u32>(x), bitcast<u32>(y), bitcast<u32>(z), bitcast<u32>(s))); }
fn law_smooth(from_: f32, to_: f32, x: f32) -> f32 { let t = clamp((x - from_) / (to_ - from_), 0.0, 1.0); return t * t * (3.0 - 2.0 * t); }
struct LawMatter { sent: vec3f, heightM: f32, rough: f32, f0: f32, wet: f32, soft: f32, open: f32, lost: f32 }
var<private> site_17_x: f32;
var<private> site_17_y: f32;
var<private> site_17_z: f32;
var<private> site_17_at: f32;
var<private> site_17_z0: f32;
var<private> site_17_cut: f32;
var<private> site_17_gx: f32;
var<private> site_17_gy: f32;
var<private> site_17_slope: f32;
var<private> site_17_k: f32;
var<private> site_17_up: f32;
var<private> site_17_nx: f32;
var<private> site_17_ny: f32;
var<private> site_17_nz: f32;
var<private> site_17_fp: f32;
var<private> made_18_h: f32;
var<private> made_18_r: f32;
var<private> made_18_g: f32;
var<private> made_18_b: f32;
var<private> made_18_a: f32;
var<private> made_18_f0: f32;
var<private> made_18_wet: f32;
var<private> made_18_soft: f32;
var<private> made_18_open: f32;
var<private> made_18_lost: f32;
var<private> made_18_metal: f32;
var<private> made_18_day: i32;
var<private> sample_3_h: f32;
var<private> sample_3_id: i32;
var<private> sample_3_D: f32;
var<private> sample_3_r: f32;
var<private> sample_2_h: f32;
var<private> sample_2_r: f32;
var<private> sample_2_id: i32;
var<private> kept_16_h: f32;
var<private> kept_16_a: i32;
var<private> kept_16_f0: f32;
var<private> kept_16_wet: i32;
var<private> kept_16_soft: i32;
var<private> kept_16_open: i32;
var<private> kept_16_lost: i32;
var<private> kept_16_metal: i32;
var<private> kept_16_day: i32;
var<private> kept_16_r: f32;
var<private> kept_16_g: f32;
var<private> kept_16_b: f32;
var<private> sample_0_d1: f32;
var<private> sample_0_d2: f32;
var<private> sample_0_e: f32;
var<private> sample_0_id: i32;
var<private> sample_0_id2: i32;
var<private> sample_0_cx: f32;
var<private> sample_0_cy: f32;
fn law_part_0() {
  law_part_1();
}
fn law_part_1() {
  law_rubble_2(0.2, 0.93, 0.05, 0.6, 571.0, vec3f(0.489469193, 0.463826469, 0.371262869));
  let was_0 = site_17_z;
  let smoothstep01_0 = law_smooth(0.35, 0.05, was_0);
  let was_1 = site_17_x;
  let was_2 = site_17_y;
  let was_3 = site_17_fp;
  let fractalNoise2D_0 = law_fractalNoise2D_4(was_1, was_2, 3.0, 0.5, was_3, 572.0, 6.0);
  let smoothstep01_1 = law_smooth((-0.3), 0.6, fractalNoise2D_0);
  let g_0 = (smoothstep01_0 * smoothstep01_1);
  if ((g_0 > 0.0)) {
    law_reset_14();
    law_turf_15(vec3f(0.0717354034, 0.113149923, 0.0426966578), 0.06, 573.0);
    law_lay_18(g_0);
  }
}
fn law_rubble_2(D_0: f32, cover_0: f32, round_0: f32, flat_0: f32, s_0: f32, bedC_0: vec3f) {
  let small_0 = min(D_0, 0.004);
  let fp_0 = site_17_fp;
  law_tint_3(bedC_0);
  let was_0 = site_17_x;
  let was_1 = site_17_y;
  let fractalNoise2D_0 = law_fractalNoise2D_4(was_0, was_1, (4.0 * D_0), 0.7, fp_0, (s_0 + 3.0), 3.0);
  made_18_h = (made_18_h + (((0.1 * D_0) * fractalNoise2D_0) * 0.3));
  let was_2 = site_17_x;
  let was_3 = site_17_y;
  law_pack_5(was_2, was_3, D_0, max(small_0, (D_0 / pow(max(2.0, 0.0), max(0.0, floor(log2((D_0 / (1.3 * fp_0)))))))), cover_0, round_0, flat_0, fp_0, s_0, 1.08);
  let far_0 = max(0.0, (1.0 - (D_0 / (1.6 * fp_0))));
  made_18_a = 1.0;
  let smoothstep01_0 = law_smooth(0.3, 2.0, (fp_0 / small_0));
  let lost_0 = ((cover_0 * (0.5 + (0.5 * far_0))) * smoothstep01_0);
  let got_0 = law_sat_9(lost_0);
  law_over_10(vec3f(0.572304388, 0.504484354, 0.425592752), got_0, 0.92);
  if ((sample_3_h > 0.0)) {
    made_18_h = (made_18_h + sample_3_h);
    let id_0 = sample_3_id;
    let got_1 = law_bit_7(id_0, 0.0);
    let was_4 = site_17_x;
    let was_5 = site_17_y;
    let noise2D_0 = rock_noise2((was_4 / (0.2 * sample_3_D)),(was_5 / (0.6 * sample_3_D)), u32((id_0 & 1023)));
    let t_0 = ((1.0 + (0.34 * (got_1 - 0.5))) + (0.1 * noise2D_0));
    let was_6 = sample_3_r;
    let smoothstep01_1 = law_smooth(1.0, 0.5, was_6);
    law_tint_11(vec3f(0.572304388, 0.504484354, 0.425592752), (t_0 * (0.8 + (0.2 * smoothstep01_1))));
    let got_2 = law_bit_7(id_0, 10.0);
    let square_0 = got_2;
    law_stain_12((0.072 * (square_0 * square_0)));
    let got_3 = law_bit_7(id_0, 20.0);
    law_stain_13((0.14 * got_3));
    let was_7 = site_17_x;
    let was_8 = site_17_y;
    let fractalNoise2D_1 = law_fractalNoise2D_4(was_7, was_8, (0.5 * sample_3_D), 0.8, fp_0, (s_0 + 9.0), 5.0);
    let was_9 = sample_3_r;
    let smoothstep01_2 = law_smooth(1.0, 0.6, was_9);
    made_18_h = (made_18_h + (((0.03 * sample_3_D) * fractalNoise2D_1) * smoothstep01_2));
    made_18_a = 0.95;
  }
}
fn law_tint_3(c_0: vec3f) {
  made_18_r = c_0.x;
  made_18_g = c_0.y;
  made_18_b = c_0.z;
}
fn law_fractalNoise2D_4(x_0: f32, y_0: f32, L_0: f32, H_0: f32, fp_0: f32, s_0: f32, n_0: f32) -> f32 {
  var x_1: f32 = x_0;
  var y_1: f32 = y_0;
  var L_1: f32 = L_0;
  var o_0: f32 = 0.0;
  var a_0: f32 = 1.0;
  let g_0 = pow(max(0.4796, 0.0), H_0);
  var k_0: f32 = 0.0;
  loop {
    if (!(((k_0 < n_0) && (L_1 > (2.0 * fp_0))))) { break; }
    let was_0 = a_0;
    let smoothstep01_0 = law_smooth(2.0, 3.4, (L_1 / fp_0));
    let noise2D_0 = rock_noise2(((x_1 / L_1) + (k_0 * 17.3)),((y_1 / L_1) - (k_0 * 9.1)), u32(i32((s_0 + k_0))));
    o_0 = (o_0 + ((was_0 * smoothstep01_0) * noise2D_0));
    let t_0 = x_1;
    x_1 = ((0.8 * x_1) - (0.6 * y_1));
    y_1 = ((0.6 * t_0) + (0.8 * y_1));
    L_1 = (L_1 * 0.4796);
    a_0 = (a_0 * g_0);
    continuing {
      k_0 = k_0 + 1.0;
    }
  }
  return o_0;
}
fn law_pack_5(x_0: f32, y_0: f32, D_0: f32, small_0: f32, cover_0: f32, round_0: f32, flat_0: f32, fp_0: f32, s_0: f32, grow_0: f32) {
  sample_3_h = 0.0;
  sample_3_id = 0;
  sample_3_D = 0.0;
  sample_3_r = 1.0;
  var under_0: f32 = 0.0;
  var d_0: f32 = small_0;
  var k_0: f32 = floor(log2((D_0 / small_0)) + 0.5);
  loop {
    if (!((d_0 <= (D_0 * 1.01)))) { break; }
    if ((d_0 < (1.6 * fp_0))) {
      continue;
    }
    let smoothstep01_0 = law_smooth(1.6, 3.0, (d_0 / fp_0));
    let was_0 = d_0;
    let stone_0 = law_stone_6((x_0 + ((k_0 * 3.7) * D_0)), (y_0 - ((k_0 * 1.9) * D_0)), was_0, (cover_0 * pow(max(grow_0, 0.0), k_0)), round_0, flat_0, (s_0 + (31.0 * k_0)));
    let h_0 = (stone_0 * smoothstep01_0);
    if ((h_0 > 0.0)) {
      let t_0 = (h_0 + (0.35 * under_0));
      if ((t_0 > sample_3_h)) {
        sample_3_h = t_0;
        sample_3_id = (sample_2_id | 1);
        sample_3_D = d_0;
        sample_3_r = sample_2_r;
      }
    }
    under_0 = sample_3_h;
    continuing {
      d_0 = (d_0 * 2.0);
      k_0 = k_0 - 1.0;
    }
  }
}
fn law_stone_6(x_0: f32, y_0: f32, D_0: f32, cover_0: f32, round_0: f32, flat_0: f32, s_0: f32) -> f32 {
  sample_2_h = 0.0;
  sample_2_r = 9.0;
  let g_0 = (D_0 * 1.12);
  let X_0 = (x_0 / g_0);
  let Y_0 = (y_0 / g_0);
  let i0_0 = floor(X_0);
  let j0_0 = floor(Y_0);
  var q_0: f32 = (-1.0);
  loop {
    if (!((q_0 < 2.0))) { break; }
    var p_0: f32 = (-1.0);
    loop {
      if (!((p_0 < 2.0))) { break; }
      let hash_0 = law_hash(i32((i0_0 + p_0)), i32((j0_0 + q_0)), 0, i32(s_0));
      let got_0 = law_bit_7(hash_0, 20.0);
      if ((got_0 > cover_0)) {
        continue;
      }
      let hash_1 = law_hash(hash_0, 5, 0, i32(s_0));
      let got_1 = law_bit_7(hash_1, 0.0);
      let R_0 = ((0.5 * D_0) * (0.55 + (0.45 * got_1)));
      let got_2 = law_bit_7(hash_0, 0.0);
      let px_0 = ((((((X_0 - i0_0) - p_0) - 0.5) - (0.7 * (got_2 - 0.5))) * g_0) / R_0);
      let got_3 = law_bit_7(hash_0, 10.0);
      let py_0 = ((((((Y_0 - j0_0) - q_0) - 0.5) - (0.7 * (got_3 - 0.5))) * g_0) / R_0);
      if ((((px_0 * px_0) + (py_0 * py_0)) > 2.2)) {
        continue;
      }
      let got_4 = law_bit_7(hash_1, 10.0);
      let a_0 = (got_4 * 6.283);
      let c_0 = cos(a_0);
      let n_0 = sin(a_0);
      let got_5 = law_bit_7(hash_1, 20.0);
      let asp_0 = (1.0 + (0.75 * got_5));
      let u_0 = ((px_0 * c_0) + (py_0 * n_0));
      let v_0 = (((py_0 * c_0) - (px_0 * n_0)) * asp_0);
      var r_0: f32 = sqrt(max(((u_0 * u_0) + (v_0 * v_0)), 0.0));
      if ((r_0 > 1.35)) {
        continue;
      }
      if ((round_0 < 1.0)) {
        let hash_2 = law_hash(hash_1, 9, 0, i32(s_0));
        var t_0: f32 = 0.0;
        loop {
          {
            let w_0 = (((u_0 * 0.955336489) + (v_0 * 0.295520207)) / (0.74 + ((0.26 * f32((i32(bitcast<u32>(hash_2) >> u32(0)) & 15))) / 15.0)));
            if ((w_0 > t_0)) {
              t_0 = w_0;
            }
          }
          {
            let w_1 = (((u_0 * 0.364593603) + (v_0 * 0.931166744)) / (0.74 + ((0.26 * f32((i32(bitcast<u32>(hash_2) >> u32(4)) & 15))) / 15.0)));
            if ((w_1 > t_0)) {
              t_0 = w_1;
            }
          }
          {
            let w_2 = (((u_0 * (-0.5006969)) + (v_0 * 0.865622674)) / (0.74 + ((0.26 * f32((i32(bitcast<u32>(hash_2) >> u32(8)) & 15))) / 15.0)));
            if ((w_2 > t_0)) {
              t_0 = w_2;
            }
          }
          {
            let w_3 = (((u_0 * (-0.988950781)) + (v_0 * 0.148244235)) / (0.74 + ((0.26 * f32((i32(bitcast<u32>(hash_2) >> u32(12)) & 15))) / 15.0)));
            if ((w_3 > t_0)) {
              t_0 = w_3;
            }
          }
          {
            let w_4 = (((u_0 * (-0.732501307)) + (v_0 * (-0.680765624))) / (0.74 + ((0.26 * f32((i32(bitcast<u32>(hash_2) >> u32(16)) & 15))) / 15.0)));
            if ((w_4 > t_0)) {
              t_0 = w_4;
            }
          }
          {
            let w_5 = (((u_0 * 0.0755389952) + (v_0 * (-0.997142848))) / (0.74 + ((0.26 * f32((i32(bitcast<u32>(hash_2) >> u32(20)) & 15))) / 15.0)));
            if ((w_5 > t_0)) {
              t_0 = w_5;
            }
          }
          {
            let w_6 = (((u_0 * 0.826696646) + (v_0 * (-0.562647897))) / (0.74 + ((0.26 * f32((i32(bitcast<u32>(hash_2) >> u32(24)) & 15))) / 15.0)));
            if ((w_6 > t_0)) {
              t_0 = w_6;
            }
          }
          break;
        }
        let was_0 = t_0;
        let was_1 = r_0;
        let got_6 = law_mix_8(was_0, was_1, round_0);
        r_0 = got_6;
      }
      if ((r_0 >= 1.0)) {
        continue;
      }
      let hash_3 = law_hash(hash_1, 2, 0, 3);
      let got_7 = law_bit_7(hash_3, 0.0);
      let hash_4 = law_hash(hash_1, 2, 0, 3);
      let got_8 = law_bit_7(hash_4, 10.0);
      let tilt_0 = (((1.0 - round_0) * 0.35) * (((got_7 - 0.5) * u_0) + ((got_8 - 0.5) * v_0)));
      let got_9 = law_mix_8((min(1.0, ((1.0 - r_0) * 3.2)) * (0.8 + tilt_0)), sqrt(max((1.0 - (r_0 * r_0)), 0.0)), (0.35 + (0.65 * round_0)));
      let got_10 = law_bit_7(hash_1, 5.0);
      let H_0 = (((((R_0 * 2.0) * flat_0) / sqrt(max(asp_0, 0.0))) * (0.75 + (0.5 * got_10))) * (got_9 - 0.3));
      if ((H_0 > sample_2_h)) {
        sample_2_h = H_0;
        sample_2_id = hash_1;
        sample_2_r = r_0;
      }
      continuing {
        p_0 = p_0 + 1.0;
      }
    }
    continuing {
      q_0 = q_0 + 1.0;
    }
  }
  return sample_2_h;
}
fn law_bit_7(h_0: i32, k_0: f32) -> f32 {
  return (f32((i32(bitcast<u32>(h_0) >> u32(i32(k_0))) & 1023)) / 1023.0);
}
fn law_mix_8(a_0: f32, b_0: f32, t_0: f32) -> f32 {
  return (a_0 + ((b_0 - a_0) * t_0));
}
fn law_sat_9(x_0: f32) -> f32 {
  return select(select(x_0, 1.0, (x_0 > 1.0)), 0.0, (x_0 < 0.0));
}
fn law_over_10(c_0: vec3f, t_0: f32, m_0: f32) {
  let was_0 = made_18_r;
  let got_0 = law_mix_8(was_0, (c_0.x * m_0), t_0);
  made_18_r = got_0;
  let was_1 = made_18_g;
  let got_1 = law_mix_8(was_1, (c_0.y * m_0), t_0);
  made_18_g = got_1;
  let was_2 = made_18_b;
  let got_2 = law_mix_8(was_2, (c_0.z * m_0), t_0);
  made_18_b = got_2;
}
fn law_tint_11(c_0: vec3f, m_0: f32) {
  made_18_r = (c_0.x * m_0);
  made_18_g = (c_0.y * m_0);
  made_18_b = (c_0.z * m_0);
}
fn law_stain_12(t_0: f32) {
  if ((t_0 <= 0.0)) {
    return;
  }
  made_18_r = (made_18_r * exp(((-t_0) * 1.12701176)));
  made_18_g = (made_18_g * exp(((-t_0) * 1.60943791)));
  made_18_b = (made_18_b * exp(((-t_0) * 2.83021784)));
}
fn law_stain_13(t_0: f32) {
  if ((t_0 <= 0.0)) {
    return;
  }
  made_18_r = (made_18_r * exp(((-t_0) * 3.23398946)));
  made_18_g = (made_18_g * exp(((-t_0) * 3.38139475)));
  made_18_b = (made_18_b * exp(((-t_0) * 3.47376807)));
}
fn law_reset_14() {
  kept_16_h = 0.0;
  kept_16_a = 1;
  kept_16_f0 = 0.04;
  kept_16_wet = 0;
  kept_16_soft = 0;
  kept_16_open = 1;
  kept_16_lost = 0;
  kept_16_metal = 0;
  kept_16_day = 0;
  return;
}
fn law_turf_15(c_0: vec3f, tall_0: f32, s_0: f32) {
  let x_0 = site_17_x;
  let y_0 = site_17_y;
  let fp_0 = site_17_fp;
  let fractalNoise2D_0 = law_fractalNoise2D_4(x_0, y_0, 3.0, 0.35, fp_0, s_0, 7.0);
  law_tint_16(c_0, (1.0 + (0.16 * fractalNoise2D_0)));
  kept_16_a = 1;
  var l_0: f32 = (tall_0 * 1.1);
  var h_0: f32 = 0.0;
  var i_0: f32 = 0.0;
  loop {
    if (!(((i_0 < 4.0) && (l_0 > (2.0 * fp_0))))) { break; }
    law_cell2D_17((x_0 / l_0), (y_0 / l_0), (s_0 + i_0), 1.0);
    let was_0 = h_0;
    let was_1 = sample_0_id;
    let got_0 = law_bit_7(was_1, 0.0);
    let got_1 = law_sat_9((1.0 - (1.5 * sample_0_d1)));
    let smoothstep01_0 = law_smooth(2.0, 5.0, (l_0 / fp_0));
    h_0 = max(was_0, ((((tall_0 * (0.5 + (0.5 * got_0))) * got_1) * pow(max(0.7, 0.0), i_0)) * smoothstep01_0));
    continuing {
      i_0 = i_0 + 1.0;
      l_0 = (l_0 * 0.5);
    }
  }
  kept_16_h = (kept_16_h + h_0);
  let got_2 = law_sat_9(((h_0 / tall_0) * 1.6));
  let smoothstep01_1 = law_smooth(0.25, 1.0, ((2.0 * fp_0) / (tall_0 * 1.1)));
  let t_0 = ((0.62 + (0.55 * got_2)) + (0.22 * smoothstep01_1));
  kept_16_r = (kept_16_r * t_0);
  kept_16_g = (kept_16_g * t_0);
  kept_16_b = (kept_16_b * t_0);
}
fn law_tint_16(c_0: vec3f, m_0: f32) {
  kept_16_r = (c_0.x * m_0);
  kept_16_g = (c_0.y * m_0);
  kept_16_b = (c_0.z * m_0);
}
fn law_cell2D_17(x_0: f32, y_0: f32, s_0: f32, j_0: f32) {
  let i0_0 = floor(x_0);
  let j0_0 = floor(y_0);
  var a_0: f32 = 1000000000.0;
  var b_0: f32 = 1000000000.0;
  var ax_0: f32 = 0.0;
  var ay_0: f32 = 0.0;
  var bx_0: f32 = 0.0;
  var by_0: f32 = 0.0;
  var ia_0: i32 = 0;
  var ib_0: i32 = 0;
  var q_0: f32 = (-1.0);
  loop {
    if (!((q_0 < 2.0))) { break; }
    var p_0: f32 = (-1.0);
    loop {
      if (!((p_0 < 2.0))) { break; }
      let hash_0 = law_hash(i32((i0_0 + p_0)), i32((j0_0 + q_0)), 0, i32(s_0));
      let got_0 = law_bit_7(hash_0, 0.0);
      let X_0 = ((((i0_0 + p_0) + 0.5) + (j_0 * (got_0 - 0.5))) - x_0);
      let got_1 = law_bit_7(hash_0, 10.0);
      let Y_0 = ((((j0_0 + q_0) + 0.5) + (j_0 * (got_1 - 0.5))) - y_0);
      let d_0 = ((X_0 * X_0) + (Y_0 * Y_0));
      if ((d_0 < a_0)) {
        b_0 = a_0;
        bx_0 = ax_0;
        by_0 = ay_0;
        ib_0 = ia_0;
        a_0 = d_0;
        ax_0 = X_0;
        ay_0 = Y_0;
        ia_0 = hash_0;
      } else {
        if ((d_0 < b_0)) {
          b_0 = d_0;
          bx_0 = X_0;
          by_0 = Y_0;
          ib_0 = hash_0;
        }
      }
      continuing {
        p_0 = p_0 + 1.0;
      }
    }
    continuing {
      q_0 = q_0 + 1.0;
    }
  }
  let was_0 = a_0;
  sample_0_d1 = sqrt(max(was_0, 0.0));
  let was_1 = b_0;
  sample_0_d2 = sqrt(max(was_1, 0.0));
  sample_0_e = ((b_0 - a_0) / (2.0 * length(vec2f((ax_0 - bx_0), (ay_0 - by_0)))));
  let was_2 = ia_0;
  let hash_1 = law_hash(was_2, 1, 0, 7);
  sample_0_id = hash_1;
  let was_3 = ib_0;
  let hash_2 = law_hash(was_3, 1, 0, 7);
  sample_0_id2 = hash_2;
  sample_0_cx = (-ax_0);
  sample_0_cy = (-ay_0);
}
fn law_lay_18(t_0: f32) {
  if ((t_0 <= 0.0)) {
    return;
  }
  loop {
    break;
  }
  let was_0 = made_18_r;
  let was_1 = kept_16_r;
  let got_0 = law_mix_8(was_0, was_1, t_0);
  made_18_r = got_0;
  let was_2 = made_18_g;
  let was_3 = kept_16_g;
  let got_1 = law_mix_8(was_2, was_3, t_0);
  made_18_g = got_1;
  let was_4 = made_18_b;
  let was_5 = kept_16_b;
  let got_2 = law_mix_8(was_4, was_5, t_0);
  made_18_b = got_2;
  let was_6 = made_18_a;
  let was_7 = kept_16_a;
  let got_3 = law_mix_19(was_6, was_7, t_0);
  made_18_a = got_3;
  let was_8 = made_18_f0;
  let was_9 = kept_16_f0;
  let got_4 = law_mix_8(was_8, was_9, t_0);
  made_18_f0 = got_4;
  let was_10 = made_18_wet;
  let was_11 = kept_16_wet;
  let got_5 = law_mix_19(was_10, was_11, t_0);
  made_18_wet = got_5;
  let was_12 = made_18_soft;
  let was_13 = kept_16_soft;
  let got_6 = law_mix_19(was_12, was_13, t_0);
  made_18_soft = got_6;
  let was_14 = made_18_open;
  let was_15 = kept_16_open;
  let got_7 = law_mix_19(was_14, was_15, t_0);
  made_18_open = got_7;
  let was_16 = made_18_lost;
  let was_17 = kept_16_lost;
  let got_8 = law_mix_19(was_16, was_17, t_0);
  made_18_lost = got_8;
  let was_18 = made_18_metal;
  let was_19 = kept_16_metal;
  let got_9 = law_mix_19(was_18, was_19, t_0);
  made_18_metal = got_9;
  var one_0: i32;
  if ((t_0 > 0.5)) {
    let was_20 = kept_16_day;
    one_0 = was_20;
  } else {
    let was_21 = made_18_day;
    one_0 = was_21;
  }
  made_18_day = one_0;
  made_18_h = (made_18_h + (t_0 * kept_16_h));
}
fn law_mix_19(a_0: f32, b_0: i32, t_0: f32) -> f32 {
  return (a_0 + ((f32(b_0) - a_0) * t_0));
}
fn law_wetted_20(dry_0: f32, wet_0: f32) -> f32 {
  let got_0 = law_wetter_21(dry_0);
  let got_1 = law_mix_8(dry_0, got_0, wet_0);
  return got_1;
}
fn law_wetter_21(r_0: f32) -> f32 {
  return (r_0 / ((1.777 * (1.0 - r_0)) + r_0));
}
fn law_cFloor_22(x_0: f32, y_0: f32, fp_0: f32) -> f32 {
  let fractalNoise2D_0 = law_fractalNoise2D_4(x_0, y_0, 8.0, 0.9, fp_0, 563.0, 5.0);
  let got_0 = law_cFront_23(x_0);
  let noise2D_0 = rock_noise2((x_0 / 8.0),1.0, u32(564));
  let got_1 = law_apron_24(y_0, (got_0 + 0.5), (7.4 + (1.6 * noise2D_0)), 0.67);
  let noise2D_1 = rock_noise2((x_0 / 2.5),(y_0 / 5.0), u32(565));
  return ((0.3 * fractalNoise2D_0) + (got_1 * (1.0 + (0.05 * noise2D_1))));
}
fn law_cFront_23(x_0: f32) -> f32 {
  let noise2D_0 = rock_noise2((x_0 / 11.0),1.0, u32(561));
  let noise2D_1 = rock_noise2((x_0 / 4.0),2.0, u32(562));
  return ((17.0 + (2.5 * noise2D_0)) + (1.1 * noise2D_1));
}
fn law_apron_24(y_0: f32, foot_0: f32, h_0: f32, t_0: f32) -> f32 {
  let d_0 = (foot_0 - y_0);
  var one_0: f32;
  if ((d_0 < 0.0)) {
    one_0 = h_0;
  } else {
    let square_0 = ((d_0 - (h_0 / t_0)) / 0.8);
    one_0 = (max(0.0, (h_0 - (t_0 * d_0))) + ((0.12 * exp((-(square_0 * square_0)))) * min(1.0, h_0)));
  }
  return one_0;
}
fn lawMatter(at: vec3f, slope: vec2f, fp: f32) -> LawMatter {
  let steep = length(slope);
  let k = sqrt(1.0 + steep * steep);
  site_17_x = at.x;
  site_17_y = at.y;
  site_17_z = at.z;
  site_17_at = at.z;
  site_17_z0 = at.z;
  site_17_cut = 0.0;
  site_17_gx = slope.x;
  site_17_gy = slope.y;
  site_17_slope = steep;
  site_17_k = k;
  site_17_up = 1.0 / k;
  site_17_nx = -slope.x / k;
  site_17_ny = -slope.y / k;
  site_17_nz = 1.0 / k;
  site_17_fp = fp * min(k, 4.0);
  made_18_h = 0.0;
  made_18_r = 0.2;
  made_18_g = 0.2;
  made_18_b = 0.2;
  made_18_a = 1.0;
  made_18_f0 = 0.04;
  made_18_wet = 0.0;
  made_18_soft = 0.0;
  made_18_open = 1.0;
  made_18_lost = 0.0;
  made_18_metal = 0.0;
  made_18_day = 0;
  law_part_0();
  let sent = vec3f(law_wetted_20(made_18_r, made_18_wet), law_wetted_20(made_18_g, made_18_wet), law_wetted_20(made_18_b, made_18_wet));
  return LawMatter(sent, made_18_h, made_18_a, made_18_f0, made_18_wet, made_18_soft, made_18_open, made_18_lost);
}
const LAW_FINEST_M = 0.004;
const LAW_LIFT_M = 0.0;
fn lawBase(x: f32, y: f32, fp: f32) -> f32 { return law_cFloor_22(x, y, fp); }
