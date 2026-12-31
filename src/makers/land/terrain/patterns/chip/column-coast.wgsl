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
var<private> made_19_metal: i32;
var<private> made_19_day: i32;
var<private> sample_0_id: i32;
var<private> sample_0_edge: i32;
var<private> sample_0_hard: f32;
var<private> sample_0_bed: i32;
var<private> sample_0_age: f32;
var<private> sample_1_d1: f32;
var<private> sample_1_d2: f32;
var<private> sample_1_e: f32;
var<private> sample_1_id: i32;
var<private> sample_1_id2: i32;
var<private> sample_1_cx: f32;
var<private> sample_1_cy: f32;
var<private> sample_5_id: i32;
var<private> sample_5_t: f32;
var<private> sample_5_e: f32;
fn law_part_0() {
  law_columnSkin_1(375.0);
}
fn law_columnSkin_1(s_0: f32) {
  let x_0 = site_18_x;
  let y_0 = site_18_y;
  let fp_0 = site_18_fp;
  let z_0 = site_18_at;
  let was_0 = site_18_nz;
  let side_0 = (abs(was_0) < 0.6);
  sample_0_id = 0;
  sample_0_edge = 9;
  sample_0_hard = 0.5;
  sample_0_bed = 0;
  sample_0_age = 0.3;
  law_rock_2(s_0, 0.9);
  if (side_0) {
    if ((0.206210166 > (2.5 * fp_0))) {
      let noise3D_0 = rock_noise3((x_0 / 0.12),(y_0 / 0.12),(z_0 / 0.12), u32(i32((s_0 + 61.0))));
      law_bed_14((z_0 + (0.012 * noise3D_0)), 0.206210166, 217355418.0);
      let smoothstep01_0 = law_smooth(2.5, 6.0, (0.206210166 / fp_0));
      let noise3D_1 = rock_noise3((x_0 / 0.4),(y_0 / 0.4),(z_0 / 0.3), u32(i32((s_0 + 62.0))));
      let got_0 = law_sat_6((0.5 + noise3D_1));
      let k_0 = (smoothstep01_0 * (0.4 + (0.6 * got_0)));
      let was_1 = sample_5_t;
      let smoothstep01_1 = law_smooth(0.0, 0.5, was_1);
      let was_2 = sample_5_t;
      let smoothstep01_2 = law_smooth(1.0, 0.8, was_2);
      let was_3 = sample_5_id;
      let got_1 = law_bit_3(was_3, 0.0);
      made_19_h = (made_19_h + ((k_0 * 0.206210166) * (((0.022 * smoothstep01_1) * smoothstep01_2) + (0.016 * (got_1 - 0.5)))));
    }
  }
  made_19_r = (made_19_r * 0.9);
  made_19_g = (made_19_g * 0.9);
  made_19_b = (made_19_b * 0.9);
  let noise3D_2 = rock_noise3((x_0 / 1.4),(y_0 / 1.4),(z_0 / 0.8), u32(i32((s_0 + 63.0))));
  let noise3D_3 = rock_noise3((x_0 / 0.3),(y_0 / 0.3),(z_0 / 0.3), u32(i32((s_0 + 64.0))));
  let up_0 = (((z_0 - 0.35) + (0.25 * noise3D_2)) + (0.12 * noise3D_3));
  let smoothstep01_3 = law_smooth(0.4125, 0.1125, up_0);
  let fractalNoise3D_0 = law_fractalNoise3D_4(x_0, y_0, z_0, 0.45, 0.5, fp_0, (s_0 + 65.0), 5.0);
  let smoothstep01_4 = law_smooth((-0.5), 0.5, (fractalNoise3D_0 + 0.4));
  let weed_0 = (smoothstep01_3 * smoothstep01_4);
  let smoothstep01_5 = law_smooth(0.2625, 0.525, up_0);
  let smoothstep01_6 = law_smooth(1.125, 0.7875, up_0);
  let tar_0 = (smoothstep01_5 * smoothstep01_6);
  let fractalNoise3D_1 = law_fractalNoise3D_4(x_0, y_0, z_0, 0.7, 0.45, fp_0, (s_0 + 66.0), 6.0);
  let smoothstep01_7 = law_smooth((-0.9), 0.4, fractalNoise3D_1);
  law_over_15(vec3f(0.0454, 0.04, 0.0322666667), ((0.62 * tar_0) * smoothstep01_7), 1.0);
  law_over_16(vec3f(0.0535864022, 0.0487093095, 0.0246166424), (0.85 * weed_0));
  let was_4 = made_19_a;
  let got_2 = law_mix_11(was_4, 0.9, weed_0);
  made_19_a = got_2;
  let smoothstep01_8 = law_smooth(0.75, 0.4125, up_0);
  made_19_wet = (0.95 * smoothstep01_8);
  let smoothstep01_9 = law_smooth(0.975, 1.425, up_0);
  if ((smoothstep01_9 > 0.0)) {
    let smoothstep01_10 = law_smooth(1.2, 1.8, up_0);
    law_lichen_17(((0.85 * smoothstep01_9) * select(1.0, 0.35, side_0)), (s_0 + 67.0), (0.1 * smoothstep01_10));
  }
}
fn law_rock_2(s_0: f32, big_0: f32) {
  let fp_0 = site_18_fp;
  let x_0 = site_18_x;
  let y_0 = site_18_y;
  let z_0 = site_18_z;
  let zc_0 = site_18_at;
  var h_0: f32 = 0.0;
  var tone_0: f32 = 0.0;
  var gap_0: f32 = 1.0;
  var age_0: f32 = 1.0;
  var glossy_0: f32 = 0.6;
  var edge_0: i32 = 9;
  var lost_0: f32 = 0.012;
  let wall_0 = (site_18_slope > 0.8);
  age_0 = (0.25 + (0.75 * sample_0_age));
  edge_0 = sample_0_edge;
  let was_0 = sample_0_id;
  let got_0 = law_bit_3(was_0, 5.0);
  tone_0 = (tone_0 + (0.126 * (got_0 - 0.5)));
  let was_1 = edge_0;
  let smoothstep01_0 = law_smooth(0.0, (0.012 + (1.5 * fp_0)), f32(was_1));
  gap_0 = smoothstep01_0;
  var one_0: f32;
  if (wall_0) {
    let fractalNoise3D_0 = law_fractalNoise3D_4(x_0, y_0, z_0, min(big_0, 0.35), 0.8, fp_0, (s_0 + 1.0), 8.0);
    one_0 = (fractalNoise3D_0 * pow(max(min(1.0, (0.35 / big_0)), 0.0), 0.8));
  } else {
    let fractalNoise2D_0 = law_fractalNoise2D_5(x_0, y_0, big_0, 0.8, fp_0, (s_0 + 1.0), 8.0);
    one_0 = fractalNoise2D_0;
  }
  h_0 = (h_0 + (((0.011 * pow(max(big_0, 0.0), 0.8)) * 0.55) * one_0));
  let smoothstep01_1 = law_smooth(0.0004, 0.02, fp_0);
  lost_0 = (lost_0 + ((0.504166667 * smoothstep01_1) * 0.1));
  if (((0.014 * big_0) > (2.0 * fp_0))) {
    let L_0 = (0.014 * big_0);
    let noise3D_0 = rock_noise3((x_0 / (L_0 * 9.0)),(y_0 / (L_0 * 9.0)),(zc_0 / (L_0 * 5.0)), u32(i32((s_0 + 33.0))));
    let got_1 = law_sat_6((0.5 + (0.8 * noise3D_0)));
    let cl_0 = (0.1 * (0.4 + (1.2 * got_1)));
    var q_0: f32 = 0.0;
    loop {
      if (!((q_0 < 2.0))) { break; }
      let l_0 = (L_0 * select(1.0, 0.38, (q_0 != 0.0)));
      if ((l_0 < (2.0 * fp_0))) {
        break;
      }
      law_cells_7(wall_0, ((x_0 / l_0) + (q_0 * 3.0)), (y_0 / l_0), (z_0 / l_0), ((s_0 + 30.0) + q_0));
      let was_2 = sample_1_id;
      let got_2 = law_bit_3(was_2, 10.0);
      let rad_0 = (0.22 + (0.3 * got_2));
      let was_3 = sample_1_d1;
      let noise3D_1 = rock_noise3((x_0 / (0.4 * l_0)),(y_0 / (0.4 * l_0)),(z_0 / (0.4 * l_0)), u32(i32((s_0 + 34.0))));
      let d_0 = (was_3 * (1.0 + (0.25 * noise3D_1)));
      let was_4 = sample_1_id;
      let got_3 = law_bit_3(was_4, 0.0);
      if (((got_3 < cl_0) && (d_0 < rad_0))) {
        let square_0 = (d_0 / rad_0);
        let smoothstep01_2 = law_smooth(2.0, 4.0, (l_0 / fp_0));
        let q2_0 = (sqrt(max((1.0 - (square_0 * square_0)), 0.0)) * smoothstep01_2);
        h_0 = (h_0 - ((((0.35 * l_0) * rad_0) * 2.0) * q2_0));
        made_19_open = (made_19_open * (1.0 - (0.35 * q2_0)));
      }
      continuing {
        q_0 = q_0 + 1.0;
      }
    }
  }
  let noise3D_2 = rock_noise3((x_0 / (0.9 * big_0)),(y_0 / (0.9 * big_0)),(zc_0 / (0.9 * big_0)), u32(i32((s_0 + 5.0))));
  let fractalNoise3D_1 = law_fractalNoise3D_4(x_0, y_0, zc_0, (0.22 * big_0), 0.25, fp_0, (s_0 + 15.0), 4.0);
  law_tint_10(vec3f(0.09251158, 0.0945258404, 0.0805919075), max(0.3, ((1.0 + tone_0) + (0.09 * ((0.9 * noise3D_2) + (0.6 * fractalNoise3D_1))))));
  if ((0.0012 > (0.8 * fp_0))) {
    let smoothstep01_3 = law_smooth(0.8, 2.2, (0.0012 / fp_0));
    let noise3D_3 = rock_noise3(((x_0 / 0.0012) * 0.8),((y_0 / 0.0012) * 0.8),((zc_0 / 0.0012) * 0.8), u32(i32((s_0 + 12.0))));
    let wx_0 = (0.35 * noise3D_3);
    law_cell3D_8(((x_0 / 0.0012) + wx_0), ((y_0 / 0.0012) - wx_0), ((zc_0 / 0.0012) + wx_0), (s_0 + 10.0));
    let was_5 = sample_1_id;
    let got_4 = law_bit_3(was_5, 0.0);
    var c_0: vec3f = vec3f(0.0272926312, 0.0291971708, 0.0226005041);
    loop {
      {
        if ((got_4 <= 0.6)) {
          c_0 = vec3f(0.0272926312, 0.0291971708, 0.0226005041);
          break;
        }
      }
      {
        if ((got_4 <= 0.85)) {
          c_0 = vec3f(0.2423526, 0.233577366, 0.222528041);
          break;
        }
      }
      {
        if ((got_4 <= 1.0)) {
          c_0 = vec3f(0.103652343, 0.124087976, 0.0759972996);
          break;
        }
      }
      break;
    }
    let was_6 = sample_1_id;
    let got_5 = law_bit_3(was_6, 10.0);
    let v_0 = (1.0 + (0.24 * (got_5 - 0.5)));
    let was_7 = made_19_r;
    let got_6 = law_mix_11(was_7, (((made_19_r / 0.09251158) * c_0.x) * v_0), smoothstep01_3);
    made_19_r = got_6;
    let was_8 = made_19_g;
    let got_7 = law_mix_11(was_8, (((made_19_g / 0.0945258404) * c_0.y) * v_0), smoothstep01_3);
    made_19_g = got_7;
    let was_9 = made_19_b;
    let got_8 = law_mix_11(was_9, (((made_19_b / 0.0805919075) * c_0.z) * v_0), smoothstep01_3);
    made_19_b = got_8;
    let was_10 = sample_1_id;
    let got_9 = law_bit_3(was_10, 20.0);
    h_0 = (h_0 + (((smoothstep01_3 * 0.0012) * 0.1) * (got_9 - 0.5)));
    let was_11 = sample_1_id;
    let got_10 = law_bit_3(was_11, 14.0);
    if ((got_10 > 0.88)) {
      let was_12 = glossy_0;
      let got_11 = law_mix_11(was_12, 0.32, smoothstep01_3);
      glossy_0 = got_11;
    }
  }
  let hollow_0 = lawHollow(max(0.5, (60.0 * fp_0)));
  let got_12 = law_sat_6((0.5 + (4.0 * hollow_0)));
  let got_13 = law_sat_6((0.45 + (0.7 * site_18_nz)));
  let fractalNoise3D_2 = law_fractalNoise3D_4(x_0, y_0, (0.75 * zc_0), (1.3 * big_0), 0.55, fp_0, (s_0 + 7.0), 5.0);
  let smoothstep01_4 = law_smooth(0.1, 1.7, ((fractalNoise3D_2 + (0.6 * age_0)) - 0.3));
  law_stain_12((0.22 * (((0.3 * exp((f32((-edge_0)) / ((0.05 * big_0) + fp_0)))) * (0.5 + age_0)) + (0.28 * smoothstep01_4))));
  let smoothstep01_5 = law_smooth((-0.9), 1.3, ((0.8 * fractalNoise3D_2) + (0.8 * (age_0 - 0.5))));
  law_stain_13((((0.105 * smoothstep01_5) * (0.35 + (0.65 * got_13))) * (0.7 + (0.5 * got_12))));
  if ((f32(edge_0) < (0.05 * big_0))) {
    let was_13 = edge_0;
    let smoothstep01_6 = law_smooth((0.2 * big_0), (0.02 * big_0), fp_0);
    let t_0 = (((1.0 - (f32(was_13) / (0.05 * big_0))) * smoothstep01_6) * 0.1);
    made_19_r = (made_19_r * (1.0 + t_0));
    made_19_g = (made_19_g * (1.0 + t_0));
    made_19_b = (made_19_b * (1.0 + t_0));
  }
  made_19_open = (made_19_open * (1.0 - (0.7 * (1.0 - gap_0))));
  made_19_h = (made_19_h + h_0);
  made_19_a = glossy_0;
  made_19_f0 = 0.04;
  let was_14 = made_19_lost;
  let was_15 = lost_0;
  made_19_lost = max(was_14, was_15);
}
fn law_bit_3(h_0: i32, k_0: f32) -> f32 {
  return (f32((i32(bitcast<u32>(h_0) >> u32(i32(k_0))) & 1023)) / 1023.0);
}
fn law_fractalNoise3D_4(x_0: f32, y_0: f32, z_0: f32, L_0: f32, H_0: f32, fp_0: f32, s_0: f32, n_0: f32) -> f32 {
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
fn law_fractalNoise2D_5(x_0: f32, y_0: f32, L_0: f32, H_0: f32, fp_0: f32, s_0: f32, n_0: f32) -> f32 {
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
fn law_sat_6(x_0: f32) -> f32 {
  return select(select(x_0, 1.0, (x_0 > 1.0)), 0.0, (x_0 < 0.0));
}
fn law_cells_7(wall_0: bool, x_0: f32, y_0: f32, z_0: f32, s_0: f32) {
  if (wall_0) {
    law_cell3D_8(x_0, y_0, z_0, s_0);
  } else {
    law_cell2D_9(x_0, y_0, s_0, 0.95);
  }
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
        let got_0 = law_bit_3(hash3_0, 0.0);
        let X_0 = ((((i0_0 + p_0) + 0.5) + (0.62 * (got_0 - 0.5))) - x_0);
        let got_1 = law_bit_3(hash3_0, 10.0);
        let Y_0 = ((((j0_0 + q_0) + 0.5) + (0.62 * (got_1 - 0.5))) - y_0);
        let got_2 = law_bit_3(hash3_0, 20.0);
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
fn law_cell2D_9(x_0: f32, y_0: f32, s_0: f32, j_0: f32) {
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
      let got_0 = law_bit_3(hash_0, 0.0);
      let X_0 = ((((i0_0 + p_0) + 0.5) + (j_0 * (got_0 - 0.5))) - x_0);
      let got_1 = law_bit_3(hash_0, 10.0);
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
fn law_tint_10(c_0: vec3f, m_0: f32) {
  made_19_r = (c_0.x * m_0);
  made_19_g = (c_0.y * m_0);
  made_19_b = (c_0.z * m_0);
}
fn law_mix_11(a_0: f32, b_0: f32, t_0: f32) -> f32 {
  return (a_0 + ((b_0 - a_0) * t_0));
}
fn law_stain_12(t_0: f32) {
  if ((t_0 <= 0.0)) {
    return;
  }
  made_19_r = (made_19_r * exp(((-t_0) * 1.12701176)));
  made_19_g = (made_19_g * exp(((-t_0) * 1.60943791)));
  made_19_b = (made_19_b * exp(((-t_0) * 2.83021784)));
}
fn law_stain_13(t_0: f32) {
  if ((t_0 <= 0.0)) {
    return;
  }
  made_19_r = (made_19_r * exp(((-t_0) * 3.23398946)));
  made_19_g = (made_19_g * exp(((-t_0) * 3.38139475)));
  made_19_b = (made_19_b * exp(((-t_0) * 3.47376807)));
}
fn law_bed_14(z_0: f32, L_0: f32, s_0: f32) {
  let u_0 = (z_0 / L_0);
  let i_0 = floor(u_0);
  let hash_0 = law_hash(i32(i_0), 3, 0, i32(s_0));
  let got_0 = law_bit_3(hash_0, 0.0);
  let b_0 = ((i_0 + (0.7 * (got_0 - 0.5))) + 0.35);
  let k_0 = select(i_0, (i_0 - 1.0), (u_0 < b_0));
  let hash_1 = law_hash(i32(k_0), 3, 0, i32(s_0));
  let got_1 = law_bit_3(hash_1, 0.0);
  let lo_0 = ((k_0 + (0.7 * (got_1 - 0.5))) + 0.35);
  let hash_2 = law_hash(i32((k_0 + 1.0)), 3, 0, i32(s_0));
  let got_2 = law_bit_3(hash_2, 0.0);
  let hi_0 = (((k_0 + 1.0) + (0.7 * (got_2 - 0.5))) + 0.35);
  let hash_3 = law_hash(i32(k_0), 11, 0, i32(s_0));
  sample_5_id = hash_3;
  sample_5_t = ((u_0 - lo_0) / (hi_0 - lo_0));
  sample_5_e = min((u_0 - lo_0), (hi_0 - u_0));
}
fn law_over_15(c_0: vec3f, t_0: f32, m_0: f32) {
  let was_0 = made_19_r;
  let got_0 = law_mix_11(was_0, (c_0.x * m_0), t_0);
  made_19_r = got_0;
  let was_1 = made_19_g;
  let got_1 = law_mix_11(was_1, (c_0.y * m_0), t_0);
  made_19_g = got_1;
  let was_2 = made_19_b;
  let got_2 = law_mix_11(was_2, (c_0.z * m_0), t_0);
  made_19_b = got_2;
}
fn law_over_16(c_0: vec3f, t_0: f32) {
  let was_0 = made_19_r;
  let got_0 = law_mix_11(was_0, c_0.x, t_0);
  made_19_r = got_0;
  let was_1 = made_19_g;
  let got_1 = law_mix_11(was_1, c_0.y, t_0);
  made_19_g = got_1;
  let was_2 = made_19_b;
  let got_2 = law_mix_11(was_2, c_0.z, t_0);
  made_19_b = got_2;
}
fn law_lichen_17(share_0: f32, s_0: f32, gold_0: f32) {
  var share_1: f32 = share_0;
  let x_0 = site_18_x;
  let y_0 = site_18_y;
  let fp_0 = site_18_fp;
  let z_0 = site_18_at;
  let wall_0 = (site_18_slope > 0.8);
  let got_0 = law_sat_6((0.35 + (0.75 * site_18_nz)));
  let noise3D_0 = rock_noise3((x_0 / 0.9),(y_0 / 0.9),(z_0 / 0.7), u32(i32((s_0 + 20.0))));
  let got_1 = law_sat_6((0.45 + (0.8 * noise3D_0)));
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
      law_over_16(vec3f(0.312, 0.31, 0.211333333), (share_1 * 0.16));
      break;
    }
    let noise3D_1 = rock_noise3(((x_0 / L_0) * 3.0),((y_0 / L_0) * 3.0),((z_0 / L_0) * 3.0), u32(i32((s_0 + q_0))));
    let noise3D_2 = rock_noise3(((x_0 / L_0) * 8.0),((y_0 / L_0) * 8.0),((z_0 / L_0) * 8.0), u32(i32(((s_0 + 5.0) + q_0))));
    let wob_0 = ((0.1 * noise3D_1) + (0.06 * noise3D_2));
    law_cells_18(wall_0, (x_0 / L_0), (y_0 / L_0), (z_0 / L_0), ((s_0 + 10.0) + q_0), 1.0);
    let id_0 = sample_1_id;
    let got_2 = law_bit_3(id_0, 0.0);
    let was_0 = share_1;
    if ((got_2 > (was_0 * select(0.8, 1.2, (q_0 != 0.0))))) {
      continue;
    }
    let got_3 = law_bit_3(id_0, 10.0);
    let R_0 = (0.1 + (0.34 * pow(max(got_3, 0.0), 1.6)));
    let d_0 = (sample_1_d1 + wob_0);
    if ((d_0 > R_0)) {
      continue;
    }
    let got_4 = law_bit_3(id_0, 20.0);
    let c_0 = select(select(select(3, 1, (got_4 < 0.86)), 0, (got_4 < 0.62)), 2, (got_4 < gold_0));
    let smoothstep01_0 = law_smooth(R_0, (R_0 - 0.07), d_0);
    let noise3D_3 = rock_noise3(((x_0 / L_0) * 13.0),((y_0 / L_0) * 13.0),((z_0 / L_0) * 13.0), u32(i32((s_0 + 30.0))));
    let got_5 = law_sat_6((0.7 + (0.8 * noise3D_3)));
    let crumb_0 = (0.45 + (0.55 * got_5));
    let smoothstep01_1 = law_smooth((0.6 * R_0), 0.0, d_0);
    let old_0 = (1.0 - (0.35 * smoothstep01_1));
    let by_0 = clamp(c_0, 0, 3);
    let picked_0 = LAW_TABLE_0[by_0];
    let smoothstep01_2 = law_smooth(2.0, 4.0, (L_0 / fp_0));
    let smoothstep01_3 = law_smooth((0.6 * R_0), R_0, d_0);
    law_over_15(picked_0, ((((0.62 * smoothstep01_0) * crumb_0) * old_0) * smoothstep01_2), (0.8 + (0.25 * smoothstep01_3)));
    made_19_h = (made_19_h + ((0.0006 * smoothstep01_0) * crumb_0));
    let was_1 = made_19_a;
    let got_6 = law_mix_11(was_1, 1.0, smoothstep01_0);
    made_19_a = got_6;
    continuing {
      q_0 = q_0 + 1.0;
    }
  }
}
fn law_cells_18(wall_0: bool, x_0: f32, y_0: f32, z_0: f32, s_0: f32, j_0: f32) {
  if (wall_0) {
    law_cell3D_8(x_0, y_0, z_0, s_0);
  } else {
    law_cell2D_9(x_0, y_0, s_0, j_0);
  }
}
fn law_wetted_19(dry_0: f32, wet_0: f32) -> f32 {
  let got_0 = law_wetter_20(dry_0);
  let got_1 = law_mix_11(dry_0, got_0, wet_0);
  return got_1;
}
fn law_wetter_20(r_0: f32) -> f32 {
  return (r_0 / ((1.777 * (1.0 - r_0)) + r_0));
}
fn law_part_21(x_0: f32, y_0: f32) -> f32 {
  let got_0 = law_colTop_22(x_0, y_0);
  return (min(8.0, got_0) - 3.0);
}
fn law_colTop_22(x_0: f32, y_0: f32) -> f32 {
  let noise2D_0 = rock_noise2((x_0 / 8.0),(y_0 / 8.0), u32(372));
  let noise2D_1 = rock_noise2((x_0 / 2.3),(y_0 / 2.3), u32(373));
  let noise2D_2 = rock_noise2((y_0 / 6.0),1.0, u32(374));
  let smoothstep01_0 = law_smooth((-7.0), (-19.0), (x_0 + (3.0 * noise2D_2)));
  let noise2D_3 = rock_noise2((y_0 / 2.6),4.0, u32(375));
  let smoothstep01_1 = law_smooth(0.3, (-0.3), ((x_0 + 4.4) + (0.7 * noise2D_3)));
  let smoothstep01_2 = law_smooth((-1.0), 2.0, y_0);
  return (((((1.7 + (0.9 * noise2D_0)) + (0.45 * noise2D_1)) - (0.1 * (y_0 - 4.0))) + (6.0 * smoothstep01_0)) + ((2.3 * smoothstep01_1) * smoothstep01_2));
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
  made_19_metal = 0;
  made_19_day = 0;
  law_part_0();
  let sent = vec3f(law_wetted_19(made_19_r, made_19_wet), law_wetted_19(made_19_g, made_19_wet), law_wetted_19(made_19_b, made_19_wet));
  return LawMatter(sent, made_19_h, made_19_a, made_19_f0, made_19_wet, made_19_soft, made_19_open, made_19_lost);
}
const LAW_FINEST_M = 0.0015;
const LAW_LIFT_M = 60.0;
fn lawBase(x: f32, y: f32, fp: f32) -> f32 { return law_part_21(x, y); }
