// Written by tools/build/law/write.mjs from patterns/lands; change it there.
fn law_hash(x: i32, y: i32, z: i32, s: i32) -> i32 { return bitcast<i32>(lattice_terrain(bitcast<u32>(x), bitcast<u32>(y), bitcast<u32>(z), bitcast<u32>(s))); }
fn law_smooth(from_: f32, to_: f32, x: f32) -> f32 { let t = clamp((x - from_) / (to_ - from_), 0.0, 1.0); return t * t * (3.0 - 2.0 * t); }
struct LawMatter { sent: vec3f, heightM: f32, rough: f32, f0: f32, wet: f32, soft: f32, open: f32, lost: f32 }
const LAW_TABLE_0 = array<vec3f, 4>(vec3f(0.312, 0.31, 0.211333333), vec3f(0.0454, 0.04, 0.0322666667), vec3f(0.474, 0.26, 0.051), vec3f(0.328, 0.37, 0.178));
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
var<private> sample_4_id: i32;
var<private> sample_4_t: f32;
var<private> sample_4_e: f32;
var<private> sample_0_d1: f32;
var<private> sample_0_d2: f32;
var<private> sample_0_e: f32;
var<private> sample_0_id: i32;
var<private> sample_0_id2: i32;
var<private> sample_0_cx: f32;
var<private> sample_0_cy: f32;
var<private> kept_13_h: f32;
var<private> kept_13_a: i32;
var<private> kept_13_f0: f32;
var<private> kept_13_wet: i32;
var<private> kept_13_soft: i32;
var<private> kept_13_open: i32;
var<private> kept_13_lost: i32;
var<private> kept_13_metal: i32;
var<private> kept_13_day: i32;
var<private> kept_13_r: f32;
var<private> kept_13_g: f32;
var<private> kept_13_b: f32;
fn law_part_0() {
  let x_0 = site_17_x;
  let y_0 = site_17_y;
  let fp_0 = site_17_fp;
  let u_0 = ((x_0 * 0.939372713) + (y_0 * 0.342897807));
  let v_0 = ((y_0 * 0.939372713) - (x_0 * 0.342897807));
  law_rock_1(203.0);
  let noise2D_0 = rock_noise2(u_0,v_0, u32(204));
  let noise2D_1 = rock_noise2((u_0 + 9.0),v_0, u32(205));
  law_cell2D_9(((u_0 / 1.5) + (0.07 * noise2D_0)), ((v_0 / 2.85) + (0.06 * noise2D_1)), 206.0, 0.62);
  let e_0 = (sample_0_e * 1.5);
  let id_0 = sample_0_id;
  let got_0 = law_bit_3(id_0, 0.0);
  let noise2D_2 = rock_noise2((x_0 / 0.7),(y_0 / 0.7), u32(207));
  let w_0 = ((0.06 + (0.1 * got_0)) + (0.05 * noise2D_2));
  let smoothstep01_0 = law_smooth((w_0 + 0.13), (w_0 - 0.02), e_0);
  let noise2D_3 = rock_noise2((x_0 / 6.0),(y_0 / 6.0), u32(208));
  let smoothstep01_1 = law_smooth((-1.4), 0.6, noise2D_3);
  let dep_0 = ((0.75 * smoothstep01_1) + 0.12);
  let got_1 = law_bit_3(id_0, 10.0);
  made_18_h = (made_18_h + ((0.09 * (got_1 - 0.5)) - (dep_0 * pow(max(smoothstep01_0, 0.0), 1.5))));
  let noise2D_4 = rock_noise2((u_0 / 0.42),(v_0 / 1.6), u32(209));
  let run_0 = abs(noise2D_4);
  let smoothstep01_2 = law_smooth(0.35, 0.0, run_0);
  let smoothstep01_3 = law_smooth(1.2, 0.2, e_0);
  let smoothstep01_4 = law_smooth(0.12, 0.04, fp_0);
  made_18_h = (made_18_h - (((0.07 * smoothstep01_2) * smoothstep01_3) * smoothstep01_4));
  let was_0 = made_18_h;
  let smoothstep01_5 = law_smooth((-0.25), (-0.5), was_0);
  if ((smoothstep01_5 > 0.0)) {
    law_over_13(vec3f(0.0517226571, 0.0334981568, 0.0228673096), (0.7 * smoothstep01_5));
    let noise2D_5 = rock_noise2((x_0 / 0.35),(y_0 / 0.35), u32(210));
    let smoothstep01_6 = law_smooth(0.0, 0.7, (noise2D_5 + 0.4));
    law_over_13(vec3f(0.0466709512, 0.0823631578, 0.0277983518), ((0.75 * smoothstep01_5) * smoothstep01_6));
    let fractalNoise2D_0 = law_fractalNoise2D_6(x_0, y_0, 0.14, 0.4, fp_0, 211.0, 5.0);
    made_18_h = (made_18_h + ((0.1 * smoothstep01_5) * max(0.0, fractalNoise2D_0)));
  }
  let fractalNoise2D_1 = law_fractalNoise2D_6(x_0, y_0, 9.0, 0.5, fp_0, 212.0, 7.0);
  let smoothstep01_7 = law_smooth(0.75, 1.25, fractalNoise2D_1);
  if ((smoothstep01_7 > 0.0)) {
    law_fresh_17();
    law_turf_19(vec3f(0.0466709512, 0.0823631578, 0.0277983518), 0.07, 213.0);
    kept_13_h = (kept_13_h + 0.02);
    law_lay_21(smoothstep01_7);
  }
}
fn law_rock_1(s_0: f32) {
  let fp_0 = site_17_fp;
  let x_0 = site_17_x;
  let y_0 = site_17_y;
  let z_0 = site_17_z;
  let zc_0 = site_17_at;
  var h_0: f32 = 0.0;
  var tone_0: f32 = 0.0;
  var gap_0: f32 = 1.0;
  var age_0: i32 = 1;
  var glossy_0: f32 = 0.8;
  var edge_0: i32 = 9;
  var lost_0: f32 = 0.012;
  let wall_0 = (site_17_slope > 0.8);
  let noise2D_0 = rock_noise2((x_0 / 2.7),(y_0 / 2.7), u32(i32((s_0 + 20.0))));
  var zz_0: f32 = (((z_0 + ((-0.0124844051) * x_0)) + (0.0272789228 * y_0)) + (0.054 * noise2D_0));
  let was_0 = site_17_slope;
  let vis_0 = max((fp_0 * min(((was_0 + 0.03) + 0.05), 1.0)), 0.000001);
  if ((0.45 > (1.5 * vis_0))) {
    let was_1 = zz_0;
    law_bed_2(was_1, 0.45, (s_0 + 23.0));
    var id_0: i32 = sample_4_id;
    let smoothstep01_0 = law_smooth(1.5, 4.0, (0.45 / vis_0));
    let was_2 = id_0;
    let got_0 = law_bit_3(was_2, 10.0);
    let was_3 = id_0;
    let got_1 = law_bit_3(was_3, 0.0);
    tone_0 = (tone_0 + (((smoothstep01_0 * 0.06) * (got_1 - 0.5)) * 1.5));
    let was_4 = sample_4_e;
    let smoothstep01_1 = law_smooth(0.1, 0.0, was_4);
    let got_2 = law_sat_4((0.25 + site_17_slope));
    h_0 = (h_0 + (((smoothstep01_0 * 0.03) * (((got_0 - 0.5) * 1.6) - (smoothstep01_1 * 0.7))) * got_2));
    if ((site_17_slope > 0.4)) {
      let was_5 = gap_0;
      let was_6 = sample_4_e;
      let smoothstep01_2 = law_smooth(0.05, 0.0, was_6);
      gap_0 = min(was_5, (1.0 - ((0.35 * smoothstep01_0) * smoothstep01_2)));
    }
  }
  var one_0: f32;
  if (wall_0) {
    let fractalNoise3D_0 = law_fractalNoise3D_5(x_0, y_0, z_0, 1.0, 0.8, fp_0, (s_0 + 1.0), 8.0);
    one_0 = fractalNoise3D_0;
  } else {
    let fractalNoise2D_0 = law_fractalNoise2D_6(x_0, y_0, 1.0, 0.8, fp_0, (s_0 + 1.0), 8.0);
    one_0 = fractalNoise2D_0;
  }
  h_0 = (h_0 + (0.0055 * one_0));
  let smoothstep01_3 = law_smooth(0.0004, 0.02, fp_0);
  lost_0 = (lost_0 + ((0.416666667 * smoothstep01_3) * 0.1));
  if ((0.16 > (2.0 * fp_0))) {
    let noise3D_0 = rock_noise3((x_0 / 1.44),(y_0 / 1.44),(zc_0 / 0.8), u32(i32((s_0 + 33.0))));
    let got_3 = law_sat_4((0.5 + (0.8 * noise3D_0)));
    let cl_0 = (0.3 * (0.4 + (1.2 * got_3)));
    var q_0: f32 = 0.0;
    loop {
      if (!((q_0 < 2.0))) { break; }
      let l_0 = (0.16 * select(1.0, 0.38, (q_0 != 0.0)));
      if ((l_0 < (2.0 * fp_0))) {
        break;
      }
      law_cells_7(wall_0, ((x_0 / l_0) + (q_0 * 3.0)), (y_0 / l_0), (z_0 / l_0), ((s_0 + 30.0) + q_0));
      let was_7 = sample_0_id;
      let got_4 = law_bit_3(was_7, 10.0);
      let rad_0 = (0.22 + (0.3 * got_4));
      let was_8 = sample_0_d1;
      let noise3D_1 = rock_noise3((x_0 / (0.4 * l_0)),(y_0 / (0.4 * l_0)),(z_0 / (0.4 * l_0)), u32(i32((s_0 + 34.0))));
      let d_0 = (was_8 * (1.0 + (0.25 * noise3D_1)));
      let was_9 = sample_0_id;
      let got_5 = law_bit_3(was_9, 0.0);
      if (((got_5 < cl_0) && (d_0 < rad_0))) {
        let square_0 = (d_0 / rad_0);
        let smoothstep01_4 = law_smooth(2.0, 4.0, (l_0 / fp_0));
        let q2_0 = (sqrt(max((1.0 - (square_0 * square_0)), 0.0)) * smoothstep01_4);
        h_0 = (h_0 - ((((0.35 * l_0) * rad_0) * 2.0) * q2_0));
        made_18_open = (made_18_open * (1.0 - (0.35 * q2_0)));
      }
      continuing {
        q_0 = q_0 + 1.0;
      }
    }
  }
  let noise3D_2 = rock_noise3((x_0 / 0.9),(y_0 / 0.9),(zc_0 / 0.9), u32(i32((s_0 + 5.0))));
  let fractalNoise3D_1 = law_fractalNoise3D_5(x_0, y_0, zc_0, 0.22, 0.25, fp_0, (s_0 + 15.0), 4.0);
  law_tint_10(vec3f(0.572304388, 0.504484354, 0.425592752), max(0.3, ((1.0 + tone_0) + (0.08 * ((0.9 * noise3D_2) + (0.6 * fractalNoise3D_1))))));
  let hollow_0 = lawHollow(max(0.5, (60.0 * fp_0)));
  let got_6 = law_sat_4((0.5 + (4.0 * hollow_0)));
  let got_7 = law_sat_4((0.45 + (0.7 * site_17_nz)));
  let fractalNoise3D_2 = law_fractalNoise3D_5(x_0, y_0, (0.75 * zc_0), 1.3, 0.55, fp_0, (s_0 + 7.0), 5.0);
  let smoothstep01_5 = law_smooth((-0.9), 1.3, ((0.8 * fractalNoise3D_2) + (0.8 * (f32(age_0) - 0.5))));
  law_stain_11((((0.135 * smoothstep01_5) * (0.35 + (0.65 * got_7))) * (0.7 + (0.5 * got_6))));
  if ((f32(edge_0) < 0.05)) {
    let was_10 = edge_0;
    let smoothstep01_6 = law_smooth(0.2, 0.02, fp_0);
    let t_0 = (((1.0 - (f32(was_10) / 0.05)) * smoothstep01_6) * 0.04);
    made_18_r = (made_18_r * (1.0 + t_0));
    made_18_g = (made_18_g * (1.0 + t_0));
    made_18_b = (made_18_b * (1.0 + t_0));
  }
  if ((site_17_cut < 1.3)) {
    law_lichen_12((0.6 * (0.3 + (0.9 * f32(age_0)))), (s_0 + 70.0));
  }
  made_18_open = (made_18_open * (1.0 - (0.7 * (1.0 - gap_0))));
  made_18_h = (made_18_h + h_0);
  made_18_a = glossy_0;
  made_18_f0 = 0.04;
  let was_11 = made_18_lost;
  let was_12 = lost_0;
  made_18_lost = max(was_11, was_12);
}
fn law_bed_2(z_0: f32, L_0: f32, s_0: f32) {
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
  sample_4_id = hash_3;
  sample_4_t = ((u_0 - lo_0) / (hi_0 - lo_0));
  sample_4_e = min((u_0 - lo_0), (hi_0 - u_0));
}
fn law_bit_3(h_0: i32, k_0: f32) -> f32 {
  return (f32((i32(bitcast<u32>(h_0) >> u32(i32(k_0))) & 1023)) / 1023.0);
}
fn law_sat_4(x_0: f32) -> f32 {
  return select(select(x_0, 1.0, (x_0 > 1.0)), 0.0, (x_0 < 0.0));
}
fn law_fractalNoise3D_5(x_0: f32, y_0: f32, z_0: f32, L_0: f32, H_0: f32, fp_0: f32, s_0: f32, n_0: f32) -> f32 {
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
fn law_fractalNoise2D_6(x_0: f32, y_0: f32, L_0: f32, H_0: f32, fp_0: f32, s_0: f32, n_0: f32) -> f32 {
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
  sample_0_d1 = sqrt(max(was_0, 0.0));
  let was_1 = b_0;
  sample_0_d2 = sqrt(max(was_1, 0.0));
  sample_0_e = ((sample_0_d2 - sample_0_d1) * 0.5);
  let was_2 = ia_0;
  let hash_0 = law_hash(was_2, 1, 0, 7);
  sample_0_id = hash_0;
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
fn law_tint_10(c_0: vec3f, m_0: f32) {
  made_18_r = (c_0.x * m_0);
  made_18_g = (c_0.y * m_0);
  made_18_b = (c_0.z * m_0);
}
fn law_stain_11(t_0: f32) {
  if ((t_0 <= 0.0)) {
    return;
  }
  made_18_r = (made_18_r * exp(((-t_0) * 3.23398946)));
  made_18_g = (made_18_g * exp(((-t_0) * 3.38139475)));
  made_18_b = (made_18_b * exp(((-t_0) * 3.47376807)));
}
fn law_lichen_12(share_0: f32, s_0: f32) {
  var share_1: f32 = share_0;
  let x_0 = site_17_x;
  let y_0 = site_17_y;
  let fp_0 = site_17_fp;
  let z_0 = site_17_at;
  let wall_0 = (site_17_slope > 0.8);
  let got_0 = law_sat_4((0.35 + (0.75 * site_17_nz)));
  let noise3D_0 = rock_noise3((x_0 / 0.9),(y_0 / 0.9),(z_0 / 0.7), u32(i32((s_0 + 20.0))));
  let got_1 = law_sat_4((0.45 + (0.8 * noise3D_0)));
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
      law_over_13(vec3f(0.312, 0.31, 0.211333333), (share_1 * 0.16));
      break;
    }
    let noise3D_1 = rock_noise3(((x_0 / L_0) * 3.0),((y_0 / L_0) * 3.0),((z_0 / L_0) * 3.0), u32(i32((s_0 + q_0))));
    let noise3D_2 = rock_noise3(((x_0 / L_0) * 8.0),((y_0 / L_0) * 8.0),((z_0 / L_0) * 8.0), u32(i32(((s_0 + 5.0) + q_0))));
    let wob_0 = ((0.1 * noise3D_1) + (0.06 * noise3D_2));
    law_cells_15(wall_0, (x_0 / L_0), (y_0 / L_0), (z_0 / L_0), ((s_0 + 10.0) + q_0), 1.0);
    let id_0 = sample_0_id;
    let got_2 = law_bit_3(id_0, 0.0);
    let was_0 = share_1;
    if ((got_2 > (was_0 * select(0.8, 1.2, (q_0 != 0.0))))) {
      continue;
    }
    let got_3 = law_bit_3(id_0, 10.0);
    let R_0 = (0.1 + (0.34 * pow(max(got_3, 0.0), 1.6)));
    let d_0 = (sample_0_d1 + wob_0);
    if ((d_0 > R_0)) {
      continue;
    }
    let got_4 = law_bit_3(id_0, 20.0);
    let c_0 = select(select(select(3, 1, (got_4 < 0.86)), 0, (got_4 < 0.62)), 2, (got_4 < 0.03));
    let smoothstep01_0 = law_smooth(R_0, (R_0 - 0.07), d_0);
    let noise3D_3 = rock_noise3(((x_0 / L_0) * 13.0),((y_0 / L_0) * 13.0),((z_0 / L_0) * 13.0), u32(i32((s_0 + 30.0))));
    let got_5 = law_sat_4((0.7 + (0.8 * noise3D_3)));
    let crumb_0 = (0.45 + (0.55 * got_5));
    let smoothstep01_1 = law_smooth((0.6 * R_0), 0.0, d_0);
    let old_0 = (1.0 - (0.35 * smoothstep01_1));
    let by_0 = clamp(c_0, 0, 3);
    let picked_0 = LAW_TABLE_0[by_0];
    let smoothstep01_2 = law_smooth(2.0, 4.0, (L_0 / fp_0));
    let smoothstep01_3 = law_smooth((0.6 * R_0), R_0, d_0);
    law_over_16(picked_0, ((((0.62 * smoothstep01_0) * crumb_0) * old_0) * smoothstep01_2), (0.8 + (0.25 * smoothstep01_3)));
    made_18_h = (made_18_h + ((0.0006 * smoothstep01_0) * crumb_0));
    let was_1 = made_18_a;
    let got_6 = law_mix_14(was_1, 1.0, smoothstep01_0);
    made_18_a = got_6;
    continuing {
      q_0 = q_0 + 1.0;
    }
  }
}
fn law_over_13(c_0: vec3f, t_0: f32) {
  let was_0 = made_18_r;
  let got_0 = law_mix_14(was_0, c_0.x, t_0);
  made_18_r = got_0;
  let was_1 = made_18_g;
  let got_1 = law_mix_14(was_1, c_0.y, t_0);
  made_18_g = got_1;
  let was_2 = made_18_b;
  let got_2 = law_mix_14(was_2, c_0.z, t_0);
  made_18_b = got_2;
}
fn law_mix_14(a_0: f32, b_0: f32, t_0: f32) -> f32 {
  return (a_0 + ((b_0 - a_0) * t_0));
}
fn law_cells_15(wall_0: bool, x_0: f32, y_0: f32, z_0: f32, s_0: f32, j_0: f32) {
  if (wall_0) {
    law_cell3D_8(x_0, y_0, z_0, s_0);
  } else {
    law_cell2D_9(x_0, y_0, s_0, j_0);
  }
}
fn law_over_16(c_0: vec3f, t_0: f32, m_0: f32) {
  let was_0 = made_18_r;
  let got_0 = law_mix_14(was_0, (c_0.x * m_0), t_0);
  made_18_r = got_0;
  let was_1 = made_18_g;
  let got_1 = law_mix_14(was_1, (c_0.y * m_0), t_0);
  made_18_g = got_1;
  let was_2 = made_18_b;
  let got_2 = law_mix_14(was_2, (c_0.z * m_0), t_0);
  made_18_b = got_2;
}
fn law_fresh_17() {
  law_reset_18();
  return;
}
fn law_reset_18() {
  kept_13_h = 0.0;
  kept_13_a = 1;
  kept_13_f0 = 0.04;
  kept_13_wet = 0;
  kept_13_soft = 0;
  kept_13_open = 1;
  kept_13_lost = 0;
  kept_13_metal = 0;
  kept_13_day = 0;
  return;
}
fn law_turf_19(c_0: vec3f, tall_0: f32, s_0: f32) {
  let x_0 = site_17_x;
  let y_0 = site_17_y;
  let fp_0 = site_17_fp;
  let fractalNoise2D_0 = law_fractalNoise2D_6(x_0, y_0, 3.0, 0.35, fp_0, s_0, 7.0);
  law_tint_20(c_0, (1.0 + (0.16 * fractalNoise2D_0)));
  kept_13_a = 1;
  var l_0: f32 = (tall_0 * 1.1);
  var h_0: f32 = 0.0;
  var i_0: f32 = 0.0;
  loop {
    if (!(((i_0 < 4.0) && (l_0 > (2.0 * fp_0))))) { break; }
    law_cell2D_9((x_0 / l_0), (y_0 / l_0), (s_0 + i_0), 1.0);
    let was_0 = h_0;
    let was_1 = sample_0_id;
    let got_0 = law_bit_3(was_1, 0.0);
    let got_1 = law_sat_4((1.0 - (1.5 * sample_0_d1)));
    let smoothstep01_0 = law_smooth(2.0, 5.0, (l_0 / fp_0));
    h_0 = max(was_0, ((((tall_0 * (0.5 + (0.5 * got_0))) * got_1) * pow(max(0.7, 0.0), i_0)) * smoothstep01_0));
    continuing {
      i_0 = i_0 + 1.0;
      l_0 = (l_0 * 0.5);
    }
  }
  kept_13_h = (kept_13_h + h_0);
  let got_2 = law_sat_4(((h_0 / tall_0) * 1.6));
  let smoothstep01_1 = law_smooth(0.25, 1.0, ((2.0 * fp_0) / (tall_0 * 1.1)));
  let t_0 = ((0.62 + (0.55 * got_2)) + (0.22 * smoothstep01_1));
  kept_13_r = (kept_13_r * t_0);
  kept_13_g = (kept_13_g * t_0);
  kept_13_b = (kept_13_b * t_0);
}
fn law_tint_20(c_0: vec3f, m_0: f32) {
  kept_13_r = (c_0.x * m_0);
  kept_13_g = (c_0.y * m_0);
  kept_13_b = (c_0.z * m_0);
}
fn law_lay_21(t_0: f32) {
  if ((t_0 <= 0.0)) {
    return;
  }
  loop {
    break;
  }
  let was_0 = made_18_r;
  let was_1 = kept_13_r;
  let got_0 = law_mix_14(was_0, was_1, t_0);
  made_18_r = got_0;
  let was_2 = made_18_g;
  let was_3 = kept_13_g;
  let got_1 = law_mix_14(was_2, was_3, t_0);
  made_18_g = got_1;
  let was_4 = made_18_b;
  let was_5 = kept_13_b;
  let got_2 = law_mix_14(was_4, was_5, t_0);
  made_18_b = got_2;
  let was_6 = made_18_a;
  let was_7 = kept_13_a;
  let got_3 = law_mix_22(was_6, was_7, t_0);
  made_18_a = got_3;
  let was_8 = made_18_f0;
  let was_9 = kept_13_f0;
  let got_4 = law_mix_14(was_8, was_9, t_0);
  made_18_f0 = got_4;
  let was_10 = made_18_wet;
  let was_11 = kept_13_wet;
  let got_5 = law_mix_22(was_10, was_11, t_0);
  made_18_wet = got_5;
  let was_12 = made_18_soft;
  let was_13 = kept_13_soft;
  let got_6 = law_mix_22(was_12, was_13, t_0);
  made_18_soft = got_6;
  let was_14 = made_18_open;
  let was_15 = kept_13_open;
  let got_7 = law_mix_22(was_14, was_15, t_0);
  made_18_open = got_7;
  let was_16 = made_18_lost;
  let was_17 = kept_13_lost;
  let got_8 = law_mix_22(was_16, was_17, t_0);
  made_18_lost = got_8;
  let was_18 = made_18_metal;
  let was_19 = kept_13_metal;
  let got_9 = law_mix_22(was_18, was_19, t_0);
  made_18_metal = got_9;
  var one_0: i32;
  if ((t_0 > 0.5)) {
    let was_20 = kept_13_day;
    one_0 = was_20;
  } else {
    let was_21 = made_18_day;
    one_0 = was_21;
  }
  made_18_day = one_0;
  let was_22 = made_18_h;
  let was_23 = kept_13_h;
  let got_10 = law_mix_14(was_22, was_23, t_0);
  made_18_h = got_10;
}
fn law_mix_22(a_0: f32, b_0: i32, t_0: f32) -> f32 {
  return (a_0 + ((f32(b_0) - a_0) * t_0));
}
fn law_wetted_23(dry_0: f32, wet_0: f32) -> f32 {
  let got_0 = law_wetter_24(dry_0);
  let got_1 = law_mix_14(dry_0, got_0, wet_0);
  return got_1;
}
fn law_wetter_24(r_0: f32) -> f32 {
  return (r_0 / ((1.777 * (1.0 - r_0)) + r_0));
}
fn law_part_25(x_0: f32, y_0: f32, fp_0: f32) -> f32 {
  let fractalNoise2D_0 = law_fractalNoise2D_6(x_0, y_0, 11.0, 0.8, fp_0, 201.0, 4.0);
  let noise2D_0 = rock_noise2((x_0 / 90.0),(y_0 / 90.0), u32(202));
  let smoothstep01_0 = law_smooth(55.0, 400.0, (y_0 + (40.0 * noise2D_0)));
  return (((0.1 * fractalNoise2D_0) + (2.2 * floor(((smoothstep01_0 * 14.0) + 0.0)))) + (0.0 * fp_0));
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
  let sent = vec3f(law_wetted_23(made_18_r, made_18_wet), law_wetted_23(made_18_g, made_18_wet), law_wetted_23(made_18_b, made_18_wet));
  return LawMatter(sent, made_18_h, made_18_a, made_18_f0, made_18_wet, made_18_soft, made_18_open, made_18_lost);
}
const LAW_FINEST_M = 0.0028935082372945386;
const LAW_LIFT_M = 0.0;
fn lawBase(x: f32, y: f32, fp: f32) -> f32 { return law_part_25(x, y, fp); }
