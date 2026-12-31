// Written by tools/build/law/write.mjs from patterns/lands; change it there.
fn law_hash(x: i32, y: i32, z: i32, s: i32) -> i32 { return bitcast<i32>(lattice_terrain(bitcast<u32>(x), bitcast<u32>(y), bitcast<u32>(z), bitcast<u32>(s))); }
fn law_smooth(from_: f32, to_: f32, x: f32) -> f32 { let t = clamp((x - from_) / (to_ - from_), 0.0, 1.0); return t * t * (3.0 - 2.0 * t); }
struct LawMatter { sent: vec3f, heightM: f32, rough: f32, f0: f32, wet: f32, soft: f32, open: f32, lost: f32 }
const LAW_TABLE_0 = array<vec3f, 4>(vec3f(0.312, 0.31, 0.211333333), vec3f(0.0454, 0.04, 0.0322666667), vec3f(0.474, 0.26, 0.051), vec3f(0.328, 0.37, 0.178));
const LAW_TABLE_1 = array<vec3f, 3>(vec3f(0.840539924, 0.812289011, 0.726682117), vec3f(0.840539924, 0.812289011, 0.726682117), vec3f(0.204254708, 0.199286177, 0.16238514));
const LAW_TABLE_2 = array<f32, 3>(0.06, 0.06, 0.3);
const LAW_TABLE_3 = array<f32, 3>(0.1, 0.1, 0.05);
const LAW_TABLE_4 = array<f32, 3>(1.0, 1.0, 0.38);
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
var<private> made_18_metal: i32;
var<private> made_18_day: i32;
var<private> sample_5_id: i32;
var<private> sample_5_e: f32;
var<private> sample_5_a: f32;
var<private> sample_5_b: f32;
var<private> sample_5_c: f32;
var<private> sample_0_d1: f32;
var<private> sample_0_d2: f32;
var<private> sample_0_e: f32;
var<private> sample_0_id: i32;
var<private> sample_4_id: i32;
var<private> sample_4_t: f32;
var<private> sample_4_e: f32;
var<private> sample_0_id2: i32;
var<private> sample_0_cx: f32;
var<private> sample_0_cy: f32;
var<private> sample_3_h: f32;
var<private> sample_3_id: i32;
var<private> sample_3_D: f32;
var<private> sample_3_r: f32;
var<private> sample_2_h: f32;
var<private> sample_2_r: f32;
var<private> sample_2_id: i32;
fn law_part_0() {
  let x_0 = site_17_x;
  let y_0 = site_17_y;
  let z_0 = site_17_z;
  let fp_0 = site_17_fp;
  if ((site_17_slope > 0.75)) {
    law_rock_1(393.0, 4.0);
    law_bedFlint_22();
    let noise2D_0 = rock_noise2((x_0 / 4.0),(y_0 / 4.0), u32(394));
    let smoothstep01_0 = law_smooth(3.4, 1.2, (z_0 + (0.6 * noise2D_0)));
    let smoothstep01_1 = law_smooth((-1.0), 1.0, z_0);
    law_over_17(vec3f(0.0436232097, 0.0622864416, 0.0225881016), ((0.7 * smoothstep01_0) * smoothstep01_1));
    return;
  }
  if ((z_0 > 20.0)) {
    law_turf_24(vec3f(0.0466709512, 0.0823631578, 0.0277983518), 0.1, 395.0);
    let fractalNoise2D_0 = law_fractalNoise2D_12(x_0, y_0, 16.0, 0.5, fp_0, 396.0, 7.0);
    let smoothstep01_2 = law_smooth((-0.3), 1.0, fractalNoise2D_0);
    law_over_17(vec3f(0.274, 0.2, 0.102), (0.35 * smoothstep01_2));
    return;
  }
  law_rubble_25(1.6, 0.5, 0.75, 0.6, 397.0, vec3f(0.53595295, 0.50905496, 0.409461592), 0.02);
  let smoothstep01_3 = law_smooth(1.4, 0.2, z_0);
  made_18_wet = smoothstep01_3;
}
fn law_rock_1(s_0: f32, big_0: f32) {
  let fp_0 = site_17_fp;
  let x_0 = site_17_x;
  let y_0 = site_17_y;
  let z_0 = site_17_z;
  let zc_0 = site_17_at;
  var h_0: f32 = 0.0;
  var tone_0: f32 = 0.0;
  var gap_0: f32 = 1.0;
  var age_0: f32 = 1.0;
  var glossy_0: i32 = 1;
  var edge_0: f32 = 9.0;
  var lost_0: f32 = 0.012;
  let wall_0 = (site_17_slope > 0.8);
  let L1_0 = (0.264 * big_0);
  let L_0 = (0.22 * big_0);
  if ((L_0 > (2.5 * fp_0))) {
    let smoothstep01_0 = law_smooth(2.5, 5.0, (L_0 / fp_0));
    law_jointed_2(x_0, y_0, z_0, L_0, 1.3, 0.5, (s_0 + 40.0));
    let id_0 = sample_5_id;
    let e_0 = sample_5_e;
    let noise3D_0 = rock_noise3((x_0 / (0.35 * L_0)),(y_0 / (0.35 * L_0)),(z_0 / (0.35 * L_0)), u32(i32((s_0 + 43.0))));
    let wob_0 = (1.0 + (0.5 * noise3D_0));
    let got_0 = law_bit_5(id_0, 16.0);
    let wide_0 = ((0.006 * wob_0) * select(1.0, 0.15, (got_0 < 0.35)));
    edge_0 = e_0;
    let smoothstep01_1 = law_smooth((0.3 * wide_0), (wide_0 + fp_0), e_0);
    gap_0 = (1.0 - ((smoothstep01_0 * (1.0 - smoothstep01_1)) * min(1.0, (wide_0 / ((0.7 * fp_0) + 0.000001)))));
    let worn_0 = ((0.0077 * big_0) + 0.006);
    var one_0: f32;
    if ((e_0 < worn_0)) {
      let square_0 = (1.0 - (e_0 / worn_0));
      one_0 = (worn_0 * (1.0 - sqrt(max((1.0 - (square_0 * square_0)), 0.0))));
    } else {
      one_0 = 0.0;
    }
    let got_1 = law_bit_5(id_0, 0.0);
    let was_0 = sample_5_a;
    let got_2 = law_bit_5(id_0, 10.0);
    let was_1 = sample_5_b;
    let got_3 = law_bit_5(id_0, 20.0);
    let was_2 = sample_5_c;
    let got_4 = law_bit_5(id_0, 4.0);
    let smoothstep01_2 = law_smooth(0.0, ((2.0 * fp_0) + (0.4 * worn_0)), e_0);
    h_0 = (h_0 + (smoothstep01_0 * (((((0.022 * big_0) * (((got_1 - 0.5) * 1.3) + (0.8 * (((was_0 * (got_2 - 0.5)) + (was_1 * (got_3 - 0.5))) + (was_2 * (got_4 - 0.5)))))) * smoothstep01_2) - (0.7 * one_0)) - ((1.0 - gap_0) * min((0.011 * big_0), 0.015)))));
    let got_5 = law_bit_5(id_0, 5.0);
    tone_0 = (tone_0 + (0.025 * (got_5 - 0.5)));
    let got_6 = law_bit_5(id_0, 8.0);
    age_0 = got_6;
    let l2_0 = (0.33 * L_0);
    if ((l2_0 > (3.0 * fp_0))) {
      law_cell3D_8((x_0 / l2_0), (y_0 / l2_0), (z_0 / l2_0), (s_0 + 44.0));
      let was_3 = sample_0_id;
      let got_7 = law_bit_5(was_3, 0.0);
      if ((got_7 < 0.4)) {
        let was_4 = sample_0_id;
        let got_8 = law_bit_5(was_4, 0.0);
        let was_5 = sample_0_e;
        let smoothstep01_3 = law_smooth(0.0, 0.12, was_5);
        h_0 = (h_0 - (((((0.022 * big_0) * 0.3) * (0.4 - got_8)) * 2.5) * smoothstep01_3));
      }
    }
  } else {
    gap_0 = (1.0 - (0.0009 / L_0));
    lost_0 = (lost_0 + 0.02);
  }
  let L_1 = (2.6 * big_0);
  let noise2D_0 = rock_noise2((x_0 / (6.0 * L_1)),(y_0 / (6.0 * L_1)), u32(i32((s_0 + 20.0))));
  var zz_0: f32 = (((z_0 + (0.0 * x_0)) + (0.0 * y_0)) + ((0.12 * L_1) * noise2D_0));
  let was_6 = site_17_slope;
  let vis_0 = max((fp_0 * min(((was_6 + 0.0) + 0.05), 1.0)), 0.000001);
  if ((L_1 > (1.5 * vis_0))) {
    let was_7 = zz_0;
    law_bed_9(was_7, L_1, (s_0 + 23.0));
    var id_1: i32 = sample_4_id;
    let smoothstep01_4 = law_smooth(1.5, 4.0, (L_1 / vis_0));
    let was_8 = id_1;
    let got_9 = law_bit_5(was_8, 10.0);
    let was_9 = id_1;
    let got_10 = law_bit_5(was_9, 0.0);
    tone_0 = (tone_0 + (((smoothstep01_4 * 0.05) * (got_10 - 0.5)) * 1.5));
    let was_10 = sample_4_e;
    let smoothstep01_5 = law_smooth(0.1, 0.0, was_10);
    let got_11 = law_sat_10((0.25 + site_17_slope));
    h_0 = (h_0 + ((((smoothstep01_4 * 0.35) * big_0) * (((got_9 - 0.5) * 1.6) - (smoothstep01_5 * 0.7))) * got_11));
    if ((site_17_slope > 0.4)) {
      let was_11 = gap_0;
      let was_12 = sample_4_e;
      let smoothstep01_6 = law_smooth(0.05, 0.0, was_12);
      gap_0 = min(was_11, (1.0 - ((0.35 * smoothstep01_4) * smoothstep01_6)));
    }
  }
  var one_1: f32;
  if (wall_0) {
    let fractalNoise3D_0 = law_fractalNoise3D_11(x_0, y_0, z_0, min(L1_0, 9.0), 0.8, fp_0, (s_0 + 1.0), 8.0);
    one_1 = fractalNoise3D_0;
  } else {
    let fractalNoise2D_0 = law_fractalNoise2D_12(x_0, y_0, L1_0, 0.8, fp_0, (s_0 + 1.0), 8.0);
    one_1 = fractalNoise2D_0;
  }
  h_0 = (h_0 + (((0.012 * pow(max(L1_0, 0.0), 0.8)) * 0.55) * one_1));
  let smoothstep01_7 = law_smooth(0.0004, 0.02, fp_0);
  lost_0 = (lost_0 + ((0.6 * smoothstep01_7) * 0.1));
  let noise3D_1 = rock_noise3((x_0 / (0.9 * L1_0)),(y_0 / (0.9 * L1_0)),(zc_0 / (0.9 * L1_0)), u32(i32((s_0 + 5.0))));
  let fractalNoise3D_1 = law_fractalNoise3D_11(x_0, y_0, zc_0, (0.22 * L1_0), 0.25, fp_0, (s_0 + 15.0), 4.0);
  law_tint_13(vec3f(0.840539924, 0.812289011, 0.726682117), max(0.3, ((1.0 + tone_0) + (0.025 * ((0.9 * noise3D_1) + (0.6 * fractalNoise3D_1))))));
  let hollow_0 = lawHollow(max(0.5, (60.0 * fp_0)));
  let got_12 = law_sat_10((0.5 + (4.0 * hollow_0)));
  let got_13 = law_sat_10((0.45 + (0.7 * site_17_nz)));
  let fractalNoise3D_2 = law_fractalNoise3D_11(x_0, y_0, (0.75 * zc_0), (1.3 * L1_0), 0.55, fp_0, (s_0 + 7.0), 5.0);
  let smoothstep01_8 = law_smooth(0.1, 1.7, ((fractalNoise3D_2 + (0.6 * age_0)) - 0.3));
  law_stain_14((0.06 * (((0.3 * exp(((-edge_0) / ((0.05 * L1_0) + fp_0)))) * (0.5 + age_0)) + (0.28 * smoothstep01_8))));
  let smoothstep01_9 = law_smooth((-0.9), 1.3, ((0.8 * fractalNoise3D_2) + (0.8 * (age_0 - 0.5))));
  law_stain_15((((0.03 * smoothstep01_9) * (0.35 + (0.65 * got_13))) * (0.7 + (0.5 * got_12))));
  if ((edge_0 < (0.05 * L1_0))) {
    let was_13 = edge_0;
    let smoothstep01_10 = law_smooth((0.2 * L1_0), (0.02 * L1_0), fp_0);
    let t_0 = (((1.0 - (was_13 / (0.05 * L1_0))) * smoothstep01_10) * 0.04);
    made_18_r = (made_18_r * (1.0 + t_0));
    made_18_g = (made_18_g * (1.0 + t_0));
    made_18_b = (made_18_b * (1.0 + t_0));
  }
  if ((site_17_cut < 1.3)) {
    law_lichen_16((0.03 * (0.3 + (0.9 * age_0))), (s_0 + 70.0));
  }
  made_18_open = (made_18_open * (1.0 - (0.7 * (1.0 - gap_0))));
  made_18_h = (made_18_h + h_0);
  made_18_a = f32(glossy_0);
  made_18_f0 = 0.04;
  let was_14 = made_18_lost;
  let was_15 = lost_0;
  made_18_lost = max(was_14, was_15);
}
fn law_jointed_2(x_0: f32, y_0: f32, z_0: f32, L_0: f32, long_0: f32, way_0: f32, s_0: f32) {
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
  let got_0 = law_stretch_3(c_0, s_0, 0.7);
  let got_1 = law_line_4(got_0, s_0, 0.7);
  let got_2 = law_line_4((got_0 + 1.0), s_0, 0.7);
  let hash_0 = law_hash((i32(got_0) >> u32(1)), 5, 0, i32(s_0));
  let got_3 = law_bit_5(hash_0, 0.0);
  let hash_1 = law_hash((i32(got_0) >> u32(select(0, 1, (got_3 < 0.6)))), 1, 0, i32(s_0));
  let got_4 = law_bit_5(hash_1, 0.0);
  let A_0 = (a_0 + got_4);
  let got_5 = law_stretch_6(A_0, hash_1, 0.7);
  let got_6 = law_line_7(got_5, hash_1, 0.7);
  let got_7 = law_line_7((got_5 + 1.0), hash_1, 0.7);
  let hash_2 = law_hash(i32(got_5), i32(got_0), 0, i32(s_0));
  let got_8 = law_bit_5(hash_2, 0.0);
  let hash_3 = law_hash(hash_1, i32(select(0.0, got_5, (got_8 < 0.5))), 0, 5);
  let got_9 = law_bit_5(hash_3, 0.0);
  let B_0 = (b_0 + got_9);
  let got_10 = law_stretch_6(B_0, hash_3, 0.7);
  let got_11 = law_line_7(got_10, hash_3, 0.7);
  let got_12 = law_line_7((got_10 + 1.0), hash_3, 0.7);
  let ea_0 = min((A_0 - got_6), (got_7 - A_0));
  let eb_0 = (min((B_0 - got_11), (got_12 - B_0)) * long_0);
  let ec_0 = min((c_0 - got_1), (got_2 - c_0));
  let hash3_0 = law_hash(i32(got_5),i32(got_10),i32(got_0),i32((s_0 + 9.0)));
  sample_5_id = hash3_0;
  sample_5_e = (min(min(ea_0, eb_0), ec_0) * L_0);
  sample_5_a = (((A_0 - got_6) / (got_7 - got_6)) - 0.5);
  sample_5_b = (((B_0 - got_11) / (got_12 - got_11)) - 0.5);
  sample_5_c = (((c_0 - got_1) / (got_2 - got_1)) - 0.5);
}
fn law_stretch_3(u_0: f32, s_0: f32, j_0: f32) -> f32 {
  let i_0 = floor(u_0);
  let got_0 = law_line_4(i_0, s_0, j_0);
  var one_0: f32;
  if ((u_0 < got_0)) {
    one_0 = (i_0 - 1.0);
  } else {
    let got_1 = law_line_4((i_0 + 1.0), s_0, j_0);
    one_0 = select(i_0, (i_0 + 1.0), (u_0 >= got_1));
  }
  return one_0;
}
fn law_line_4(i_0: f32, s_0: f32, j_0: f32) -> f32 {
  let hash_0 = law_hash(i32(i_0), 3, 0, i32(s_0));
  let got_0 = law_bit_5(hash_0, 0.0);
  return (i_0 + (j_0 * (got_0 - 0.5)));
}
fn law_bit_5(h_0: i32, k_0: f32) -> f32 {
  return (f32((i32(bitcast<u32>(h_0) >> u32(i32(k_0))) & 1023)) / 1023.0);
}
fn law_stretch_6(u_0: f32, s_0: i32, j_0: f32) -> f32 {
  let i_0 = floor(u_0);
  let got_0 = law_line_7(i_0, s_0, j_0);
  var one_0: f32;
  if ((u_0 < got_0)) {
    one_0 = (i_0 - 1.0);
  } else {
    let got_1 = law_line_7((i_0 + 1.0), s_0, j_0);
    one_0 = select(i_0, (i_0 + 1.0), (u_0 >= got_1));
  }
  return one_0;
}
fn law_line_7(i_0: f32, s_0: i32, j_0: f32) -> f32 {
  let hash_0 = law_hash(i32(i_0), 3, 0, s_0);
  let got_0 = law_bit_5(hash_0, 0.0);
  return (i_0 + (j_0 * (got_0 - 0.5)));
}
fn law_cell3D_8(x_0: f32, y_0: f32, z_0: f32, s_0: f32) {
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
        let got_0 = law_bit_5(hash3_0, 0.0);
        let X_0 = ((((i0_0 + p_0) + 0.5) + (0.62 * (got_0 - 0.5))) - x_0);
        let got_1 = law_bit_5(hash3_0, 10.0);
        let Y_0 = ((((j0_0 + q_0) + 0.5) + (0.62 * (got_1 - 0.5))) - y_0);
        let got_2 = law_bit_5(hash3_0, 20.0);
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
  sample_0_d1 = sqrt(max(was_0, 0.0));
  let was_1 = b_0;
  sample_0_d2 = sqrt(max(was_1, 0.0));
  sample_0_e = ((sample_0_d2 - sample_0_d1) * 0.5);
  let was_2 = ia_0;
  let hash_0 = law_hash(was_2, 1, 0, 7);
  sample_0_id = hash_0;
}
fn law_bed_9(z_0: f32, L_0: f32, s_0: f32) {
  let u_0 = (z_0 / L_0);
  let i_0 = floor(u_0);
  let hash_0 = law_hash(i32(i_0), 3, 0, i32(s_0));
  let got_0 = law_bit_5(hash_0, 0.0);
  let b_0 = ((i_0 + (0.7 * (got_0 - 0.5))) + 0.35);
  let k_0 = select(i_0, (i_0 - 1.0), (u_0 < b_0));
  let hash_1 = law_hash(i32(k_0), 3, 0, i32(s_0));
  let got_1 = law_bit_5(hash_1, 0.0);
  let lo_0 = ((k_0 + (0.7 * (got_1 - 0.5))) + 0.35);
  let hash_2 = law_hash(i32((k_0 + 1.0)), 3, 0, i32(s_0));
  let got_2 = law_bit_5(hash_2, 0.0);
  let hi_0 = (((k_0 + 1.0) + (0.7 * (got_2 - 0.5))) + 0.35);
  let hash_3 = law_hash(i32(k_0), 11, 0, i32(s_0));
  sample_4_id = hash_3;
  sample_4_t = ((u_0 - lo_0) / (hi_0 - lo_0));
  sample_4_e = min((u_0 - lo_0), (hi_0 - u_0));
}
fn law_sat_10(x_0: f32) -> f32 {
  return select(select(x_0, 1.0, (x_0 > 1.0)), 0.0, (x_0 < 0.0));
}
fn law_fractalNoise3D_11(x_0: f32, y_0: f32, z_0: f32, L_0: f32, H_0: f32, fp_0: f32, s_0: f32, n_0: f32) -> f32 {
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
fn law_fractalNoise2D_12(x_0: f32, y_0: f32, L_0: f32, H_0: f32, fp_0: f32, s_0: f32, n_0: f32) -> f32 {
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
fn law_tint_13(c_0: vec3f, m_0: f32) {
  made_18_r = (c_0.x * m_0);
  made_18_g = (c_0.y * m_0);
  made_18_b = (c_0.z * m_0);
}
fn law_stain_14(t_0: f32) {
  if ((t_0 <= 0.0)) {
    return;
  }
  made_18_r = (made_18_r * exp(((-t_0) * 1.12701176)));
  made_18_g = (made_18_g * exp(((-t_0) * 1.60943791)));
  made_18_b = (made_18_b * exp(((-t_0) * 2.83021784)));
}
fn law_stain_15(t_0: f32) {
  if ((t_0 <= 0.0)) {
    return;
  }
  made_18_r = (made_18_r * exp(((-t_0) * 3.23398946)));
  made_18_g = (made_18_g * exp(((-t_0) * 3.38139475)));
  made_18_b = (made_18_b * exp(((-t_0) * 3.47376807)));
}
fn law_lichen_16(share_0: f32, s_0: f32) {
  var share_1: f32 = share_0;
  let x_0 = site_17_x;
  let y_0 = site_17_y;
  let fp_0 = site_17_fp;
  let z_0 = site_17_at;
  let wall_0 = (site_17_slope > 0.8);
  let got_0 = law_sat_10((0.35 + (0.75 * site_17_nz)));
  let noise3D_0 = rock_noise3((x_0 / 0.9),(y_0 / 0.9),(z_0 / 0.7), u32(i32((s_0 + 20.0))));
  let got_1 = law_sat_10((0.45 + (0.8 * noise3D_0)));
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
      law_over_17(vec3f(0.312, 0.31, 0.211333333), (share_1 * 0.16));
      break;
    }
    let noise3D_1 = rock_noise3(((x_0 / L_0) * 3.0),((y_0 / L_0) * 3.0),((z_0 / L_0) * 3.0), u32(i32((s_0 + q_0))));
    let noise3D_2 = rock_noise3(((x_0 / L_0) * 8.0),((y_0 / L_0) * 8.0),((z_0 / L_0) * 8.0), u32(i32(((s_0 + 5.0) + q_0))));
    let wob_0 = ((0.1 * noise3D_1) + (0.06 * noise3D_2));
    law_cells_19(wall_0, (x_0 / L_0), (y_0 / L_0), (z_0 / L_0), ((s_0 + 10.0) + q_0), 1.0);
    let id_0 = sample_0_id;
    let got_2 = law_bit_5(id_0, 0.0);
    let was_0 = share_1;
    if ((got_2 > (was_0 * select(0.8, 1.2, (q_0 != 0.0))))) {
      continue;
    }
    let got_3 = law_bit_5(id_0, 10.0);
    let R_0 = (0.1 + (0.34 * pow(max(got_3, 0.0), 1.6)));
    let d_0 = (sample_0_d1 + wob_0);
    if ((d_0 > R_0)) {
      continue;
    }
    let got_4 = law_bit_5(id_0, 20.0);
    let c_0 = select(select(select(3, 1, (got_4 < 0.86)), 0, (got_4 < 0.62)), 2, (got_4 < 0.03));
    let smoothstep01_0 = law_smooth(R_0, (R_0 - 0.07), d_0);
    let noise3D_3 = rock_noise3(((x_0 / L_0) * 13.0),((y_0 / L_0) * 13.0),((z_0 / L_0) * 13.0), u32(i32((s_0 + 30.0))));
    let got_5 = law_sat_10((0.7 + (0.8 * noise3D_3)));
    let crumb_0 = (0.45 + (0.55 * got_5));
    let smoothstep01_1 = law_smooth((0.6 * R_0), 0.0, d_0);
    let old_0 = (1.0 - (0.35 * smoothstep01_1));
    let by_0 = clamp(c_0, 0, 3);
    let picked_0 = LAW_TABLE_0[by_0];
    let smoothstep01_2 = law_smooth(2.0, 4.0, (L_0 / fp_0));
    let smoothstep01_3 = law_smooth((0.6 * R_0), R_0, d_0);
    law_over_21(picked_0, ((((0.62 * smoothstep01_0) * crumb_0) * old_0) * smoothstep01_2), (0.8 + (0.25 * smoothstep01_3)));
    made_18_h = (made_18_h + ((0.0006 * smoothstep01_0) * crumb_0));
    let was_1 = made_18_a;
    let got_6 = law_mix_18(was_1, 1.0, smoothstep01_0);
    made_18_a = got_6;
    continuing {
      q_0 = q_0 + 1.0;
    }
  }
}
fn law_over_17(c_0: vec3f, t_0: f32) {
  let was_0 = made_18_r;
  let got_0 = law_mix_18(was_0, c_0.x, t_0);
  made_18_r = got_0;
  let was_1 = made_18_g;
  let got_1 = law_mix_18(was_1, c_0.y, t_0);
  made_18_g = got_1;
  let was_2 = made_18_b;
  let got_2 = law_mix_18(was_2, c_0.z, t_0);
  made_18_b = got_2;
}
fn law_mix_18(a_0: f32, b_0: f32, t_0: f32) -> f32 {
  return (a_0 + ((b_0 - a_0) * t_0));
}
fn law_cells_19(wall_0: bool, x_0: f32, y_0: f32, z_0: f32, s_0: f32, j_0: f32) {
  if (wall_0) {
    law_cell3D_8(x_0, y_0, z_0, s_0);
  } else {
    law_cell2D_20(x_0, y_0, s_0, j_0);
  }
}
fn law_cell2D_20(x_0: f32, y_0: f32, s_0: f32, j_0: f32) {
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
      let got_0 = law_bit_5(hash_0, 0.0);
      let X_0 = ((((i0_0 + p_0) + 0.5) + (j_0 * (got_0 - 0.5))) - x_0);
      let got_1 = law_bit_5(hash_0, 10.0);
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
fn law_over_21(c_0: vec3f, t_0: f32, m_0: f32) {
  let was_0 = made_18_r;
  let got_0 = law_mix_18(was_0, (c_0.x * m_0), t_0);
  made_18_r = got_0;
  let was_1 = made_18_g;
  let got_1 = law_mix_18(was_1, (c_0.y * m_0), t_0);
  made_18_g = got_1;
  let was_2 = made_18_b;
  let got_2 = law_mix_18(was_2, (c_0.z * m_0), t_0);
  made_18_b = got_2;
}
fn law_bedFlint_22() {
  let x_0 = site_17_x;
  let y_0 = site_17_y;
  let fp_0 = site_17_fp;
  let was_0 = site_17_at;
  let noise2D_0 = rock_noise2((x_0 / 9.0),(y_0 / 9.0), u32(401));
  let z_0 = ((was_0 + (0.1 * noise2D_0)) + (0.02 * x_0));
  let k_0 = floor((z_0 / 2.1));
  let hash_0 = law_hash(i32(k_0), 4, 0, 402);
  let got_0 = law_bit_5(hash_0, 0.0);
  let z0_0 = (((k_0 + 0.5) + (0.35 * (got_0 - 0.5))) * 2.1);
  let hash_1 = law_hash(i32(k_0), 5, 0, 402);
  let got_1 = law_bit_5(hash_1, 0.0);
  let smoothstep01_0 = law_smooth(0.25, 0.9, got_1);
  let noise2D_1 = rock_noise2((x_0 / 6.0),((y_0 / 6.0) + (k_0 * 7.0)), u32(403));
  let smoothstep01_1 = law_smooth((-0.6), 0.7, noise2D_1);
  let much_0 = (smoothstep01_0 * smoothstep01_1);
  if ((((much_0 <= 0.02) || (abs((z_0 - z0_0)) > 0.4)) || (fp_0 > 0.25))) {
    return;
  }
  let noise3D_0 = rock_noise3((x_0 / 0.11),(y_0 / 0.11),(z_0 / 0.09), u32(404));
  let wob_0 = (0.5 * noise3D_0);
  law_cell3D_23((x_0 / 0.42), (y_0 / 0.42), (0.5 + ((z_0 - z0_0) / 0.34)), (405 + (i32(k_0) & 63)));
  let was_1 = sample_0_id;
  let got_2 = law_bit_5(was_1, 0.0);
  if ((got_2 > (0.8 * much_0))) {
    return;
  }
  let was_2 = sample_0_id;
  let got_3 = law_bit_5(was_2, 10.0);
  let r_0 = (0.13 + (0.22 * got_3));
  let d_0 = ((sample_0_d1 + (0.16 * wob_0)) - r_0);
  let smoothstep01_2 = law_smooth(0.25, 0.08, fp_0);
  let smoothstep01_3 = law_smooth((0.02 + fp_0), ((-0.02) - fp_0), d_0);
  let f_0 = (smoothstep01_2 * smoothstep01_3);
  if ((f_0 <= 0.0)) {
    return;
  }
  let smoothstep01_4 = law_smooth((-0.03), (-0.09), d_0);
  law_over_17(vec3f(0.804235916, 0.79155355, 0.742869127), ((0.35 * f_0) * (1.0 - smoothstep01_4)));
  law_over_17(vec3f(0.0516688592, 0.0501828946, 0.0472005187), ((0.85 * f_0) * smoothstep01_4));
  let was_3 = made_18_a;
  let got_4 = law_mix_18(was_3, 0.28, (f_0 * smoothstep01_4));
  made_18_a = got_4;
  made_18_h = (made_18_h + (0.03 * f_0));
}
fn law_cell3D_23(x_0: f32, y_0: f32, z_0: f32, s_0: i32) {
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
        let got_0 = law_bit_5(hash3_0, 0.0);
        let X_0 = ((((i0_0 + p_0) + 0.5) + (0.62 * (got_0 - 0.5))) - x_0);
        let got_1 = law_bit_5(hash3_0, 10.0);
        let Y_0 = ((((j0_0 + q_0) + 0.5) + (0.62 * (got_1 - 0.5))) - y_0);
        let got_2 = law_bit_5(hash3_0, 20.0);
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
  sample_0_d1 = sqrt(max(was_0, 0.0));
  let was_1 = b_0;
  sample_0_d2 = sqrt(max(was_1, 0.0));
  sample_0_e = ((sample_0_d2 - sample_0_d1) * 0.5);
  let was_2 = ia_0;
  let hash_0 = law_hash(was_2, 1, 0, 7);
  sample_0_id = hash_0;
}
fn law_turf_24(c_0: vec3f, tall_0: f32, s_0: f32) {
  let x_0 = site_17_x;
  let y_0 = site_17_y;
  let fp_0 = site_17_fp;
  let fractalNoise2D_0 = law_fractalNoise2D_12(x_0, y_0, 3.0, 0.35, fp_0, s_0, 7.0);
  law_tint_13(c_0, (1.0 + (0.16 * fractalNoise2D_0)));
  made_18_a = 1.0;
  var l_0: f32 = (tall_0 * 1.1);
  var h_0: f32 = 0.0;
  var i_0: f32 = 0.0;
  loop {
    if (!(((i_0 < 4.0) && (l_0 > (2.0 * fp_0))))) { break; }
    law_cell2D_20((x_0 / l_0), (y_0 / l_0), (s_0 + i_0), 1.0);
    let was_0 = h_0;
    let was_1 = sample_0_id;
    let got_0 = law_bit_5(was_1, 0.0);
    let got_1 = law_sat_10((1.0 - (1.5 * sample_0_d1)));
    let smoothstep01_0 = law_smooth(2.0, 5.0, (l_0 / fp_0));
    h_0 = max(was_0, ((((tall_0 * (0.5 + (0.5 * got_0))) * got_1) * pow(max(0.7, 0.0), i_0)) * smoothstep01_0));
    continuing {
      i_0 = i_0 + 1.0;
      l_0 = (l_0 * 0.5);
    }
  }
  made_18_h = (made_18_h + h_0);
  let got_2 = law_sat_10(((h_0 / tall_0) * 1.6));
  let smoothstep01_1 = law_smooth(0.25, 1.0, ((2.0 * fp_0) / (tall_0 * 1.1)));
  let t_0 = ((0.62 + (0.55 * got_2)) + (0.22 * smoothstep01_1));
  made_18_r = (made_18_r * t_0);
  made_18_g = (made_18_g * t_0);
  made_18_b = (made_18_b * t_0);
}
fn law_rubble_25(D_0: f32, cover_0: f32, round_0: f32, flat_0: f32, s_0: f32, bedC_0: vec3f, small_0: f32) {
  let fp_0 = site_17_fp;
  law_tint_26(bedC_0);
  let was_0 = site_17_x;
  let was_1 = site_17_y;
  let fractalNoise2D_0 = law_fractalNoise2D_12(was_0, was_1, (4.0 * D_0), 0.7, fp_0, (s_0 + 3.0), 3.0);
  made_18_h = (made_18_h + (((0.1 * D_0) * fractalNoise2D_0) * 0.3));
  let was_2 = site_17_x;
  let was_3 = site_17_y;
  law_pack_27(was_2, was_3, D_0, max(small_0, (D_0 / pow(max(2.0, 0.0), max(0.0, floor(log2((D_0 / (1.3 * fp_0)))))))), cover_0, round_0, flat_0, fp_0, s_0, 1.08);
  let far_0 = max(0.0, (1.0 - (D_0 / (1.6 * fp_0))));
  made_18_a = 1.0;
  let smoothstep01_0 = law_smooth(0.3, 2.0, (fp_0 / small_0));
  let lost_0 = ((cover_0 * (0.5 + (0.5 * far_0))) * smoothstep01_0);
  let got_0 = law_sat_10(lost_0);
  law_over_21(vec3f(0.840539924, 0.812289011, 0.726682117), got_0, 0.92);
  if ((sample_3_h > 0.0)) {
    made_18_h = (made_18_h + sample_3_h);
    let id_0 = sample_3_id;
    let by_0 = clamp((i32(bitcast<u32>(id_0) >> u32(7)) % 3), 0, 2);
    let got_1 = law_bit_5(id_0, 0.0);
    let was_4 = site_17_x;
    let was_5 = site_17_y;
    let noise2D_0 = rock_noise2((was_4 / (0.2 * sample_3_D)),(was_5 / (0.6 * sample_3_D)), u32((id_0 & 1023)));
    let t_0 = ((1.0 + (0.34 * (got_1 - 0.5))) + (0.1 * noise2D_0));
    let picked_0 = LAW_TABLE_1[by_0];
    let was_6 = sample_3_r;
    let smoothstep01_1 = law_smooth(1.0, 0.5, was_6);
    law_tint_13(picked_0, (t_0 * (0.8 + (0.2 * smoothstep01_1))));
    let picked_1 = LAW_TABLE_2[by_0];
    if ((picked_1 != 0.0)) {
      let picked_2 = LAW_TABLE_2[by_0];
      let got_2 = law_bit_5(id_0, 10.0);
      let square_0 = got_2;
      law_stain_14(((picked_2 * 0.6) * (square_0 * square_0)));
    }
    let picked_3 = LAW_TABLE_3[by_0];
    if ((picked_3 != 0.0)) {
      let picked_4 = LAW_TABLE_3[by_0];
      let got_3 = law_bit_5(id_0, 20.0);
      law_stain_15(((0.35 * picked_4) * got_3));
    }
    let was_7 = site_17_x;
    let was_8 = site_17_y;
    let fractalNoise2D_1 = law_fractalNoise2D_12(was_7, was_8, (0.5 * sample_3_D), 0.8, fp_0, (s_0 + 9.0), 5.0);
    let was_9 = sample_3_r;
    let smoothstep01_2 = law_smooth(1.0, 0.6, was_9);
    made_18_h = (made_18_h + (((0.03 * sample_3_D) * fractalNoise2D_1) * smoothstep01_2));
    let picked_5 = LAW_TABLE_4[by_0];
    made_18_a = min(1.0, (picked_5 + 0.15));
  }
}
fn law_tint_26(c_0: vec3f) {
  made_18_r = c_0.x;
  made_18_g = c_0.y;
  made_18_b = c_0.z;
}
fn law_pack_27(x_0: f32, y_0: f32, D_0: f32, small_0: f32, cover_0: f32, round_0: f32, flat_0: f32, fp_0: f32, s_0: f32, grow_0: f32) {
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
    let stone_0 = law_stone_28((x_0 + ((k_0 * 3.7) * D_0)), (y_0 - ((k_0 * 1.9) * D_0)), was_0, (cover_0 * pow(max(grow_0, 0.0), k_0)), round_0, flat_0, (s_0 + (31.0 * k_0)));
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
fn law_stone_28(x_0: f32, y_0: f32, D_0: f32, cover_0: f32, round_0: f32, flat_0: f32, s_0: f32) -> f32 {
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
      let got_0 = law_bit_5(hash_0, 20.0);
      if ((got_0 > cover_0)) {
        continue;
      }
      let hash_1 = law_hash(hash_0, 5, 0, i32(s_0));
      let got_1 = law_bit_5(hash_1, 0.0);
      let R_0 = ((0.5 * D_0) * (0.55 + (0.45 * got_1)));
      let got_2 = law_bit_5(hash_0, 0.0);
      let px_0 = ((((((X_0 - i0_0) - p_0) - 0.5) - (0.7 * (got_2 - 0.5))) * g_0) / R_0);
      let got_3 = law_bit_5(hash_0, 10.0);
      let py_0 = ((((((Y_0 - j0_0) - q_0) - 0.5) - (0.7 * (got_3 - 0.5))) * g_0) / R_0);
      if ((((px_0 * px_0) + (py_0 * py_0)) > 2.2)) {
        continue;
      }
      let got_4 = law_bit_5(hash_1, 10.0);
      let a_0 = (got_4 * 6.283);
      let c_0 = cos(a_0);
      let n_0 = sin(a_0);
      let got_5 = law_bit_5(hash_1, 20.0);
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
        let got_6 = law_mix_18(was_0, was_1, round_0);
        r_0 = got_6;
      }
      if ((r_0 >= 1.0)) {
        continue;
      }
      let hash_3 = law_hash(hash_1, 2, 0, 3);
      let got_7 = law_bit_5(hash_3, 0.0);
      let hash_4 = law_hash(hash_1, 2, 0, 3);
      let got_8 = law_bit_5(hash_4, 10.0);
      let tilt_0 = (((1.0 - round_0) * 0.35) * (((got_7 - 0.5) * u_0) + ((got_8 - 0.5) * v_0)));
      let got_9 = law_mix_18((min(1.0, ((1.0 - r_0) * 3.2)) * (0.8 + tilt_0)), sqrt(max((1.0 - (r_0 * r_0)), 0.0)), (0.35 + (0.65 * round_0)));
      let got_10 = law_bit_5(hash_1, 5.0);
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
fn law_wetted_29(dry_0: f32, wet_0: f32) -> f32 {
  let got_0 = law_wetter_30(dry_0);
  let got_1 = law_mix_18(dry_0, got_0, wet_0);
  return got_1;
}
fn law_wetter_30(r_0: f32) -> f32 {
  return (r_0 / ((1.777 * (1.0 - r_0)) + r_0));
}
fn law_part_31(x_0: f32, y_0: f32, fp_0: f32) -> f32 {
  let got_0 = law_chalkEdge_32(x_0, y_0);
  let d_0 = (got_0 - 7.0);
  var one_0: f32;
  if ((d_0 > 0.0)) {
    let smoothstep01_0 = law_smooth((-1.0), 7.0, d_0);
    let fractalNoise2D_0 = law_fractalNoise2D_12(x_0, y_0, 60.0, 0.9, fp_0, 384.0, 4.0);
    one_0 = ((((64.0 * smoothstep01_0) + (0.1 * min((d_0 + 7.0), 260.0))) + (1.4 * fractalNoise2D_0)) + 0.0);
  } else {
    let noise2D_0 = rock_noise2((y_0 / 14.0),(x_0 / 14.0), u32(385));
    let smoothstep01_1 = law_smooth((-24.0), 0.0, (d_0 + (5.0 * noise2D_0)));
    let fractalNoise2D_1 = law_fractalNoise2D_12(x_0, y_0, 9.0, 0.8, fp_0, 386.0, 5.0);
    one_0 = (((-2.4) + (5.2 * smoothstep01_1)) + (0.4 * fractalNoise2D_1));
  }
  return one_0;
}
fn law_chalkEdge_32(x_0: f32, y_0: f32) -> f32 {
  let noise2D_0 = rock_noise2((y_0 / 95.0),1.0, u32(381));
  let noise2D_1 = rock_noise2((y_0 / 31.0),(x_0 / 60.0), u32(382));
  let noise2D_2 = rock_noise2((y_0 / 9.0),(x_0 / 20.0), u32(383));
  return ((((((-x_0) - 34.0) + (0.1 * (y_0 - 60.0))) + (17.0 * noise2D_0)) + (5.0 * noise2D_1)) + (1.6 * noise2D_2));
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
  made_18_metal = 0;
  made_18_day = 0;
  law_part_0();
  let sent = vec3f(law_wetted_29(made_18_r, made_18_wet), law_wetted_29(made_18_g, made_18_wet), law_wetted_29(made_18_b, made_18_wet));
  return LawMatter(sent, made_18_h, made_18_a, made_18_f0, made_18_wet, made_18_soft, made_18_open, made_18_lost);
}
const LAW_FINEST_M = 0.041420076397918976;
const LAW_LIFT_M = 60.0;
fn lawBase(x: f32, y: f32, fp: f32) -> f32 { return law_part_31(x, y, fp); }
