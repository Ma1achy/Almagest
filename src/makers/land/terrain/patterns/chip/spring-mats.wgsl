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
var<private> sample_0_d1: f32;
var<private> sample_0_d2: f32;
var<private> sample_0_e: f32;
var<private> sample_0_id: i32;
var<private> sample_0_id2: i32;
var<private> sample_0_cx: f32;
var<private> sample_0_cy: f32;
var<private> sample_4_id: i32;
var<private> sample_4_t: f32;
var<private> sample_4_e: f32;
var<private> mats_9_w: array<f32, 5>;
var<private> mats_9_all: f32;
var<private> kept_10_h: f32;
var<private> kept_10_wet: f32;
var<private> kept_10_a: f32;
var<private> kept_10_r: f32;
var<private> kept_10_g: f32;
var<private> kept_10_b: f32;
var<private> sample_3_h: f32;
var<private> sample_3_id: i32;
var<private> sample_3_D: f32;
var<private> sample_3_r: f32;
var<private> sample_2_h: f32;
var<private> sample_2_r: f32;
var<private> sample_2_id: i32;
var<private> out_19_h: f32;
var<private> out_19_r: f32;
var<private> out_19_g: f32;
var<private> out_19_b: f32;
var<private> out_19_a: i32;
var<private> out_19_f0: f32;
var<private> out_19_wet: i32;
var<private> out_19_soft: i32;
var<private> out_19_open: i32;
var<private> out_19_lost: i32;
var<private> out_19_metal: i32;
var<private> out_19_day: i32;
var<private> kept_10_f0: f32;
var<private> kept_10_soft: f32;
var<private> kept_10_open: f32;
var<private> kept_10_lost: f32;
var<private> kept_10_metal: f32;
var<private> kept_10_day: i32;
fn law_part_0() {
  law_poolMatter_1();
}
fn law_poolMatter_1() {
  let x_0 = site_17_x;
  let y_0 = site_17_y;
  let fp_0 = site_17_fp;
  let got_0 = law_rim_2(x_0, y_0);
  if ((got_0 < 0.0)) {
    let i_0 = (-got_0);
    law_sinter_3(79.0, 0.0, 211.0);
    made_18_wet = 0.0;
    let smoothstep01_0 = law_smooth(1.5, 6.6, i_0);
    let was_0 = site_17_slope;
    let noise2D_0 = rock_noise2((x_0 / 1.7),(y_0 / 1.7), u32(42));
    let smoothstep01_1 = law_smooth((-0.2), 0.5, (was_0 + (0.35 * noise2D_0)));
    law_over_14(vec3f(0.691902413, 0.596990733, 0.227677049), ((0.75 * smoothstep01_0) * smoothstep01_1), 0.95);
    let smoothstep01_2 = law_smooth(1.0, 0.0, i_0);
    law_over_14(vec3f(0.706090006, 0.670950322, 0.570775119), (0.3 * smoothstep01_2), 1.0);
    let noise2D_1 = rock_noise2((x_0 / 0.8),(y_0 / 0.8), u32(43));
    let smoothstep01_3 = law_smooth(0.7, 0.1, (i_0 + (0.35 * noise2D_1)));
    law_mats_17(73.0);
    if ((mats_9_all > 0.0)) {
      law_over_20(vec3f(0.5, 0.42, 0.133333333), ((0.45 * smoothstep01_3) * mats_9_all));
    }
    return;
  }
  let D_0 = length(vec2f((x_0 - 0.0), (y_0 - 52.0)));
  let ca_0 = ((x_0 - 0.0) / D_0);
  let sa_0 = ((y_0 - 52.0) / D_0);
  let an_0 = atan2(sa_0, ca_0);
  let braid_0 = law_braid_21(got_0, ca_0, sa_0, 57.0, 4.94, fp_0, 71.0);
  let noise3D_0 = rock_noise3((ca_0 * 3.3),(sa_0 * 3.3),((got_0 / 34.0) * 1.5), u32(72));
  let smoothstep01_4 = law_smooth(21.08, 3.4, (got_0 + (7.48 * noise3D_0)));
  let noise3D_1 = rock_noise3((ca_0 * 4.0),(sa_0 * 4.0),(got_0 / 34.0), u32(73));
  let smoothstep01_5 = law_smooth(42.5, 20.4, ((got_0 * (1.0 - (0.35 * cos((an_0 - 0.35))))) + (6.8 * noise3D_1)));
  let got_1 = law_sat_10((max(smoothstep01_4, (braid_0 * 1.15)) * smoothstep01_5));
  let T_0 = (79.0 - (61.0 * (1.0 - exp(((-got_0) / (34.0 * (0.3 + (0.55 * braid_0))))))));
  let smoothstep01_6 = law_smooth(20.4, 51.0, got_0);
  law_sinter_22(T_0, got_1, 211.0, (smoothstep01_6 * (1.0 - got_1)));
  let fractalNoise2D_0 = law_fractalNoise2D_12(x_0, y_0, 14.0, 0.5, fp_0, 74.0, 5.0);
  let smoothstep01_7 = law_smooth(37.4, 57.8, (got_0 + (9.0 * fractalNoise2D_0)));
  if ((smoothstep01_7 > 0.0)) {
    kept_10_h = 0.0;
    kept_10_wet = 0.0;
    kept_10_a = 1.0;
    law_meadow_23(311.0);
    law_lay_33(smoothstep01_7);
  }
}
fn law_rim_2(x_0: f32, y_0: f32) -> f32 {
  let dx_0 = (x_0 - 0.0);
  let dy_0 = (y_0 - 52.0);
  let d_0 = select(0.000001, length(vec2f(dx_0, dy_0)), (length(vec2f(dx_0, dy_0)) != 0.0));
  let a_0 = (dx_0 / d_0);
  let b_0 = (dy_0 / d_0);
  let noise2D_0 = rock_noise2(((a_0 * 1.1) + 3.0),(b_0 * 1.1), u32(11));
  let noise2D_1 = rock_noise2(((a_0 * 3.0) + 1.0),(b_0 * 3.0), u32(12));
  let noise2D_2 = rock_noise2((a_0 * 8.0),(b_0 * 8.0), u32(13));
  let noise2D_3 = rock_noise2((a_0 * 22.0),(b_0 * 22.0), u32(14));
  return (d_0 - (38.0 * ((((1.0 + (0.13 * noise2D_0)) + (0.055 * noise2D_1)) + (0.028 * noise2D_2)) + (0.012 * noise2D_3))));
}
fn law_sinter_3(temp_0: f32, film_0: f32, s_0: f32) {
  let x_0 = site_17_x;
  let y_0 = site_17_y;
  let fp_0 = site_17_fp;
  law_rock_4(s_0, 0.8);
  let fractalNoise2D_0 = law_fractalNoise2D_12(x_0, y_0, 2.4, 0.4, fp_0, (s_0 + 1.0), 7.0);
  law_tint_13(vec3f(0.706090006, 0.670950322, 0.570775119), (0.8 + (0.08 * fractalNoise2D_0)));
  law_over_14(vec3f(0.494828808, 0.433236773, 0.345388254), 0.0, 1.0);
  let fractalNoise2D_1 = law_fractalNoise2D_12(x_0, y_0, 1.1, 0.5, fp_0, (s_0 + 2.0), 6.0);
  let smoothstep01_0 = law_smooth(0.4, 1.6, fractalNoise2D_1);
  law_stain_16((0.1 * smoothstep01_0));
  let noise2D_0 = rock_noise2((x_0 / 1.7),(y_0 / 1.7), u32(i32((s_0 + 3.0))));
  let smoothstep01_1 = law_smooth((-0.5), 0.8, noise2D_0);
  let wart_0 = (smoothstep01_1 * (1.0 - (0.8 * film_0)));
  var l_0: f32 = 0.045;
  var i_0: f32 = 0.0;
  loop {
    if (!(((i_0 < 3.0) && (l_0 > (2.0 * fp_0))))) { break; }
    let noise2D_1 = rock_noise2((x_0 / l_0),(y_0 / l_0), u32(i32((s_0 + 8.0))));
    law_cell2D_8(((x_0 / l_0) + (0.3 * noise2D_1)), (y_0 / l_0), ((s_0 + 4.0) + i_0), 1.0);
    let got_0 = law_sat_10((1.0 - ((2.6 * sample_0_d1) * sample_0_d1)));
    let was_0 = sample_0_id;
    let got_1 = law_bit_7(was_0, 0.0);
    let smoothstep01_2 = law_smooth(2.0, 4.0, (l_0 / fp_0));
    made_18_h = (made_18_h + (((((wart_0 * l_0) * 0.34) * sqrt(max(got_0, 0.0))) * (0.4 + (0.6 * got_1))) * smoothstep01_2));
    let was_1 = sample_0_e;
    let smoothstep01_3 = law_smooth(0.12, 0.0, was_1);
    let t_0 = (1.0 - ((0.13 * wart_0) * smoothstep01_3));
    made_18_r = (made_18_r * t_0);
    made_18_g = (made_18_g * t_0);
    made_18_b = (made_18_b * t_0);
    continuing {
      i_0 = i_0 + 1.0;
      l_0 = (l_0 * 0.4);
    }
  }
  if (((film_0 > 0.02) && (site_17_slope > 0.002))) {
    let d_0 = ((site_17_z * 0.0) + (((x_0 * site_17_gx) + (y_0 * site_17_gy)) / select(1.0, site_17_slope, (site_17_slope != 0.0))));
    if ((0.07 > (2.5 * fp_0))) {
      let noise2D_2 = rock_noise2((x_0 / 0.17),(y_0 / 0.17), u32(i32((s_0 + 11.0))));
      let X_0 = ((x_0 / 0.07) + (0.7 * noise2D_2));
      let noise2D_3 = rock_noise2(((x_0 / 0.17) + 5.0),(y_0 / 0.17), u32(i32((s_0 + 12.0))));
      let Y_0 = ((y_0 / 0.07) + (0.7 * noise2D_3));
      law_cell2D_8(X_0, Y_0, (s_0 + 13.0), 1.0);
      let smoothstep01_4 = law_smooth(2.5, 5.0, (0.07 / fp_0));
      made_18_h = (made_18_h + (((0.006 * film_0) * exp(((-sample_0_e) * 9.0))) * smoothstep01_4));
    }
  }
  let fractalNoise2D_2 = law_fractalNoise2D_12(x_0, y_0, 9.0, 0.7, max(fp_0, 0.1), (s_0 + 20.0), 6.0);
  law_mats_17((temp_0 + (3.0 * fractalNoise2D_2)));
  let was_2 = mats_9_all;
  let fractalNoise2D_3 = law_fractalNoise2D_12(x_0, y_0, 0.5, 0.45, fp_0, (s_0 + 22.0), 7.0);
  let smoothstep01_5 = law_smooth(0.05, 0.45, (film_0 + (0.22 * fractalNoise2D_3)));
  let hide_0 = (was_2 * smoothstep01_5);
  if ((hide_0 > 0.01)) {
    let fractalNoise2D_4 = law_fractalNoise2D_12(x_0, y_0, 0.7, 0.35, fp_0, (s_0 + 23.0), 8.0);
    let was_3 = mats_9_w;
    law_overAll_18(was_3, (0.96 * hide_0), (0.84 * exp((0.3 * fractalNoise2D_4))));
    if ((0.035 > (2.0 * fp_0))) {
      let noise2D_4 = rock_noise2((x_0 / 0.06),(y_0 / 0.06), u32(i32(s_0)));
      let fractalNoise2D_5 = law_fractalNoise2D_12((x_0 + (0.02 * noise2D_4)), y_0, 0.105, 0.75, fp_0, (s_0 + 24.0), 6.0);
      let was_4 = made_18_h;
      let got_2 = law_mix_15(was_4, (((0.25 * made_18_h) + (0.0065 * (1.0 - min(1.0, abs(fractalNoise2D_5))))) + (0.004 * fractalNoise2D_5)), hide_0);
      made_18_h = got_2;
      if ((0.022 > (2.5 * fp_0))) {
        law_cell2D_8((x_0 / 0.022), (y_0 / 0.022), (s_0 + 25.0), 1.0);
        let was_5 = sample_0_id;
        let got_3 = law_bit_7(was_5, 0.0);
        if (((got_3 > 0.86) && (sample_0_d1 < 0.34))) {
          let square_0 = (sample_0_d1 / 0.34);
          made_18_h = (made_18_h + ((0.005 * hide_0) * sqrt(max((1.0 - (square_0 * square_0)), 0.0))));
          law_over_20(vec3f(0.706090006, 0.670950322, 0.570775119), (0.25 * hide_0));
        }
      }
    }
    let fractalNoise2D_6 = law_fractalNoise2D_12(x_0, y_0, 0.33, 0.3, fp_0, (s_0 + 27.0), 6.0);
    let smoothstep01_6 = law_smooth(1.5, 2.1, fractalNoise2D_6);
    law_over_14(vec3f(0.706090006, 0.670950322, 0.570775119), ((0.8 * hide_0) * smoothstep01_6), 0.95);
  }
  let was_6 = made_18_wet;
  let got_4 = law_sat_10((film_0 * 1.6));
  made_18_wet = max(was_6, got_4);
  let got_5 = law_mix_15(0.6, 0.3, film_0);
  made_18_a = got_5;
}
fn law_rock_4(s_0: f32, big_0: f32) {
  let fp_0 = site_17_fp;
  let x_0 = site_17_x;
  let y_0 = site_17_y;
  let z_0 = site_17_z;
  let zc_0 = site_17_at;
  var h_0: f32 = 0.0;
  var tone_0: f32 = 0.0;
  var gap_0: f32 = 1.0;
  var age_0: f32 = 1.0;
  var glossy_0: f32 = 0.6;
  var edge_0: f32 = 9.0;
  var lost_0: f32 = 0.012;
  let wall_0 = (site_17_slope > 0.8);
  let L1_0 = (0.288 * big_0);
  let L_0 = (0.24 * big_0);
  if ((L_0 > (2.5 * fp_0))) {
    let smoothstep01_0 = law_smooth(2.5, 5.0, (L_0 / fp_0));
    var l_0: f32 = L_0;
    var a_0: f32 = (0.01 * big_0);
    var i_0: f32 = 0.0;
    loop {
      if (!(((i_0 < 4.0) && (l_0 > (2.5 * fp_0))))) { break; }
      law_cells_5(wall_0, ((x_0 / l_0) + (i_0 * 3.3)), (y_0 / l_0), (z_0 / l_0), ((s_0 + 50.0) + i_0));
      let was_0 = sample_0_id;
      let got_0 = law_bit_7(was_0, 0.0);
      let e_0 = (sample_0_e * l_0);
      let o_0 = select(0, 1, (got_0 > 0.35));
      let smoothstep01_1 = law_smooth(0.0, max((0.12 * a_0), fp_0), e_0);
      h_0 = (h_0 + ((((smoothstep01_0 * a_0) * f32(o_0)) * (0.5 + got_0)) * smoothstep01_1));
      if ((i_0 < 2.0)) {
        let was_1 = gap_0;
        let smoothstep01_2 = law_smooth(0.0, (0.006 + fp_0), e_0);
        gap_0 = min(was_1, (1.0 - (((1.0 - smoothstep01_2) * 0.006) / (0.006 + fp_0))));
        let was_2 = edge_0;
        edge_0 = min(was_2, e_0);
        let was_3 = sample_0_id;
        let got_1 = law_bit_7(was_3, 10.0);
        tone_0 = (tone_0 + (0.1 * (got_1 - 0.5)));
        let was_4 = age_0;
        let was_5 = sample_0_id;
        let got_2 = law_bit_7(was_5, 5.0);
        age_0 = min(was_4, (0.3 + got_2));
      }
      continuing {
        i_0 = i_0 + 1.0;
        l_0 = (l_0 * 0.55);
        a_0 = (a_0 * 0.55);
      }
    }
  } else {
    gap_0 = (1.0 - (0.0009 / L_0));
    lost_0 = (lost_0 + 0.00347222222);
  }
  let L_1 = (0.03 * big_0);
  let noise2D_0 = rock_noise2((x_0 / (6.0 * L_1)),(y_0 / (6.0 * L_1)), u32(i32((s_0 + 20.0))));
  var zz_0: f32 = (((z_0 + (0.0 * x_0)) + (0.0 * y_0)) + ((0.12 * L_1) * noise2D_0));
  let was_6 = site_17_slope;
  let vis_0 = max((fp_0 * min(((was_6 + 0.0) + 0.05), 1.0)), 0.000001);
  if ((L_1 > (1.5 * vis_0))) {
    let was_7 = zz_0;
    law_bed_9(was_7, L_1, (s_0 + 23.0));
    var id_0: i32 = sample_4_id;
    let smoothstep01_3 = law_smooth(1.5, 4.0, (L_1 / vis_0));
    let was_8 = id_0;
    let got_3 = law_bit_7(was_8, 10.0);
    let was_9 = id_0;
    let got_4 = law_bit_7(was_9, 0.0);
    tone_0 = (tone_0 + (((smoothstep01_3 * 0.05) * (got_4 - 0.5)) * 1.5));
    let was_10 = sample_4_e;
    let smoothstep01_4 = law_smooth(0.1, 0.0, was_10);
    let got_5 = law_sat_10((0.25 + site_17_slope));
    h_0 = (h_0 + ((((smoothstep01_3 * 0.004) * big_0) * (((got_3 - 0.5) * 1.6) - (smoothstep01_4 * 0.7))) * got_5));
    if ((site_17_slope > 0.4)) {
      let was_11 = gap_0;
      let was_12 = sample_4_e;
      let smoothstep01_5 = law_smooth(0.05, 0.0, was_12);
      gap_0 = min(was_11, (1.0 - ((0.35 * smoothstep01_3) * smoothstep01_5)));
    }
  }
  var one_0: f32;
  if (wall_0) {
    let fractalNoise3D_0 = law_fractalNoise3D_11(x_0, y_0, z_0, min(L1_0, 9.0), 0.8, fp_0, (s_0 + 1.0), 8.0);
    one_0 = fractalNoise3D_0;
  } else {
    let fractalNoise2D_0 = law_fractalNoise2D_12(x_0, y_0, L1_0, 0.8, fp_0, (s_0 + 1.0), 8.0);
    one_0 = fractalNoise2D_0;
  }
  h_0 = (h_0 + (((0.006 * pow(max(L1_0, 0.0), 0.8)) * 0.55) * one_0));
  let smoothstep01_6 = law_smooth(0.0004, 0.02, fp_0);
  lost_0 = (lost_0 + ((0.15 * smoothstep01_6) * 0.1));
  let noise3D_0 = rock_noise3((x_0 / (0.9 * L1_0)),(y_0 / (0.9 * L1_0)),(zc_0 / (0.9 * L1_0)), u32(i32((s_0 + 5.0))));
  let fractalNoise3D_1 = law_fractalNoise3D_11(x_0, y_0, zc_0, (0.22 * L1_0), 0.25, fp_0, (s_0 + 15.0), 4.0);
  law_tint_13(vec3f(0.752843228, 0.720775465, 0.62012748), max(0.3, ((1.0 + tone_0) + (0.05 * ((0.9 * noise3D_0) + (0.6 * fractalNoise3D_1))))));
  let hollow_0 = lawHollow(max(0.5, (60.0 * fp_0)));
  let got_6 = law_sat_10((0.5 + (4.0 * hollow_0)));
  let got_7 = law_sat_10((0.45 + (0.7 * site_17_nz)));
  let fractalNoise3D_2 = law_fractalNoise3D_11(x_0, y_0, (0.75 * zc_0), (1.3 * L1_0), 0.55, fp_0, (s_0 + 7.0), 5.0);
  if ((edge_0 < (0.05 * L1_0))) {
    let was_13 = edge_0;
    let smoothstep01_7 = law_smooth((0.2 * L1_0), (0.02 * L1_0), fp_0);
    let t_0 = (((1.0 - (was_13 / (0.05 * L1_0))) * smoothstep01_7) * 0.04);
    made_18_r = (made_18_r * (1.0 + t_0));
    made_18_g = (made_18_g * (1.0 + t_0));
    made_18_b = (made_18_b * (1.0 + t_0));
  }
  made_18_open = (made_18_open * (1.0 - (0.7 * (1.0 - gap_0))));
  made_18_h = (made_18_h + h_0);
  made_18_a = glossy_0;
  made_18_f0 = 0.04;
  let was_14 = made_18_lost;
  let was_15 = lost_0;
  made_18_lost = max(was_14, was_15);
}
fn law_cells_5(wall_0: bool, x_0: f32, y_0: f32, z_0: f32, s_0: f32) {
  if (wall_0) {
    law_cell3D_6(x_0, y_0, z_0, s_0);
  } else {
    law_cell2D_8(x_0, y_0, s_0, 0.95);
  }
}
fn law_cell3D_6(x_0: f32, y_0: f32, z_0: f32, s_0: f32) {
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
  sample_0_d1 = sqrt(max(was_0, 0.0));
  let was_1 = b_0;
  sample_0_d2 = sqrt(max(was_1, 0.0));
  sample_0_e = ((sample_0_d2 - sample_0_d1) * 0.5);
  let was_2 = ia_0;
  let hash_0 = law_hash(was_2, 1, 0, 7);
  sample_0_id = hash_0;
}
fn law_bit_7(h_0: i32, k_0: f32) -> f32 {
  return (f32((i32(bitcast<u32>(h_0) >> u32(i32(k_0))) & 1023)) / 1023.0);
}
fn law_cell2D_8(x_0: f32, y_0: f32, s_0: f32, j_0: f32) {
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
fn law_bed_9(z_0: f32, L_0: f32, s_0: f32) {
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
fn law_over_14(c_0: vec3f, t_0: f32, m_0: f32) {
  let was_0 = made_18_r;
  let got_0 = law_mix_15(was_0, (c_0.x * m_0), t_0);
  made_18_r = got_0;
  let was_1 = made_18_g;
  let got_1 = law_mix_15(was_1, (c_0.y * m_0), t_0);
  made_18_g = got_1;
  let was_2 = made_18_b;
  let got_2 = law_mix_15(was_2, (c_0.z * m_0), t_0);
  made_18_b = got_2;
}
fn law_mix_15(a_0: f32, b_0: f32, t_0: f32) -> f32 {
  return (a_0 + ((b_0 - a_0) * t_0));
}
fn law_stain_16(t_0: f32) {
  if ((t_0 <= 0.0)) {
    return;
  }
  made_18_r = (made_18_r * exp(((-t_0) * 1.12701176)));
  made_18_g = (made_18_g * exp(((-t_0) * 1.60943791)));
  made_18_b = (made_18_b * exp(((-t_0) * 2.83021784)));
}
fn law_mats_17(T_0: f32) {
  var s_0: f32 = 0.0;
  loop {
    {
      let smoothstep01_0 = law_smooth(74.0, 71.0, T_0);
      let smoothstep01_1 = law_smooth(61.0, 66.0, T_0);
      mats_9_w[0] = (smoothstep01_0 * smoothstep01_1);
      s_0 = (s_0 + mats_9_w[0]);
    }
    {
      let smoothstep01_2 = law_smooth(67.0, 62.0, T_0);
      let smoothstep01_3 = law_smooth(48.0, 54.0, T_0);
      mats_9_w[1] = (smoothstep01_2 * smoothstep01_3);
      s_0 = (s_0 + mats_9_w[1]);
    }
    {
      let smoothstep01_4 = law_smooth(56.0, 50.0, T_0);
      let smoothstep01_5 = law_smooth(40.0, 45.0, T_0);
      mats_9_w[2] = (smoothstep01_4 * smoothstep01_5);
      s_0 = (s_0 + mats_9_w[2]);
    }
    {
      let smoothstep01_6 = law_smooth(47.0, 41.0, T_0);
      let smoothstep01_7 = law_smooth(30.0, 36.0, T_0);
      mats_9_w[3] = (smoothstep01_6 * smoothstep01_7);
      s_0 = (s_0 + mats_9_w[3]);
    }
    {
      let smoothstep01_8 = law_smooth(37.0, 32.0, T_0);
      let smoothstep01_9 = law_smooth(17.0, 24.0, T_0);
      mats_9_w[4] = (smoothstep01_8 * smoothstep01_9);
      s_0 = (s_0 + mats_9_w[4]);
    }
    break;
  }
  mats_9_all = min(1.0, (s_0 * 1.1));
  if ((s_0 > 0.0)) {
    loop {
      {
        mats_9_w[0] = (mats_9_w[0] / s_0);
      }
      {
        mats_9_w[1] = (mats_9_w[1] / s_0);
      }
      {
        mats_9_w[2] = (mats_9_w[2] / s_0);
      }
      {
        mats_9_w[3] = (mats_9_w[3] / s_0);
      }
      {
        mats_9_w[4] = (mats_9_w[4] / s_0);
      }
      break;
    }
  }
}
fn law_overAll_18(weights_0: array<f32, 5>, t_0: f32, m_0: f32) {
  var sent_0: vec3f = vec3f(0.0, 0.0, 0.0);
  var part_0: array<f32, 8> = array<f32, 8>(0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0);
  let weight_0 = weights_0[0];
  loop {
    {
      sent_0.x = (sent_0.x + (weight_0 * 0.5));
    }
    {
      sent_0.y = (sent_0.y + (weight_0 * 0.42));
    }
    {
      sent_0.z = (sent_0.z + (weight_0 * 0.133333333));
    }
    break;
  }
  let weight_1 = weights_0[1];
  loop {
    {
      sent_0.x = (sent_0.x + (weight_1 * 0.363));
    }
    {
      sent_0.y = (sent_0.y + (weight_1 * 0.18));
    }
    {
      sent_0.z = (sent_0.z + (weight_1 * 0.0583333333));
    }
    break;
  }
  let weight_2 = weights_0[2];
  loop {
    {
      sent_0.x = (sent_0.x + (weight_2 * 0.179));
    }
    {
      sent_0.y = (sent_0.y + (weight_2 * 0.085));
    }
    {
      sent_0.z = (sent_0.z + (weight_2 * 0.0413333333));
    }
    break;
  }
  let weight_3 = weights_0[3];
  loop {
    {
      sent_0.x = (sent_0.x + (weight_3 * 0.09));
    }
    {
      sent_0.y = (sent_0.y + (weight_3 * 0.06));
    }
    {
      sent_0.z = (sent_0.z + (weight_3 * 0.0348));
    }
    break;
  }
  let weight_4 = weights_0[4];
  loop {
    {
      sent_0.x = (sent_0.x + (weight_4 * 0.064));
    }
    {
      sent_0.y = (sent_0.y + (weight_4 * 0.105));
    }
    {
      sent_0.z = (sent_0.z + (weight_4 * 0.0384));
    }
    break;
  }
  let was_0 = made_18_r;
  let got_0 = law_mix_15(was_0, (sent_0.x * m_0), t_0);
  made_18_r = got_0;
  let was_1 = made_18_g;
  let got_1 = law_mix_15(was_1, (sent_0.y * m_0), t_0);
  made_18_g = got_1;
  let was_2 = made_18_b;
  let got_2 = law_mix_15(was_2, (sent_0.z * m_0), t_0);
  made_18_b = got_2;
  loop {
    {
      let was_3 = part_0[0];
      let got_3 = law_mix_19(was_3, t_0);
    }
    {
      let was_4 = part_0[1];
      let got_4 = law_mix_19(was_4, t_0);
    }
    {
      let was_5 = part_0[2];
      let got_5 = law_mix_19(was_5, t_0);
    }
    {
      let was_6 = part_0[3];
      let got_6 = law_mix_19(was_6, t_0);
    }
    {
      let was_7 = part_0[4];
      let got_7 = law_mix_19(was_7, t_0);
    }
    {
      let was_8 = part_0[5];
      let got_8 = law_mix_19(was_8, t_0);
    }
    {
      let was_9 = part_0[6];
      let got_9 = law_mix_19(was_9, t_0);
    }
    {
      let was_10 = part_0[7];
      let got_10 = law_mix_19(was_10, t_0);
    }
    break;
  }
}
fn law_mix_19(b_0: f32, t_0: f32) -> f32 {
  return (0.0 + ((b_0 - 0.0) * t_0));
}
fn law_over_20(c_0: vec3f, t_0: f32) {
  let was_0 = made_18_r;
  let got_0 = law_mix_15(was_0, c_0.x, t_0);
  made_18_r = got_0;
  let was_1 = made_18_g;
  let got_1 = law_mix_15(was_1, c_0.y, t_0);
  made_18_g = got_1;
  let was_2 = made_18_b;
  let got_2 = law_mix_15(was_2, c_0.z, t_0);
  made_18_b = got_2;
}
fn law_braid_21(u_0: f32, a_0: f32, b_0: f32, R_0: f32, L_0: f32, fp_0: f32, s_0: f32) -> f32 {
  var o_0: f32 = 0.0;
  var k_0: f32 = 0.0;
  var l_0: f32 = L_0;
  var m_0: f32 = 1.0;
  loop {
    if (!(((k_0 < 4.0) && (l_0 > (2.0 * fp_0))))) { break; }
    let X_0 = (a_0 * R_0);
    let Y_0 = (b_0 * R_0);
    let noise3D_0 = rock_noise3((u_0 / (3.4 * l_0)),(X_0 / (2.4 * l_0)),(Y_0 / (2.4 * l_0)), u32(i32((s_0 + k_0))));
    let noise3D_1 = rock_noise3((u_0 / (1.2 * l_0)),(X_0 / l_0),(Y_0 / l_0), u32(i32(((s_0 + 10.0) + k_0))));
    let w_0 = ((((0.6 * l_0) * noise3D_0) + ((0.22 * l_0) * noise3D_1)) / R_0);
    let noise3D_2 = rock_noise3((u_0 / (9.0 * l_0)),((X_0 - (Y_0 * w_0)) / l_0),((Y_0 + (X_0 * w_0)) / l_0), u32(i32(((s_0 + 20.0) + k_0))));
    let v_0 = abs(noise3D_2);
    let was_0 = o_0;
    let was_1 = m_0;
    let smoothstep01_0 = law_smooth(0.6, 0.05, v_0);
    o_0 = max(was_0, (was_1 * smoothstep01_0));
    continuing {
      k_0 = k_0 + 1.0;
      l_0 = (l_0 * 0.46);
      m_0 = (m_0 * 0.82);
    }
  }
  return o_0;
}
fn law_sinter_22(temp_0: f32, film_0: f32, s_0: f32, dry_0: f32) {
  let x_0 = site_17_x;
  let y_0 = site_17_y;
  let fp_0 = site_17_fp;
  law_rock_4(s_0, 0.8);
  let fractalNoise2D_0 = law_fractalNoise2D_12(x_0, y_0, 2.4, 0.4, fp_0, (s_0 + 1.0), 7.0);
  law_tint_13(vec3f(0.706090006, 0.670950322, 0.570775119), (0.8 + (0.08 * fractalNoise2D_0)));
  law_over_14(vec3f(0.494828808, 0.433236773, 0.345388254), (0.75 * dry_0), 1.0);
  let fractalNoise2D_1 = law_fractalNoise2D_12(x_0, y_0, 1.1, 0.5, fp_0, (s_0 + 2.0), 6.0);
  let smoothstep01_0 = law_smooth(0.4, 1.6, fractalNoise2D_1);
  law_stain_16((0.1 * smoothstep01_0));
  let noise2D_0 = rock_noise2((x_0 / 1.7),(y_0 / 1.7), u32(i32((s_0 + 3.0))));
  let smoothstep01_1 = law_smooth((-0.5), 0.8, noise2D_0);
  let wart_0 = (smoothstep01_1 * (1.0 - (0.8 * film_0)));
  var l_0: f32 = 0.045;
  var i_0: f32 = 0.0;
  loop {
    if (!(((i_0 < 3.0) && (l_0 > (2.0 * fp_0))))) { break; }
    let noise2D_1 = rock_noise2((x_0 / l_0),(y_0 / l_0), u32(i32((s_0 + 8.0))));
    law_cell2D_8(((x_0 / l_0) + (0.3 * noise2D_1)), (y_0 / l_0), ((s_0 + 4.0) + i_0), 1.0);
    let got_0 = law_sat_10((1.0 - ((2.6 * sample_0_d1) * sample_0_d1)));
    let was_0 = sample_0_id;
    let got_1 = law_bit_7(was_0, 0.0);
    let smoothstep01_2 = law_smooth(2.0, 4.0, (l_0 / fp_0));
    made_18_h = (made_18_h + (((((wart_0 * l_0) * 0.34) * sqrt(max(got_0, 0.0))) * (0.4 + (0.6 * got_1))) * smoothstep01_2));
    let was_1 = sample_0_e;
    let smoothstep01_3 = law_smooth(0.12, 0.0, was_1);
    let t_0 = (1.0 - ((0.13 * wart_0) * smoothstep01_3));
    made_18_r = (made_18_r * t_0);
    made_18_g = (made_18_g * t_0);
    made_18_b = (made_18_b * t_0);
    continuing {
      i_0 = i_0 + 1.0;
      l_0 = (l_0 * 0.4);
    }
  }
  if (((film_0 > 0.02) && (site_17_slope > 0.002))) {
    let d_0 = ((site_17_z * 0.0) + (((x_0 * site_17_gx) + (y_0 * site_17_gy)) / select(1.0, site_17_slope, (site_17_slope != 0.0))));
    if ((0.07 > (2.5 * fp_0))) {
      let noise2D_2 = rock_noise2((x_0 / 0.17),(y_0 / 0.17), u32(i32((s_0 + 11.0))));
      let X_0 = ((x_0 / 0.07) + (0.7 * noise2D_2));
      let noise2D_3 = rock_noise2(((x_0 / 0.17) + 5.0),(y_0 / 0.17), u32(i32((s_0 + 12.0))));
      let Y_0 = ((y_0 / 0.07) + (0.7 * noise2D_3));
      law_cell2D_8(X_0, Y_0, (s_0 + 13.0), 1.0);
      let smoothstep01_4 = law_smooth(2.5, 5.0, (0.07 / fp_0));
      made_18_h = (made_18_h + (((0.006 * film_0) * exp(((-sample_0_e) * 9.0))) * smoothstep01_4));
    }
  }
  let fractalNoise2D_2 = law_fractalNoise2D_12(x_0, y_0, 9.0, 0.7, max(fp_0, 0.1), (s_0 + 20.0), 6.0);
  law_mats_17((temp_0 + (3.0 * fractalNoise2D_2)));
  let was_2 = mats_9_all;
  let fractalNoise2D_3 = law_fractalNoise2D_12(x_0, y_0, 0.5, 0.45, fp_0, (s_0 + 22.0), 7.0);
  let smoothstep01_5 = law_smooth(0.05, 0.45, (film_0 + (0.22 * fractalNoise2D_3)));
  let hide_0 = (was_2 * smoothstep01_5);
  if ((hide_0 > 0.01)) {
    let fractalNoise2D_4 = law_fractalNoise2D_12(x_0, y_0, 0.7, 0.35, fp_0, (s_0 + 23.0), 8.0);
    let was_3 = mats_9_w;
    law_overAll_18(was_3, (0.96 * hide_0), (0.84 * exp((0.3 * fractalNoise2D_4))));
    if ((0.035 > (2.0 * fp_0))) {
      let noise2D_4 = rock_noise2((x_0 / 0.06),(y_0 / 0.06), u32(i32(s_0)));
      let fractalNoise2D_5 = law_fractalNoise2D_12((x_0 + (0.02 * noise2D_4)), y_0, 0.105, 0.75, fp_0, (s_0 + 24.0), 6.0);
      let was_4 = made_18_h;
      let got_2 = law_mix_15(was_4, (((0.25 * made_18_h) + (0.0065 * (1.0 - min(1.0, abs(fractalNoise2D_5))))) + (0.004 * fractalNoise2D_5)), hide_0);
      made_18_h = got_2;
      if ((0.022 > (2.5 * fp_0))) {
        law_cell2D_8((x_0 / 0.022), (y_0 / 0.022), (s_0 + 25.0), 1.0);
        let was_5 = sample_0_id;
        let got_3 = law_bit_7(was_5, 0.0);
        if (((got_3 > 0.86) && (sample_0_d1 < 0.34))) {
          let square_0 = (sample_0_d1 / 0.34);
          made_18_h = (made_18_h + ((0.005 * hide_0) * sqrt(max((1.0 - (square_0 * square_0)), 0.0))));
          law_over_20(vec3f(0.706090006, 0.670950322, 0.570775119), (0.25 * hide_0));
        }
      }
    }
    let fractalNoise2D_6 = law_fractalNoise2D_12(x_0, y_0, 0.33, 0.3, fp_0, (s_0 + 27.0), 6.0);
    let smoothstep01_6 = law_smooth(1.5, 2.1, fractalNoise2D_6);
    law_over_14(vec3f(0.706090006, 0.670950322, 0.570775119), ((0.8 * hide_0) * smoothstep01_6), 0.95);
  }
  let was_6 = made_18_wet;
  let got_4 = law_sat_10((film_0 * 1.6));
  made_18_wet = max(was_6, got_4);
  let got_5 = law_mix_15(0.6, 0.3, film_0);
  made_18_a = got_5;
}
fn law_meadow_23(s_0: f32) {
  let was_0 = site_17_x;
  let noise2D_0 = rock_noise2((site_17_x / 90.0),(site_17_y / 90.0), u32(i32((s_0 + 7.0))));
  let smoothstep01_0 = law_smooth(210.0, 420.0, (length(vec2f(was_0, (site_17_y - 40.0))) + (70.0 * noise2D_0)));
  if ((smoothstep01_0 > 0.5)) {
    law_forest_24((s_0 + 8.0), 6.0);
    return;
  }
  law_earth_26(vec3f(0.489469193, 0.463826469, 0.371262869), 0.02, s_0);
  let was_1 = site_17_x;
  let was_2 = site_17_y;
  let was_3 = site_17_fp;
  let fractalNoise2D_0 = law_fractalNoise2D_12(was_1, was_2, 5.0, 0.5, was_3, (s_0 + 1.0), 6.0);
  let smoothstep01_1 = law_smooth((-1.1), 0.7, fractalNoise2D_0);
  let g_0 = (0.9 * smoothstep01_1);
  if ((g_0 > 0.0)) {
    out_19_h = 0.0;
    out_19_r = 0.2;
    out_19_g = 0.2;
    out_19_b = 0.2;
    out_19_a = 1;
    out_19_f0 = 0.04;
    out_19_wet = 0;
    out_19_soft = 0;
    out_19_open = 1;
    out_19_lost = 0;
    out_19_metal = 0;
    out_19_day = 0;
    law_turf_29(vec3f(0.163180961, 0.169322, 0.076957875), 0.13, (s_0 + 2.0));
    law_lay_31(g_0);
  }
}
fn law_forest_24(s_0: f32, D_0: f32) {
  let x_0 = site_17_x;
  let y_0 = site_17_y;
  let fp_0 = site_17_fp;
  let fractalNoise2D_0 = law_fractalNoise2D_12(x_0, y_0, (14.0 * D_0), 0.4, fp_0, s_0, 7.0);
  law_tint_25(vec3f(0.0436232097, 0.0622864416, 0.0225881016), (1.0 + (0.18 * fractalNoise2D_0)));
  if ((D_0 > (1.6 * fp_0))) {
    let noise2D_0 = rock_noise2(((x_0 / D_0) * 2.0),((y_0 / D_0) * 2.0), u32(i32((s_0 + 1.0))));
    let noise2D_1 = rock_noise2((((x_0 / D_0) * 2.0) + 5.0),((y_0 / D_0) * 2.0), u32(i32((s_0 + 2.0))));
    law_cell2D_8(((x_0 / D_0) + (0.25 * noise2D_0)), ((y_0 / D_0) + (0.25 * noise2D_1)), (s_0 + 3.0), 1.0);
    let id_0 = sample_0_id;
    let got_0 = law_sat_10((1.0 - ((sample_0_d1 * sample_0_d1) * 2.2)));
    let smoothstep01_0 = law_smooth(1.6, 3.5, (D_0 / fp_0));
    let got_1 = law_bit_7(id_0, 0.0);
    kept_10_h = (kept_10_h + ((smoothstep01_0 * D_0) * ((0.55 * sqrt(max(got_0, 0.0))) + (0.6 * (got_1 - 0.5)))));
    let got_2 = law_bit_7(id_0, 10.0);
    let t_0 = (1.0 + (smoothstep01_0 * ((0.8 * (got_2 - 0.5)) + (0.5 * (got_0 - 0.55)))));
    let got_3 = law_bit_7(id_0, 20.0);
    kept_10_r = (kept_10_r * (t_0 * (1.0 + ((0.4 * smoothstep01_0) * (got_3 - 0.5)))));
    kept_10_g = (kept_10_g * t_0);
    kept_10_b = (kept_10_b * t_0);
    let fractalNoise2D_1 = law_fractalNoise2D_12(x_0, y_0, (D_0 / 3.0), 0.5, fp_0, (s_0 + 4.0), 5.0);
    kept_10_h = (kept_10_h + ((0.05 * D_0) * fractalNoise2D_1));
    kept_10_r = (kept_10_r * (1.0 + (0.12 * fractalNoise2D_1)));
    kept_10_g = (kept_10_g * (1.0 + (0.12 * fractalNoise2D_1)));
  }
}
fn law_tint_25(c_0: vec3f, m_0: f32) {
  kept_10_r = (c_0.x * m_0);
  kept_10_g = (c_0.y * m_0);
  kept_10_b = (c_0.z * m_0);
}
fn law_earth_26(c_0: vec3f, D_0: f32, s_0: f32) {
  let x_0 = site_17_x;
  let y_0 = site_17_y;
  let fp_0 = site_17_fp;
  let fractalNoise2D_0 = law_fractalNoise2D_12(x_0, y_0, 1.7, 0.4, fp_0, s_0, 5.0);
  law_tint_25(c_0, (1.0 + (0.1 * fractalNoise2D_0)));
  kept_10_a = 1.0;
  let fractalNoise2D_1 = law_fractalNoise2D_12(x_0, y_0, (9.0 * D_0), 0.7, fp_0, (s_0 + 1.0), 8.0);
  kept_10_h = (kept_10_h + ((0.35 * D_0) * fractalNoise2D_1));
  law_pack_27(x_0, y_0, D_0, max((D_0 / 32.0), (D_0 / pow(max(2.0, 0.0), max(0.0, floor(log2((D_0 / (1.4 * fp_0)))))))), 0.55, 0.5, 0.62, fp_0, (s_0 + 2.0), 1.05);
  if ((sample_3_h > 0.0)) {
    let fractalNoise2D_2 = law_fractalNoise2D_12(x_0, y_0, (0.5 * sample_3_D), 0.7, fp_0, (s_0 + 8.0), 4.0);
    kept_10_h = (kept_10_h + ((sample_3_h * 0.9) + ((0.05 * sample_3_D) * fractalNoise2D_2)));
    let was_0 = sample_3_id;
    let got_0 = law_bit_7(was_0, 0.0);
    let was_1 = sample_3_r;
    let smoothstep01_0 = law_smooth(0.6, 1.0, was_1);
    let t_0 = ((0.86 + (0.26 * got_0)) - (0.12 * smoothstep01_0));
    kept_10_r = (kept_10_r * t_0);
    kept_10_g = (kept_10_g * t_0);
    kept_10_b = (kept_10_b * t_0);
  } else {
    kept_10_r = (kept_10_r * 0.86);
    kept_10_g = (kept_10_g * 0.84);
    kept_10_b = (kept_10_b * 0.82);
  }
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
        let got_6 = law_mix_15(was_0, was_1, round_0);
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
      let got_9 = law_mix_15((min(1.0, ((1.0 - r_0) * 3.2)) * (0.8 + tilt_0)), sqrt(max((1.0 - (r_0 * r_0)), 0.0)), (0.35 + (0.65 * round_0)));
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
fn law_turf_29(c_0: vec3f, tall_0: f32, s_0: f32) {
  let x_0 = site_17_x;
  let y_0 = site_17_y;
  let fp_0 = site_17_fp;
  let fractalNoise2D_0 = law_fractalNoise2D_12(x_0, y_0, 3.0, 0.35, fp_0, s_0, 7.0);
  law_tint_30(c_0, (1.0 + (0.16 * fractalNoise2D_0)));
  out_19_a = 1;
  var l_0: f32 = (tall_0 * 1.1);
  var h_0: f32 = 0.0;
  var i_0: f32 = 0.0;
  loop {
    if (!(((i_0 < 4.0) && (l_0 > (2.0 * fp_0))))) { break; }
    law_cell2D_8((x_0 / l_0), (y_0 / l_0), (s_0 + i_0), 1.0);
    let was_0 = h_0;
    let was_1 = sample_0_id;
    let got_0 = law_bit_7(was_1, 0.0);
    let got_1 = law_sat_10((1.0 - (1.5 * sample_0_d1)));
    let smoothstep01_0 = law_smooth(2.0, 5.0, (l_0 / fp_0));
    h_0 = max(was_0, ((((tall_0 * (0.5 + (0.5 * got_0))) * got_1) * pow(max(0.7, 0.0), i_0)) * smoothstep01_0));
    continuing {
      i_0 = i_0 + 1.0;
      l_0 = (l_0 * 0.5);
    }
  }
  out_19_h = (out_19_h + h_0);
  let got_2 = law_sat_10(((h_0 / tall_0) * 1.6));
  let smoothstep01_1 = law_smooth(0.25, 1.0, ((2.0 * fp_0) / (tall_0 * 1.1)));
  let t_0 = ((0.62 + (0.55 * got_2)) + (0.22 * smoothstep01_1));
  out_19_r = (out_19_r * t_0);
  out_19_g = (out_19_g * t_0);
  out_19_b = (out_19_b * t_0);
}
fn law_tint_30(c_0: vec3f, m_0: f32) {
  out_19_r = (c_0.x * m_0);
  out_19_g = (c_0.y * m_0);
  out_19_b = (c_0.z * m_0);
}
fn law_lay_31(t_0: f32) {
  if ((t_0 <= 0.0)) {
    return;
  }
  loop {
    break;
  }
  let was_0 = kept_10_r;
  let was_1 = out_19_r;
  let got_0 = law_mix_15(was_0, was_1, t_0);
  kept_10_r = got_0;
  let was_2 = kept_10_g;
  let was_3 = out_19_g;
  let got_1 = law_mix_15(was_2, was_3, t_0);
  kept_10_g = got_1;
  let was_4 = kept_10_b;
  let was_5 = out_19_b;
  let got_2 = law_mix_15(was_4, was_5, t_0);
  kept_10_b = got_2;
  let was_6 = kept_10_a;
  let was_7 = out_19_a;
  let got_3 = law_mix_32(was_6, was_7, t_0);
  kept_10_a = got_3;
  let was_8 = kept_10_f0;
  let was_9 = out_19_f0;
  let got_4 = law_mix_15(was_8, was_9, t_0);
  kept_10_f0 = got_4;
  let was_10 = kept_10_wet;
  let was_11 = out_19_wet;
  let got_5 = law_mix_32(was_10, was_11, t_0);
  kept_10_wet = got_5;
  let was_12 = kept_10_soft;
  let was_13 = out_19_soft;
  let got_6 = law_mix_32(was_12, was_13, t_0);
  kept_10_soft = got_6;
  let was_14 = kept_10_open;
  let was_15 = out_19_open;
  let got_7 = law_mix_32(was_14, was_15, t_0);
  kept_10_open = got_7;
  let was_16 = kept_10_lost;
  let was_17 = out_19_lost;
  let got_8 = law_mix_32(was_16, was_17, t_0);
  kept_10_lost = got_8;
  let was_18 = kept_10_metal;
  let was_19 = out_19_metal;
  let got_9 = law_mix_32(was_18, was_19, t_0);
  kept_10_metal = got_9;
  var one_0: i32;
  if ((t_0 > 0.5)) {
    let was_20 = out_19_day;
    one_0 = was_20;
  } else {
    let was_21 = kept_10_day;
    one_0 = was_21;
  }
  kept_10_day = one_0;
  kept_10_h = (kept_10_h + (t_0 * out_19_h));
}
fn law_mix_32(a_0: f32, b_0: i32, t_0: f32) -> f32 {
  return (a_0 + ((f32(b_0) - a_0) * t_0));
}
fn law_lay_33(t_0: f32) {
  if ((t_0 <= 0.0)) {
    return;
  }
  loop {
    break;
  }
  let was_0 = made_18_r;
  let was_1 = kept_10_r;
  let got_0 = law_mix_15(was_0, was_1, t_0);
  made_18_r = got_0;
  let was_2 = made_18_g;
  let was_3 = kept_10_g;
  let got_1 = law_mix_15(was_2, was_3, t_0);
  made_18_g = got_1;
  let was_4 = made_18_b;
  let was_5 = kept_10_b;
  let got_2 = law_mix_15(was_4, was_5, t_0);
  made_18_b = got_2;
  let was_6 = made_18_a;
  let was_7 = kept_10_a;
  let got_3 = law_mix_15(was_6, was_7, t_0);
  made_18_a = got_3;
  let was_8 = made_18_f0;
  let was_9 = kept_10_f0;
  let got_4 = law_mix_15(was_8, was_9, t_0);
  made_18_f0 = got_4;
  let was_10 = made_18_wet;
  let was_11 = kept_10_wet;
  let got_5 = law_mix_15(was_10, was_11, t_0);
  made_18_wet = got_5;
  let was_12 = made_18_soft;
  let was_13 = kept_10_soft;
  let got_6 = law_mix_15(was_12, was_13, t_0);
  made_18_soft = got_6;
  let was_14 = made_18_open;
  let was_15 = kept_10_open;
  let got_7 = law_mix_15(was_14, was_15, t_0);
  made_18_open = got_7;
  let was_16 = made_18_lost;
  let was_17 = kept_10_lost;
  let got_8 = law_mix_15(was_16, was_17, t_0);
  made_18_lost = got_8;
  let was_18 = made_18_metal;
  let was_19 = kept_10_metal;
  let got_9 = law_mix_15(was_18, was_19, t_0);
  made_18_metal = got_9;
  var one_0: i32;
  if ((t_0 > 0.5)) {
    let was_20 = kept_10_day;
    one_0 = was_20;
  } else {
    let was_21 = made_18_day;
    one_0 = was_21;
  }
  made_18_day = one_0;
  let was_22 = made_18_h;
  let was_23 = kept_10_h;
  let got_10 = law_mix_15(was_22, was_23, t_0);
  made_18_h = got_10;
}
fn law_wetted_34(dry_0: f32, wet_0: f32) -> f32 {
  let got_0 = law_wetter_35(dry_0);
  let got_1 = law_mix_15(dry_0, got_0, wet_0);
  return got_1;
}
fn law_wetter_35(r_0: f32) -> f32 {
  return (r_0 / ((1.777 * (1.0 - r_0)) + r_0));
}
fn law_part_36(x_0: f32, y_0: f32, fp_0: f32) -> f32 {
  let poolBase_0 = law_poolBase_37(x_0, y_0, fp_0);
  let got_0 = law_hills_39(x_0, y_0, fp_0);
  return (poolBase_0 + got_0);
}
fn law_poolBase_37(x_0: f32, y_0: f32, fp_0: f32) -> f32 {
  let got_0 = law_rim_2(x_0, y_0);
  let fractalNoise2D_0 = law_fractalNoise2D_12(x_0, y_0, 60.0, 0.9, fp_0, 51.0, 5.0);
  let smoothstep01_0 = law_smooth(0.0, 90.0, got_0);
  let plain_0 = ((0.35 * fractalNoise2D_0) * smoothstep01_0);
  if ((got_0 > 0.0)) {
    let square_0 = ((got_0 - 0.35) / 0.3);
    let lip_0 = (0.03 * exp((-(square_0 * square_0))));
    let smoothstep01_1 = law_smooth(20.0, 90.0, got_0);
    let braid_0 = law_braid_38(got_0, ((x_0 - 0.0) / length(vec2f((x_0 - 0.0), (y_0 - 52.0)))), ((y_0 - 52.0) / length(vec2f((x_0 - 0.0), (y_0 - 52.0)))), 57.0, 4.94, fp_0, 71.0, 2.0);
    let smoothstep01_2 = law_smooth(0.0, 0.9, braid_0);
    let smoothstep01_3 = law_smooth(0.0, 3.04, got_0);
    return (((((-0.015) + lip_0) - ((got_0 * 0.018) * (1.0 - (0.35 * smoothstep01_1)))) + plain_0) - ((0.06 * smoothstep01_2) * smoothstep01_3));
  }
  let i_0 = (-got_0);
  let noise2D_0 = rock_noise2((x_0 / 7.0),(y_0 / 7.0), u32(16));
  let noise2D_1 = rock_noise2((x_0 / 2.2),(y_0 / 2.2), u32(17));
  let sh_0 = (6.0 * ((1.0 + (0.45 * noise2D_0)) + (0.2 * noise2D_1)));
  let smoothstep01_4 = law_smooth(0.0, sh_0, i_0);
  let noise2D_2 = rock_noise2((x_0 / 1.1),(y_0 / 1.1), u32(18));
  let got_1 = law_sat_10(((i_0 / sh_0) + (0.1 * noise2D_2)));
  let shelf_0 = (((-0.06) - (0.42 * smoothstep01_4)) - (0.035 * floor((3.5 * got_1))));
  let t_0 = (max(0.0, (i_0 - sh_0)) / (38.0 - sh_0));
  var one_0: f32;
  if ((t_0 > 0.0)) {
    let fractalNoise2D_1 = law_fractalNoise2D_12(x_0, y_0, 2.5, 0.8, fp_0, 19.0, 5.0);
    let smoothstep01_5 = law_smooth(0.0, 0.1, t_0);
    one_0 = ((16.0 * (1.0 - pow(max((1.0 - min(1.0, (t_0 * 1.35))), 0.0), 1.9))) + ((0.3 * fractalNoise2D_1) * smoothstep01_5));
  } else {
    let fractalNoise2D_2 = law_fractalNoise2D_12(x_0, y_0, 0.8, 0.7, fp_0, 20.0, 5.0);
    one_0 = (0.02 * fractalNoise2D_2);
  }
  return ((0.0 + shelf_0) - one_0);
}
fn law_braid_38(u_0: f32, a_0: f32, b_0: f32, R_0: f32, L_0: f32, fp_0: f32, s_0: f32, n_0: f32) -> f32 {
  var o_0: f32 = 0.0;
  var k_0: f32 = 0.0;
  var l_0: f32 = L_0;
  var m_0: f32 = 1.0;
  loop {
    if (!(((k_0 < n_0) && (l_0 > (2.0 * fp_0))))) { break; }
    let X_0 = (a_0 * R_0);
    let Y_0 = (b_0 * R_0);
    let noise3D_0 = rock_noise3((u_0 / (3.4 * l_0)),(X_0 / (2.4 * l_0)),(Y_0 / (2.4 * l_0)), u32(i32((s_0 + k_0))));
    let noise3D_1 = rock_noise3((u_0 / (1.2 * l_0)),(X_0 / l_0),(Y_0 / l_0), u32(i32(((s_0 + 10.0) + k_0))));
    let w_0 = ((((0.6 * l_0) * noise3D_0) + ((0.22 * l_0) * noise3D_1)) / R_0);
    let noise3D_2 = rock_noise3((u_0 / (9.0 * l_0)),((X_0 - (Y_0 * w_0)) / l_0),((Y_0 + (X_0 * w_0)) / l_0), u32(i32(((s_0 + 20.0) + k_0))));
    let v_0 = abs(noise3D_2);
    let was_0 = o_0;
    let was_1 = m_0;
    let smoothstep01_0 = law_smooth(0.6, 0.05, v_0);
    o_0 = max(was_0, (was_1 * smoothstep01_0));
    continuing {
      k_0 = k_0 + 1.0;
      l_0 = (l_0 * 0.46);
      m_0 = (m_0 * 0.82);
    }
  }
  return o_0;
}
fn law_hills_39(x_0: f32, y_0: f32, fp_0: f32) -> f32 {
  let d_0 = length(vec2f(x_0, (y_0 - 40.0)));
  var one_0: f32;
  if ((d_0 < 230.0)) {
    one_0 = 0.0;
  } else {
    let smoothstep01_0 = law_smooth(230.0, 2300.0, d_0);
    let fractalNoise2D_0 = law_fractalNoise2D_12(x_0, y_0, 1500.0, 0.9, fp_0, 95.0, 4.0);
    one_0 = ((150.0 * smoothstep01_0) * max(0.0, (0.75 + (0.5 * fractalNoise2D_0))));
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
  let sent = vec3f(law_wetted_34(made_18_r, made_18_wet), law_wetted_34(made_18_g, made_18_wet), law_wetted_34(made_18_b, made_18_wet));
  return LawMatter(sent, made_18_h, made_18_a, made_18_f0, made_18_wet, made_18_soft, made_18_open, made_18_lost);
}
const LAW_FINEST_M = 0.0008899432849622116;
const LAW_LIFT_M = 60.0;
fn lawBase(x: f32, y: f32, fp: f32) -> f32 { return law_part_36(x, y, fp); }
