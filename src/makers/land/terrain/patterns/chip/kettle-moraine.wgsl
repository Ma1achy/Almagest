// Written by tools/build/law/write.mjs from patterns/lands; change it there.
fn law_hash(x: i32, y: i32, z: i32, s: i32) -> i32 { return bitcast<i32>(lattice_terrain(bitcast<u32>(x), bitcast<u32>(y), bitcast<u32>(z), bitcast<u32>(s))); }
fn law_smooth(from_: f32, to_: f32, x: f32) -> f32 { let t = clamp((x - from_) / (to_ - from_), 0.0, 1.0); return t * t * (3.0 - 2.0 * t); }
struct LawMatter { sent: vec3f, heightM: f32, rough: f32, f0: f32, wet: f32, soft: f32, open: f32, lost: f32 }
const LAW_TABLE_0 = array<vec3f, 4>(vec3f(0.312, 0.31, 0.211333333), vec3f(0.0454, 0.04, 0.0322666667), vec3f(0.474, 0.26, 0.051), vec3f(0.328, 0.37, 0.178));
const LAW_TABLE_1 = array<f32, 3>(0.0, 1.0, 1.0);
const LAW_TABLE_2 = array<vec3f, 3>(vec3f(0.255870759, 0.23491138, 0.205169889), vec3f(0.204254708, 0.199286177, 0.16238514), vec3f(0.457491557, 0.433371301, 0.397061407));
const LAW_TABLE_3 = array<f32, 3>(0.35, 0.3, 0.0);
const LAW_TABLE_4 = array<f32, 3>(0.25, 0.05, 0.8);
const LAW_TABLE_5 = array<f32, 3>(0.0055, 0.0, 0.0);
const LAW_TABLE_6 = array<f32, 3>(3.0, 0.0, 0.0);
const LAW_TABLE_7 = array<f32, 3>(0.3, 0.0, 0.0);
const LAW_TABLE_8 = array<vec3f, 3>(vec3f(0.201804966, 0.192550312, 0.179172725), vec3f(0.0, 0.0, 0.0), vec3f(0.0, 0.0, 0.0));
const LAW_TABLE_9 = array<f32, 3>(0.66, 0.0, 0.0);
const LAW_TABLE_10 = array<vec3f, 3>(vec3f(0.267279466, 0.227559459, 0.179172725), vec3f(0.0, 0.0, 0.0), vec3f(0.0, 0.0, 0.0));
const LAW_TABLE_11 = array<f32, 3>(1.0, 0.0, 0.0);
const LAW_TABLE_12 = array<vec3f, 3>(vec3f(0.291496062, 0.280073181, 0.255634971), vec3f(0.0, 0.0, 0.0), vec3f(0.0, 0.0, 0.0));
const LAW_TABLE_13 = array<f32, 3>(0.7, 0.38, 0.5);
var<private> site_18_x: f32;
var<private> site_18_y: f32;
var<private> site_18_z: f32;
var<private> site_18_at: f32;
var<private> site_18_z0: f32;
var<private> site_18_cut: f32;
var<private> site_18_gx: f32;
var<private> site_18_gy: f32;
var<private> site_18_slope: f32;
var<private> site_18_k: f32;
var<private> site_18_up: f32;
var<private> site_18_nx: f32;
var<private> site_18_ny: f32;
var<private> site_18_nz: f32;
var<private> site_18_fp: f32;
var<private> made_19_h: f32;
var<private> made_19_r: f32;
var<private> made_19_g: f32;
var<private> made_19_b: f32;
var<private> made_19_a: f32;
var<private> made_19_f0: f32;
var<private> made_19_wet: f32;
var<private> made_19_soft: f32;
var<private> made_19_open: f32;
var<private> made_19_lost: f32;
var<private> made_19_metal: f32;
var<private> made_19_day: i32;
var<private> sample_0_rock: f32;
var<private> sample_0_scree: f32;
var<private> sample_1_d1: f32;
var<private> sample_1_d2: f32;
var<private> sample_1_e: f32;
var<private> sample_1_id: i32;
var<private> sample_1_id2: i32;
var<private> sample_1_cx: f32;
var<private> sample_1_cy: f32;
var<private> kept_14_h: f32;
var<private> kept_14_a: f32;
var<private> kept_14_f0: f32;
var<private> kept_14_wet: i32;
var<private> kept_14_soft: f32;
var<private> kept_14_open: f32;
var<private> kept_14_lost: f32;
var<private> kept_14_metal: i32;
var<private> kept_14_day: i32;
var<private> kept_14_r: f32;
var<private> kept_14_g: f32;
var<private> kept_14_b: f32;
var<private> kept_8_h: f32;
var<private> kept_8_a: f32;
var<private> kept_8_f0: f32;
var<private> kept_8_wet: i32;
var<private> kept_8_soft: i32;
var<private> kept_8_open: f32;
var<private> kept_8_lost: f32;
var<private> kept_8_metal: i32;
var<private> kept_8_day: i32;
var<private> kept_8_r: f32;
var<private> kept_8_g: f32;
var<private> kept_8_b: f32;
var<private> sample_4_h: f32;
var<private> sample_4_id: i32;
var<private> sample_4_D: f32;
var<private> sample_4_r: f32;
var<private> sample_3_h: f32;
var<private> sample_3_r: f32;
var<private> sample_3_id: i32;
var<private> kept_9_h: f32;
var<private> kept_9_a: f32;
var<private> kept_9_f0: f32;
var<private> kept_9_wet: i32;
var<private> kept_9_soft: i32;
var<private> kept_9_open: f32;
var<private> kept_9_lost: f32;
var<private> kept_9_metal: i32;
var<private> kept_9_day: i32;
var<private> sample_6_id: i32;
var<private> sample_6_e: f32;
var<private> sample_6_a: f32;
var<private> sample_6_b: f32;
var<private> sample_6_c: f32;
var<private> kept_9_r: f32;
var<private> kept_9_g: f32;
var<private> kept_9_b: f32;
fn law_part_0() {
  if ((site_18_z > 130.0)) {
    law_country_1();
    return;
  }
  let x_0 = site_18_x;
  let y_0 = site_18_y;
  let fp_0 = site_18_fp;
  law_turf_4(vec3f(0.122595182, 0.141859021, 0.0548739275), 0.12, 361.0);
  let fractalNoise2D_0 = law_fractalNoise2D_2(x_0, y_0, 24.0, 0.5, fp_0, 362.0, 8.0);
  let smoothstep01_0 = law_smooth((-0.1), 0.9, fractalNoise2D_0);
  law_over_47(vec3f(0.159847407, 0.0712041361, 0.0384724411), (0.7 * smoothstep01_0));
  law_bushes_48(1.6, 0.25, vec3f(0.0436232097, 0.0622864416, 0.0225881016), 363.0, 0.6);
  let was_0 = site_18_slope;
  let fractalNoise2D_1 = law_fractalNoise2D_2(x_0, y_0, 12.0, 0.5, fp_0, 364.0, 7.0);
  let smoothstep01_1 = law_smooth(0.4, 0.58, (was_0 + (0.12 * fractalNoise2D_1)));
  let smoothstep01_2 = law_smooth(0.6, (-0.2), (site_18_z - (-4.0)));
  let g_0 = (smoothstep01_1 + smoothstep01_2);
  if ((g_0 > 0.0)) {
    law_fresh_9();
    law_rubble_50(0.9, 0.5, 0.6, 0.6, 365.0, vec3f(0.489469193, 0.463826469, 0.371262869));
    let got_0 = law_sat_8(g_0);
    law_lay_13(got_0);
  }
  law_cell2D_6((x_0 / 38.0), (y_0 / 38.0), 366.0, 1.0);
  let was_1 = sample_1_id;
  let got_1 = law_bit_7(was_1, 0.0);
  if ((got_1 < 0.4)) {
    let was_2 = sample_1_id;
    let got_2 = law_bit_7(was_2, 10.0);
    let R_0 = (1.1 + (2.0 * got_2));
    let r_0 = (sample_1_d1 * 38.0);
    if ((r_0 < R_0)) {
      law_fresh_9();
      law_rock_56(367.0);
      kept_14_h = (kept_14_h + (0.8 * sqrt(max(((R_0 * R_0) - (r_0 * r_0)), 0.0))));
      let smoothstep01_3 = law_smooth(R_0, (0.96 * R_0), r_0);
      law_lay_13(smoothstep01_3);
    }
  }
}
fn law_country_1() {
  let was_0 = site_18_x;
  let was_1 = site_18_y;
  let was_2 = site_18_fp;
  let fractalNoise2D_0 = law_fractalNoise2D_2(was_0, was_1, 84.0, 0.55, was_2, 300.0, 8.0);
  let hollow_0 = lawHollow(30.0);
  let smoothstep01_0 = law_smooth(0.52, 0.72, ((site_18_slope + (0.07 * fractalNoise2D_0)) - (0.9 * hollow_0)));
  let smoothstep01_1 = law_smooth(0.32, 0.48, (site_18_slope + (0.05 * fractalNoise2D_0)));
  let rise_0 = lawRise(120.0);
  let smoothstep01_2 = law_smooth(0.45, 0.8, (rise_0 + (0.06 * fractalNoise2D_0)));
  let sc_0 = (smoothstep01_1 * smoothstep01_2);
  sample_0_rock = smoothstep01_0;
  sample_0_scree = sc_0;
  if ((smoothstep01_0 < 1.0)) {
    law_part_3();
    if ((sc_0 > 0.0)) {
      law_fresh_16();
      law_rubble_18(5.0, 0.75, 0.0, 0.62, 340.0, vec3f(0.413803416, 0.367014329, 0.24492669), 1.03);
      law_lay_28(sc_0);
    }
  }
  if ((smoothstep01_0 > 0.0)) {
    law_fresh_29();
    law_rock_31(380.0, 25.0);
    law_lay_46(smoothstep01_0);
  }
}
fn law_fractalNoise2D_2(x_0: f32, y_0: f32, L_0: f32, H_0: f32, fp_0: f32, s_0: f32, n_0: f32) -> f32 {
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
fn law_part_3() {
  law_turf_4(vec3f(0.274, 0.2, 0.102), 0.2, 358.0);
  law_fresh_9();
  law_snow_11(359.0, 0.0);
  let was_0 = site_18_z;
  let was_1 = site_18_x;
  let was_2 = site_18_y;
  let was_3 = site_18_fp;
  let fractalNoise2D_0 = law_fractalNoise2D_2(was_1, was_2, 300.0, 0.5, was_3, 360.0, 6.0);
  let smoothstep01_0 = law_smooth(260.0, 420.0, (was_0 + (90.0 * fractalNoise2D_0)));
  law_lay_13(smoothstep01_0);
}
fn law_turf_4(c_0: vec3f, tall_0: f32, s_0: f32) {
  let x_0 = site_18_x;
  let y_0 = site_18_y;
  let fp_0 = site_18_fp;
  let fractalNoise2D_0 = law_fractalNoise2D_2(x_0, y_0, 3.0, 0.35, fp_0, s_0, 7.0);
  law_tint_5(c_0, (1.0 + (0.16 * fractalNoise2D_0)));
  made_19_a = 1.0;
  var l_0: f32 = (tall_0 * 1.1);
  var h_0: f32 = 0.0;
  var i_0: f32 = 0.0;
  loop {
    if (!(((i_0 < 4.0) && (l_0 > (2.0 * fp_0))))) { break; }
    law_cell2D_6((x_0 / l_0), (y_0 / l_0), (s_0 + i_0), 1.0);
    let was_0 = h_0;
    let was_1 = sample_1_id;
    let got_0 = law_bit_7(was_1, 0.0);
    let got_1 = law_sat_8((1.0 - (1.5 * sample_1_d1)));
    let smoothstep01_0 = law_smooth(2.0, 5.0, (l_0 / fp_0));
    h_0 = max(was_0, ((((tall_0 * (0.5 + (0.5 * got_0))) * got_1) * pow(max(0.7, 0.0), i_0)) * smoothstep01_0));
    continuing {
      i_0 = i_0 + 1.0;
      l_0 = (l_0 * 0.5);
    }
  }
  made_19_h = (made_19_h + h_0);
  let got_2 = law_sat_8(((h_0 / tall_0) * 1.6));
  let smoothstep01_1 = law_smooth(0.25, 1.0, ((2.0 * fp_0) / (tall_0 * 1.1)));
  let t_0 = ((0.62 + (0.55 * got_2)) + (0.22 * smoothstep01_1));
  made_19_r = (made_19_r * t_0);
  made_19_g = (made_19_g * t_0);
  made_19_b = (made_19_b * t_0);
}
fn law_tint_5(c_0: vec3f, m_0: f32) {
  made_19_r = (c_0.x * m_0);
  made_19_g = (c_0.y * m_0);
  made_19_b = (c_0.z * m_0);
}
fn law_cell2D_6(x_0: f32, y_0: f32, s_0: f32, j_0: f32) {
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
  sample_1_d1 = sqrt(max(was_0, 0.0));
  let was_1 = b_0;
  sample_1_d2 = sqrt(max(was_1, 0.0));
  sample_1_e = ((b_0 - a_0) / (2.0 * length(vec2f((ax_0 - bx_0), (ay_0 - by_0)))));
  let was_2 = ia_0;
  let hash_1 = law_hash(was_2, 1, 0, 7);
  sample_1_id = hash_1;
  let was_3 = ib_0;
  let hash_2 = law_hash(was_3, 1, 0, 7);
  sample_1_id2 = hash_2;
  sample_1_cx = (-ax_0);
  sample_1_cy = (-ay_0);
}
fn law_bit_7(h_0: i32, k_0: f32) -> f32 {
  return (f32((i32(bitcast<u32>(h_0) >> u32(i32(k_0))) & 1023)) / 1023.0);
}
fn law_sat_8(x_0: f32) -> f32 {
  return select(select(x_0, 1.0, (x_0 > 1.0)), 0.0, (x_0 < 0.0));
}
fn law_fresh_9() {
  law_reset_10();
  return;
}
fn law_reset_10() {
  kept_14_h = 0.0;
  kept_14_a = 1.0;
  kept_14_f0 = 0.04;
  kept_14_wet = 0;
  kept_14_soft = 0.0;
  kept_14_open = 1.0;
  kept_14_lost = 0.0;
  kept_14_metal = 0;
  kept_14_day = 0;
  return;
}
fn law_snow_11(s_0: f32, cups_0: f32) {
  let x_0 = site_18_x;
  let y_0 = site_18_y;
  let fp_0 = site_18_fp;
  law_tint_12(vec3f(0.948, 0.97, 0.973666667), 0.97);
  kept_14_a = 0.75;
  kept_14_f0 = 0.03;
  if ((cups_0 < 1.0)) {
    let a_0 = (((x_0 * 0.921060994) + (y_0 * 0.389418342)) / 2.6);
    let b_0 = ((y_0 * 0.921060994) - (x_0 * 0.389418342));
    let fractalNoise2D_0 = law_fractalNoise2D_2(a_0, (b_0 * 0.9), 0.9, 0.95, fp_0, s_0, 7.0);
    let noise2D_0 = rock_noise2((a_0 / 0.5),(b_0 / 0.42), u32(i32((s_0 + 9.0))));
    let noise2D_1 = rock_noise2((a_0 / 2.0),(b_0 / 2.0), u32(i32((s_0 + 10.0))));
    let smoothstep01_0 = law_smooth(0.0, 1.0, noise2D_1);
    kept_14_h = (kept_14_h + (((1.0 - cups_0) * 0.022) * (fractalNoise2D_0 + ((0.7 * max(0.0, noise2D_0)) * smoothstep01_0))));
  }
  if ((cups_0 > 0.0)) {
    if ((0.42 > (2.0 * fp_0))) {
      let noise2D_2 = rock_noise2((x_0 / 0.42),(y_0 / 0.42), u32(i32((s_0 + 3.0))));
      let wx_0 = (0.12 * noise2D_2);
      let noise2D_3 = rock_noise2(((x_0 / 0.42) + 7.0),(y_0 / 0.42), u32(i32((s_0 + 4.0))));
      let wy_0 = (0.12 * noise2D_3);
      law_cell2D_6(((x_0 / 0.42) + wx_0), ((y_0 / 0.42) + wy_0), (s_0 + 5.0), 0.8);
      let e_0 = sample_1_e;
      let smoothstep01_1 = law_smooth(2.0, 5.0, (0.42 / fp_0));
      kept_14_h = (kept_14_h + ((((cups_0 * 0.42) * 0.42) * (min((sample_1_d1 * sample_1_d1), 0.6) + (0.1 * exp(((-e_0) * 7.0))))) * smoothstep01_1));
    }
  }
  let fractalNoise2D_1 = law_fractalNoise2D_2(x_0, y_0, 0.05, 0.6, fp_0, (s_0 + 6.0), 4.0);
  kept_14_h = (kept_14_h + (0.0009 * fractalNoise2D_1));
  kept_14_soft = 0.6;
  if ((fp_0 < 0.0016)) {
    let smoothstep01_2 = law_smooth(0.0016, 0.0006, fp_0);
    law_cell2D_6((x_0 / 0.0011), (y_0 / 0.0011), (s_0 + 7.0), 0.95);
    kept_14_h = (kept_14_h + (((smoothstep01_2 * 0.0003) * (0.5 - sample_1_d1)) * 2.0));
    let was_0 = sample_1_id;
    let got_0 = law_bit_7(was_0, 0.0);
    if ((got_0 > 0.965)) {
      kept_14_a = 0.12;
      kept_14_f0 = ((0.3 * smoothstep01_2) + 0.03);
    }
  }
}
fn law_tint_12(c_0: vec3f, m_0: f32) {
  kept_14_r = (c_0.x * m_0);
  kept_14_g = (c_0.y * m_0);
  kept_14_b = (c_0.z * m_0);
}
fn law_lay_13(t_0: f32) {
  if ((t_0 <= 0.0)) {
    return;
  }
  loop {
    break;
  }
  let was_0 = made_19_r;
  let was_1 = kept_14_r;
  let got_0 = law_mix_14(was_0, was_1, t_0);
  made_19_r = got_0;
  let was_2 = made_19_g;
  let was_3 = kept_14_g;
  let got_1 = law_mix_14(was_2, was_3, t_0);
  made_19_g = got_1;
  let was_4 = made_19_b;
  let was_5 = kept_14_b;
  let got_2 = law_mix_14(was_4, was_5, t_0);
  made_19_b = got_2;
  let was_6 = made_19_a;
  let was_7 = kept_14_a;
  let got_3 = law_mix_14(was_6, was_7, t_0);
  made_19_a = got_3;
  let was_8 = made_19_f0;
  let was_9 = kept_14_f0;
  let got_4 = law_mix_14(was_8, was_9, t_0);
  made_19_f0 = got_4;
  let was_10 = made_19_wet;
  let was_11 = kept_14_wet;
  let got_5 = law_mix_15(was_10, was_11, t_0);
  made_19_wet = got_5;
  let was_12 = made_19_soft;
  let was_13 = kept_14_soft;
  let got_6 = law_mix_14(was_12, was_13, t_0);
  made_19_soft = got_6;
  let was_14 = made_19_open;
  let was_15 = kept_14_open;
  let got_7 = law_mix_14(was_14, was_15, t_0);
  made_19_open = got_7;
  let was_16 = made_19_lost;
  let was_17 = kept_14_lost;
  let got_8 = law_mix_14(was_16, was_17, t_0);
  made_19_lost = got_8;
  let was_18 = made_19_metal;
  let was_19 = kept_14_metal;
  let got_9 = law_mix_15(was_18, was_19, t_0);
  made_19_metal = got_9;
  var one_0: i32;
  if ((t_0 > 0.5)) {
    let was_20 = kept_14_day;
    one_0 = was_20;
  } else {
    let was_21 = made_19_day;
    one_0 = was_21;
  }
  made_19_day = one_0;
  let was_22 = made_19_h;
  let was_23 = kept_14_h;
  let got_10 = law_mix_14(was_22, was_23, t_0);
  made_19_h = got_10;
}
fn law_mix_14(a_0: f32, b_0: f32, t_0: f32) -> f32 {
  return (a_0 + ((b_0 - a_0) * t_0));
}
fn law_mix_15(a_0: f32, b_0: i32, t_0: f32) -> f32 {
  return (a_0 + ((f32(b_0) - a_0) * t_0));
}
fn law_fresh_16() {
  law_reset_17();
  return;
}
fn law_reset_17() {
  kept_8_h = 0.0;
  kept_8_a = 1.0;
  kept_8_f0 = 0.04;
  kept_8_wet = 0;
  kept_8_soft = 0;
  kept_8_open = 1.0;
  kept_8_lost = 0.0;
  kept_8_metal = 0;
  kept_8_day = 0;
  return;
}
fn law_rubble_18(D_0: f32, cover_0: f32, round_0: f32, flat_0: f32, s_0: f32, bedC_0: vec3f, grow_0: f32) {
  let small_0 = min(D_0, 0.004);
  let fp_0 = site_18_fp;
  law_tint_19(bedC_0);
  let was_0 = site_18_x;
  let was_1 = site_18_y;
  let fractalNoise2D_0 = law_fractalNoise2D_2(was_0, was_1, (4.0 * D_0), 0.7, fp_0, (s_0 + 3.0), 3.0);
  kept_8_h = (kept_8_h + (((0.1 * D_0) * fractalNoise2D_0) * 0.3));
  let was_2 = site_18_x;
  let was_3 = site_18_y;
  law_pack_20(was_2, was_3, D_0, max(small_0, (D_0 / pow(max(2.0, 0.0), max(0.0, floor(log2((D_0 / (1.3 * fp_0)))))))), cover_0, round_0, flat_0, fp_0, s_0, grow_0);
  let far_0 = max(0.0, (1.0 - (D_0 / (1.6 * fp_0))));
  kept_8_a = 1.0;
  let smoothstep01_0 = law_smooth(0.3, 2.0, (fp_0 / small_0));
  let lost_0 = ((cover_0 * (0.5 + (0.5 * far_0))) * smoothstep01_0);
  let got_0 = law_sat_8(lost_0);
  law_over_22(vec3f(0.255870759, 0.23491138, 0.205169889), got_0, 0.92);
  if ((sample_4_h > 0.0)) {
    kept_8_h = (kept_8_h + sample_4_h);
    let id_0 = sample_4_id;
    let got_1 = law_bit_7(id_0, 0.0);
    let t_0 = ((1.0 + (0.34 * (got_1 - 0.5))) + 0.0);
    let was_4 = sample_4_r;
    let smoothstep01_1 = law_smooth(1.0, 0.5, was_4);
    law_tint_23(vec3f(0.255870759, 0.23491138, 0.205169889), (t_0 * (0.8 + (0.2 * smoothstep01_1))));
    let got_2 = law_bit_7(id_0, 10.0);
    let square_0 = got_2;
    law_stain_24((0.21 * (square_0 * square_0)));
    let got_3 = law_bit_7(id_0, 20.0);
    law_stain_25((0.0875 * got_3));
    if ((0.0055 > fp_0)) {
      law_cell3D_26((site_18_x / 0.0055), (site_18_y / 0.0055), 0.3, (id_0 & 1023));
      let was_5 = sample_1_id;
      let got_4 = law_bit_7(was_5, 0.0);
      loop {
        {
          if ((got_4 <= 0.3)) {
            let smoothstep01_2 = law_smooth(1.0, 2.2, (0.0055 / fp_0));
            law_over_27(vec3f(0.201804966, 0.192550312, 0.179172725), (0.8 * smoothstep01_2));
            break;
          }
        }
        {
          if ((got_4 <= 0.66)) {
            let smoothstep01_3 = law_smooth(1.0, 2.2, (0.0055 / fp_0));
            law_over_27(vec3f(0.267279466, 0.227559459, 0.179172725), (0.8 * smoothstep01_3));
            break;
          }
        }
        {
          if ((got_4 <= 1.0)) {
            let smoothstep01_4 = law_smooth(1.0, 2.2, (0.0055 / fp_0));
            law_over_27(vec3f(0.291496062, 0.280073181, 0.255634971), (0.8 * smoothstep01_4));
            break;
          }
        }
        break;
      }
    }
    let was_6 = site_18_x;
    let was_7 = site_18_y;
    let fractalNoise2D_1 = law_fractalNoise2D_2(was_6, was_7, (0.5 * sample_4_D), 0.8, fp_0, (s_0 + 9.0), 5.0);
    let was_8 = sample_4_r;
    let smoothstep01_5 = law_smooth(1.0, 0.6, was_8);
    kept_8_h = (kept_8_h + (((0.03 * sample_4_D) * fractalNoise2D_1) * smoothstep01_5));
    kept_8_a = 0.85;
  }
}
fn law_tint_19(c_0: vec3f) {
  kept_8_r = c_0.x;
  kept_8_g = c_0.y;
  kept_8_b = c_0.z;
}
fn law_pack_20(x_0: f32, y_0: f32, D_0: f32, small_0: f32, cover_0: f32, round_0: f32, flat_0: f32, fp_0: f32, s_0: f32, grow_0: f32) {
  sample_4_h = 0.0;
  sample_4_id = 0;
  sample_4_D = 0.0;
  sample_4_r = 1.0;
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
    let stone_0 = law_stone_21((x_0 + ((k_0 * 3.7) * D_0)), (y_0 - ((k_0 * 1.9) * D_0)), was_0, (cover_0 * pow(max(grow_0, 0.0), k_0)), round_0, flat_0, (s_0 + (31.0 * k_0)));
    let h_0 = (stone_0 * smoothstep01_0);
    if ((h_0 > 0.0)) {
      let t_0 = (h_0 + (0.35 * under_0));
      if ((t_0 > sample_4_h)) {
        sample_4_h = t_0;
        sample_4_id = (sample_3_id | 1);
        sample_4_D = d_0;
        sample_4_r = sample_3_r;
      }
    }
    under_0 = sample_4_h;
    continuing {
      d_0 = (d_0 * 2.0);
      k_0 = k_0 - 1.0;
    }
  }
}
fn law_stone_21(x_0: f32, y_0: f32, D_0: f32, cover_0: f32, round_0: f32, flat_0: f32, s_0: f32) -> f32 {
  sample_3_h = 0.0;
  sample_3_r = 9.0;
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
        let got_6 = law_mix_14(was_0, was_1, round_0);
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
      let got_9 = law_mix_14((min(1.0, ((1.0 - r_0) * 3.2)) * (0.8 + tilt_0)), sqrt(max((1.0 - (r_0 * r_0)), 0.0)), (0.35 + (0.65 * round_0)));
      let got_10 = law_bit_7(hash_1, 5.0);
      let H_0 = (((((R_0 * 2.0) * flat_0) / sqrt(max(asp_0, 0.0))) * (0.75 + (0.5 * got_10))) * (got_9 - 0.3));
      if ((H_0 > sample_3_h)) {
        sample_3_h = H_0;
        sample_3_id = hash_1;
        sample_3_r = r_0;
      }
      continuing {
        p_0 = p_0 + 1.0;
      }
    }
    continuing {
      q_0 = q_0 + 1.0;
    }
  }
  return sample_3_h;
}
fn law_over_22(c_0: vec3f, t_0: f32, m_0: f32) {
  let was_0 = kept_8_r;
  let got_0 = law_mix_14(was_0, (c_0.x * m_0), t_0);
  kept_8_r = got_0;
  let was_1 = kept_8_g;
  let got_1 = law_mix_14(was_1, (c_0.y * m_0), t_0);
  kept_8_g = got_1;
  let was_2 = kept_8_b;
  let got_2 = law_mix_14(was_2, (c_0.z * m_0), t_0);
  kept_8_b = got_2;
}
fn law_tint_23(c_0: vec3f, m_0: f32) {
  kept_8_r = (c_0.x * m_0);
  kept_8_g = (c_0.y * m_0);
  kept_8_b = (c_0.z * m_0);
}
fn law_stain_24(t_0: f32) {
  if ((t_0 <= 0.0)) {
    return;
  }
  kept_8_r = (kept_8_r * exp(((-t_0) * 1.12701176)));
  kept_8_g = (kept_8_g * exp(((-t_0) * 1.60943791)));
  kept_8_b = (kept_8_b * exp(((-t_0) * 2.83021784)));
}
fn law_stain_25(t_0: f32) {
  if ((t_0 <= 0.0)) {
    return;
  }
  kept_8_r = (kept_8_r * exp(((-t_0) * 3.23398946)));
  kept_8_g = (kept_8_g * exp(((-t_0) * 3.38139475)));
  kept_8_b = (kept_8_b * exp(((-t_0) * 3.47376807)));
}
fn law_cell3D_26(x_0: f32, y_0: f32, z_0: f32, s_0: i32) {
  let i0_0 = floor((x_0 - 0.5));
  let j0_0 = floor((y_0 - 0.5));
  let k0_0 = floor((z_0 - 0.5));
  var a_0: f32 = 1000000000.0;
  var b_0: f32 = 1000000000.0;
  var ia_0: i32 = 0;
  var r_0: f32 = 0.0;
  loop {
    if (!((r_0 < 2.0))) { break; }
    var q_0: f32 = 0.0;
    loop {
      if (!((q_0 < 2.0))) { break; }
      var p_0: f32 = 0.0;
      loop {
        if (!((p_0 < 2.0))) { break; }
        let hash3_0 = law_hash(i32((i0_0 + p_0)),i32((j0_0 + q_0)),i32((k0_0 + r_0)),s_0);
        let got_0 = law_bit_7(hash3_0, 0.0);
        let X_0 = ((((i0_0 + p_0) + 0.5) + (0.62 * (got_0 - 0.5))) - x_0);
        let got_1 = law_bit_7(hash3_0, 10.0);
        let Y_0 = ((((j0_0 + q_0) + 0.5) + (0.62 * (got_1 - 0.5))) - y_0);
        let got_2 = law_bit_7(hash3_0, 20.0);
        let Z_0 = ((((k0_0 + r_0) + 0.5) + (0.62 * (got_2 - 0.5))) - z_0);
        let d_0 = (((X_0 * X_0) + (Y_0 * Y_0)) + (Z_0 * Z_0));
        if ((d_0 < a_0)) {
          b_0 = a_0;
          a_0 = d_0;
          ia_0 = hash3_0;
        } else {
          if ((d_0 < b_0)) {
            b_0 = d_0;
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
    continuing {
      r_0 = r_0 + 1.0;
    }
  }
  let was_0 = a_0;
  sample_1_d1 = sqrt(max(was_0, 0.0));
  let was_1 = b_0;
  sample_1_d2 = sqrt(max(was_1, 0.0));
  sample_1_e = ((sample_1_d2 - sample_1_d1) * 0.5);
  let was_2 = ia_0;
  let hash_0 = law_hash(was_2, 1, 0, 7);
  sample_1_id = hash_0;
}
fn law_over_27(c_0: vec3f, t_0: f32) {
  let was_0 = kept_8_r;
  let got_0 = law_mix_14(was_0, c_0.x, t_0);
  kept_8_r = got_0;
  let was_1 = kept_8_g;
  let got_1 = law_mix_14(was_1, c_0.y, t_0);
  kept_8_g = got_1;
  let was_2 = kept_8_b;
  let got_2 = law_mix_14(was_2, c_0.z, t_0);
  kept_8_b = got_2;
}
fn law_lay_28(t_0: f32) {
  if ((t_0 <= 0.0)) {
    return;
  }
  loop {
    break;
  }
  let was_0 = made_19_r;
  let was_1 = kept_8_r;
  let got_0 = law_mix_14(was_0, was_1, t_0);
  made_19_r = got_0;
  let was_2 = made_19_g;
  let was_3 = kept_8_g;
  let got_1 = law_mix_14(was_2, was_3, t_0);
  made_19_g = got_1;
  let was_4 = made_19_b;
  let was_5 = kept_8_b;
  let got_2 = law_mix_14(was_4, was_5, t_0);
  made_19_b = got_2;
  let was_6 = made_19_a;
  let was_7 = kept_8_a;
  let got_3 = law_mix_14(was_6, was_7, t_0);
  made_19_a = got_3;
  let was_8 = made_19_f0;
  let was_9 = kept_8_f0;
  let got_4 = law_mix_14(was_8, was_9, t_0);
  made_19_f0 = got_4;
  let was_10 = made_19_wet;
  let was_11 = kept_8_wet;
  let got_5 = law_mix_15(was_10, was_11, t_0);
  made_19_wet = got_5;
  let was_12 = made_19_soft;
  let was_13 = kept_8_soft;
  let got_6 = law_mix_15(was_12, was_13, t_0);
  made_19_soft = got_6;
  let was_14 = made_19_open;
  let was_15 = kept_8_open;
  let got_7 = law_mix_14(was_14, was_15, t_0);
  made_19_open = got_7;
  let was_16 = made_19_lost;
  let was_17 = kept_8_lost;
  let got_8 = law_mix_14(was_16, was_17, t_0);
  made_19_lost = got_8;
  let was_18 = made_19_metal;
  let was_19 = kept_8_metal;
  let got_9 = law_mix_15(was_18, was_19, t_0);
  made_19_metal = got_9;
  var one_0: i32;
  if ((t_0 > 0.5)) {
    let was_20 = kept_8_day;
    one_0 = was_20;
  } else {
    let was_21 = made_19_day;
    one_0 = was_21;
  }
  made_19_day = one_0;
  let was_22 = made_19_h;
  let was_23 = kept_8_h;
  let got_10 = law_mix_14(was_22, was_23, t_0);
  made_19_h = got_10;
}
fn law_fresh_29() {
  law_reset_30();
  return;
}
fn law_reset_30() {
  kept_9_h = 0.0;
  kept_9_a = 1.0;
  kept_9_f0 = 0.04;
  kept_9_wet = 0;
  kept_9_soft = 0;
  kept_9_open = 1.0;
  kept_9_lost = 0.0;
  kept_9_metal = 0;
  kept_9_day = 0;
  return;
}
fn law_rock_31(s_0: f32, big_0: f32) {
  let fp_0 = site_18_fp;
  let x_0 = site_18_x;
  let y_0 = site_18_y;
  let z_0 = site_18_z;
  let zc_0 = site_18_at;
  var h_0: f32 = 0.0;
  var tone_0: f32 = 0.0;
  var gap_0: f32 = 1.0;
  var age_0: f32 = 1.0;
  var glossy_0: f32 = 0.7;
  var edge_0: f32 = 9.0;
  var lost_0: f32 = 0.012;
  let wall_0 = (site_18_slope > 0.8);
  let L_0 = (1.7 * big_0);
  if ((L_0 > (2.5 * fp_0))) {
    let smoothstep01_0 = law_smooth(2.5, 5.0, (L_0 / fp_0));
    law_jointed_32(x_0, y_0, z_0, L_0, 1.6, 0.5, (s_0 + 40.0));
    let id_0 = sample_6_id;
    let e_0 = sample_6_e;
    let noise3D_0 = rock_noise3((x_0 / (0.35 * L_0)),(y_0 / (0.35 * L_0)),(z_0 / (0.35 * L_0)), u32(i32((s_0 + 43.0))));
    let wob_0 = (1.0 + (0.5 * noise3D_0));
    let got_0 = law_bit_7(id_0, 16.0);
    let wide_0 = ((0.02 * wob_0) * select(1.0, 0.15, (got_0 < 0.35)));
    edge_0 = e_0;
    let smoothstep01_1 = law_smooth((0.3 * wide_0), (wide_0 + fp_0), e_0);
    gap_0 = (1.0 - ((smoothstep01_0 * (1.0 - smoothstep01_1)) * min(1.0, (wide_0 / ((0.7 * fp_0) + 0.000001)))));
    let worn_0 = ((0.035 * big_0) + 0.02);
    var one_0: f32;
    if ((e_0 < worn_0)) {
      let square_0 = (1.0 - (e_0 / worn_0));
      one_0 = (worn_0 * (1.0 - sqrt(max((1.0 - (square_0 * square_0)), 0.0))));
    } else {
      one_0 = 0.0;
    }
    let got_1 = law_bit_7(id_0, 0.0);
    let was_0 = sample_6_a;
    let got_2 = law_bit_7(id_0, 10.0);
    let was_1 = sample_6_b;
    let got_3 = law_bit_7(id_0, 20.0);
    let was_2 = sample_6_c;
    let got_4 = law_bit_7(id_0, 4.0);
    let smoothstep01_2 = law_smooth(0.0, ((2.0 * fp_0) + (0.4 * worn_0)), e_0);
    h_0 = (h_0 + (smoothstep01_0 * (((((0.1 * big_0) * (((got_1 - 0.5) * 1.3) + (0.8 * (((was_0 * (got_2 - 0.5)) + (was_1 * (got_3 - 0.5))) + (was_2 * (got_4 - 0.5)))))) * smoothstep01_2) - (0.7 * one_0)) - ((1.0 - gap_0) * min((0.05 * big_0), 0.05)))));
    let got_5 = law_bit_7(id_0, 5.0);
    tone_0 = (tone_0 + (0.1 * (got_5 - 0.5)));
    let got_6 = law_bit_7(id_0, 8.0);
    age_0 = got_6;
    let l2_0 = (0.33 * L_0);
    if ((l2_0 > (3.0 * fp_0))) {
      law_cell3D_37((x_0 / l2_0), (y_0 / l2_0), (z_0 / l2_0), (s_0 + 44.0));
      let was_3 = sample_1_id;
      let got_7 = law_bit_7(was_3, 0.0);
      if ((got_7 < 0.4)) {
        let was_4 = sample_1_id;
        let got_8 = law_bit_7(was_4, 0.0);
        let was_5 = sample_1_e;
        let smoothstep01_3 = law_smooth(0.0, 0.12, was_5);
        h_0 = (h_0 - (((((0.1 * big_0) * 0.3) * (0.4 - got_8)) * 2.5) * smoothstep01_3));
      }
    }
  } else {
    gap_0 = (1.0 - (0.003 / L_0));
    lost_0 = (lost_0 + 0.00692041522);
  }
  var one_1: f32;
  if (wall_0) {
    let fractalNoise3D_0 = law_fractalNoise3D_38(x_0, y_0, z_0, min(big_0, 9.0), 0.8, fp_0, (s_0 + 1.0), 8.0);
    one_1 = fractalNoise3D_0;
  } else {
    let fractalNoise2D_0 = law_fractalNoise2D_2(x_0, y_0, big_0, 0.8, fp_0, (s_0 + 1.0), 8.0);
    one_1 = fractalNoise2D_0;
  }
  h_0 = (h_0 + (((0.012 * pow(max(big_0, 0.0), 0.8)) * 0.55) * one_1));
  let smoothstep01_4 = law_smooth(0.0004, 0.02, fp_0);
  lost_0 = (lost_0 + ((0.6 * smoothstep01_4) * 0.1));
  let noise3D_1 = rock_noise3((x_0 / (0.9 * big_0)),(y_0 / (0.9 * big_0)),(zc_0 / (0.9 * big_0)), u32(i32((s_0 + 5.0))));
  let fractalNoise3D_1 = law_fractalNoise3D_38(x_0, y_0, zc_0, (0.22 * big_0), 0.25, fp_0, (s_0 + 15.0), 4.0);
  law_tint_39(vec3f(0.255870759, 0.23491138, 0.205169889), max(0.3, ((1.0 + tone_0) + (0.1 * ((0.9 * noise3D_1) + (0.6 * fractalNoise3D_1))))));
  if ((0.0055 > (0.8 * fp_0))) {
    let smoothstep01_5 = law_smooth(0.8, 2.2, (0.0055 / fp_0));
    let noise3D_2 = rock_noise3(((x_0 / 0.0055) * 0.8),((y_0 / 0.0055) * 0.8),((zc_0 / 0.0055) * 0.8), u32(i32((s_0 + 12.0))));
    let wx_0 = (0.35 * noise3D_2);
    law_cell3D_37(((x_0 / 0.0055) + wx_0), ((y_0 / 0.0055) - wx_0), ((zc_0 / 0.0055) + wx_0), (s_0 + 10.0));
    let was_6 = sample_1_id;
    let got_9 = law_bit_7(was_6, 0.0);
    var c_0: vec3f = vec3f(0.201804966, 0.192550312, 0.179172725);
    loop {
      {
        if ((got_9 <= 0.3)) {
          c_0 = vec3f(0.201804966, 0.192550312, 0.179172725);
          break;
        }
      }
      {
        if ((got_9 <= 0.66)) {
          c_0 = vec3f(0.267279466, 0.227559459, 0.179172725);
          break;
        }
      }
      {
        if ((got_9 <= 1.0)) {
          c_0 = vec3f(0.291496062, 0.280073181, 0.255634971);
          break;
        }
      }
      break;
    }
    let was_7 = sample_1_id;
    let got_10 = law_bit_7(was_7, 10.0);
    let v_0 = (1.0 + (0.24 * (got_10 - 0.5)));
    let was_8 = kept_9_r;
    let got_11 = law_mix_14(was_8, (((kept_9_r / 0.255870759) * c_0.x) * v_0), smoothstep01_5);
    kept_9_r = got_11;
    let was_9 = kept_9_g;
    let got_12 = law_mix_14(was_9, (((kept_9_g / 0.23491138) * c_0.y) * v_0), smoothstep01_5);
    kept_9_g = got_12;
    let was_10 = kept_9_b;
    let got_13 = law_mix_14(was_10, (((kept_9_b / 0.205169889) * c_0.z) * v_0), smoothstep01_5);
    kept_9_b = got_13;
    let was_11 = sample_1_id;
    let got_14 = law_bit_7(was_11, 20.0);
    h_0 = (h_0 + (((smoothstep01_5 * 0.0055) * 0.1) * (got_14 - 0.5)));
    let was_12 = sample_1_id;
    let got_15 = law_bit_7(was_12, 14.0);
    if ((got_15 > 0.88)) {
      let was_13 = glossy_0;
      let got_16 = law_mix_14(was_13, 0.32, smoothstep01_5);
      glossy_0 = got_16;
    }
    law_cell3D_37((x_0 / 0.00275), ((y_0 / 0.00275) + wx_0), (zc_0 / 0.00275), (s_0 + 13.0));
    let noise3D_3 = rock_noise3((x_0 / 0.0275),(y_0 / 0.0275),(zc_0 / 0.0275), u32(i32((s_0 + 14.0))));
    let n_0 = (0.1 * (1.0 + (0.7 * noise3D_3)));
    let was_14 = sample_1_id;
    let got_17 = law_bit_7(was_14, 0.0);
    if ((got_17 < n_0)) {
      law_over_40(vec3f(0.0496, 0.044, 0.0371333333), (0.92 * smoothstep01_5));
    } else {
      let q_0 = (1.0 + (smoothstep01_5 * 0.1));
      kept_9_r = (kept_9_r * q_0);
      kept_9_g = (kept_9_g * q_0);
      kept_9_b = (kept_9_b * q_0);
    }
  }
  let hollow_0 = lawHollow(max(0.5, (60.0 * fp_0)));
  let got_18 = law_sat_8((0.5 + (4.0 * hollow_0)));
  let got_19 = law_sat_8((0.45 + (0.7 * site_18_nz)));
  let fractalNoise3D_2 = law_fractalNoise3D_38(x_0, y_0, (0.75 * zc_0), (1.3 * big_0), 0.55, fp_0, (s_0 + 7.0), 5.0);
  let smoothstep01_6 = law_smooth(0.1, 1.7, ((fractalNoise3D_2 + (0.6 * age_0)) - 0.3));
  law_stain_41((0.35 * (((0.3 * exp(((-edge_0) / ((0.05 * big_0) + fp_0)))) * (0.5 + age_0)) + (0.28 * smoothstep01_6))));
  let smoothstep01_7 = law_smooth((-0.9), 1.3, ((0.8 * fractalNoise3D_2) + (0.8 * (age_0 - 0.5))));
  law_stain_42((((0.075 * smoothstep01_7) * (0.35 + (0.65 * got_19))) * (0.7 + (0.5 * got_18))));
  if ((edge_0 < (0.05 * big_0))) {
    let was_15 = edge_0;
    let smoothstep01_8 = law_smooth((0.2 * big_0), (0.02 * big_0), fp_0);
    let t_0 = (((1.0 - (was_15 / (0.05 * big_0))) * smoothstep01_8) * 0.04);
    kept_9_r = (kept_9_r * (1.0 + t_0));
    kept_9_g = (kept_9_g * (1.0 + t_0));
    kept_9_b = (kept_9_b * (1.0 + t_0));
  }
  if ((site_18_cut < 1.3)) {
    law_lichen_43((0.35 * (0.3 + (0.9 * age_0))), (s_0 + 70.0));
  }
  kept_9_open = (kept_9_open * (1.0 - (0.7 * (1.0 - gap_0))));
  kept_9_h = (kept_9_h + h_0);
  kept_9_a = glossy_0;
  kept_9_f0 = 0.04;
  let was_16 = kept_9_lost;
  let was_17 = lost_0;
  kept_9_lost = max(was_16, was_17);
}
fn law_jointed_32(x_0: f32, y_0: f32, z_0: f32, L_0: f32, long_0: f32, way_0: f32, s_0: f32) {
  let ca_0 = cos(way_0);
  let sa_0 = sin(way_0);
  let w_0 = (0.09 * L_0);
  let q_0 = (0.5 / L_0);
  let noise3D_0 = rock_noise3((x_0 * q_0),(y_0 * q_0),(z_0 * q_0), u32(i32((s_0 + 1.0))));
  let X_0 = (x_0 + (w_0 * noise3D_0));
  let noise3D_1 = rock_noise3((x_0 * q_0),(y_0 * q_0),(z_0 * q_0), u32(i32((s_0 + 2.0))));
  let Y_0 = (y_0 + (w_0 * noise3D_1));
  let noise3D_2 = rock_noise3((x_0 * q_0),(y_0 * q_0),(z_0 * q_0), u32(i32((s_0 + 3.0))));
  let c_0 = ((z_0 / L_0) + (0.09 * noise3D_2));
  let a_0 = (((X_0 * ca_0) + (Y_0 * sa_0)) / L_0);
  let b_0 = (((Y_0 * (ca_0 + (0.14 * sa_0))) - (X_0 * (sa_0 - (0.14 * ca_0)))) / (L_0 * long_0));
  let got_0 = law_stretch_33(c_0, s_0, 0.7);
  let got_1 = law_line_34(got_0, s_0, 0.7);
  let got_2 = law_line_34((got_0 + 1.0), s_0, 0.7);
  let hash_0 = law_hash((i32(got_0) >> u32(1)), 5, 0, i32(s_0));
  let got_3 = law_bit_7(hash_0, 0.0);
  let hash_1 = law_hash((i32(got_0) >> u32(select(0, 1, (got_3 < 0.6)))), 1, 0, i32(s_0));
  let got_4 = law_bit_7(hash_1, 0.0);
  let A_0 = (a_0 + got_4);
  let got_5 = law_stretch_35(A_0, hash_1, 0.7);
  let got_6 = law_line_36(got_5, hash_1, 0.7);
  let got_7 = law_line_36((got_5 + 1.0), hash_1, 0.7);
  let hash_2 = law_hash(i32(got_5), i32(got_0), 0, i32(s_0));
  let got_8 = law_bit_7(hash_2, 0.0);
  let hash_3 = law_hash(hash_1, i32(select(0.0, got_5, (got_8 < 0.5))), 0, 5);
  let got_9 = law_bit_7(hash_3, 0.0);
  let B_0 = (b_0 + got_9);
  let got_10 = law_stretch_35(B_0, hash_3, 0.7);
  let got_11 = law_line_36(got_10, hash_3, 0.7);
  let got_12 = law_line_36((got_10 + 1.0), hash_3, 0.7);
  let ea_0 = min((A_0 - got_6), (got_7 - A_0));
  let eb_0 = (min((B_0 - got_11), (got_12 - B_0)) * long_0);
  let ec_0 = min((c_0 - got_1), (got_2 - c_0));
  let hash3_0 = law_hash(i32(got_5),i32(got_10),i32(got_0),i32((s_0 + 9.0)));
  sample_6_id = hash3_0;
  sample_6_e = (min(min(ea_0, eb_0), ec_0) * L_0);
  sample_6_a = (((A_0 - got_6) / (got_7 - got_6)) - 0.5);
  sample_6_b = (((B_0 - got_11) / (got_12 - got_11)) - 0.5);
  sample_6_c = (((c_0 - got_1) / (got_2 - got_1)) - 0.5);
}
fn law_stretch_33(u_0: f32, s_0: f32, j_0: f32) -> f32 {
  let i_0 = floor(u_0);
  let got_0 = law_line_34(i_0, s_0, j_0);
  var one_0: f32;
  if ((u_0 < got_0)) {
    one_0 = (i_0 - 1.0);
  } else {
    let got_1 = law_line_34((i_0 + 1.0), s_0, j_0);
    one_0 = select(i_0, (i_0 + 1.0), (u_0 >= got_1));
  }
  return one_0;
}
fn law_line_34(i_0: f32, s_0: f32, j_0: f32) -> f32 {
  let hash_0 = law_hash(i32(i_0), 3, 0, i32(s_0));
  let got_0 = law_bit_7(hash_0, 0.0);
  return (i_0 + (j_0 * (got_0 - 0.5)));
}
fn law_stretch_35(u_0: f32, s_0: i32, j_0: f32) -> f32 {
  let i_0 = floor(u_0);
  let got_0 = law_line_36(i_0, s_0, j_0);
  var one_0: f32;
  if ((u_0 < got_0)) {
    one_0 = (i_0 - 1.0);
  } else {
    let got_1 = law_line_36((i_0 + 1.0), s_0, j_0);
    one_0 = select(i_0, (i_0 + 1.0), (u_0 >= got_1));
  }
  return one_0;
}
fn law_line_36(i_0: f32, s_0: i32, j_0: f32) -> f32 {
  let hash_0 = law_hash(i32(i_0), 3, 0, s_0);
  let got_0 = law_bit_7(hash_0, 0.0);
  return (i_0 + (j_0 * (got_0 - 0.5)));
}
fn law_cell3D_37(x_0: f32, y_0: f32, z_0: f32, s_0: f32) {
  let i0_0 = floor((x_0 - 0.5));
  let j0_0 = floor((y_0 - 0.5));
  let k0_0 = floor((z_0 - 0.5));
  var a_0: f32 = 1000000000.0;
  var b_0: f32 = 1000000000.0;
  var ia_0: i32 = 0;
  var r_0: f32 = 0.0;
  loop {
    if (!((r_0 < 2.0))) { break; }
    var q_0: f32 = 0.0;
    loop {
      if (!((q_0 < 2.0))) { break; }
      var p_0: f32 = 0.0;
      loop {
        if (!((p_0 < 2.0))) { break; }
        let hash3_0 = law_hash(i32((i0_0 + p_0)),i32((j0_0 + q_0)),i32((k0_0 + r_0)),i32(s_0));
        let got_0 = law_bit_7(hash3_0, 0.0);
        let X_0 = ((((i0_0 + p_0) + 0.5) + (0.62 * (got_0 - 0.5))) - x_0);
        let got_1 = law_bit_7(hash3_0, 10.0);
        let Y_0 = ((((j0_0 + q_0) + 0.5) + (0.62 * (got_1 - 0.5))) - y_0);
        let got_2 = law_bit_7(hash3_0, 20.0);
        let Z_0 = ((((k0_0 + r_0) + 0.5) + (0.62 * (got_2 - 0.5))) - z_0);
        let d_0 = (((X_0 * X_0) + (Y_0 * Y_0)) + (Z_0 * Z_0));
        if ((d_0 < a_0)) {
          b_0 = a_0;
          a_0 = d_0;
          ia_0 = hash3_0;
        } else {
          if ((d_0 < b_0)) {
            b_0 = d_0;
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
    continuing {
      r_0 = r_0 + 1.0;
    }
  }
  let was_0 = a_0;
  sample_1_d1 = sqrt(max(was_0, 0.0));
  let was_1 = b_0;
  sample_1_d2 = sqrt(max(was_1, 0.0));
  sample_1_e = ((sample_1_d2 - sample_1_d1) * 0.5);
  let was_2 = ia_0;
  let hash_0 = law_hash(was_2, 1, 0, 7);
  sample_1_id = hash_0;
}
fn law_fractalNoise3D_38(x_0: f32, y_0: f32, z_0: f32, L_0: f32, H_0: f32, fp_0: f32, s_0: f32, n_0: f32) -> f32 {
  var x_1: f32 = x_0;
  var z_1: f32 = z_0;
  var L_1: f32 = L_0;
  var o_0: f32 = 0.0;
  var a_0: f32 = 1.0;
  let g_0 = pow(max(0.4796, 0.0), H_0);
  var k_0: f32 = 0.0;
  loop {
    if (!(((k_0 < n_0) && (L_1 > (2.0 * fp_0))))) { break; }
    let was_0 = a_0;
    let smoothstep01_0 = law_smooth(2.0, 3.4, (L_1 / fp_0));
    let noise3D_0 = rock_noise3(((x_1 / L_1) + (k_0 * 17.3)),((y_0 / L_1) - (k_0 * 9.1)),((z_1 / L_1) + (k_0 * 5.7)), u32(i32((s_0 + k_0))));
    o_0 = (o_0 + ((was_0 * smoothstep01_0) * noise3D_0));
    let t_0 = x_1;
    x_1 = ((0.8 * x_1) - (0.6 * z_1));
    z_1 = ((0.6 * t_0) + (0.8 * z_1));
    L_1 = (L_1 * 0.4796);
    a_0 = (a_0 * g_0);
    continuing {
      k_0 = k_0 + 1.0;
    }
  }
  return o_0;
}
fn law_tint_39(c_0: vec3f, m_0: f32) {
  kept_9_r = (c_0.x * m_0);
  kept_9_g = (c_0.y * m_0);
  kept_9_b = (c_0.z * m_0);
}
fn law_over_40(c_0: vec3f, t_0: f32) {
  let was_0 = kept_9_r;
  let got_0 = law_mix_14(was_0, c_0.x, t_0);
  kept_9_r = got_0;
  let was_1 = kept_9_g;
  let got_1 = law_mix_14(was_1, c_0.y, t_0);
  kept_9_g = got_1;
  let was_2 = kept_9_b;
  let got_2 = law_mix_14(was_2, c_0.z, t_0);
  kept_9_b = got_2;
}
fn law_stain_41(t_0: f32) {
  if ((t_0 <= 0.0)) {
    return;
  }
  kept_9_r = (kept_9_r * exp(((-t_0) * 1.12701176)));
  kept_9_g = (kept_9_g * exp(((-t_0) * 1.60943791)));
  kept_9_b = (kept_9_b * exp(((-t_0) * 2.83021784)));
}
fn law_stain_42(t_0: f32) {
  if ((t_0 <= 0.0)) {
    return;
  }
  kept_9_r = (kept_9_r * exp(((-t_0) * 3.23398946)));
  kept_9_g = (kept_9_g * exp(((-t_0) * 3.38139475)));
  kept_9_b = (kept_9_b * exp(((-t_0) * 3.47376807)));
}
fn law_lichen_43(share_0: f32, s_0: f32) {
  var share_1: f32 = share_0;
  let x_0 = site_18_x;
  let y_0 = site_18_y;
  let fp_0 = site_18_fp;
  let z_0 = site_18_at;
  let wall_0 = (site_18_slope > 0.8);
  let got_0 = law_sat_8((0.35 + (0.75 * site_18_nz)));
  let noise3D_0 = rock_noise3((x_0 / 0.9),(y_0 / 0.9),(z_0 / 0.7), u32(i32((s_0 + 20.0))));
  let got_1 = law_sat_8((0.45 + (0.8 * noise3D_0)));
  let like_0 = (got_0 * got_1);
  share_1 = (share_1 * like_0);
  if ((share_1 < 0.01)) {
    return;
  }
  var q_0: f32 = 0.0;
  loop {
    if (!((q_0 < 3.0))) { break; }
    let L_0 = select(select(0.026, 0.07, (q_0 == 1.0)), 0.17, (q_0 == 0.0));
    if ((L_0 < (2.0 * fp_0))) {
      law_over_40(vec3f(0.312, 0.31, 0.211333333), (share_1 * 0.16));
      break;
    }
    let noise3D_1 = rock_noise3(((x_0 / L_0) * 3.0),((y_0 / L_0) * 3.0),((z_0 / L_0) * 3.0), u32(i32((s_0 + q_0))));
    let noise3D_2 = rock_noise3(((x_0 / L_0) * 8.0),((y_0 / L_0) * 8.0),((z_0 / L_0) * 8.0), u32(i32(((s_0 + 5.0) + q_0))));
    let wob_0 = ((0.1 * noise3D_1) + (0.06 * noise3D_2));
    law_cells_44(wall_0, (x_0 / L_0), (y_0 / L_0), (z_0 / L_0), ((s_0 + 10.0) + q_0), 1.0);
    let id_0 = sample_1_id;
    let got_2 = law_bit_7(id_0, 0.0);
    let was_0 = share_1;
    if ((got_2 > (was_0 * select(0.8, 1.2, (q_0 != 0.0))))) {
      continue;
    }
    let got_3 = law_bit_7(id_0, 10.0);
    let R_0 = (0.1 + (0.34 * pow(max(got_3, 0.0), 1.6)));
    let d_0 = (sample_1_d1 + wob_0);
    if ((d_0 > R_0)) {
      continue;
    }
    let got_4 = law_bit_7(id_0, 20.0);
    let c_0 = select(select(select(3, 1, (got_4 < 0.86)), 0, (got_4 < 0.62)), 2, (got_4 < 0.03));
    let smoothstep01_0 = law_smooth(R_0, (R_0 - 0.07), d_0);
    let noise3D_3 = rock_noise3(((x_0 / L_0) * 13.0),((y_0 / L_0) * 13.0),((z_0 / L_0) * 13.0), u32(i32((s_0 + 30.0))));
    let got_5 = law_sat_8((0.7 + (0.8 * noise3D_3)));
    let crumb_0 = (0.45 + (0.55 * got_5));
    let smoothstep01_1 = law_smooth((0.6 * R_0), 0.0, d_0);
    let old_0 = (1.0 - (0.35 * smoothstep01_1));
    let by_0 = clamp(c_0, 0, 3);
    let picked_0 = LAW_TABLE_0[by_0];
    let smoothstep01_2 = law_smooth(2.0, 4.0, (L_0 / fp_0));
    let smoothstep01_3 = law_smooth((0.6 * R_0), R_0, d_0);
    law_over_45(picked_0, ((((0.62 * smoothstep01_0) * crumb_0) * old_0) * smoothstep01_2), (0.8 + (0.25 * smoothstep01_3)));
    kept_9_h = (kept_9_h + ((0.0006 * smoothstep01_0) * crumb_0));
    let was_1 = kept_9_a;
    let got_6 = law_mix_14(was_1, 1.0, smoothstep01_0);
    kept_9_a = got_6;
    continuing {
      q_0 = q_0 + 1.0;
    }
  }
}
fn law_cells_44(wall_0: bool, x_0: f32, y_0: f32, z_0: f32, s_0: f32, j_0: f32) {
  if (wall_0) {
    law_cell3D_37(x_0, y_0, z_0, s_0);
  } else {
    law_cell2D_6(x_0, y_0, s_0, j_0);
  }
}
fn law_over_45(c_0: vec3f, t_0: f32, m_0: f32) {
  let was_0 = kept_9_r;
  let got_0 = law_mix_14(was_0, (c_0.x * m_0), t_0);
  kept_9_r = got_0;
  let was_1 = kept_9_g;
  let got_1 = law_mix_14(was_1, (c_0.y * m_0), t_0);
  kept_9_g = got_1;
  let was_2 = kept_9_b;
  let got_2 = law_mix_14(was_2, (c_0.z * m_0), t_0);
  kept_9_b = got_2;
}
fn law_lay_46(t_0: f32) {
  if ((t_0 <= 0.0)) {
    return;
  }
  loop {
    break;
  }
  let was_0 = made_19_r;
  let was_1 = kept_9_r;
  let got_0 = law_mix_14(was_0, was_1, t_0);
  made_19_r = got_0;
  let was_2 = made_19_g;
  let was_3 = kept_9_g;
  let got_1 = law_mix_14(was_2, was_3, t_0);
  made_19_g = got_1;
  let was_4 = made_19_b;
  let was_5 = kept_9_b;
  let got_2 = law_mix_14(was_4, was_5, t_0);
  made_19_b = got_2;
  let was_6 = made_19_a;
  let was_7 = kept_9_a;
  let got_3 = law_mix_14(was_6, was_7, t_0);
  made_19_a = got_3;
  let was_8 = made_19_f0;
  let was_9 = kept_9_f0;
  let got_4 = law_mix_14(was_8, was_9, t_0);
  made_19_f0 = got_4;
  let was_10 = made_19_wet;
  let was_11 = kept_9_wet;
  let got_5 = law_mix_15(was_10, was_11, t_0);
  made_19_wet = got_5;
  let was_12 = made_19_soft;
  let was_13 = kept_9_soft;
  let got_6 = law_mix_15(was_12, was_13, t_0);
  made_19_soft = got_6;
  let was_14 = made_19_open;
  let was_15 = kept_9_open;
  let got_7 = law_mix_14(was_14, was_15, t_0);
  made_19_open = got_7;
  let was_16 = made_19_lost;
  let was_17 = kept_9_lost;
  let got_8 = law_mix_14(was_16, was_17, t_0);
  made_19_lost = got_8;
  let was_18 = made_19_metal;
  let was_19 = kept_9_metal;
  let got_9 = law_mix_15(was_18, was_19, t_0);
  made_19_metal = got_9;
  var one_0: i32;
  if ((t_0 > 0.5)) {
    let was_20 = kept_9_day;
    one_0 = was_20;
  } else {
    let was_21 = made_19_day;
    one_0 = was_21;
  }
  made_19_day = one_0;
  let was_22 = made_19_h;
  let was_23 = kept_9_h;
  let got_10 = law_mix_14(was_22, was_23, t_0);
  made_19_h = got_10;
}
fn law_over_47(c_0: vec3f, t_0: f32) {
  let was_0 = made_19_r;
  let got_0 = law_mix_14(was_0, c_0.x, t_0);
  made_19_r = got_0;
  let was_1 = made_19_g;
  let got_1 = law_mix_14(was_1, c_0.y, t_0);
  made_19_g = got_1;
  let was_2 = made_19_b;
  let got_2 = law_mix_14(was_2, c_0.z, t_0);
  made_19_b = got_2;
}
fn law_bushes_48(D_0: f32, cover_0: f32, c_0: vec3f, s_0: f32, tall_0: f32) {
  let x_0 = site_18_x;
  let y_0 = site_18_y;
  let fp_0 = site_18_fp;
  let noise2D_0 = rock_noise2((x_0 / (14.0 * D_0)),(y_0 / (14.0 * D_0)), u32(i32((s_0 + 1.0))));
  let got_0 = law_sat_8((0.6 + (0.55 * noise2D_0)));
  let p_0 = (cover_0 * got_0);
  if ((fp_0 > (0.55 * D_0))) {
    let noise2D_1 = rock_noise2((x_0 / (3.0 * fp_0)),(y_0 / (3.0 * fp_0)), u32(i32((s_0 + 2.0))));
    law_over_49(c_0, (0.5 * p_0), (0.8 + (0.1 * noise2D_1)));
    return;
  }
  let noise2D_2 = rock_noise2((x_0 / (0.45 * D_0)),(y_0 / (0.35 * D_0)), u32(i32((s_0 + 3.0))));
  let noise2D_3 = rock_noise2(((x_0 / (0.45 * D_0)) + 5.0),(y_0 / (0.45 * D_0)), u32(i32((s_0 + 4.0))));
  _ = law_stone_21((x_0 + ((0.13 * D_0) * noise2D_2)), (y_0 + ((0.13 * D_0) * noise2D_3)), D_0, p_0, 1.0, tall_0, s_0);
  if ((sample_3_h <= 0.0)) {
    return;
  }
  let fractalNoise2D_0 = law_fractalNoise2D_2(x_0, y_0, (0.3 * D_0), 0.5, fp_0, (s_0 + 5.0), 6.0);
  let id_0 = sample_3_id;
  let got_1 = law_bit_7(id_0, 0.0);
  law_tint_5(c_0, ((0.75 + (0.5 * got_1)) * ((0.55 + ((0.6 * sample_3_h) / (D_0 * tall_0))) + (0.2 * fractalNoise2D_0))));
  let was_0 = sample_3_h;
  made_19_h = (made_19_h + (was_0 * (1.0 + (0.1 * fractalNoise2D_0))));
  made_19_a = 1.0;
  made_19_wet = 0.0;
}
fn law_over_49(c_0: vec3f, t_0: f32, m_0: f32) {
  let was_0 = made_19_r;
  let got_0 = law_mix_14(was_0, (c_0.x * m_0), t_0);
  made_19_r = got_0;
  let was_1 = made_19_g;
  let got_1 = law_mix_14(was_1, (c_0.y * m_0), t_0);
  made_19_g = got_1;
  let was_2 = made_19_b;
  let got_2 = law_mix_14(was_2, (c_0.z * m_0), t_0);
  made_19_b = got_2;
}
fn law_rubble_50(D_0: f32, cover_0: f32, round_0: f32, flat_0: f32, s_0: f32, bedC_0: vec3f) {
  let small_0 = min(D_0, 0.004);
  let fp_0 = site_18_fp;
  law_tint_51(bedC_0);
  let was_0 = site_18_x;
  let was_1 = site_18_y;
  let fractalNoise2D_0 = law_fractalNoise2D_2(was_0, was_1, (4.0 * D_0), 0.7, fp_0, (s_0 + 3.0), 3.0);
  kept_14_h = (kept_14_h + (((0.1 * D_0) * fractalNoise2D_0) * 0.3));
  let was_2 = site_18_x;
  let was_3 = site_18_y;
  law_pack_20(was_2, was_3, D_0, max(small_0, (D_0 / pow(max(2.0, 0.0), max(0.0, floor(log2((D_0 / (1.3 * fp_0)))))))), cover_0, round_0, flat_0, fp_0, s_0, 1.08);
  let far_0 = max(0.0, (1.0 - (D_0 / (1.6 * fp_0))));
  kept_14_a = 1.0;
  let smoothstep01_0 = law_smooth(0.3, 2.0, (fp_0 / small_0));
  let lost_0 = ((cover_0 * (0.5 + (0.5 * far_0))) * smoothstep01_0);
  let got_0 = law_sat_8(lost_0);
  law_over_52(vec3f(0.255870759, 0.23491138, 0.205169889), got_0, 0.92);
  if ((sample_4_h > 0.0)) {
    kept_14_h = (kept_14_h + sample_4_h);
    let id_0 = sample_4_id;
    let by_0 = clamp((i32(bitcast<u32>(id_0) >> u32(7)) % 3), 0, 2);
    let got_1 = law_bit_7(id_0, 0.0);
    var one_0: f32;
    if ((LAW_TABLE_1[by_0] > 0.5)) {
      let was_4 = site_18_x;
      let was_5 = site_18_y;
      let noise2D_0 = rock_noise2((was_4 / (0.2 * sample_4_D)),(was_5 / (0.6 * sample_4_D)), u32((id_0 & 1023)));
      one_0 = (0.1 * noise2D_0);
    } else {
      one_0 = 0.0;
    }
    let t_0 = ((1.0 + (0.34 * (got_1 - 0.5))) + one_0);
    let picked_0 = LAW_TABLE_2[by_0];
    let was_6 = sample_4_r;
    let smoothstep01_1 = law_smooth(1.0, 0.5, was_6);
    law_tint_12(picked_0, (t_0 * (0.8 + (0.2 * smoothstep01_1))));
    let picked_1 = LAW_TABLE_3[by_0];
    if ((picked_1 != 0.0)) {
      let picked_2 = LAW_TABLE_3[by_0];
      let got_2 = law_bit_7(id_0, 10.0);
      let square_0 = got_2;
      law_stain_53(((picked_2 * 0.6) * (square_0 * square_0)));
    }
    let picked_3 = LAW_TABLE_4[by_0];
    if ((picked_3 != 0.0)) {
      let picked_4 = LAW_TABLE_4[by_0];
      let got_3 = law_bit_7(id_0, 20.0);
      law_stain_54(((0.35 * picked_4) * got_3));
    }
    let picked_5 = LAW_TABLE_5[by_0];
    var both_0 = (picked_5 != 0.0);
    if (both_0) {
      let picked_6 = LAW_TABLE_6[by_0];
      both_0 = (picked_6 != 0.0);
    }
    var both_1 = both_0;
    if (both_1) {
      let picked_7 = LAW_TABLE_5[by_0];
      both_1 = (picked_7 > fp_0);
    }
    if (both_1) {
      let picked_8 = LAW_TABLE_5[by_0];
      let picked_9 = LAW_TABLE_5[by_0];
      law_cell3D_26((site_18_x / picked_8), (site_18_y / picked_9), 0.3, (id_0 & 1023));
      let was_7 = sample_1_id;
      let got_4 = law_bit_7(was_7, 0.0);
      loop {
        if (LAW_TABLE_6[by_0] < 0.5) { break; }
        {
          let picked_10 = LAW_TABLE_7[by_0];
          if ((got_4 <= picked_10)) {
            let picked_11 = LAW_TABLE_8[by_0];
            let picked_12 = LAW_TABLE_5[by_0];
            let smoothstep01_2 = law_smooth(1.0, 2.2, (picked_12 / fp_0));
            law_over_55(picked_11, (0.8 * smoothstep01_2));
            break;
          }
        }
        if (LAW_TABLE_6[by_0] < 1.5) { break; }
        {
          let picked_13 = LAW_TABLE_9[by_0];
          if ((got_4 <= picked_13)) {
            let picked_14 = LAW_TABLE_10[by_0];
            let picked_15 = LAW_TABLE_5[by_0];
            let smoothstep01_3 = law_smooth(1.0, 2.2, (picked_15 / fp_0));
            law_over_55(picked_14, (0.8 * smoothstep01_3));
            break;
          }
        }
        if (LAW_TABLE_6[by_0] < 2.5) { break; }
        {
          let picked_16 = LAW_TABLE_11[by_0];
          if ((got_4 <= picked_16)) {
            let picked_17 = LAW_TABLE_12[by_0];
            let picked_18 = LAW_TABLE_5[by_0];
            let smoothstep01_4 = law_smooth(1.0, 2.2, (picked_18 / fp_0));
            law_over_55(picked_17, (0.8 * smoothstep01_4));
            break;
          }
        }
        break;
      }
    }
    let was_8 = site_18_x;
    let was_9 = site_18_y;
    let fractalNoise2D_1 = law_fractalNoise2D_2(was_8, was_9, (0.5 * sample_4_D), 0.8, fp_0, (s_0 + 9.0), 5.0);
    let was_10 = sample_4_r;
    let smoothstep01_5 = law_smooth(1.0, 0.6, was_10);
    kept_14_h = (kept_14_h + (((0.03 * sample_4_D) * fractalNoise2D_1) * smoothstep01_5));
    let picked_19 = LAW_TABLE_13[by_0];
    kept_14_a = min(1.0, (picked_19 + 0.15));
  }
}
fn law_tint_51(c_0: vec3f) {
  kept_14_r = c_0.x;
  kept_14_g = c_0.y;
  kept_14_b = c_0.z;
}
fn law_over_52(c_0: vec3f, t_0: f32, m_0: f32) {
  let was_0 = kept_14_r;
  let got_0 = law_mix_14(was_0, (c_0.x * m_0), t_0);
  kept_14_r = got_0;
  let was_1 = kept_14_g;
  let got_1 = law_mix_14(was_1, (c_0.y * m_0), t_0);
  kept_14_g = got_1;
  let was_2 = kept_14_b;
  let got_2 = law_mix_14(was_2, (c_0.z * m_0), t_0);
  kept_14_b = got_2;
}
fn law_stain_53(t_0: f32) {
  if ((t_0 <= 0.0)) {
    return;
  }
  kept_14_r = (kept_14_r * exp(((-t_0) * 1.12701176)));
  kept_14_g = (kept_14_g * exp(((-t_0) * 1.60943791)));
  kept_14_b = (kept_14_b * exp(((-t_0) * 2.83021784)));
}
fn law_stain_54(t_0: f32) {
  if ((t_0 <= 0.0)) {
    return;
  }
  kept_14_r = (kept_14_r * exp(((-t_0) * 3.23398946)));
  kept_14_g = (kept_14_g * exp(((-t_0) * 3.38139475)));
  kept_14_b = (kept_14_b * exp(((-t_0) * 3.47376807)));
}
fn law_over_55(c_0: vec3f, t_0: f32) {
  let was_0 = kept_14_r;
  let got_0 = law_mix_14(was_0, c_0.x, t_0);
  kept_14_r = got_0;
  let was_1 = kept_14_g;
  let got_1 = law_mix_14(was_1, c_0.y, t_0);
  kept_14_g = got_1;
  let was_2 = kept_14_b;
  let got_2 = law_mix_14(was_2, c_0.z, t_0);
  kept_14_b = got_2;
}
fn law_rock_56(s_0: f32) {
  let fp_0 = site_18_fp;
  let x_0 = site_18_x;
  let y_0 = site_18_y;
  let z_0 = site_18_z;
  let zc_0 = site_18_at;
  var h_0: f32 = 0.0;
  var tone_0: f32 = 0.0;
  var gap_0: f32 = 1.0;
  var age_0: f32 = 1.0;
  var glossy_0: f32 = 0.7;
  var edge_0: f32 = 9.0;
  var lost_0: f32 = 0.012;
  let wall_0 = (site_18_slope > 0.8);
  if ((1.7 > (2.5 * fp_0))) {
    let smoothstep01_0 = law_smooth(2.5, 5.0, (1.7 / fp_0));
    law_jointed_32(x_0, y_0, z_0, 1.7, 1.6, 0.5, (s_0 + 40.0));
    let id_0 = sample_6_id;
    let e_0 = sample_6_e;
    let noise3D_0 = rock_noise3((x_0 / 0.595),(y_0 / 0.595),(z_0 / 0.595), u32(i32((s_0 + 43.0))));
    let wob_0 = (1.0 + (0.5 * noise3D_0));
    let got_0 = law_bit_7(id_0, 16.0);
    let wide_0 = ((0.02 * wob_0) * select(1.0, 0.15, (got_0 < 0.35)));
    edge_0 = e_0;
    let smoothstep01_1 = law_smooth((0.3 * wide_0), (wide_0 + fp_0), e_0);
    gap_0 = (1.0 - ((smoothstep01_0 * (1.0 - smoothstep01_1)) * min(1.0, (wide_0 / ((0.7 * fp_0) + 0.000001)))));
    var one_0: f32;
    if ((e_0 < 0.055)) {
      let square_0 = (1.0 - (e_0 / 0.055));
      one_0 = (0.055 * (1.0 - sqrt(max((1.0 - (square_0 * square_0)), 0.0))));
    } else {
      one_0 = 0.0;
    }
    let got_1 = law_bit_7(id_0, 0.0);
    let was_0 = sample_6_a;
    let got_2 = law_bit_7(id_0, 10.0);
    let was_1 = sample_6_b;
    let got_3 = law_bit_7(id_0, 20.0);
    let was_2 = sample_6_c;
    let got_4 = law_bit_7(id_0, 4.0);
    let smoothstep01_2 = law_smooth(0.0, ((2.0 * fp_0) + 0.022), e_0);
    h_0 = (h_0 + (smoothstep01_0 * ((((0.1 * (((got_1 - 0.5) * 1.3) + (0.8 * (((was_0 * (got_2 - 0.5)) + (was_1 * (got_3 - 0.5))) + (was_2 * (got_4 - 0.5)))))) * smoothstep01_2) - (0.7 * one_0)) - ((1.0 - gap_0) * 0.05))));
    let got_5 = law_bit_7(id_0, 5.0);
    tone_0 = (tone_0 + (0.1 * (got_5 - 0.5)));
    let got_6 = law_bit_7(id_0, 8.0);
    age_0 = got_6;
    if ((0.561 > (3.0 * fp_0))) {
      law_cell3D_37((x_0 / 0.561), (y_0 / 0.561), (z_0 / 0.561), (s_0 + 44.0));
      let was_3 = sample_1_id;
      let got_7 = law_bit_7(was_3, 0.0);
      if ((got_7 < 0.4)) {
        let was_4 = sample_1_id;
        let got_8 = law_bit_7(was_4, 0.0);
        let was_5 = sample_1_e;
        let smoothstep01_3 = law_smooth(0.0, 0.12, was_5);
        h_0 = (h_0 - (((0.03 * (0.4 - got_8)) * 2.5) * smoothstep01_3));
      }
    }
  } else {
    gap_0 = 0.998235294;
    lost_0 = (lost_0 + 0.00692041522);
  }
  var one_1: f32;
  if (wall_0) {
    let fractalNoise3D_0 = law_fractalNoise3D_38(x_0, y_0, z_0, 1.0, 0.8, fp_0, (s_0 + 1.0), 8.0);
    one_1 = fractalNoise3D_0;
  } else {
    let fractalNoise2D_0 = law_fractalNoise2D_2(x_0, y_0, 1.0, 0.8, fp_0, (s_0 + 1.0), 8.0);
    one_1 = fractalNoise2D_0;
  }
  h_0 = (h_0 + (0.0066 * one_1));
  let smoothstep01_4 = law_smooth(0.0004, 0.02, fp_0);
  lost_0 = (lost_0 + ((0.6 * smoothstep01_4) * 0.1));
  let noise3D_1 = rock_noise3((x_0 / 0.9),(y_0 / 0.9),(zc_0 / 0.9), u32(i32((s_0 + 5.0))));
  let fractalNoise3D_1 = law_fractalNoise3D_38(x_0, y_0, zc_0, 0.22, 0.25, fp_0, (s_0 + 15.0), 4.0);
  law_tint_12(vec3f(0.255870759, 0.23491138, 0.205169889), max(0.3, ((1.0 + tone_0) + (0.1 * ((0.9 * noise3D_1) + (0.6 * fractalNoise3D_1))))));
  if ((0.0055 > (0.8 * fp_0))) {
    let smoothstep01_5 = law_smooth(0.8, 2.2, (0.0055 / fp_0));
    let noise3D_2 = rock_noise3(((x_0 / 0.0055) * 0.8),((y_0 / 0.0055) * 0.8),((zc_0 / 0.0055) * 0.8), u32(i32((s_0 + 12.0))));
    let wx_0 = (0.35 * noise3D_2);
    law_cell3D_37(((x_0 / 0.0055) + wx_0), ((y_0 / 0.0055) - wx_0), ((zc_0 / 0.0055) + wx_0), (s_0 + 10.0));
    let was_6 = sample_1_id;
    let got_9 = law_bit_7(was_6, 0.0);
    var c_0: vec3f = vec3f(0.201804966, 0.192550312, 0.179172725);
    loop {
      {
        if ((got_9 <= 0.3)) {
          c_0 = vec3f(0.201804966, 0.192550312, 0.179172725);
          break;
        }
      }
      {
        if ((got_9 <= 0.66)) {
          c_0 = vec3f(0.267279466, 0.227559459, 0.179172725);
          break;
        }
      }
      {
        if ((got_9 <= 1.0)) {
          c_0 = vec3f(0.291496062, 0.280073181, 0.255634971);
          break;
        }
      }
      break;
    }
    let was_7 = sample_1_id;
    let got_10 = law_bit_7(was_7, 10.0);
    let v_0 = (1.0 + (0.24 * (got_10 - 0.5)));
    let was_8 = kept_14_r;
    let got_11 = law_mix_14(was_8, (((kept_14_r / 0.255870759) * c_0.x) * v_0), smoothstep01_5);
    kept_14_r = got_11;
    let was_9 = kept_14_g;
    let got_12 = law_mix_14(was_9, (((kept_14_g / 0.23491138) * c_0.y) * v_0), smoothstep01_5);
    kept_14_g = got_12;
    let was_10 = kept_14_b;
    let got_13 = law_mix_14(was_10, (((kept_14_b / 0.205169889) * c_0.z) * v_0), smoothstep01_5);
    kept_14_b = got_13;
    let was_11 = sample_1_id;
    let got_14 = law_bit_7(was_11, 20.0);
    h_0 = (h_0 + (((smoothstep01_5 * 0.0055) * 0.1) * (got_14 - 0.5)));
    let was_12 = sample_1_id;
    let got_15 = law_bit_7(was_12, 14.0);
    if ((got_15 > 0.88)) {
      let was_13 = glossy_0;
      let got_16 = law_mix_14(was_13, 0.32, smoothstep01_5);
      glossy_0 = got_16;
    }
    law_cell3D_37((x_0 / 0.00275), ((y_0 / 0.00275) + wx_0), (zc_0 / 0.00275), (s_0 + 13.0));
    let noise3D_3 = rock_noise3((x_0 / 0.0275),(y_0 / 0.0275),(zc_0 / 0.0275), u32(i32((s_0 + 14.0))));
    let n_0 = (0.1 * (1.0 + (0.7 * noise3D_3)));
    let was_14 = sample_1_id;
    let got_17 = law_bit_7(was_14, 0.0);
    if ((got_17 < n_0)) {
      law_over_55(vec3f(0.0496, 0.044, 0.0371333333), (0.92 * smoothstep01_5));
    } else {
      let q_0 = (1.0 + (smoothstep01_5 * 0.1));
      kept_14_r = (kept_14_r * q_0);
      kept_14_g = (kept_14_g * q_0);
      kept_14_b = (kept_14_b * q_0);
    }
  }
  let hollow_0 = lawHollow(max(0.5, (60.0 * fp_0)));
  let got_18 = law_sat_8((0.5 + (4.0 * hollow_0)));
  let got_19 = law_sat_8((0.45 + (0.7 * site_18_nz)));
  let fractalNoise3D_2 = law_fractalNoise3D_38(x_0, y_0, (0.75 * zc_0), 1.3, 0.55, fp_0, (s_0 + 7.0), 5.0);
  let smoothstep01_6 = law_smooth(0.1, 1.7, ((fractalNoise3D_2 + (0.6 * age_0)) - 0.3));
  law_stain_53((0.35 * (((0.3 * exp(((-edge_0) / (0.05 + fp_0)))) * (0.5 + age_0)) + (0.28 * smoothstep01_6))));
  let smoothstep01_7 = law_smooth((-0.9), 1.3, ((0.8 * fractalNoise3D_2) + (0.8 * (age_0 - 0.5))));
  law_stain_54((((0.075 * smoothstep01_7) * (0.35 + (0.65 * got_19))) * (0.7 + (0.5 * got_18))));
  if ((edge_0 < 0.05)) {
    let was_15 = edge_0;
    let smoothstep01_8 = law_smooth(0.2, 0.02, fp_0);
    let t_0 = (((1.0 - (was_15 / 0.05)) * smoothstep01_8) * 0.04);
    kept_14_r = (kept_14_r * (1.0 + t_0));
    kept_14_g = (kept_14_g * (1.0 + t_0));
    kept_14_b = (kept_14_b * (1.0 + t_0));
  }
  if ((site_18_cut < 1.3)) {
    law_lichen_57((0.35 * (0.3 + (0.9 * age_0))), (s_0 + 70.0));
  }
  kept_14_open = (kept_14_open * (1.0 - (0.7 * (1.0 - gap_0))));
  kept_14_h = (kept_14_h + h_0);
  kept_14_a = glossy_0;
  kept_14_f0 = 0.04;
  let was_16 = kept_14_lost;
  let was_17 = lost_0;
  kept_14_lost = max(was_16, was_17);
}
fn law_lichen_57(share_0: f32, s_0: f32) {
  var share_1: f32 = share_0;
  let x_0 = site_18_x;
  let y_0 = site_18_y;
  let fp_0 = site_18_fp;
  let z_0 = site_18_at;
  let wall_0 = (site_18_slope > 0.8);
  let got_0 = law_sat_8((0.35 + (0.75 * site_18_nz)));
  let noise3D_0 = rock_noise3((x_0 / 0.9),(y_0 / 0.9),(z_0 / 0.7), u32(i32((s_0 + 20.0))));
  let got_1 = law_sat_8((0.45 + (0.8 * noise3D_0)));
  let like_0 = (got_0 * got_1);
  share_1 = (share_1 * like_0);
  if ((share_1 < 0.01)) {
    return;
  }
  var q_0: f32 = 0.0;
  loop {
    if (!((q_0 < 3.0))) { break; }
    let L_0 = select(select(0.026, 0.07, (q_0 == 1.0)), 0.17, (q_0 == 0.0));
    if ((L_0 < (2.0 * fp_0))) {
      law_over_55(vec3f(0.312, 0.31, 0.211333333), (share_1 * 0.16));
      break;
    }
    let noise3D_1 = rock_noise3(((x_0 / L_0) * 3.0),((y_0 / L_0) * 3.0),((z_0 / L_0) * 3.0), u32(i32((s_0 + q_0))));
    let noise3D_2 = rock_noise3(((x_0 / L_0) * 8.0),((y_0 / L_0) * 8.0),((z_0 / L_0) * 8.0), u32(i32(((s_0 + 5.0) + q_0))));
    let wob_0 = ((0.1 * noise3D_1) + (0.06 * noise3D_2));
    law_cells_44(wall_0, (x_0 / L_0), (y_0 / L_0), (z_0 / L_0), ((s_0 + 10.0) + q_0), 1.0);
    let id_0 = sample_1_id;
    let got_2 = law_bit_7(id_0, 0.0);
    let was_0 = share_1;
    if ((got_2 > (was_0 * select(0.8, 1.2, (q_0 != 0.0))))) {
      continue;
    }
    let got_3 = law_bit_7(id_0, 10.0);
    let R_0 = (0.1 + (0.34 * pow(max(got_3, 0.0), 1.6)));
    let d_0 = (sample_1_d1 + wob_0);
    if ((d_0 > R_0)) {
      continue;
    }
    let got_4 = law_bit_7(id_0, 20.0);
    let c_0 = select(select(select(3, 1, (got_4 < 0.86)), 0, (got_4 < 0.62)), 2, (got_4 < 0.03));
    let smoothstep01_0 = law_smooth(R_0, (R_0 - 0.07), d_0);
    let noise3D_3 = rock_noise3(((x_0 / L_0) * 13.0),((y_0 / L_0) * 13.0),((z_0 / L_0) * 13.0), u32(i32((s_0 + 30.0))));
    let got_5 = law_sat_8((0.7 + (0.8 * noise3D_3)));
    let crumb_0 = (0.45 + (0.55 * got_5));
    let smoothstep01_1 = law_smooth((0.6 * R_0), 0.0, d_0);
    let old_0 = (1.0 - (0.35 * smoothstep01_1));
    let by_0 = clamp(c_0, 0, 3);
    let picked_0 = LAW_TABLE_0[by_0];
    let smoothstep01_2 = law_smooth(2.0, 4.0, (L_0 / fp_0));
    let smoothstep01_3 = law_smooth((0.6 * R_0), R_0, d_0);
    law_over_52(picked_0, ((((0.62 * smoothstep01_0) * crumb_0) * old_0) * smoothstep01_2), (0.8 + (0.25 * smoothstep01_3)));
    kept_14_h = (kept_14_h + ((0.0006 * smoothstep01_0) * crumb_0));
    let was_1 = kept_14_a;
    let got_6 = law_mix_14(was_1, 1.0, smoothstep01_0);
    kept_14_a = got_6;
    continuing {
      q_0 = q_0 + 1.0;
    }
  }
}
fn law_wetted_58(dry_0: f32, wet_0: f32) -> f32 {
  let got_0 = law_wetter_59(dry_0);
  let got_1 = law_mix_14(dry_0, got_0, wet_0);
  return got_1;
}
fn law_wetter_59(r_0: f32) -> f32 {
  return (r_0 / ((1.777 * (1.0 - r_0)) + r_0));
}
fn law_part_60(x_0: f32, y_0: f32, fp_0: f32) -> f32 {
  let fractalNoise2D_0 = law_fractalNoise2D_2(x_0, y_0, 110.0, 1.15, fp_0, 351.0, 5.0);
  let fractalNoise2D_1 = law_fractalNoise2D_2(x_0, y_0, 330.0, 1.0, fp_0, 352.0, 2.0);
  var h_0: f32 = ((5.0 * fractalNoise2D_0) + (9.0 * fractalNoise2D_1));
  loop {
    {
      law_cell2D_6((x_0 / 210.0), (y_0 / 210.0), 353.0, 1.0);
      let was_0 = sample_1_id;
      let got_0 = law_bit_7(was_0, 0.0);
      let R_0 = ((0.16 + (0.2 * got_0)) * 210.0);
      let noise2D_0 = rock_noise2((x_0 / 84.0),(y_0 / 84.0), u32(362));
      let r_0 = ((sample_1_d1 * 210.0) * (1.0 + (0.16 * noise2D_0)));
      let was_1 = sample_1_id;
      let got_1 = law_bit_7(was_1, 10.0);
      if ((got_1 < 0.6)) {
        let smoothstep01_0 = law_smooth((R_0 * 1.35), (R_0 * 0.35), r_0);
        h_0 = (h_0 - (14.7631357 * smoothstep01_0));
      }
    }
    {
      law_cell2D_6((x_0 / 105.0), (y_0 / 105.0), 354.0, 1.0);
      let was_2 = sample_1_id;
      let got_2 = law_bit_7(was_2, 0.0);
      let R_1 = ((0.16 + (0.2 * got_2)) * 105.0);
      let noise2D_1 = rock_noise2((x_0 / 42.0),(y_0 / 42.0), u32(363));
      let r_1 = ((sample_1_d1 * 105.0) * (1.0 + (0.16 * noise2D_1)));
      let was_3 = sample_1_id;
      let got_3 = law_bit_7(was_3, 10.0);
      if ((got_3 < 0.6)) {
        let smoothstep01_1 = law_smooth((R_1 * 1.35), (R_1 * 0.35), r_1);
        h_0 = (h_0 - (7.91136853 * smoothstep01_1));
      }
    }
    {
      law_cell2D_6((x_0 / 52.0), (y_0 / 52.0), 355.0, 1.0);
      let was_4 = sample_1_id;
      let got_4 = law_bit_7(was_4, 0.0);
      let R_2 = ((0.16 + (0.2 * got_4)) * 52.0);
      let noise2D_2 = rock_noise2((x_0 / 20.8),(y_0 / 20.8), u32(364));
      let r_2 = ((sample_1_d1 * 52.0) * (1.0 + (0.16 * noise2D_2)));
      let was_5 = sample_1_id;
      let got_5 = law_bit_7(was_5, 10.0);
      if ((got_5 < 0.6)) {
        let smoothstep01_2 = law_smooth((R_2 * 1.35), (R_2 * 0.35), r_2);
        h_0 = (h_0 - (4.20324065 * smoothstep01_2));
      }
    }
    break;
  }
  let was_6 = h_0;
  let noise2D_3 = rock_noise2((x_0 / 2600.0),(y_0 / 2600.0), u32(356));
  let smoothstep01_3 = law_smooth(3800.0, 9500.0, (y_0 + (1400.0 * noise2D_3)));
  let ridgedNoise2D_0 = law_ridgedNoise2D_61(x_0, y_0, 2600.0, 0.85, fp_0, 357.0, 5.0);
  return (was_6 + ((620.0 * smoothstep01_3) * ridgedNoise2D_0));
}
fn law_ridgedNoise2D_61(x_0: f32, y_0: f32, L_0: f32, H_0: f32, fp_0: f32, s_0: f32, n_0: f32) -> f32 {
  var x_1: f32 = x_0;
  var y_1: f32 = y_0;
  var L_1: f32 = L_0;
  var o_0: f32 = 0.0;
  var a_0: f32 = 1.0;
  var w_0: f32 = 1.0;
  let g_0 = pow(max(0.47, 0.0), H_0);
  var k_0: f32 = 0.0;
  loop {
    if (!(((k_0 < n_0) && (L_1 > (2.0 * fp_0))))) { break; }
    let noise2D_0 = rock_noise2(((x_1 / L_1) + (k_0 * 7.7)),((y_1 / L_1) + (k_0 * 3.1)), u32(i32((s_0 + k_0))));
    let v_0 = (1.0 - min(1.0, (abs(noise2D_0) * 1.1)));
    let r_0 = ((v_0 * v_0) * w_0);
    let was_0 = a_0;
    let smoothstep01_0 = law_smooth(2.0, 3.4, (L_1 / fp_0));
    o_0 = (o_0 + ((was_0 * smoothstep01_0) * r_0));
    let got_0 = law_sat_8((0.25 + (1.2 * r_0)));
    w_0 = got_0;
    let t_0 = x_1;
    x_1 = ((0.8 * x_1) - (0.6 * y_1));
    y_1 = ((0.6 * t_0) + (0.8 * y_1));
    L_1 = (L_1 * 0.47);
    a_0 = (a_0 * g_0);
    continuing {
      k_0 = k_0 + 1.0;
    }
  }
  return o_0;
}
fn lawMatter(at: vec3f, slope: vec2f, fp: f32) -> LawMatter {
  let steep = length(slope);
  let k = sqrt(1.0 + steep * steep);
  site_18_x = at.x;
  site_18_y = at.y;
  site_18_z = at.z;
  site_18_at = at.z;
  site_18_z0 = at.z;
  site_18_cut = 0.0;
  site_18_gx = slope.x;
  site_18_gy = slope.y;
  site_18_slope = steep;
  site_18_k = k;
  site_18_up = 1.0 / k;
  site_18_nx = -slope.x / k;
  site_18_ny = -slope.y / k;
  site_18_nz = 1.0 / k;
  site_18_fp = fp * min(k, 4.0);
  made_19_h = 0.0;
  made_19_r = 0.2;
  made_19_g = 0.2;
  made_19_b = 0.2;
  made_19_a = 1.0;
  made_19_f0 = 0.04;
  made_19_wet = 0.0;
  made_19_soft = 0.0;
  made_19_open = 1.0;
  made_19_lost = 0.0;
  made_19_metal = 0.0;
  made_19_day = 0;
  law_part_0();
  let sent = vec3f(law_wetted_58(made_19_r, made_19_wet), law_wetted_58(made_19_g, made_19_wet), law_wetted_58(made_19_b, made_19_wet));
  return LawMatter(sent, made_19_h, made_19_a, made_19_f0, made_19_wet, made_19_soft, made_19_open, made_19_lost);
}
const LAW_FINEST_M = 0.12834022223810868;
const LAW_LIFT_M = 60.0;
fn lawBase(x: f32, y: f32, fp: f32) -> f32 { return law_part_60(x, y, fp); }
