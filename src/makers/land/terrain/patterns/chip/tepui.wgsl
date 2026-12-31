// Written by tools/build/law/write.mjs from patterns/lands; change it there.
fn law_hash(x: i32, y: i32, z: i32, s: i32) -> i32 { return bitcast<i32>(lattice_terrain(bitcast<u32>(x), bitcast<u32>(y), bitcast<u32>(z), bitcast<u32>(s))); }
fn law_smooth(from_: f32, to_: f32, x: f32) -> f32 { let t = clamp((x - from_) / (to_ - from_), 0.0, 1.0); return t * t * (3.0 - 2.0 * t); }
struct LawMatter { sent: vec3f, heightM: f32, rough: f32, f0: f32, wet: f32, soft: f32, open: f32, lost: f32 }
const LAW_TABLE_0 = array<vec3f, 4>(vec3f(0.312, 0.31, 0.211333333), vec3f(0.0454, 0.04, 0.0322666667), vec3f(0.474, 0.26, 0.051), vec3f(0.328, 0.37, 0.178));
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
var<private> sample_0_scree: i32;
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
var<private> kept_14_soft: i32;
var<private> kept_14_open: f32;
var<private> kept_14_lost: f32;
var<private> kept_14_metal: i32;
var<private> kept_14_day: i32;
var<private> sample_6_id: i32;
var<private> sample_6_e: f32;
var<private> sample_6_a: f32;
var<private> sample_6_b: f32;
var<private> sample_6_c: f32;
var<private> sample_5_id: i32;
var<private> sample_5_t: f32;
var<private> sample_5_e: f32;
var<private> kept_14_r: f32;
var<private> kept_14_g: f32;
var<private> kept_14_b: f32;
var<private> kept_9_h: f32;
var<private> kept_9_a: f32;
var<private> kept_9_f0: f32;
var<private> kept_9_wet: i32;
var<private> kept_9_soft: i32;
var<private> kept_9_open: f32;
var<private> kept_9_lost: f32;
var<private> kept_9_metal: i32;
var<private> kept_9_day: i32;
var<private> kept_9_r: f32;
var<private> kept_9_g: f32;
var<private> kept_9_b: f32;
fn law_part_0() {
  law_country_1();
  if ((site_18_slope > 1.2)) {
    let got_0 = law_along_38();
    let noise2D_0 = rock_noise2((got_0 / 40.0),(site_18_z / 400.0), u32(233));
    let smoothstep01_0 = law_smooth(0.0, 1.4, noise2D_0);
    law_stain_39((0.25 * smoothstep01_0));
  }
}
fn law_country_1() {
  let was_0 = site_18_x;
  let was_1 = site_18_y;
  let was_2 = site_18_fp;
  let fractalNoise2D_0 = law_fractalNoise2D_2(was_0, was_1, 42.0, 0.55, was_2, 300.0, 8.0);
  let hollow_0 = lawHollow(15.0);
  let smoothstep01_0 = law_smooth(0.85, 1.05, ((site_18_slope + (0.07 * fractalNoise2D_0)) - (0.9 * hollow_0)));
  sample_0_rock = smoothstep01_0;
  sample_0_scree = 0;
  if ((smoothstep01_0 < 1.0)) {
    law_part_3();
  }
  if ((smoothstep01_0 > 0.0)) {
    law_fresh_29();
    law_rock_31(380.0, 9.0);
    law_lay_37(smoothstep01_0);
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
  let was_0 = site_18_z;
  let smoothstep01_0 = law_smooth(700.0, 800.0, was_0);
  law_forest_4(230.0, ((12.0 * (1.0 - smoothstep01_0)) + 0.5));
  if ((smoothstep01_0 > 0.0)) {
    law_fresh_9();
    law_rock_11(231.0, 5.0);
    let was_1 = site_18_x;
    let was_2 = site_18_y;
    let was_3 = site_18_fp;
    let fractalNoise2D_0 = law_fractalNoise2D_2(was_1, was_2, 90.0, 0.5, was_3, 232.0, 7.0);
    let smoothstep01_1 = law_smooth((-0.2), 0.5, fractalNoise2D_0);
    law_lay_27((smoothstep01_0 * smoothstep01_1));
  }
}
fn law_forest_4(s_0: f32, D_0: f32) {
  let x_0 = site_18_x;
  let y_0 = site_18_y;
  let fp_0 = site_18_fp;
  let fractalNoise2D_0 = law_fractalNoise2D_2(x_0, y_0, (14.0 * D_0), 0.4, fp_0, s_0, 7.0);
  law_tint_5(vec3f(0.0436232097, 0.0622864416, 0.0225881016), (1.0 + (0.18 * fractalNoise2D_0)));
  if ((D_0 > (1.6 * fp_0))) {
    let noise2D_0 = rock_noise2(((x_0 / D_0) * 2.0),((y_0 / D_0) * 2.0), u32(i32((s_0 + 1.0))));
    let noise2D_1 = rock_noise2((((x_0 / D_0) * 2.0) + 5.0),((y_0 / D_0) * 2.0), u32(i32((s_0 + 2.0))));
    law_cell2D_6(((x_0 / D_0) + (0.25 * noise2D_0)), ((y_0 / D_0) + (0.25 * noise2D_1)), (s_0 + 3.0), 1.0);
    let id_0 = sample_1_id;
    let got_0 = law_sat_8((1.0 - ((sample_1_d1 * sample_1_d1) * 2.2)));
    let smoothstep01_0 = law_smooth(1.6, 3.5, (D_0 / fp_0));
    let got_1 = law_bit_7(id_0, 0.0);
    made_19_h = (made_19_h + ((smoothstep01_0 * D_0) * ((0.55 * sqrt(max(got_0, 0.0))) + (0.6 * (got_1 - 0.5)))));
    let got_2 = law_bit_7(id_0, 10.0);
    let t_0 = (1.0 + (smoothstep01_0 * ((0.8 * (got_2 - 0.5)) + (0.5 * (got_0 - 0.55)))));
    let got_3 = law_bit_7(id_0, 20.0);
    made_19_r = (made_19_r * (t_0 * (1.0 + ((0.4 * smoothstep01_0) * (got_3 - 0.5)))));
    made_19_g = (made_19_g * t_0);
    made_19_b = (made_19_b * t_0);
    let fractalNoise2D_1 = law_fractalNoise2D_2(x_0, y_0, (D_0 / 3.0), 0.5, fp_0, (s_0 + 4.0), 5.0);
    made_19_h = (made_19_h + ((0.05 * D_0) * fractalNoise2D_1));
    made_19_r = (made_19_r * (1.0 + (0.12 * fractalNoise2D_1)));
    made_19_g = (made_19_g * (1.0 + (0.12 * fractalNoise2D_1)));
  }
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
  kept_14_soft = 0;
  kept_14_open = 1.0;
  kept_14_lost = 0.0;
  kept_14_metal = 0;
  kept_14_day = 0;
  return;
}
fn law_rock_11(s_0: f32, big_0: f32) {
  let fp_0 = site_18_fp;
  let x_0 = site_18_x;
  let y_0 = site_18_y;
  let z_0 = site_18_z;
  let zc_0 = site_18_at;
  var h_0: f32 = 0.0;
  var tone_0: f32 = 0.0;
  var gap_0: f32 = 1.0;
  var age_0: f32 = 1.0;
  var glossy_0: f32 = 0.5;
  var edge_0: f32 = 9.0;
  var lost_0: f32 = 0.012;
  let wall_0 = (site_18_slope > 0.8);
  let L_0 = (1.6 * big_0);
  if ((L_0 > (2.5 * fp_0))) {
    let smoothstep01_0 = law_smooth(2.5, 5.0, (L_0 / fp_0));
    law_jointed_12(x_0, y_0, z_0, L_0, 1.3, 0.5, (s_0 + 40.0));
    let id_0 = sample_6_id;
    let e_0 = sample_6_e;
    let noise3D_0 = rock_noise3((x_0 / (0.35 * L_0)),(y_0 / (0.35 * L_0)),(z_0 / (0.35 * L_0)), u32(i32((s_0 + 43.0))));
    let wob_0 = (1.0 + (0.5 * noise3D_0));
    let got_0 = law_bit_7(id_0, 16.0);
    let wide_0 = ((0.05 * wob_0) * select(1.0, 0.15, (got_0 < 0.35)));
    edge_0 = e_0;
    let smoothstep01_1 = law_smooth((0.3 * wide_0), (wide_0 + fp_0), e_0);
    gap_0 = (1.0 - ((smoothstep01_0 * (1.0 - smoothstep01_1)) * min(1.0, (wide_0 / ((0.7 * fp_0) + 0.000001)))));
    let worn_0 = ((0.1225 * big_0) + 0.05);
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
    h_0 = (h_0 + (smoothstep01_0 * (((((0.35 * big_0) * (((got_1 - 0.5) * 1.3) + (0.8 * (((was_0 * (got_2 - 0.5)) + (was_1 * (got_3 - 0.5))) + (was_2 * (got_4 - 0.5)))))) * smoothstep01_2) - (0.7 * one_0)) - ((1.0 - gap_0) * min((0.175 * big_0), 0.125)))));
    let got_5 = law_bit_7(id_0, 5.0);
    tone_0 = (tone_0 + (0.08 * (got_5 - 0.5)));
    let got_6 = law_bit_7(id_0, 8.0);
    age_0 = got_6;
    let l2_0 = (0.33 * L_0);
    if ((l2_0 > (3.0 * fp_0))) {
      law_cell3D_17((x_0 / l2_0), (y_0 / l2_0), (z_0 / l2_0), (s_0 + 44.0));
      let was_3 = sample_1_id;
      let got_7 = law_bit_7(was_3, 0.0);
      if ((got_7 < 0.4)) {
        let was_4 = sample_1_id;
        let got_8 = law_bit_7(was_4, 0.0);
        let was_5 = sample_1_e;
        let smoothstep01_3 = law_smooth(0.0, 0.12, was_5);
        h_0 = (h_0 - (((((0.35 * big_0) * 0.3) * (0.4 - got_8)) * 2.5) * smoothstep01_3));
      }
    }
  } else {
    gap_0 = (1.0 - (0.0075 / L_0));
    lost_0 = (lost_0 + 0.095703125);
  }
  let L_1 = (6.0 * big_0);
  let noise2D_0 = rock_noise2((x_0 / (6.0 * L_1)),(y_0 / (6.0 * L_1)), u32(i32((s_0 + 20.0))));
  var zz_0: f32 = (((z_0 + (0.0 * x_0)) + (0.0 * y_0)) + ((0.12 * L_1) * noise2D_0));
  let was_6 = site_18_slope;
  let vis_0 = max((fp_0 * min(((was_6 + 0.0) + 0.05), 1.0)), 0.000001);
  if ((L_1 > (1.5 * vis_0))) {
    let was_7 = zz_0;
    law_bed_18(was_7, L_1, (s_0 + 23.0));
    var id_1: i32 = sample_5_id;
    let smoothstep01_4 = law_smooth(1.5, 4.0, (L_1 / vis_0));
    let was_8 = id_1;
    let got_9 = law_bit_7(was_8, 10.0);
    let was_9 = id_1;
    let got_10 = law_bit_7(was_9, 0.0);
    tone_0 = (tone_0 + (((smoothstep01_4 * 0.12) * (got_10 - 0.5)) * 1.5));
    let was_10 = sample_5_e;
    let smoothstep01_5 = law_smooth(0.1, 0.0, was_10);
    let got_11 = law_sat_8((0.25 + site_18_slope));
    h_0 = (h_0 + ((((smoothstep01_4 * 0.5) * big_0) * (((got_9 - 0.5) * 1.6) - (smoothstep01_5 * 0.7))) * got_11));
    if ((site_18_slope > 0.4)) {
      let was_11 = gap_0;
      let was_12 = sample_5_e;
      let smoothstep01_6 = law_smooth(0.05, 0.0, was_12);
      gap_0 = min(was_11, (1.0 - ((0.35 * smoothstep01_4) * smoothstep01_6)));
    }
    if (((0.7 * big_0) > (1.6 * vis_0))) {
      let was_13 = id_1;
      let got_12 = law_bit_7(was_13, 20.0);
      let an_0 = (0.6 + ((got_12 - 0.5) * 1.6));
      let l_0 = (0.7 * big_0);
      let up_0 = sample_5_t;
      let was_14 = zz_0;
      let noise2D_1 = rock_noise2((x_0 / (9.0 * l_0)),(y_0 / (9.0 * l_0)), u32(i32((s_0 + 26.0))));
      let sl_0 = ((was_14 + ((0.0 * (0.45 + (0.55 * up_0))) * ((cos(an_0) * x_0) + (sin(an_0) * y_0)))) + ((0.1 * l_0) * noise2D_1));
      let noise3D_1 = rock_noise3((x_0 / (30.0 * l_0)),(y_0 / (30.0 * l_0)),(z_0 / (8.0 * l_0)), u32(i32((s_0 + 27.0))));
      let smoothstep01_7 = law_smooth((-0.9), 0.8, noise3D_1);
      var q_0: f32 = 0.0;
      var w_0: f32 = (l_0 * 2.6);
      loop {
        if (!((q_0 < 2.0))) { break; }
        if ((w_0 < (1.6 * vis_0))) {
          break;
        }
        let was_15 = w_0;
        law_bed_18(sl_0, was_15, ((s_0 + 25.0) + (9.0 * q_0)));
        let smoothstep01_8 = law_smooth(1.6, 4.0, (w_0 / vis_0));
        let g_0 = (smoothstep01_8 * smoothstep01_7);
        let was_16 = sample_5_id;
        let got_13 = law_bit_7(was_16, 0.0);
        tone_0 = (tone_0 + (((g_0 * 0.12) * 0.55) * (got_13 - 0.5)));
        let was_17 = sample_5_id;
        let got_14 = law_bit_7(was_17, 10.0);
        let was_18 = sample_5_e;
        let smoothstep01_9 = law_smooth(0.18, 0.0, was_18);
        h_0 = (h_0 + (((g_0 * w_0) * 0.09) * ((got_14 - 0.5) - (smoothstep01_9 * 0.5))));
        continuing {
          q_0 = q_0 + 1.0;
          w_0 = (w_0 / 2.6);
        }
      }
    }
  }
  var one_1: f32;
  if (wall_0) {
    let fractalNoise3D_0 = law_fractalNoise3D_19(x_0, y_0, z_0, min(big_0, 9.0), 0.8, fp_0, (s_0 + 1.0), 8.0);
    one_1 = fractalNoise3D_0;
  } else {
    let fractalNoise2D_0 = law_fractalNoise2D_2(x_0, y_0, big_0, 0.8, fp_0, (s_0 + 1.0), 8.0);
    one_1 = fractalNoise2D_0;
  }
  h_0 = (h_0 + (((0.01 * pow(max(big_0, 0.0), 0.8)) * 0.55) * one_1));
  let smoothstep01_10 = law_smooth(0.0004, 0.02, fp_0);
  lost_0 = (lost_0 + ((0.416666667 * smoothstep01_10) * 0.1));
  let noise3D_2 = rock_noise3((x_0 / (0.9 * big_0)),(y_0 / (0.9 * big_0)),(zc_0 / (0.9 * big_0)), u32(i32((s_0 + 5.0))));
  let fractalNoise3D_1 = law_fractalNoise3D_19(x_0, y_0, zc_0, (0.22 * big_0), 0.25, fp_0, (s_0 + 15.0), 4.0);
  law_tint_20(vec3f(0.457491557, 0.433371301, 0.397061407), max(0.3, ((1.0 + tone_0) + (0.08 * ((0.9 * noise3D_2) + (0.6 * fractalNoise3D_1))))));
  let hollow_0 = lawHollow(max(0.5, (60.0 * fp_0)));
  let got_15 = law_sat_8((0.5 + (4.0 * hollow_0)));
  let got_16 = law_sat_8((0.45 + (0.7 * site_18_nz)));
  let fractalNoise3D_2 = law_fractalNoise3D_19(x_0, y_0, (0.75 * zc_0), (1.3 * big_0), 0.55, fp_0, (s_0 + 7.0), 5.0);
  let smoothstep01_11 = law_smooth((-0.9), 1.3, ((0.8 * fractalNoise3D_2) + (0.8 * (age_0 - 0.5))));
  law_stain_21((((0.27 * smoothstep01_11) * (0.35 + (0.65 * got_16))) * (0.7 + (0.5 * got_15))));
  if ((edge_0 < (0.05 * big_0))) {
    let was_19 = edge_0;
    let smoothstep01_12 = law_smooth((0.2 * big_0), (0.02 * big_0), fp_0);
    let t_0 = (((1.0 - (was_19 / (0.05 * big_0))) * smoothstep01_12) * 0.04);
    kept_14_r = (kept_14_r * (1.0 + t_0));
    kept_14_g = (kept_14_g * (1.0 + t_0));
    kept_14_b = (kept_14_b * (1.0 + t_0));
  }
  if ((site_18_cut < 1.3)) {
    law_lichen_22((0.35 * (0.3 + (0.9 * age_0))), (s_0 + 70.0));
  }
  kept_14_open = (kept_14_open * (1.0 - (0.7 * (1.0 - gap_0))));
  kept_14_h = (kept_14_h + h_0);
  kept_14_a = glossy_0;
  kept_14_f0 = 0.04;
  let was_20 = kept_14_lost;
  let was_21 = lost_0;
  kept_14_lost = max(was_20, was_21);
}
fn law_jointed_12(x_0: f32, y_0: f32, z_0: f32, L_0: f32, long_0: f32, way_0: f32, s_0: f32) {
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
  let got_0 = law_stretch_13(c_0, s_0, 0.7);
  let got_1 = law_line_14(got_0, s_0, 0.7);
  let got_2 = law_line_14((got_0 + 1.0), s_0, 0.7);
  let hash_0 = law_hash((i32(got_0) >> u32(1)), 5, 0, i32(s_0));
  let got_3 = law_bit_7(hash_0, 0.0);
  let hash_1 = law_hash((i32(got_0) >> u32(select(0, 1, (got_3 < 0.6)))), 1, 0, i32(s_0));
  let got_4 = law_bit_7(hash_1, 0.0);
  let A_0 = (a_0 + got_4);
  let got_5 = law_stretch_15(A_0, hash_1, 0.7);
  let got_6 = law_line_16(got_5, hash_1, 0.7);
  let got_7 = law_line_16((got_5 + 1.0), hash_1, 0.7);
  let hash_2 = law_hash(i32(got_5), i32(got_0), 0, i32(s_0));
  let got_8 = law_bit_7(hash_2, 0.0);
  let hash_3 = law_hash(hash_1, i32(select(0.0, got_5, (got_8 < 0.5))), 0, 5);
  let got_9 = law_bit_7(hash_3, 0.0);
  let B_0 = (b_0 + got_9);
  let got_10 = law_stretch_15(B_0, hash_3, 0.7);
  let got_11 = law_line_16(got_10, hash_3, 0.7);
  let got_12 = law_line_16((got_10 + 1.0), hash_3, 0.7);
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
fn law_stretch_13(u_0: f32, s_0: f32, j_0: f32) -> f32 {
  let i_0 = floor(u_0);
  let got_0 = law_line_14(i_0, s_0, j_0);
  var one_0: f32;
  if ((u_0 < got_0)) {
    one_0 = (i_0 - 1.0);
  } else {
    let got_1 = law_line_14((i_0 + 1.0), s_0, j_0);
    one_0 = select(i_0, (i_0 + 1.0), (u_0 >= got_1));
  }
  return one_0;
}
fn law_line_14(i_0: f32, s_0: f32, j_0: f32) -> f32 {
  let hash_0 = law_hash(i32(i_0), 3, 0, i32(s_0));
  let got_0 = law_bit_7(hash_0, 0.0);
  return (i_0 + (j_0 * (got_0 - 0.5)));
}
fn law_stretch_15(u_0: f32, s_0: i32, j_0: f32) -> f32 {
  let i_0 = floor(u_0);
  let got_0 = law_line_16(i_0, s_0, j_0);
  var one_0: f32;
  if ((u_0 < got_0)) {
    one_0 = (i_0 - 1.0);
  } else {
    let got_1 = law_line_16((i_0 + 1.0), s_0, j_0);
    one_0 = select(i_0, (i_0 + 1.0), (u_0 >= got_1));
  }
  return one_0;
}
fn law_line_16(i_0: f32, s_0: i32, j_0: f32) -> f32 {
  let hash_0 = law_hash(i32(i_0), 3, 0, s_0);
  let got_0 = law_bit_7(hash_0, 0.0);
  return (i_0 + (j_0 * (got_0 - 0.5)));
}
fn law_cell3D_17(x_0: f32, y_0: f32, z_0: f32, s_0: f32) {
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
fn law_bed_18(z_0: f32, L_0: f32, s_0: f32) {
  let u_0 = (z_0 / L_0);
  let i_0 = floor(u_0);
  let hash_0 = law_hash(i32(i_0), 3, 0, i32(s_0));
  let got_0 = law_bit_7(hash_0, 0.0);
  let b_0 = ((i_0 + (0.7 * (got_0 - 0.5))) + 0.35);
  let k_0 = select(i_0, (i_0 - 1.0), (u_0 < b_0));
  let hash_1 = law_hash(i32(k_0), 3, 0, i32(s_0));
  let got_1 = law_bit_7(hash_1, 0.0);
  let lo_0 = ((k_0 + (0.7 * (got_1 - 0.5))) + 0.35);
  let hash_2 = law_hash(i32((k_0 + 1.0)), 3, 0, i32(s_0));
  let got_2 = law_bit_7(hash_2, 0.0);
  let hi_0 = (((k_0 + 1.0) + (0.7 * (got_2 - 0.5))) + 0.35);
  let hash_3 = law_hash(i32(k_0), 11, 0, i32(s_0));
  sample_5_id = hash_3;
  sample_5_t = ((u_0 - lo_0) / (hi_0 - lo_0));
  sample_5_e = min((u_0 - lo_0), (hi_0 - u_0));
}
fn law_fractalNoise3D_19(x_0: f32, y_0: f32, z_0: f32, L_0: f32, H_0: f32, fp_0: f32, s_0: f32, n_0: f32) -> f32 {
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
fn law_tint_20(c_0: vec3f, m_0: f32) {
  kept_14_r = (c_0.x * m_0);
  kept_14_g = (c_0.y * m_0);
  kept_14_b = (c_0.z * m_0);
}
fn law_stain_21(t_0: f32) {
  if ((t_0 <= 0.0)) {
    return;
  }
  kept_14_r = (kept_14_r * exp(((-t_0) * 3.23398946)));
  kept_14_g = (kept_14_g * exp(((-t_0) * 3.38139475)));
  kept_14_b = (kept_14_b * exp(((-t_0) * 3.47376807)));
}
fn law_lichen_22(share_0: f32, s_0: f32) {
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
      law_over_23(vec3f(0.312, 0.31, 0.211333333), (share_1 * 0.16));
      break;
    }
    let noise3D_1 = rock_noise3(((x_0 / L_0) * 3.0),((y_0 / L_0) * 3.0),((z_0 / L_0) * 3.0), u32(i32((s_0 + q_0))));
    let noise3D_2 = rock_noise3(((x_0 / L_0) * 8.0),((y_0 / L_0) * 8.0),((z_0 / L_0) * 8.0), u32(i32(((s_0 + 5.0) + q_0))));
    let wob_0 = ((0.1 * noise3D_1) + (0.06 * noise3D_2));
    law_cells_25(wall_0, (x_0 / L_0), (y_0 / L_0), (z_0 / L_0), ((s_0 + 10.0) + q_0), 1.0);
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
    law_over_26(picked_0, ((((0.62 * smoothstep01_0) * crumb_0) * old_0) * smoothstep01_2), (0.8 + (0.25 * smoothstep01_3)));
    kept_14_h = (kept_14_h + ((0.0006 * smoothstep01_0) * crumb_0));
    let was_1 = kept_14_a;
    let got_6 = law_mix_24(was_1, 1.0, smoothstep01_0);
    kept_14_a = got_6;
    continuing {
      q_0 = q_0 + 1.0;
    }
  }
}
fn law_over_23(c_0: vec3f, t_0: f32) {
  let was_0 = kept_14_r;
  let got_0 = law_mix_24(was_0, c_0.x, t_0);
  kept_14_r = got_0;
  let was_1 = kept_14_g;
  let got_1 = law_mix_24(was_1, c_0.y, t_0);
  kept_14_g = got_1;
  let was_2 = kept_14_b;
  let got_2 = law_mix_24(was_2, c_0.z, t_0);
  kept_14_b = got_2;
}
fn law_mix_24(a_0: f32, b_0: f32, t_0: f32) -> f32 {
  return (a_0 + ((b_0 - a_0) * t_0));
}
fn law_cells_25(wall_0: bool, x_0: f32, y_0: f32, z_0: f32, s_0: f32, j_0: f32) {
  if (wall_0) {
    law_cell3D_17(x_0, y_0, z_0, s_0);
  } else {
    law_cell2D_6(x_0, y_0, s_0, j_0);
  }
}
fn law_over_26(c_0: vec3f, t_0: f32, m_0: f32) {
  let was_0 = kept_14_r;
  let got_0 = law_mix_24(was_0, (c_0.x * m_0), t_0);
  kept_14_r = got_0;
  let was_1 = kept_14_g;
  let got_1 = law_mix_24(was_1, (c_0.y * m_0), t_0);
  kept_14_g = got_1;
  let was_2 = kept_14_b;
  let got_2 = law_mix_24(was_2, (c_0.z * m_0), t_0);
  kept_14_b = got_2;
}
fn law_lay_27(t_0: f32) {
  if ((t_0 <= 0.0)) {
    return;
  }
  loop {
    break;
  }
  let was_0 = made_19_r;
  let was_1 = kept_14_r;
  let got_0 = law_mix_24(was_0, was_1, t_0);
  made_19_r = got_0;
  let was_2 = made_19_g;
  let was_3 = kept_14_g;
  let got_1 = law_mix_24(was_2, was_3, t_0);
  made_19_g = got_1;
  let was_4 = made_19_b;
  let was_5 = kept_14_b;
  let got_2 = law_mix_24(was_4, was_5, t_0);
  made_19_b = got_2;
  let was_6 = made_19_a;
  let was_7 = kept_14_a;
  let got_3 = law_mix_24(was_6, was_7, t_0);
  made_19_a = got_3;
  let was_8 = made_19_f0;
  let was_9 = kept_14_f0;
  let got_4 = law_mix_24(was_8, was_9, t_0);
  made_19_f0 = got_4;
  let was_10 = made_19_wet;
  let was_11 = kept_14_wet;
  let got_5 = law_mix_28(was_10, was_11, t_0);
  made_19_wet = got_5;
  let was_12 = made_19_soft;
  let was_13 = kept_14_soft;
  let got_6 = law_mix_28(was_12, was_13, t_0);
  made_19_soft = got_6;
  let was_14 = made_19_open;
  let was_15 = kept_14_open;
  let got_7 = law_mix_24(was_14, was_15, t_0);
  made_19_open = got_7;
  let was_16 = made_19_lost;
  let was_17 = kept_14_lost;
  let got_8 = law_mix_24(was_16, was_17, t_0);
  made_19_lost = got_8;
  let was_18 = made_19_metal;
  let was_19 = kept_14_metal;
  let got_9 = law_mix_28(was_18, was_19, t_0);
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
  let got_10 = law_mix_24(was_22, was_23, t_0);
  made_19_h = got_10;
}
fn law_mix_28(a_0: f32, b_0: i32, t_0: f32) -> f32 {
  return (a_0 + ((f32(b_0) - a_0) * t_0));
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
  var glossy_0: f32 = 0.5;
  var edge_0: f32 = 9.0;
  var lost_0: f32 = 0.012;
  let wall_0 = (site_18_slope > 0.8);
  let L_0 = (1.6 * big_0);
  if ((L_0 > (2.5 * fp_0))) {
    let smoothstep01_0 = law_smooth(2.5, 5.0, (L_0 / fp_0));
    law_jointed_12(x_0, y_0, z_0, L_0, 1.3, 0.5, (s_0 + 40.0));
    let id_0 = sample_6_id;
    let e_0 = sample_6_e;
    let noise3D_0 = rock_noise3((x_0 / (0.35 * L_0)),(y_0 / (0.35 * L_0)),(z_0 / (0.35 * L_0)), u32(i32((s_0 + 43.0))));
    let wob_0 = (1.0 + (0.5 * noise3D_0));
    let got_0 = law_bit_7(id_0, 16.0);
    let wide_0 = ((0.05 * wob_0) * select(1.0, 0.15, (got_0 < 0.35)));
    edge_0 = e_0;
    let smoothstep01_1 = law_smooth((0.3 * wide_0), (wide_0 + fp_0), e_0);
    gap_0 = (1.0 - ((smoothstep01_0 * (1.0 - smoothstep01_1)) * min(1.0, (wide_0 / ((0.7 * fp_0) + 0.000001)))));
    let worn_0 = ((0.1225 * big_0) + 0.05);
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
    h_0 = (h_0 + (smoothstep01_0 * (((((0.35 * big_0) * (((got_1 - 0.5) * 1.3) + (0.8 * (((was_0 * (got_2 - 0.5)) + (was_1 * (got_3 - 0.5))) + (was_2 * (got_4 - 0.5)))))) * smoothstep01_2) - (0.7 * one_0)) - ((1.0 - gap_0) * min((0.175 * big_0), 0.125)))));
    let got_5 = law_bit_7(id_0, 5.0);
    tone_0 = (tone_0 + (0.08 * (got_5 - 0.5)));
    let got_6 = law_bit_7(id_0, 8.0);
    age_0 = got_6;
    let l2_0 = (0.33 * L_0);
    if ((l2_0 > (3.0 * fp_0))) {
      law_cell3D_17((x_0 / l2_0), (y_0 / l2_0), (z_0 / l2_0), (s_0 + 44.0));
      let was_3 = sample_1_id;
      let got_7 = law_bit_7(was_3, 0.0);
      if ((got_7 < 0.4)) {
        let was_4 = sample_1_id;
        let got_8 = law_bit_7(was_4, 0.0);
        let was_5 = sample_1_e;
        let smoothstep01_3 = law_smooth(0.0, 0.12, was_5);
        h_0 = (h_0 - (((((0.35 * big_0) * 0.3) * (0.4 - got_8)) * 2.5) * smoothstep01_3));
      }
    }
  } else {
    gap_0 = (1.0 - (0.0075 / L_0));
    lost_0 = (lost_0 + 0.095703125);
  }
  let L_1 = (6.0 * big_0);
  let noise2D_0 = rock_noise2((x_0 / (6.0 * L_1)),(y_0 / (6.0 * L_1)), u32(i32((s_0 + 20.0))));
  var zz_0: f32 = (((z_0 + (0.0 * x_0)) + (0.0 * y_0)) + ((0.12 * L_1) * noise2D_0));
  let was_6 = site_18_slope;
  let vis_0 = max((fp_0 * min(((was_6 + 0.0) + 0.05), 1.0)), 0.000001);
  if ((L_1 > (1.5 * vis_0))) {
    let was_7 = zz_0;
    law_bed_18(was_7, L_1, (s_0 + 23.0));
    var id_1: i32 = sample_5_id;
    let smoothstep01_4 = law_smooth(1.5, 4.0, (L_1 / vis_0));
    let was_8 = id_1;
    let got_9 = law_bit_7(was_8, 10.0);
    let was_9 = id_1;
    let got_10 = law_bit_7(was_9, 0.0);
    tone_0 = (tone_0 + (((smoothstep01_4 * 0.12) * (got_10 - 0.5)) * 1.5));
    let was_10 = sample_5_e;
    let smoothstep01_5 = law_smooth(0.1, 0.0, was_10);
    let got_11 = law_sat_8((0.25 + site_18_slope));
    h_0 = (h_0 + ((((smoothstep01_4 * 0.5) * big_0) * (((got_9 - 0.5) * 1.6) - (smoothstep01_5 * 0.7))) * got_11));
    if ((site_18_slope > 0.4)) {
      let was_11 = gap_0;
      let was_12 = sample_5_e;
      let smoothstep01_6 = law_smooth(0.05, 0.0, was_12);
      gap_0 = min(was_11, (1.0 - ((0.35 * smoothstep01_4) * smoothstep01_6)));
    }
    if (((0.7 * big_0) > (1.6 * vis_0))) {
      let was_13 = id_1;
      let got_12 = law_bit_7(was_13, 20.0);
      let an_0 = (0.6 + ((got_12 - 0.5) * 1.6));
      let l_0 = (0.7 * big_0);
      let up_0 = sample_5_t;
      let was_14 = zz_0;
      let noise2D_1 = rock_noise2((x_0 / (9.0 * l_0)),(y_0 / (9.0 * l_0)), u32(i32((s_0 + 26.0))));
      let sl_0 = ((was_14 + ((0.0 * (0.45 + (0.55 * up_0))) * ((cos(an_0) * x_0) + (sin(an_0) * y_0)))) + ((0.1 * l_0) * noise2D_1));
      let noise3D_1 = rock_noise3((x_0 / (30.0 * l_0)),(y_0 / (30.0 * l_0)),(z_0 / (8.0 * l_0)), u32(i32((s_0 + 27.0))));
      let smoothstep01_7 = law_smooth((-0.9), 0.8, noise3D_1);
      var q_0: f32 = 0.0;
      var w_0: f32 = (l_0 * 2.6);
      loop {
        if (!((q_0 < 2.0))) { break; }
        if ((w_0 < (1.6 * vis_0))) {
          break;
        }
        let was_15 = w_0;
        law_bed_18(sl_0, was_15, ((s_0 + 25.0) + (9.0 * q_0)));
        let smoothstep01_8 = law_smooth(1.6, 4.0, (w_0 / vis_0));
        let g_0 = (smoothstep01_8 * smoothstep01_7);
        let was_16 = sample_5_id;
        let got_13 = law_bit_7(was_16, 0.0);
        tone_0 = (tone_0 + (((g_0 * 0.12) * 0.55) * (got_13 - 0.5)));
        let was_17 = sample_5_id;
        let got_14 = law_bit_7(was_17, 10.0);
        let was_18 = sample_5_e;
        let smoothstep01_9 = law_smooth(0.18, 0.0, was_18);
        h_0 = (h_0 + (((g_0 * w_0) * 0.09) * ((got_14 - 0.5) - (smoothstep01_9 * 0.5))));
        continuing {
          q_0 = q_0 + 1.0;
          w_0 = (w_0 / 2.6);
        }
      }
    }
  }
  var one_1: f32;
  if (wall_0) {
    let fractalNoise3D_0 = law_fractalNoise3D_19(x_0, y_0, z_0, min(big_0, 9.0), 0.8, fp_0, (s_0 + 1.0), 8.0);
    one_1 = fractalNoise3D_0;
  } else {
    let fractalNoise2D_0 = law_fractalNoise2D_2(x_0, y_0, big_0, 0.8, fp_0, (s_0 + 1.0), 8.0);
    one_1 = fractalNoise2D_0;
  }
  h_0 = (h_0 + (((0.01 * pow(max(big_0, 0.0), 0.8)) * 0.55) * one_1));
  let smoothstep01_10 = law_smooth(0.0004, 0.02, fp_0);
  lost_0 = (lost_0 + ((0.416666667 * smoothstep01_10) * 0.1));
  let noise3D_2 = rock_noise3((x_0 / (0.9 * big_0)),(y_0 / (0.9 * big_0)),(zc_0 / (0.9 * big_0)), u32(i32((s_0 + 5.0))));
  let fractalNoise3D_1 = law_fractalNoise3D_19(x_0, y_0, zc_0, (0.22 * big_0), 0.25, fp_0, (s_0 + 15.0), 4.0);
  law_tint_32(vec3f(0.457491557, 0.433371301, 0.397061407), max(0.3, ((1.0 + tone_0) + (0.08 * ((0.9 * noise3D_2) + (0.6 * fractalNoise3D_1))))));
  let hollow_0 = lawHollow(max(0.5, (60.0 * fp_0)));
  let got_15 = law_sat_8((0.5 + (4.0 * hollow_0)));
  let got_16 = law_sat_8((0.45 + (0.7 * site_18_nz)));
  let fractalNoise3D_2 = law_fractalNoise3D_19(x_0, y_0, (0.75 * zc_0), (1.3 * big_0), 0.55, fp_0, (s_0 + 7.0), 5.0);
  let smoothstep01_11 = law_smooth((-0.9), 1.3, ((0.8 * fractalNoise3D_2) + (0.8 * (age_0 - 0.5))));
  law_stain_33((((0.27 * smoothstep01_11) * (0.35 + (0.65 * got_16))) * (0.7 + (0.5 * got_15))));
  if ((edge_0 < (0.05 * big_0))) {
    let was_19 = edge_0;
    let smoothstep01_12 = law_smooth((0.2 * big_0), (0.02 * big_0), fp_0);
    let t_0 = (((1.0 - (was_19 / (0.05 * big_0))) * smoothstep01_12) * 0.04);
    kept_9_r = (kept_9_r * (1.0 + t_0));
    kept_9_g = (kept_9_g * (1.0 + t_0));
    kept_9_b = (kept_9_b * (1.0 + t_0));
  }
  if ((site_18_cut < 1.3)) {
    law_lichen_34((0.35 * (0.3 + (0.9 * age_0))), (s_0 + 70.0));
  }
  kept_9_open = (kept_9_open * (1.0 - (0.7 * (1.0 - gap_0))));
  kept_9_h = (kept_9_h + h_0);
  kept_9_a = glossy_0;
  kept_9_f0 = 0.04;
  let was_20 = kept_9_lost;
  let was_21 = lost_0;
  kept_9_lost = max(was_20, was_21);
}
fn law_tint_32(c_0: vec3f, m_0: f32) {
  kept_9_r = (c_0.x * m_0);
  kept_9_g = (c_0.y * m_0);
  kept_9_b = (c_0.z * m_0);
}
fn law_stain_33(t_0: f32) {
  if ((t_0 <= 0.0)) {
    return;
  }
  kept_9_r = (kept_9_r * exp(((-t_0) * 3.23398946)));
  kept_9_g = (kept_9_g * exp(((-t_0) * 3.38139475)));
  kept_9_b = (kept_9_b * exp(((-t_0) * 3.47376807)));
}
fn law_lichen_34(share_0: f32, s_0: f32) {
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
      law_over_35(vec3f(0.312, 0.31, 0.211333333), (share_1 * 0.16));
      break;
    }
    let noise3D_1 = rock_noise3(((x_0 / L_0) * 3.0),((y_0 / L_0) * 3.0),((z_0 / L_0) * 3.0), u32(i32((s_0 + q_0))));
    let noise3D_2 = rock_noise3(((x_0 / L_0) * 8.0),((y_0 / L_0) * 8.0),((z_0 / L_0) * 8.0), u32(i32(((s_0 + 5.0) + q_0))));
    let wob_0 = ((0.1 * noise3D_1) + (0.06 * noise3D_2));
    law_cells_25(wall_0, (x_0 / L_0), (y_0 / L_0), (z_0 / L_0), ((s_0 + 10.0) + q_0), 1.0);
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
    law_over_36(picked_0, ((((0.62 * smoothstep01_0) * crumb_0) * old_0) * smoothstep01_2), (0.8 + (0.25 * smoothstep01_3)));
    kept_9_h = (kept_9_h + ((0.0006 * smoothstep01_0) * crumb_0));
    let was_1 = kept_9_a;
    let got_6 = law_mix_24(was_1, 1.0, smoothstep01_0);
    kept_9_a = got_6;
    continuing {
      q_0 = q_0 + 1.0;
    }
  }
}
fn law_over_35(c_0: vec3f, t_0: f32) {
  let was_0 = kept_9_r;
  let got_0 = law_mix_24(was_0, c_0.x, t_0);
  kept_9_r = got_0;
  let was_1 = kept_9_g;
  let got_1 = law_mix_24(was_1, c_0.y, t_0);
  kept_9_g = got_1;
  let was_2 = kept_9_b;
  let got_2 = law_mix_24(was_2, c_0.z, t_0);
  kept_9_b = got_2;
}
fn law_over_36(c_0: vec3f, t_0: f32, m_0: f32) {
  let was_0 = kept_9_r;
  let got_0 = law_mix_24(was_0, (c_0.x * m_0), t_0);
  kept_9_r = got_0;
  let was_1 = kept_9_g;
  let got_1 = law_mix_24(was_1, (c_0.y * m_0), t_0);
  kept_9_g = got_1;
  let was_2 = kept_9_b;
  let got_2 = law_mix_24(was_2, (c_0.z * m_0), t_0);
  kept_9_b = got_2;
}
fn law_lay_37(t_0: f32) {
  if ((t_0 <= 0.0)) {
    return;
  }
  loop {
    break;
  }
  let was_0 = made_19_r;
  let was_1 = kept_9_r;
  let got_0 = law_mix_24(was_0, was_1, t_0);
  made_19_r = got_0;
  let was_2 = made_19_g;
  let was_3 = kept_9_g;
  let got_1 = law_mix_24(was_2, was_3, t_0);
  made_19_g = got_1;
  let was_4 = made_19_b;
  let was_5 = kept_9_b;
  let got_2 = law_mix_24(was_4, was_5, t_0);
  made_19_b = got_2;
  let was_6 = made_19_a;
  let was_7 = kept_9_a;
  let got_3 = law_mix_24(was_6, was_7, t_0);
  made_19_a = got_3;
  let was_8 = made_19_f0;
  let was_9 = kept_9_f0;
  let got_4 = law_mix_24(was_8, was_9, t_0);
  made_19_f0 = got_4;
  let was_10 = made_19_wet;
  let was_11 = kept_9_wet;
  let got_5 = law_mix_28(was_10, was_11, t_0);
  made_19_wet = got_5;
  let was_12 = made_19_soft;
  let was_13 = kept_9_soft;
  let got_6 = law_mix_28(was_12, was_13, t_0);
  made_19_soft = got_6;
  let was_14 = made_19_open;
  let was_15 = kept_9_open;
  let got_7 = law_mix_24(was_14, was_15, t_0);
  made_19_open = got_7;
  let was_16 = made_19_lost;
  let was_17 = kept_9_lost;
  let got_8 = law_mix_24(was_16, was_17, t_0);
  made_19_lost = got_8;
  let was_18 = made_19_metal;
  let was_19 = kept_9_metal;
  let got_9 = law_mix_28(was_18, was_19, t_0);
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
  let got_10 = law_mix_24(was_22, was_23, t_0);
  made_19_h = got_10;
}
fn law_along_38() -> f32 {
  let was_0 = site_18_gy;
  let was_1 = site_18_gx;
  let a_0 = (floor((atan2(was_0, was_1) / 0.785398163) + 0.5) * 0.785398163);
  let was_2 = site_18_y;
  let was_3 = site_18_x;
  return (((was_2 * cos(a_0)) - (was_3 * sin(a_0))) + (13.7 * a_0));
}
fn law_stain_39(t_0: f32) {
  if ((t_0 <= 0.0)) {
    return;
  }
  made_19_r = (made_19_r * exp(((-t_0) * 1.12701176)));
  made_19_g = (made_19_g * exp(((-t_0) * 1.60943791)));
  made_19_b = (made_19_b * exp(((-t_0) * 2.83021784)));
}
fn law_wetted_40(dry_0: f32, wet_0: f32) -> f32 {
  let got_0 = law_wetter_41(dry_0);
  let got_1 = law_mix_24(dry_0, got_0, wet_0);
  return got_1;
}
fn law_wetter_41(r_0: f32) -> f32 {
  return (r_0 / ((1.777 * (1.0 - r_0)) + r_0));
}
fn law_part_42(x_0: f32, y_0: f32, fp_0: f32) -> f32 {
  let got_0 = law_mesa_43(x_0, y_0);
  let smoothstep01_0 = law_smooth((-20.0), 75.0, got_0);
  let fractalNoise2D_0 = law_fractalNoise2D_2(x_0, y_0, 420.0, 0.8, fp_0, 226.0, 6.0);
  let noise2D_0 = rock_noise2((x_0 / 330.0),(y_0 / 330.0), u32(227));
  let smoothstep01_1 = law_smooth(0.25, 0.0, abs(noise2D_0));
  let top_0 = ((30.0 * fractalNoise2D_0) - (22.0 * smoothstep01_1));
  let ridgedNoise2D_0 = law_ridgedNoise2D_44(x_0, y_0, 1500.0, 0.9, fp_0, 228.0, 5.0);
  let low_0 = ((60.0 * ridgedNoise2D_0) + (330.0 * exp((min(0.0, got_0) / 420.0))));
  let smoothstep01_2 = law_smooth(0.0, (-1400.0), x_0);
  let smoothstep01_3 = law_smooth(60.0, 130.0, got_0);
  let got_1 = law_mix_24(low_0, ((860.0 + top_0) - ((70.0 * smoothstep01_2) * 0.0)), ((smoothstep01_0 * 0.72) + (0.28 * smoothstep01_3)));
  return got_1;
}
fn law_mesa_43(x_0: f32, y_0: f32) -> f32 {
  let noise2D_0 = rock_noise2((x_0 / 900.0),(y_0 / 900.0), u32(221));
  let noise2D_1 = rock_noise2((x_0 / 260.0),(y_0 / 260.0), u32(222));
  let noise2D_2 = rock_noise2((x_0 / 80.0),(y_0 / 80.0), u32(223));
  let a_0 = ((((1750.0 - length(vec2f(((x_0 * 0.62) + 300.0), (y_0 - 5200.0)))) + (340.0 * noise2D_0)) + (110.0 * noise2D_1)) + (34.0 * noise2D_2));
  let noise2D_3 = rock_noise2((x_0 / 500.0),(y_0 / 500.0), u32(224));
  let noise2D_4 = rock_noise2((x_0 / 160.0),(y_0 / 160.0), u32(225));
  let b_0 = (((820.0 - length(vec2f((x_0 - 3900.0), (y_0 - 7600.0)))) + (200.0 * noise2D_3)) + (70.0 * noise2D_4));
  return max(a_0, b_0);
}
fn law_ridgedNoise2D_44(x_0: f32, y_0: f32, L_0: f32, H_0: f32, fp_0: f32, s_0: f32, n_0: f32) -> f32 {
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
  let sent = vec3f(law_wetted_40(made_19_r, made_19_wet), law_wetted_40(made_19_g, made_19_wet), law_wetted_40(made_19_b, made_19_wet));
  return LawMatter(sent, made_19_h, made_19_a, made_19_f0, made_19_wet, made_19_soft, made_19_open, made_19_lost);
}
const LAW_FINEST_M = 1.1952369613878537;
const LAW_LIFT_M = 0.0;
fn lawBase(x: f32, y: f32, fp: f32) -> f32 { return law_part_42(x, y, fp); }
