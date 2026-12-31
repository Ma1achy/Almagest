// Written by tools/build/law/write.mjs from patterns/lands; change it there.
fn law_hash(x: i32, y: i32, z: i32, s: i32) -> i32 { return bitcast<i32>(lattice_terrain(bitcast<u32>(x), bitcast<u32>(y), bitcast<u32>(z), bitcast<u32>(s))); }
fn law_smooth(from_: f32, to_: f32, x: f32) -> f32 { let t = clamp((x - from_) / (to_ - from_), 0.0, 1.0); return t * t * (3.0 - 2.0 * t); }
struct LawMatter { sent: vec3f, heightM: f32, rough: f32, f0: f32, wet: f32, soft: f32, open: f32, lost: f32 }
const LAW_TABLE_0 = array<f32, 25>((-2187.7566), (-1005.96774), 61.2756598, 1299.72141, 2167.43402, (-2166.81818), (-1110.65982), (-230.630499), 1360.68915, 2163.12317, (-2250.57185), (-1255.99707), (-84.6774194), 817.521994, 1824.41349, (-2214.85337), (-912.97654), (-16.3196481), 1163.6217, 1812.09677, (-1876.1437), (-1265.2346), (-18.1671554), 1001.65689, 2368.81232);
const LAW_TABLE_1 = array<f32, 25>(102.07478, 87.2947214, 1.07771261, 149.494135, (-118.394428), 706.209677, 672.33871, 826.91349, 1049.84604, 1005.50587, 2121.40029, 1682.92522, 2153.42375, 1718.6437, 2141.10704, 3273.62903, 2846.239, 2719.37683, 2947.85191, 3042.07478, 4133.33578, 3794.01026, 3771.22434, 4263.89296, 4106.85484);
const LAW_TABLE_2 = array<f32, 25>(5.0, 4.0, 4.0, 3.0, 4.0, 5.0, 4.0, 4.0, 4.0, 3.0, 3.0, 4.0, 3.0, 4.0, 4.0, 3.0, 4.0, 3.0, 3.0, 4.0, 3.0, 3.0, 4.0, 4.0, 3.0);
const LAW_TABLE_3 = array<f32, 25>(2.84226784, 4.44449658, 0.208719453, 3.33337243, 5.56789834, 1.10498534, 3.83061584, 0.276246334, 4.78213099, 4.61024438, 1.41806452, 3.1430694, 2.9711828, 4.75143695, 6.08355816, 2.41869013, 6.16950147, 3.45614858, 4.07616813, 0.853294233, 1.4855914, 2.26521994, 0.21485826, 2.62127077, 4.14983382);
const LAW_TABLE_4 = array<f32, 25>(0.0, 1.0, 2.0, 3.0, 4.0, 5.0, 6.0, 7.0, 8.0, 9.0, 10.0, 11.0, 12.0, 13.0, 14.0, 15.0, 16.0, 17.0, 18.0, 19.0, 20.0, 21.0, 22.0, 23.0, 24.0);
const LAW_TABLE_5 = array<f32, 25>(182.272727, 163.621701, 155.175953, 116.202346, 173.29912, 177.8739, 112.947214, 160.014663, 157.375367, 101.334311, 182.624633, 115.938416, 179.017595, 120.073314, 136.348974, 149.105572, 154.032258, 137.140762, 156.583578, 132.1261, 103.093842, 131.950147, 151.920821, 111.01173, 127.463343);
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
var<private> sample_1_a: f32;
var<private> sample_0_d1: f32;
var<private> sample_0_d2: f32;
var<private> sample_0_e: f32;
var<private> sample_0_id: i32;
var<private> sample_0_id2: i32;
var<private> sample_0_cx: f32;
var<private> sample_0_cy: f32;
var<private> kept_12_h: f32;
var<private> kept_12_a: f32;
var<private> kept_12_f0: f32;
var<private> kept_12_wet: i32;
var<private> kept_12_soft: i32;
var<private> kept_12_open: i32;
var<private> kept_12_lost: i32;
var<private> kept_12_metal: i32;
var<private> kept_12_day: i32;
var<private> kept_12_r: f32;
var<private> kept_12_g: f32;
var<private> kept_12_b: f32;
fn law_part_0() {
  law_sand_1(vec3f(0.401445693, 0.286199991, 0.174095573), 78.0, 0.5, 0.11);
  if ((site_17_slope < 0.12)) {
    law_fresh_9();
    law_mud_11(vec3f(0.489469193, 0.463826469, 0.371262869), 0.3, 0.6, 79.0);
    let was_0 = site_17_x;
    let was_1 = site_17_y;
    let was_2 = site_17_fp;
    let fractalNoise2D_0 = law_fractalNoise2D_6(was_0, was_1, 160.0, 0.5, was_2, 80.0, 7.0);
    let smoothstep01_0 = law_smooth(0.4, 1.1, fractalNoise2D_0);
    let was_3 = site_17_slope;
    let smoothstep01_1 = law_smooth(0.12, 0.03, was_3);
    law_lay_13(((0.7 * smoothstep01_0) * smoothstep01_1));
  }
}
fn law_sand_1(c_0: vec3f, s_0: f32, wind_0: f32, L_0: f32) {
  let x_0 = site_17_x;
  let y_0 = site_17_y;
  let fp_0 = site_17_fp;
  let gx_0 = cos(wind_0);
  let gy_0 = sin(wind_0);
  let noise2D_0 = rock_noise2((x_0 / 3.1),(y_0 / 3.1), u32(i32(s_0)));
  let noise2D_1 = rock_noise2((x_0 / 0.4),(y_0 / 0.4), u32(i32((s_0 + 1.0))));
  law_tint_2(c_0, ((1.0 + (0.05 * noise2D_0)) + (0.03 * noise2D_1)));
  made_18_a = 1.0;
  let was_0 = site_17_slope;
  let smoothstep01_0 = law_smooth(0.6, 0.5, was_0);
  if (((L_0 > (2.2 * fp_0)) && (smoothstep01_0 > 0.0))) {
    let smoothstep01_1 = law_smooth(2.2, 5.0, (L_0 / fp_0));
    let f_0 = (smoothstep01_1 * smoothstep01_0);
    let noise2D_2 = rock_noise2((x_0 / 2.3),(y_0 / 2.3), u32(i32((s_0 + 2.0))));
    let w_0 = (L_0 * (1.0 + (0.12 * noise2D_2)));
    let noise2D_3 = rock_noise2((x_0 / 0.9),(y_0 / 0.9), u32(i32((s_0 + 11.0))));
    let al_0 = ((((x_0 * gx_0) + (y_0 * gy_0)) / L_0) + (0.5 * noise2D_3));
    let ac_0 = (((y_0 * gx_0) - (x_0 * gy_0)) / (3.6 * L_0));
    let wave_0 = law_wave_3(al_0, ac_0, 1.0, 0.0, 0.1, (s_0 + 3.0), 0.8);
    let got_0 = law_crest_5(wave_0, 0.55);
    let was_1 = sample_1_a;
    let smoothstep01_2 = law_smooth(0.05, 0.35, was_1);
    let noise2D_4 = rock_noise2((x_0 / 0.8),(y_0 / 0.8), u32(i32((s_0 + 4.0))));
    let sz_0 = ((1.5 * smoothstep01_2) * (0.75 + (0.25 * noise2D_4)));
    made_18_h = (made_18_h + ((((f_0 * L_0) / 14.0) * (got_0 - 0.5)) * sz_0));
    let t_0 = (1.0 + (((f_0 * 0.1) * (got_0 - 0.5)) * sz_0));
    made_18_r = (made_18_r * t_0);
    made_18_g = (made_18_g * t_0);
    made_18_b = (made_18_b * t_0);
  }
  let fractalNoise2D_0 = law_fractalNoise2D_6(x_0, y_0, 1.1, 0.9, fp_0, (s_0 + 5.0), 3.0);
  let fractalNoise2D_1 = law_fractalNoise2D_6(x_0, y_0, 1.6, 0.9, fp_0, (s_0 + 6.0), 2.0);
  made_18_h = (made_18_h + ((0.005 * fractalNoise2D_0) + (0.006 * fractalNoise2D_1)));
  if ((fp_0 < 0.0011)) {
    let smoothstep01_3 = law_smooth(0.0011, 0.0004, fp_0);
    law_cell2D_7((x_0 / 0.0006), (y_0 / 0.0006), (s_0 + 7.0), 0.9);
    let was_2 = sample_0_id;
    let got_1 = law_bit_4(was_2, 0.0);
    var one_0: f32;
    if ((got_1 < 0.05)) {
      one_0 = 0.35;
    } else {
      let was_3 = sample_0_id;
      let got_2 = law_bit_4(was_3, 10.0);
      one_0 = (0.82 + (0.36 * got_2));
    }
    let got_3 = law_mix_8(1.0, one_0, smoothstep01_3);
    made_18_r = (made_18_r * got_3);
    let got_4 = law_mix_8(1.0, one_0, smoothstep01_3);
    made_18_g = (made_18_g * got_4);
    let got_5 = law_mix_8(1.0, one_0, smoothstep01_3);
    made_18_b = (made_18_b * got_5);
    made_18_h = (made_18_h + ((smoothstep01_3 * 0.00016) * (0.5 - sample_0_d1)));
    let was_4 = sample_0_id;
    let got_6 = law_bit_4(was_4, 20.0);
    if ((got_6 > 0.93)) {
      let got_7 = law_mix_8(1.0, 0.2, smoothstep01_3);
      made_18_a = got_7;
    }
  } else {
    let noise2D_5 = rock_noise2((x_0 / max(0.0012, (2.0 * fp_0))),(y_0 / max(0.0012, (2.0 * fp_0))), u32(i32((s_0 + 8.0))));
    let smoothstep01_4 = law_smooth(0.006, 0.001, fp_0);
    made_18_h = (made_18_h + ((0.00004 * noise2D_5) * smoothstep01_4));
  }
}
fn law_tint_2(c_0: vec3f, m_0: f32) {
  made_18_r = (c_0.x * m_0);
  made_18_g = (c_0.y * m_0);
  made_18_b = (c_0.z * m_0);
}
fn law_wave_3(x_0: f32, y_0: f32, ux_0: f32, uy_0: f32, spread_0: f32, s_0: f32, tight_0: f32) -> f32 {
  let i0_0 = floor((x_0 / 2.2));
  let j0_0 = floor((y_0 / 2.2));
  var re_0: f32 = 0.0;
  var im_0: f32 = 0.0;
  var w_0: f32 = 0.0;
  var q_0: f32 = (-1.0);
  loop {
    if (!((q_0 < 2.0))) { break; }
    var p_0: f32 = (-1.0);
    loop {
      if (!((p_0 < 2.0))) { break; }
      let hash_0 = law_hash(i32((i0_0 + p_0)), i32((j0_0 + q_0)), 0, i32(s_0));
      let got_0 = law_bit_4(hash_0, 0.0);
      let X_0 = (((i0_0 + p_0) + got_0) * 2.2);
      let got_1 = law_bit_4(hash_0, 10.0);
      let Y_0 = (((j0_0 + q_0) + got_1) * 2.2);
      let px_0 = (x_0 - X_0);
      let py_0 = (y_0 - Y_0);
      let r_0 = ((((px_0 * px_0) + (py_0 * py_0)) * tight_0) / 4.84);
      if ((r_0 >= tight_0)) {
        continue;
      }
      let square_0 = (1.0 - (r_0 / tight_0));
      let k_0 = (exp((-r_0)) * (square_0 * square_0));
      let got_2 = law_bit_4(hash_0, 20.0);
      let a_0 = ((spread_0 * (got_2 - 0.5)) * 2.0);
      let c_0 = cos(a_0);
      let n_0 = sin(a_0);
      let hash_1 = law_hash(hash_0, 3, 0, 5);
      let got_3 = law_bit_4(hash_1, 0.0);
      let ph_0 = (6.2831853 * (((((((ux_0 * c_0) - (uy_0 * n_0)) * px_0) + (((uy_0 * c_0) + (ux_0 * n_0)) * py_0)) + (ux_0 * X_0)) + (uy_0 * Y_0)) + (0.55 * got_3)));
      re_0 = (re_0 + (k_0 * cos(ph_0)));
      im_0 = (im_0 + (k_0 * sin(ph_0)));
      w_0 = (w_0 + k_0);
      continuing {
        p_0 = p_0 + 1.0;
      }
    }
    continuing {
      q_0 = q_0 + 1.0;
    }
  }
  let was_0 = re_0;
  let was_1 = im_0;
  sample_1_a = (length(vec2f(was_0, was_1)) / (w_0 + 1e-9));
  let was_2 = im_0;
  let was_3 = re_0;
  return atan2(was_2, was_3);
}
fn law_bit_4(h_0: i32, k_0: f32) -> f32 {
  return (f32((i32(bitcast<u32>(h_0) >> u32(i32(k_0))) & 1023)) / 1023.0);
}
fn law_crest_5(ph_0: f32, lean_0: f32) -> f32 {
  let t_0 = ((ph_0 / 6.2831853) + 0.5);
  let c_0 = (0.5 + (0.35 * lean_0));
  return select((0.5 + (0.5 * cos(((3.14159265 * (t_0 - c_0)) / (1.0 - c_0))))), (0.5 - (0.5 * cos(((3.14159265 * t_0) / c_0)))), (t_0 < c_0));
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
fn law_cell2D_7(x_0: f32, y_0: f32, s_0: f32, j_0: f32) {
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
      let got_0 = law_bit_4(hash_0, 0.0);
      let X_0 = ((((i0_0 + p_0) + 0.5) + (j_0 * (got_0 - 0.5))) - x_0);
      let got_1 = law_bit_4(hash_0, 10.0);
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
fn law_mix_8(a_0: f32, b_0: f32, t_0: f32) -> f32 {
  return (a_0 + ((b_0 - a_0) * t_0));
}
fn law_fresh_9() {
  law_reset_10();
  return;
}
fn law_reset_10() {
  kept_12_h = 0.0;
  kept_12_a = 1.0;
  kept_12_f0 = 0.04;
  kept_12_wet = 0;
  kept_12_soft = 0;
  kept_12_open = 1;
  kept_12_lost = 0;
  kept_12_metal = 0;
  kept_12_day = 0;
  return;
}
fn law_mud_11(c_0: vec3f, L_0: f32, dry_0: f32, s_0: f32) {
  let x_0 = site_17_x;
  let y_0 = site_17_y;
  let fp_0 = site_17_fp;
  let noise2D_0 = rock_noise2((x_0 / (3.0 * L_0)),(y_0 / (3.0 * L_0)), u32(i32(s_0)));
  let noise2D_1 = rock_noise2((x_0 / (0.3 * L_0)),(y_0 / (0.3 * L_0)), u32(i32((s_0 + 1.0))));
  law_tint_12(c_0, ((1.0 + (0.06 * noise2D_0)) + (0.04 * noise2D_1)));
  kept_12_a = 0.85;
  var e_0: f32 = 1000000000.0;
  var id_0: i32 = 0;
  var h_0: f32 = 0.0;
  var l_0: f32 = L_0;
  let noise2D_2 = rock_noise2(((x_0 / L_0) * 1.3),((y_0 / L_0) * 1.3), u32(i32((s_0 + 2.0))));
  let noise2D_3 = rock_noise2(((x_0 / L_0) * 4.7),((y_0 / L_0) * 4.7), u32(i32((s_0 + 12.0))));
  let X_0 = ((x_0 + ((0.1 * L_0) * noise2D_2)) + ((0.03 * L_0) * noise2D_3));
  let noise2D_4 = rock_noise2((((x_0 / L_0) * 1.3) + 9.0),((y_0 / L_0) * 1.3), u32(i32((s_0 + 3.0))));
  let noise2D_5 = rock_noise2((((x_0 / L_0) * 4.7) + 5.0),((y_0 / L_0) * 4.7), u32(i32((s_0 + 13.0))));
  let Y_0 = ((y_0 + ((0.1 * L_0) * noise2D_4)) + ((0.03 * L_0) * noise2D_5));
  var seed_0: f32 = s_0;
  let wide_0 = ((0.055 * L_0) * dry_0);
  var i_0: f32 = 0.0;
  loop {
    if (!((i_0 < 3.0))) { break; }
    if ((l_0 < (2.5 * fp_0))) {
      break;
    }
    law_cell2D_7((X_0 / l_0), (Y_0 / l_0), (seed_0 + i_0), 0.9);
    let noise2D_6 = rock_noise2(((x_0 / l_0) * 2.0),((y_0 / l_0) * 2.0), u32(i32((s_0 + 20.0))));
    let w_0 = ((wide_0 * pow(max(0.5, 0.0), i_0)) * (0.8 + (0.3 * noise2D_6)));
    let d_0 = (sample_0_e * l_0);
    var both_0 = (i_0 == 2.0);
    if (both_0) {
      let was_0 = id_0;
      let got_0 = law_bit_4(was_0, 7.0);
      both_0 = (got_0 < 0.5);
    }
    if (both_0) {
      break;
    }
    let was_1 = id_0;
    let was_2 = sample_0_id;
    let was_3 = i_0;
    let hash_0 = law_hash(was_1, was_2, 0, i32(was_3));
    id_0 = hash_0;
    let smoothstep01_0 = law_smooth((w_0 * 0.5), ((w_0 * 0.5) + max((0.3 * w_0), fp_0)), d_0);
    if ((i_0 == 0.0)) {
      let was_4 = sample_0_id;
      let got_1 = law_bit_4(was_4, 0.0);
      h_0 = (h_0 + ((((0.1 * L_0) * dry_0) * 0.2) * ((exp(((-d_0) / (0.07 * L_0))) * 0.8) + (0.25 * (got_1 - 0.5)))));
    }
    h_0 = (h_0 - (((1.0 - smoothstep01_0) * w_0) * select(1.1, 0.7, (i_0 != 0.0))));
    let was_5 = e_0;
    e_0 = min(was_5, (d_0 / max(w_0, 0.000001)));
    seed_0 = (seed_0 + 0.0);
    continuing {
      i_0 = i_0 + 1.0;
      l_0 = (l_0 * 0.46);
    }
  }
  let smoothstep01_1 = law_smooth(2.5, 6.0, (L_0 / fp_0));
  let was_6 = e_0;
  let smoothstep01_2 = law_smooth(0.9, 0.35, was_6);
  let g_0 = (1.0 - ((0.62 * smoothstep01_1) * smoothstep01_2));
  kept_12_r = (kept_12_r * g_0);
  kept_12_g = (kept_12_g * g_0);
  kept_12_b = (kept_12_b * g_0);
  let fractalNoise2D_0 = law_fractalNoise2D_6(x_0, y_0, 0.09, 0.8, fp_0, (s_0 + 4.0), 6.0);
  kept_12_h = (kept_12_h + ((h_0 * smoothstep01_1) + (0.0016 * fractalNoise2D_0)));
  let was_7 = id_0;
  let got_2 = law_bit_4(was_7, 0.0);
  let t_0 = (1.0 + ((smoothstep01_1 * 0.12) * (got_2 - 0.5)));
  kept_12_r = (kept_12_r * t_0);
  kept_12_g = (kept_12_g * t_0);
  kept_12_b = (kept_12_b * t_0);
}
fn law_tint_12(c_0: vec3f, m_0: f32) {
  kept_12_r = (c_0.x * m_0);
  kept_12_g = (c_0.y * m_0);
  kept_12_b = (c_0.z * m_0);
}
fn law_lay_13(t_0: f32) {
  if ((t_0 <= 0.0)) {
    return;
  }
  loop {
    break;
  }
  let was_0 = made_18_r;
  let was_1 = kept_12_r;
  let got_0 = law_mix_8(was_0, was_1, t_0);
  made_18_r = got_0;
  let was_2 = made_18_g;
  let was_3 = kept_12_g;
  let got_1 = law_mix_8(was_2, was_3, t_0);
  made_18_g = got_1;
  let was_4 = made_18_b;
  let was_5 = kept_12_b;
  let got_2 = law_mix_8(was_4, was_5, t_0);
  made_18_b = got_2;
  let was_6 = made_18_a;
  let was_7 = kept_12_a;
  let got_3 = law_mix_8(was_6, was_7, t_0);
  made_18_a = got_3;
  let was_8 = made_18_f0;
  let was_9 = kept_12_f0;
  let got_4 = law_mix_8(was_8, was_9, t_0);
  made_18_f0 = got_4;
  let was_10 = made_18_wet;
  let was_11 = kept_12_wet;
  let got_5 = law_mix_14(was_10, was_11, t_0);
  made_18_wet = got_5;
  let was_12 = made_18_soft;
  let was_13 = kept_12_soft;
  let got_6 = law_mix_14(was_12, was_13, t_0);
  made_18_soft = got_6;
  let was_14 = made_18_open;
  let was_15 = kept_12_open;
  let got_7 = law_mix_14(was_14, was_15, t_0);
  made_18_open = got_7;
  let was_16 = made_18_lost;
  let was_17 = kept_12_lost;
  let got_8 = law_mix_14(was_16, was_17, t_0);
  made_18_lost = got_8;
  let was_18 = made_18_metal;
  let was_19 = kept_12_metal;
  let got_9 = law_mix_14(was_18, was_19, t_0);
  made_18_metal = got_9;
  var one_0: i32;
  if ((t_0 > 0.5)) {
    let was_20 = kept_12_day;
    one_0 = was_20;
  } else {
    let was_21 = made_18_day;
    one_0 = was_21;
  }
  made_18_day = one_0;
  let was_22 = made_18_h;
  let was_23 = kept_12_h;
  let got_10 = law_mix_8(was_22, was_23, t_0);
  made_18_h = got_10;
}
fn law_mix_14(a_0: f32, b_0: i32, t_0: f32) -> f32 {
  return (a_0 + ((f32(b_0) - a_0) * t_0));
}
fn law_wetted_15(dry_0: f32, wet_0: f32) -> f32 {
  let got_0 = law_wetter_16(dry_0);
  let got_1 = law_mix_8(dry_0, got_0, wet_0);
  return got_1;
}
fn law_wetter_16(r_0: f32) -> f32 {
  return (r_0 / ((1.777 * (1.0 - r_0)) + r_0));
}
fn law_starH_17(x_0: f32, y_0: f32, fp_0: f32) -> f32 {
  var h_0: f32 = 0.0;
  for (var row_0 = 0; row_0 < 25; row_0++) {
    let picked_0 = LAW_TABLE_0[row_0];
    let X_0 = (x_0 - picked_0);
    let picked_1 = LAW_TABLE_1[row_0];
    let Y_0 = (y_0 - picked_1);
    let r_0 = length(vec2f(X_0, Y_0));
    if ((r_0 > 900.0)) {
      continue;
    }
    var k_0: f32 = 0.0;
    loop {
      let picked_2 = LAW_TABLE_2[row_0];
      if (!((k_0 < picked_2))) { break; }
      let picked_3 = LAW_TABLE_3[row_0];
      let picked_4 = LAW_TABLE_2[row_0];
      let picked_5 = LAW_TABLE_4[row_0];
      let was_0 = k_0;
      let hash_0 = law_hash(i32(picked_5), i32(was_0), 0, 72);
      let got_0 = law_bit_4(hash_0, 0.0);
      let a_0 = ((picked_3 + ((k_0 * 6.283) / picked_4)) + (0.5 * (got_0 - 0.5)));
      let picked_6 = LAW_TABLE_4[row_0];
      let was_1 = k_0;
      let hash_1 = law_hash(i32(picked_6), i32(was_1), 0, 72);
      let got_1 = law_bit_4(hash_1, 10.0);
      let L_0 = (330.0 + (330.0 * got_1));
      let c_0 = cos(a_0);
      let n_0 = sin(a_0);
      let u_0 = ((X_0 * c_0) + (Y_0 * n_0));
      if ((u_0 < (-90.0))) {
        continue;
      }
      let picked_7 = LAW_TABLE_4[row_0];
      let noise2D_0 = rock_noise2((u_0 / 210.0),((picked_7 * 3.0) + k_0), u32(73));
      let smoothstep01_0 = law_smooth(0.0, 200.0, u_0);
      let v_0 = (((Y_0 * c_0) - (X_0 * n_0)) + ((((0.2 * u_0) + 24.0) * noise2D_0) * smoothstep01_0));
      let picked_8 = LAW_TABLE_5[row_0];
      let picked_9 = LAW_TABLE_4[row_0];
      let noise2D_1 = rock_noise2((u_0 / 130.0),(k_0 + picked_9), u32(74));
      let top_0 = ((picked_8 * select(pow(max(max(0.0, (1.0 - (u_0 / L_0))), 0.0), 0.8), 1.0, (u_0 < 0.0))) * (1.0 + (0.1 * noise2D_1)));
      let lee_0 = select(0.36, 0.64, (v_0 > 0.0));
      let z_0 = ((top_0 + (min(0.0, u_0) * 0.6)) - (lee_0 * abs(v_0)));
      if ((z_0 > h_0)) {
        h_0 = z_0;
      }
      continuing {
        k_0 = k_0 + 1.0;
      }
    }
  }
  let noise2D_2 = rock_noise2((x_0 / 190.0),(y_0 / 190.0), u32(75));
  let wave_0 = law_wave_18((x_0 / 85.0), (y_0 / 85.0), 0.8, 0.6, 0.35, 76.0);
  let got_2 = law_crest_5(wave_0, 0.7);
  let was_2 = h_0;
  let smoothstep01_1 = law_smooth(60.0, 10.0, was_2);
  let low_0 = ((7.0 * max(0.0, noise2D_2)) + ((2.2 * got_2) * smoothstep01_1));
  let fractalNoise2D_0 = law_fractalNoise2D_6(x_0, y_0, 40.0, 0.9, fp_0, 77.0, 3.0);
  return (sqrt(max(((h_0 * h_0) + (low_0 * low_0)), 0.0)) + (0.4 * fractalNoise2D_0));
}
fn law_wave_18(x_0: f32, y_0: f32, ux_0: f32, uy_0: f32, spread_0: f32, s_0: f32) -> f32 {
  let i0_0 = floor((x_0 / 2.2));
  let j0_0 = floor((y_0 / 2.2));
  var re_0: f32 = 0.0;
  var im_0: f32 = 0.0;
  var w_0: f32 = 0.0;
  var q_0: f32 = (-1.0);
  loop {
    if (!((q_0 < 2.0))) { break; }
    var p_0: f32 = (-1.0);
    loop {
      if (!((p_0 < 2.0))) { break; }
      let hash_0 = law_hash(i32((i0_0 + p_0)), i32((j0_0 + q_0)), 0, i32(s_0));
      let got_0 = law_bit_4(hash_0, 0.0);
      let X_0 = (((i0_0 + p_0) + got_0) * 2.2);
      let got_1 = law_bit_4(hash_0, 10.0);
      let Y_0 = (((j0_0 + q_0) + got_1) * 2.2);
      let px_0 = (x_0 - X_0);
      let py_0 = (y_0 - Y_0);
      let r_0 = ((((px_0 * px_0) + (py_0 * py_0)) * 1.4) / 4.84);
      if ((r_0 >= 1.4)) {
        continue;
      }
      let square_0 = (1.0 - (r_0 / 1.4));
      let k_0 = (exp((-r_0)) * (square_0 * square_0));
      let got_2 = law_bit_4(hash_0, 20.0);
      let a_0 = ((spread_0 * (got_2 - 0.5)) * 2.0);
      let c_0 = cos(a_0);
      let n_0 = sin(a_0);
      let hash_1 = law_hash(hash_0, 3, 0, 5);
      let got_3 = law_bit_4(hash_1, 0.0);
      let ph_0 = (6.2831853 * (((((((ux_0 * c_0) - (uy_0 * n_0)) * px_0) + (((uy_0 * c_0) + (ux_0 * n_0)) * py_0)) + (ux_0 * X_0)) + (uy_0 * Y_0)) + (0.55 * got_3)));
      re_0 = (re_0 + (k_0 * cos(ph_0)));
      im_0 = (im_0 + (k_0 * sin(ph_0)));
      w_0 = (w_0 + k_0);
      continuing {
        p_0 = p_0 + 1.0;
      }
    }
    continuing {
      q_0 = q_0 + 1.0;
    }
  }
  let was_0 = re_0;
  let was_1 = im_0;
  sample_1_a = (length(vec2f(was_0, was_1)) / (w_0 + 1e-9));
  let was_2 = im_0;
  let was_3 = re_0;
  return atan2(was_2, was_3);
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
  let sent = vec3f(law_wetted_15(made_18_r, made_18_wet), law_wetted_15(made_18_g, made_18_wet), law_wetted_15(made_18_b, made_18_wet));
  return LawMatter(sent, made_18_h, made_18_a, made_18_f0, made_18_wet, made_18_soft, made_18_open, made_18_lost);
}
const LAW_FINEST_M = 0.11728532665171532;
const LAW_LIFT_M = 0.0;
fn lawBase(x: f32, y: f32, fp: f32) -> f32 { return law_starH_17(x, y, fp); }
