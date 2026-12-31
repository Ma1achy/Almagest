// Written by tools/build/law/write.mjs from patterns/lands; change it there.
fn law_hash(x: i32, y: i32, z: i32, s: i32) -> i32 { return bitcast<i32>(lattice_terrain(bitcast<u32>(x), bitcast<u32>(y), bitcast<u32>(z), bitcast<u32>(s))); }
fn law_smooth(from_: f32, to_: f32, x: f32) -> f32 { let t = clamp((x - from_) / (to_ - from_), 0.0, 1.0); return t * t * (3.0 - 2.0 * t); }
struct LawMatter { sent: vec3f, heightM: f32, rough: f32, f0: f32, wet: f32, soft: f32, open: f32, lost: f32 }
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
var<private> sample_1_d1: f32;
var<private> sample_1_d2: f32;
var<private> sample_1_e: f32;
var<private> sample_1_id: i32;
var<private> sample_1_id2: i32;
var<private> sample_1_cx: f32;
var<private> sample_1_cy: f32;
var<private> sample_0_n: f32;
var<private> sample_0_f: f32;
var<private> sample_0_lobe: f32;
var<private> sample_0_id: i32;
var<private> sample_0_face: f32;
var<private> sample_0_wet: bool;
var<private> sample_0_z: f32;
var<private> mats_10_w: array<f32, 5>;
var<private> mats_10_all: f32;
var<private> kept_12_h: f32;
var<private> kept_12_wet: f32;
var<private> kept_12_a: f32;
var<private> kept_12_soft: f32;
var<private> kept_12_r: f32;
var<private> kept_12_g: f32;
var<private> kept_12_b: f32;
var<private> sample_4_h: f32;
var<private> sample_4_id: i32;
var<private> sample_4_D: f32;
var<private> sample_4_r: f32;
var<private> sample_3_h: f32;
var<private> sample_3_r: f32;
var<private> sample_3_id: i32;
var<private> out_20_h: f32;
var<private> out_20_r: f32;
var<private> out_20_g: f32;
var<private> out_20_b: f32;
var<private> out_20_a: i32;
var<private> out_20_f0: f32;
var<private> out_20_wet: i32;
var<private> out_20_soft: i32;
var<private> out_20_open: i32;
var<private> out_20_lost: i32;
var<private> out_20_metal: i32;
var<private> out_20_day: i32;
var<private> kept_12_f0: f32;
var<private> kept_12_open: f32;
var<private> kept_12_lost: f32;
var<private> kept_12_metal: f32;
var<private> kept_12_day: i32;
fn law_part_0() {
  let x_0 = site_18_x;
  let y_0 = site_18_y;
  let fp_0 = site_18_fp;
  let got_0 = law_part_1(x_0, y_0);
  let got_1 = law_part_2(x_0, y_0, fp_0);
  _ = law_terrace_4(got_1, x_0, y_0, 0.6, 3.4, 0.26, 0.26, fp_0, 60.0, 0.25);
  let face_0 = sample_0_face;
  let wet_0 = sample_0_wet;
  let id_0 = sample_0_id;
  let f_0 = sample_0_f;
  let noise2D_0 = rock_noise2((x_0 / 13.6),(y_0 / 13.6), u32(80));
  let smoothstep01_0 = law_smooth((-1.1), 0.0, noise2D_0);
  let active_0 = (smoothstep01_0 * select(0.35, 1.0, wet_0));
  law_rock_7(90.0, 0.6);
  let fractalNoise2D_0 = law_fractalNoise2D_3(x_0, y_0, 1.9, 0.4, fp_0, 91.0, 7.0);
  law_tint_12(vec3f(0.802615928, 0.764276578, 0.660077757), (0.86 + (0.08 * fractalNoise2D_0)));
  let noise2D_1 = rock_noise2((x_0 / 3.0),(y_0 / 3.0), u32(92));
  let got_2 = law_sat_9((((1.0 - active_0) * 0.7) + (0.25 * noise2D_1)));
  law_over_13(vec3f(0.52643641, 0.464231648, 0.375193493), got_2, 0.92);
  made_19_soft = 0.2;
  let got_3 = law_along_15();
  let noise2D_2 = rock_noise2((x_0 / 0.5),(y_0 / 0.5), u32(93));
  let noise2D_3 = rock_noise2(((got_3 / 0.16) + (0.6 * noise2D_2)),(site_18_at / 0.9), u32(94));
  let noise2D_4 = rock_noise2((got_3 / 0.05),(site_18_at / 0.4), u32(95));
  let smoothstep01_1 = law_smooth(0.02, 0.008, fp_0);
  let noise2D_5 = rock_noise2((got_3 / 0.3),(site_18_at / 0.3), u32(96));
  let was_0 = site_18_slope;
  let smoothstep01_2 = law_smooth(0.05, 0.3, was_0);
  let smoothstep01_3 = law_smooth(0.03, 0.01, fp_0);
  made_19_h = (made_19_h + (((face_0 * 0.6) * ((0.03 * noise2D_3) + ((0.012 * noise2D_4) * smoothstep01_1))) + ((((0.012 * max(0.0, sin((((site_18_at / 0.11) * 6.28) + (2.5 * noise2D_5))))) * smoothstep01_2) * (1.0 - (0.5 * face_0))) * smoothstep01_3)));
  let got_4 = law_bit_6(id_0, 3.0);
  let Tm_0 = ((f32((66 - (6 * select(1, 0, (got_1 > 0.0))))) - (22.0 * got_4)) - (14.0 * (1.0 - active_0)));
  let fractalNoise2D_1 = law_fractalNoise2D_3(x_0, y_0, 1.5, 0.4, fp_0, 97.0, 6.0);
  law_mats_16((Tm_0 + (5.0 * fractalNoise2D_1)));
  let fractalNoise2D_2 = law_fractalNoise2D_3(got_3, (site_18_at * 0.4), 0.8, 0.4, fp_0, 98.0, 7.0);
  let smoothstep01_4 = law_smooth(0.12, 0.0, f_0);
  let smoothstep01_5 = law_smooth((-0.1), 0.6, (((0.62 + (0.5 * fractalNoise2D_2)) + (0.45 * face_0)) - (0.3 * smoothstep01_4)));
  let m_0 = ((active_0 * mats_10_all) * smoothstep01_5);
  if ((m_0 > 0.0)) {
    let was_1 = mats_10_w;
    law_overAll_17(was_1, (0.82 * m_0), 1.05);
  }
  let smoothstep01_6 = law_smooth(0.1, 0.0, f_0);
  let got_5 = law_sat_9(((0.25 + (0.9 * face_0)) + smoothstep01_6));
  made_19_wet = (active_0 * got_5);
  made_19_a = 0.6;
  if ((got_0 < 1.0)) {
    kept_12_h = 0.0;
    kept_12_wet = 0.0;
    kept_12_a = 1.0;
    kept_12_soft = 0.0;
    law_meadow_19(77.0);
    let fractalNoise2D_3 = law_fractalNoise2D_3(x_0, y_0, 2.0, 0.5, fp_0, 78.0, 5.0);
    let smoothstep01_7 = law_smooth(0.6, 0.3, (got_0 + (0.12 * fractalNoise2D_3)));
    law_lay_29(smoothstep01_7);
  }
}
fn law_part_1(x_0: f32, y_0: f32) -> f32 {
  let noise2D_0 = rock_noise2((y_0 / 9.0),(x_0 / 20.0), u32(24));
  let smoothstep01_0 = law_smooth(44.0, 32.0, (abs((x_0 - 2.0)) + (5.0 * noise2D_0)));
  let smoothstep01_1 = law_smooth(75.0, 55.0, y_0);
  return (smoothstep01_0 * smoothstep01_1);
}
fn law_part_2(x_0: f32, y_0: f32, fp_0: f32) -> f32 {
  let fractalNoise2D_0 = law_fractalNoise2D_3(x_0, y_0, 34.0, 0.9, fp_0, 22.0, 4.0);
  return ((0.21 * y_0) + (1.5 * fractalNoise2D_0));
}
fn law_fractalNoise2D_3(x_0: f32, y_0: f32, L_0: f32, H_0: f32, fp_0: f32, s_0: f32, n_0: f32) -> f32 {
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
fn law_terrace_4(h0_0: f32, x_0: f32, y_0: f32, step_0: f32, wide_0: f32, deep_0: f32, wall_0: f32, fp_0: f32, s_0: f32, dry_0: f32) -> f32 {
  let noise2D_0 = rock_noise2(((x_0 / wide_0) * 0.7),((y_0 / wide_0) * 0.7), u32(i32((s_0 + 3.0))));
  let wx_0 = (0.35 * noise2D_0);
  let noise2D_1 = rock_noise2((((x_0 / wide_0) * 0.7) + 7.0),((y_0 / wide_0) * 0.7), u32(i32((s_0 + 4.0))));
  let wy_0 = (0.35 * noise2D_1);
  law_cell2D_5(((x_0 / wide_0) + wx_0), ((y_0 / wide_0) + wy_0), s_0, 1.0);
  let lobe_0 = (sample_1_d1 * sample_1_d1);
  let id_0 = sample_1_id;
  let noise2D_2 = rock_noise2((x_0 / (2.4 * wide_0)),(y_0 / (2.4 * wide_0)), u32(i32((s_0 + 1.0))));
  let noise2D_3 = rock_noise2((x_0 / (0.16 * wide_0)),(y_0 / (0.16 * wide_0)), u32(i32((s_0 + 2.0))));
  let q_0 = ((((h0_0 / step_0) + (1.9 * lobe_0)) + (0.9 * noise2D_2)) + (0.05 * noise2D_3));
  let n_0 = floor(q_0);
  let f_0 = (q_0 - n_0);
  sample_0_n = n_0;
  sample_0_f = f_0;
  sample_0_lobe = lobe_0;
  sample_0_id = id_0;
  let got_0 = law_bit_6(id_0, 0.0);
  let w_0 = (wall_0 * (0.8 + (0.4 * got_0)));
  let smoothstep01_0 = law_smooth((1.0 - w_0), 1.0, f_0);
  sample_0_face = select(0.0, smoothstep01_0, (smoothstep01_0 > 0.02));
  let smoothstep01_1 = law_smooth(0.02, 0.14, f_0);
  let smoothstep01_2 = law_smooth((1.0 - w_0), ((1.0 - w_0) - 0.22), f_0);
  let basin_0 = (smoothstep01_1 * smoothstep01_2);
  let square_0 = ((f_0 - 0.015) / 0.03);
  let lip_0 = exp((-(square_0 * square_0)));
  var both_0 = ((f_0 > 0.02) && (f_0 < (1.0 - (w_0 * 0.6))));
  if (both_0) {
    let got_1 = law_bit_6(id_0, 10.0);
    both_0 = (got_1 > dry_0);
  }
  sample_0_wet = both_0;
  let noise2D_4 = rock_noise2((x_0 / (0.05 * wide_0)),(y_0 / (0.05 * wide_0)), u32(i32((s_0 + 6.0))));
  let got_2 = law_bit_6(id_0, 20.0);
  let z_0 = (((step_0 * (n_0 + smoothstep01_0)) + (((0.05 * step_0) * lip_0) * (1.0 + (0.4 * noise2D_4)))) - ((deep_0 * basin_0) * (0.5 + (0.5 * got_2))));
  sample_0_z = ((step_0 * n_0) + (0.016 * step_0));
  return z_0;
}
fn law_cell2D_5(x_0: f32, y_0: f32, s_0: f32, j_0: f32) {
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
      let got_0 = law_bit_6(hash_0, 0.0);
      let X_0 = ((((i0_0 + p_0) + 0.5) + (j_0 * (got_0 - 0.5))) - x_0);
      let got_1 = law_bit_6(hash_0, 10.0);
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
fn law_bit_6(h_0: i32, k_0: f32) -> f32 {
  return (f32((i32(bitcast<u32>(h_0) >> u32(i32(k_0))) & 1023)) / 1023.0);
}
fn law_rock_7(s_0: f32, big_0: f32) {
  let fp_0 = site_18_fp;
  let x_0 = site_18_x;
  let y_0 = site_18_y;
  let z_0 = site_18_z;
  let zc_0 = site_18_at;
  var h_0: f32 = 0.0;
  var tone_0: i32 = 0;
  var gap_0: i32 = 1;
  var age_0: i32 = 1;
  var glossy_0: f32 = 0.8;
  var edge_0: i32 = 9;
  var lost_0: f32 = 0.012;
  let wall_0 = (site_18_slope > 0.8);
  var one_0: f32;
  if (wall_0) {
    let fractalNoise3D_0 = law_fractalNoise3D_8(x_0, y_0, z_0, min(big_0, 9.0), 0.8, fp_0, (s_0 + 1.0), 8.0);
    one_0 = fractalNoise3D_0;
  } else {
    let fractalNoise2D_0 = law_fractalNoise2D_3(x_0, y_0, big_0, 0.8, fp_0, (s_0 + 1.0), 8.0);
    one_0 = fractalNoise2D_0;
  }
  h_0 = (h_0 + (((0.01 * pow(max(big_0, 0.0), 0.8)) * 0.55) * one_0));
  let smoothstep01_0 = law_smooth(0.0004, 0.02, fp_0);
  lost_0 = (lost_0 + ((0.416666667 * smoothstep01_0) * 0.1));
  if (((0.02 * big_0) > (2.0 * fp_0))) {
    let L_0 = (0.02 * big_0);
    let noise3D_0 = rock_noise3((x_0 / (L_0 * 9.0)),(y_0 / (L_0 * 9.0)),(zc_0 / (L_0 * 5.0)), u32(i32((s_0 + 33.0))));
    let got_0 = law_sat_9((0.5 + (0.8 * noise3D_0)));
    let cl_0 = (0.3 * (0.4 + (1.2 * got_0)));
    var q_0: f32 = 0.0;
    loop {
      if (!((q_0 < 2.0))) { break; }
      let l_0 = (L_0 * select(1.0, 0.38, (q_0 != 0.0)));
      if ((l_0 < (2.0 * fp_0))) {
        break;
      }
      law_cells_10(wall_0, ((x_0 / l_0) + (q_0 * 3.0)), (y_0 / l_0), (z_0 / l_0), ((s_0 + 30.0) + q_0));
      let was_0 = sample_1_id;
      let got_1 = law_bit_6(was_0, 10.0);
      let rad_0 = (0.22 + (0.3 * got_1));
      let was_1 = sample_1_d1;
      let noise3D_1 = rock_noise3((x_0 / (0.4 * l_0)),(y_0 / (0.4 * l_0)),(z_0 / (0.4 * l_0)), u32(i32((s_0 + 34.0))));
      let d_0 = (was_1 * (1.0 + (0.25 * noise3D_1)));
      let was_2 = sample_1_id;
      let got_2 = law_bit_6(was_2, 0.0);
      if (((got_2 < cl_0) && (d_0 < rad_0))) {
        let square_0 = (d_0 / rad_0);
        let smoothstep01_1 = law_smooth(2.0, 4.0, (l_0 / fp_0));
        let q2_0 = (sqrt(max((1.0 - (square_0 * square_0)), 0.0)) * smoothstep01_1);
        h_0 = (h_0 - ((((0.4 * l_0) * rad_0) * 2.0) * q2_0));
        made_19_open = (made_19_open * (1.0 - (0.35 * q2_0)));
      }
      continuing {
        q_0 = q_0 + 1.0;
      }
    }
  }
  let noise3D_2 = rock_noise3((x_0 / (0.9 * big_0)),(y_0 / (0.9 * big_0)),(zc_0 / (0.9 * big_0)), u32(i32((s_0 + 5.0))));
  let fractalNoise3D_1 = law_fractalNoise3D_8(x_0, y_0, zc_0, (0.22 * big_0), 0.25, fp_0, (s_0 + 15.0), 4.0);
  law_tint_12(vec3f(0.802689369, 0.760761924, 0.643267538), max(0.3, (f32((1 + tone_0)) + (0.05 * ((0.9 * noise3D_2) + (0.6 * fractalNoise3D_1))))));
  let hollow_0 = lawHollow(max(0.5, (60.0 * fp_0)));
  let got_3 = law_sat_9((0.5 + (4.0 * hollow_0)));
  let got_4 = law_sat_9((0.45 + (0.7 * site_18_nz)));
  let fractalNoise3D_2 = law_fractalNoise3D_8(x_0, y_0, (0.75 * zc_0), (1.3 * big_0), 0.55, fp_0, (s_0 + 7.0), 5.0);
  if ((f32(edge_0) < (0.05 * big_0))) {
    let was_3 = edge_0;
    let smoothstep01_2 = law_smooth((0.2 * big_0), (0.02 * big_0), fp_0);
    let t_0 = (((1.0 - (f32(was_3) / (0.05 * big_0))) * smoothstep01_2) * 0.04);
    made_19_r = (made_19_r * (1.0 + t_0));
    made_19_g = (made_19_g * (1.0 + t_0));
    made_19_b = (made_19_b * (1.0 + t_0));
  }
  made_19_open = (made_19_open * (1.0 - (0.7 * f32((1 - gap_0)))));
  made_19_h = (made_19_h + h_0);
  made_19_a = glossy_0;
  made_19_f0 = 0.04;
  let was_4 = made_19_lost;
  let was_5 = lost_0;
  made_19_lost = max(was_4, was_5);
}
fn law_fractalNoise3D_8(x_0: f32, y_0: f32, z_0: f32, L_0: f32, H_0: f32, fp_0: f32, s_0: f32, n_0: f32) -> f32 {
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
fn law_sat_9(x_0: f32) -> f32 {
  return select(select(x_0, 1.0, (x_0 > 1.0)), 0.0, (x_0 < 0.0));
}
fn law_cells_10(wall_0: bool, x_0: f32, y_0: f32, z_0: f32, s_0: f32) {
  if (wall_0) {
    law_cell3D_11(x_0, y_0, z_0, s_0);
  } else {
    law_cell2D_5(x_0, y_0, s_0, 0.95);
  }
}
fn law_cell3D_11(x_0: f32, y_0: f32, z_0: f32, s_0: f32) {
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
        let got_0 = law_bit_6(hash3_0, 0.0);
        let X_0 = ((((i0_0 + p_0) + 0.5) + (0.62 * (got_0 - 0.5))) - x_0);
        let got_1 = law_bit_6(hash3_0, 10.0);
        let Y_0 = ((((j0_0 + q_0) + 0.5) + (0.62 * (got_1 - 0.5))) - y_0);
        let got_2 = law_bit_6(hash3_0, 20.0);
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
fn law_tint_12(c_0: vec3f, m_0: f32) {
  made_19_r = (c_0.x * m_0);
  made_19_g = (c_0.y * m_0);
  made_19_b = (c_0.z * m_0);
}
fn law_over_13(c_0: vec3f, t_0: f32, m_0: f32) {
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
fn law_mix_14(a_0: f32, b_0: f32, t_0: f32) -> f32 {
  return (a_0 + ((b_0 - a_0) * t_0));
}
fn law_along_15() -> f32 {
  let was_0 = site_18_gy;
  let was_1 = site_18_gx;
  let a_0 = (floor((atan2(was_0, was_1) / 0.785398163) + 0.5) * 0.785398163);
  let was_2 = site_18_y;
  let was_3 = site_18_x;
  return (((was_2 * cos(a_0)) - (was_3 * sin(a_0))) + (13.7 * a_0));
}
fn law_mats_16(T_0: f32) {
  var s_0: f32 = 0.0;
  loop {
    {
      let smoothstep01_0 = law_smooth(74.0, 71.0, T_0);
      let smoothstep01_1 = law_smooth(61.0, 66.0, T_0);
      mats_10_w[0] = (smoothstep01_0 * smoothstep01_1);
      s_0 = (s_0 + mats_10_w[0]);
    }
    {
      let smoothstep01_2 = law_smooth(67.0, 62.0, T_0);
      let smoothstep01_3 = law_smooth(48.0, 54.0, T_0);
      mats_10_w[1] = (smoothstep01_2 * smoothstep01_3);
      s_0 = (s_0 + mats_10_w[1]);
    }
    {
      let smoothstep01_4 = law_smooth(56.0, 50.0, T_0);
      let smoothstep01_5 = law_smooth(40.0, 45.0, T_0);
      mats_10_w[2] = (smoothstep01_4 * smoothstep01_5);
      s_0 = (s_0 + mats_10_w[2]);
    }
    {
      let smoothstep01_6 = law_smooth(47.0, 41.0, T_0);
      let smoothstep01_7 = law_smooth(30.0, 36.0, T_0);
      mats_10_w[3] = (smoothstep01_6 * smoothstep01_7);
      s_0 = (s_0 + mats_10_w[3]);
    }
    {
      let smoothstep01_8 = law_smooth(37.0, 32.0, T_0);
      let smoothstep01_9 = law_smooth(17.0, 24.0, T_0);
      mats_10_w[4] = (smoothstep01_8 * smoothstep01_9);
      s_0 = (s_0 + mats_10_w[4]);
    }
    break;
  }
  mats_10_all = min(1.0, (s_0 * 1.1));
  if ((s_0 > 0.0)) {
    loop {
      {
        mats_10_w[0] = (mats_10_w[0] / s_0);
      }
      {
        mats_10_w[1] = (mats_10_w[1] / s_0);
      }
      {
        mats_10_w[2] = (mats_10_w[2] / s_0);
      }
      {
        mats_10_w[3] = (mats_10_w[3] / s_0);
      }
      {
        mats_10_w[4] = (mats_10_w[4] / s_0);
      }
      break;
    }
  }
}
fn law_overAll_17(weights_0: array<f32, 5>, t_0: f32, m_0: f32) {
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
  let was_0 = made_19_r;
  let got_0 = law_mix_14(was_0, (sent_0.x * m_0), t_0);
  made_19_r = got_0;
  let was_1 = made_19_g;
  let got_1 = law_mix_14(was_1, (sent_0.y * m_0), t_0);
  made_19_g = got_1;
  let was_2 = made_19_b;
  let got_2 = law_mix_14(was_2, (sent_0.z * m_0), t_0);
  made_19_b = got_2;
  loop {
    {
      let was_3 = part_0[0];
      let got_3 = law_mix_18(was_3, t_0);
    }
    {
      let was_4 = part_0[1];
      let got_4 = law_mix_18(was_4, t_0);
    }
    {
      let was_5 = part_0[2];
      let got_5 = law_mix_18(was_5, t_0);
    }
    {
      let was_6 = part_0[3];
      let got_6 = law_mix_18(was_6, t_0);
    }
    {
      let was_7 = part_0[4];
      let got_7 = law_mix_18(was_7, t_0);
    }
    {
      let was_8 = part_0[5];
      let got_8 = law_mix_18(was_8, t_0);
    }
    {
      let was_9 = part_0[6];
      let got_9 = law_mix_18(was_9, t_0);
    }
    {
      let was_10 = part_0[7];
      let got_10 = law_mix_18(was_10, t_0);
    }
    break;
  }
}
fn law_mix_18(b_0: f32, t_0: f32) -> f32 {
  return (0.0 + ((b_0 - 0.0) * t_0));
}
fn law_meadow_19(s_0: f32) {
  let was_0 = site_18_x;
  let noise2D_0 = rock_noise2((site_18_x / 90.0),(site_18_y / 90.0), u32(i32((s_0 + 7.0))));
  let smoothstep01_0 = law_smooth(210.0, 420.0, (length(vec2f(was_0, (site_18_y - 40.0))) + (70.0 * noise2D_0)));
  if ((smoothstep01_0 > 0.5)) {
    law_forest_20((s_0 + 8.0), 6.0);
    return;
  }
  law_earth_22(vec3f(0.489469193, 0.463826469, 0.371262869), 0.02, s_0);
  let was_1 = site_18_x;
  let was_2 = site_18_y;
  let was_3 = site_18_fp;
  let fractalNoise2D_0 = law_fractalNoise2D_3(was_1, was_2, 5.0, 0.5, was_3, (s_0 + 1.0), 6.0);
  let smoothstep01_1 = law_smooth((-1.1), 0.7, fractalNoise2D_0);
  let g_0 = (0.9 * smoothstep01_1);
  if ((g_0 > 0.0)) {
    out_20_h = 0.0;
    out_20_r = 0.2;
    out_20_g = 0.2;
    out_20_b = 0.2;
    out_20_a = 1;
    out_20_f0 = 0.04;
    out_20_wet = 0;
    out_20_soft = 0;
    out_20_open = 1;
    out_20_lost = 0;
    out_20_metal = 0;
    out_20_day = 0;
    law_turf_25(vec3f(0.163180961, 0.169322, 0.076957875), 0.13, (s_0 + 2.0));
    law_lay_27(g_0);
  }
}
fn law_forest_20(s_0: f32, D_0: f32) {
  let x_0 = site_18_x;
  let y_0 = site_18_y;
  let fp_0 = site_18_fp;
  let fractalNoise2D_0 = law_fractalNoise2D_3(x_0, y_0, (14.0 * D_0), 0.4, fp_0, s_0, 7.0);
  law_tint_21(vec3f(0.0436232097, 0.0622864416, 0.0225881016), (1.0 + (0.18 * fractalNoise2D_0)));
  if ((D_0 > (1.6 * fp_0))) {
    let noise2D_0 = rock_noise2(((x_0 / D_0) * 2.0),((y_0 / D_0) * 2.0), u32(i32((s_0 + 1.0))));
    let noise2D_1 = rock_noise2((((x_0 / D_0) * 2.0) + 5.0),((y_0 / D_0) * 2.0), u32(i32((s_0 + 2.0))));
    law_cell2D_5(((x_0 / D_0) + (0.25 * noise2D_0)), ((y_0 / D_0) + (0.25 * noise2D_1)), (s_0 + 3.0), 1.0);
    let id_0 = sample_1_id;
    let got_0 = law_sat_9((1.0 - ((sample_1_d1 * sample_1_d1) * 2.2)));
    let smoothstep01_0 = law_smooth(1.6, 3.5, (D_0 / fp_0));
    let got_1 = law_bit_6(id_0, 0.0);
    kept_12_h = (kept_12_h + ((smoothstep01_0 * D_0) * ((0.55 * sqrt(max(got_0, 0.0))) + (0.6 * (got_1 - 0.5)))));
    let got_2 = law_bit_6(id_0, 10.0);
    let t_0 = (1.0 + (smoothstep01_0 * ((0.8 * (got_2 - 0.5)) + (0.5 * (got_0 - 0.55)))));
    let got_3 = law_bit_6(id_0, 20.0);
    kept_12_r = (kept_12_r * (t_0 * (1.0 + ((0.4 * smoothstep01_0) * (got_3 - 0.5)))));
    kept_12_g = (kept_12_g * t_0);
    kept_12_b = (kept_12_b * t_0);
    let fractalNoise2D_1 = law_fractalNoise2D_3(x_0, y_0, (D_0 / 3.0), 0.5, fp_0, (s_0 + 4.0), 5.0);
    kept_12_h = (kept_12_h + ((0.05 * D_0) * fractalNoise2D_1));
    kept_12_r = (kept_12_r * (1.0 + (0.12 * fractalNoise2D_1)));
    kept_12_g = (kept_12_g * (1.0 + (0.12 * fractalNoise2D_1)));
  }
}
fn law_tint_21(c_0: vec3f, m_0: f32) {
  kept_12_r = (c_0.x * m_0);
  kept_12_g = (c_0.y * m_0);
  kept_12_b = (c_0.z * m_0);
}
fn law_earth_22(c_0: vec3f, D_0: f32, s_0: f32) {
  let x_0 = site_18_x;
  let y_0 = site_18_y;
  let fp_0 = site_18_fp;
  let fractalNoise2D_0 = law_fractalNoise2D_3(x_0, y_0, 1.7, 0.4, fp_0, s_0, 5.0);
  law_tint_21(c_0, (1.0 + (0.1 * fractalNoise2D_0)));
  kept_12_a = 1.0;
  let fractalNoise2D_1 = law_fractalNoise2D_3(x_0, y_0, (9.0 * D_0), 0.7, fp_0, (s_0 + 1.0), 8.0);
  kept_12_h = (kept_12_h + ((0.35 * D_0) * fractalNoise2D_1));
  law_pack_23(x_0, y_0, D_0, max((D_0 / 32.0), (D_0 / pow(max(2.0, 0.0), max(0.0, floor(log2((D_0 / (1.4 * fp_0)))))))), 0.55, 0.5, 0.62, fp_0, (s_0 + 2.0), 1.05);
  if ((sample_4_h > 0.0)) {
    let fractalNoise2D_2 = law_fractalNoise2D_3(x_0, y_0, (0.5 * sample_4_D), 0.7, fp_0, (s_0 + 8.0), 4.0);
    kept_12_h = (kept_12_h + ((sample_4_h * 0.9) + ((0.05 * sample_4_D) * fractalNoise2D_2)));
    let was_0 = sample_4_id;
    let got_0 = law_bit_6(was_0, 0.0);
    let was_1 = sample_4_r;
    let smoothstep01_0 = law_smooth(0.6, 1.0, was_1);
    let t_0 = ((0.86 + (0.26 * got_0)) - (0.12 * smoothstep01_0));
    kept_12_r = (kept_12_r * t_0);
    kept_12_g = (kept_12_g * t_0);
    kept_12_b = (kept_12_b * t_0);
  } else {
    kept_12_r = (kept_12_r * 0.86);
    kept_12_g = (kept_12_g * 0.84);
    kept_12_b = (kept_12_b * 0.82);
  }
}
fn law_pack_23(x_0: f32, y_0: f32, D_0: f32, small_0: f32, cover_0: f32, round_0: f32, flat_0: f32, fp_0: f32, s_0: f32, grow_0: f32) {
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
    let stone_0 = law_stone_24((x_0 + ((k_0 * 3.7) * D_0)), (y_0 - ((k_0 * 1.9) * D_0)), was_0, (cover_0 * pow(max(grow_0, 0.0), k_0)), round_0, flat_0, (s_0 + (31.0 * k_0)));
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
fn law_stone_24(x_0: f32, y_0: f32, D_0: f32, cover_0: f32, round_0: f32, flat_0: f32, s_0: f32) -> f32 {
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
      let got_0 = law_bit_6(hash_0, 20.0);
      if ((got_0 > cover_0)) {
        continue;
      }
      let hash_1 = law_hash(hash_0, 5, 0, i32(s_0));
      let got_1 = law_bit_6(hash_1, 0.0);
      let R_0 = ((0.5 * D_0) * (0.55 + (0.45 * got_1)));
      let got_2 = law_bit_6(hash_0, 0.0);
      let px_0 = ((((((X_0 - i0_0) - p_0) - 0.5) - (0.7 * (got_2 - 0.5))) * g_0) / R_0);
      let got_3 = law_bit_6(hash_0, 10.0);
      let py_0 = ((((((Y_0 - j0_0) - q_0) - 0.5) - (0.7 * (got_3 - 0.5))) * g_0) / R_0);
      if ((((px_0 * px_0) + (py_0 * py_0)) > 2.2)) {
        continue;
      }
      let got_4 = law_bit_6(hash_1, 10.0);
      let a_0 = (got_4 * 6.283);
      let c_0 = cos(a_0);
      let n_0 = sin(a_0);
      let got_5 = law_bit_6(hash_1, 20.0);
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
      let got_7 = law_bit_6(hash_3, 0.0);
      let hash_4 = law_hash(hash_1, 2, 0, 3);
      let got_8 = law_bit_6(hash_4, 10.0);
      let tilt_0 = (((1.0 - round_0) * 0.35) * (((got_7 - 0.5) * u_0) + ((got_8 - 0.5) * v_0)));
      let got_9 = law_mix_14((min(1.0, ((1.0 - r_0) * 3.2)) * (0.8 + tilt_0)), sqrt(max((1.0 - (r_0 * r_0)), 0.0)), (0.35 + (0.65 * round_0)));
      let got_10 = law_bit_6(hash_1, 5.0);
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
fn law_turf_25(c_0: vec3f, tall_0: f32, s_0: f32) {
  let x_0 = site_18_x;
  let y_0 = site_18_y;
  let fp_0 = site_18_fp;
  let fractalNoise2D_0 = law_fractalNoise2D_3(x_0, y_0, 3.0, 0.35, fp_0, s_0, 7.0);
  law_tint_26(c_0, (1.0 + (0.16 * fractalNoise2D_0)));
  out_20_a = 1;
  var l_0: f32 = (tall_0 * 1.1);
  var h_0: f32 = 0.0;
  var i_0: f32 = 0.0;
  loop {
    if (!(((i_0 < 4.0) && (l_0 > (2.0 * fp_0))))) { break; }
    law_cell2D_5((x_0 / l_0), (y_0 / l_0), (s_0 + i_0), 1.0);
    let was_0 = h_0;
    let was_1 = sample_1_id;
    let got_0 = law_bit_6(was_1, 0.0);
    let got_1 = law_sat_9((1.0 - (1.5 * sample_1_d1)));
    let smoothstep01_0 = law_smooth(2.0, 5.0, (l_0 / fp_0));
    h_0 = max(was_0, ((((tall_0 * (0.5 + (0.5 * got_0))) * got_1) * pow(max(0.7, 0.0), i_0)) * smoothstep01_0));
    continuing {
      i_0 = i_0 + 1.0;
      l_0 = (l_0 * 0.5);
    }
  }
  out_20_h = (out_20_h + h_0);
  let got_2 = law_sat_9(((h_0 / tall_0) * 1.6));
  let smoothstep01_1 = law_smooth(0.25, 1.0, ((2.0 * fp_0) / (tall_0 * 1.1)));
  let t_0 = ((0.62 + (0.55 * got_2)) + (0.22 * smoothstep01_1));
  out_20_r = (out_20_r * t_0);
  out_20_g = (out_20_g * t_0);
  out_20_b = (out_20_b * t_0);
}
fn law_tint_26(c_0: vec3f, m_0: f32) {
  out_20_r = (c_0.x * m_0);
  out_20_g = (c_0.y * m_0);
  out_20_b = (c_0.z * m_0);
}
fn law_lay_27(t_0: f32) {
  if ((t_0 <= 0.0)) {
    return;
  }
  loop {
    break;
  }
  let was_0 = kept_12_r;
  let was_1 = out_20_r;
  let got_0 = law_mix_14(was_0, was_1, t_0);
  kept_12_r = got_0;
  let was_2 = kept_12_g;
  let was_3 = out_20_g;
  let got_1 = law_mix_14(was_2, was_3, t_0);
  kept_12_g = got_1;
  let was_4 = kept_12_b;
  let was_5 = out_20_b;
  let got_2 = law_mix_14(was_4, was_5, t_0);
  kept_12_b = got_2;
  let was_6 = kept_12_a;
  let was_7 = out_20_a;
  let got_3 = law_mix_28(was_6, was_7, t_0);
  kept_12_a = got_3;
  let was_8 = kept_12_f0;
  let was_9 = out_20_f0;
  let got_4 = law_mix_14(was_8, was_9, t_0);
  kept_12_f0 = got_4;
  let was_10 = kept_12_wet;
  let was_11 = out_20_wet;
  let got_5 = law_mix_28(was_10, was_11, t_0);
  kept_12_wet = got_5;
  let was_12 = kept_12_soft;
  let was_13 = out_20_soft;
  let got_6 = law_mix_28(was_12, was_13, t_0);
  kept_12_soft = got_6;
  let was_14 = kept_12_open;
  let was_15 = out_20_open;
  let got_7 = law_mix_28(was_14, was_15, t_0);
  kept_12_open = got_7;
  let was_16 = kept_12_lost;
  let was_17 = out_20_lost;
  let got_8 = law_mix_28(was_16, was_17, t_0);
  kept_12_lost = got_8;
  let was_18 = kept_12_metal;
  let was_19 = out_20_metal;
  let got_9 = law_mix_28(was_18, was_19, t_0);
  kept_12_metal = got_9;
  var one_0: i32;
  if ((t_0 > 0.5)) {
    let was_20 = out_20_day;
    one_0 = was_20;
  } else {
    let was_21 = kept_12_day;
    one_0 = was_21;
  }
  kept_12_day = one_0;
  kept_12_h = (kept_12_h + (t_0 * out_20_h));
}
fn law_mix_28(a_0: f32, b_0: i32, t_0: f32) -> f32 {
  return (a_0 + ((f32(b_0) - a_0) * t_0));
}
fn law_lay_29(t_0: f32) {
  if ((t_0 <= 0.0)) {
    return;
  }
  loop {
    break;
  }
  let was_0 = made_19_r;
  let was_1 = kept_12_r;
  let got_0 = law_mix_14(was_0, was_1, t_0);
  made_19_r = got_0;
  let was_2 = made_19_g;
  let was_3 = kept_12_g;
  let got_1 = law_mix_14(was_2, was_3, t_0);
  made_19_g = got_1;
  let was_4 = made_19_b;
  let was_5 = kept_12_b;
  let got_2 = law_mix_14(was_4, was_5, t_0);
  made_19_b = got_2;
  let was_6 = made_19_a;
  let was_7 = kept_12_a;
  let got_3 = law_mix_14(was_6, was_7, t_0);
  made_19_a = got_3;
  let was_8 = made_19_f0;
  let was_9 = kept_12_f0;
  let got_4 = law_mix_14(was_8, was_9, t_0);
  made_19_f0 = got_4;
  let was_10 = made_19_wet;
  let was_11 = kept_12_wet;
  let got_5 = law_mix_14(was_10, was_11, t_0);
  made_19_wet = got_5;
  let was_12 = made_19_soft;
  let was_13 = kept_12_soft;
  let got_6 = law_mix_14(was_12, was_13, t_0);
  made_19_soft = got_6;
  let was_14 = made_19_open;
  let was_15 = kept_12_open;
  let got_7 = law_mix_14(was_14, was_15, t_0);
  made_19_open = got_7;
  let was_16 = made_19_lost;
  let was_17 = kept_12_lost;
  let got_8 = law_mix_14(was_16, was_17, t_0);
  made_19_lost = got_8;
  let was_18 = made_19_metal;
  let was_19 = kept_12_metal;
  let got_9 = law_mix_14(was_18, was_19, t_0);
  made_19_metal = got_9;
  var one_0: i32;
  if ((t_0 > 0.5)) {
    let was_20 = kept_12_day;
    one_0 = was_20;
  } else {
    let was_21 = made_19_day;
    one_0 = was_21;
  }
  made_19_day = one_0;
  let was_22 = made_19_h;
  let was_23 = kept_12_h;
  let got_10 = law_mix_14(was_22, was_23, t_0);
  made_19_h = got_10;
}
fn law_wetted_30(dry_0: f32, wet_0: f32) -> f32 {
  let got_0 = law_wetter_31(dry_0);
  let got_1 = law_mix_14(dry_0, got_0, wet_0);
  return got_1;
}
fn law_wetter_31(r_0: f32) -> f32 {
  return (r_0 / ((1.777 * (1.0 - r_0)) + r_0));
}
fn law_part_32(x_0: f32, y_0: f32, fp_0: f32) -> f32 {
  let got_0 = law_part_2(x_0, y_0, fp_0);
  let got_1 = law_part_1(x_0, y_0);
  let terrace_0 = law_terrace_4(got_0, x_0, y_0, 0.6, 3.4, 0.26, 0.26, fp_0, 60.0, 0.25);
  let fractalNoise2D_0 = law_fractalNoise2D_3(x_0, y_0, 9.0, 0.8, fp_0, 110.0, 6.0);
  let got_2 = law_mix_14((got_0 + (0.3 * fractalNoise2D_0)), terrace_0, got_1);
  return got_2;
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
  let sent = vec3f(law_wetted_30(made_19_r, made_19_wet), law_wetted_30(made_19_g, made_19_wet), law_wetted_30(made_19_b, made_19_wet));
  return LawMatter(sent, made_19_h, made_19_a, made_19_f0, made_19_wet, made_19_soft, made_19_open, made_19_lost);
}
const LAW_FINEST_M = 0.004926733832949468;
const LAW_LIFT_M = 60.0;
fn lawBase(x: f32, y: f32, fp: f32) -> f32 { return law_part_32(x, y, fp); }
