// Written by tools/build/law/write.mjs from patterns/lands; change it there.
fn law_hash(x: i32, y: i32, z: i32, s: i32) -> i32 { return bitcast<i32>(lattice_terrain(bitcast<u32>(x), bitcast<u32>(y), bitcast<u32>(z), bitcast<u32>(s))); }
fn law_smooth(from_: f32, to_: f32, x: f32) -> f32 { let t = clamp((x - from_) / (to_ - from_), 0.0, 1.0); return t * t * (3.0 - 2.0 * t); }
struct LawMatter { sent: vec3f, heightM: f32, rough: f32, f0: f32, wet: f32, soft: f32, open: f32, lost: f32 }
const LAW_TABLE_0 = array<f32, 5>((-2.2), 3.6, (-7.5), 0.8, 10.0);
const LAW_TABLE_1 = array<f32, 5>(9.0, 13.0, 17.0, 24.0, 24.0);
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
var<private> kept_13_h: f32;
var<private> kept_13_a: f32;
var<private> kept_13_f0: f32;
var<private> kept_13_wet: f32;
var<private> kept_13_soft: i32;
var<private> kept_13_open: i32;
var<private> kept_13_lost: i32;
var<private> kept_13_metal: i32;
var<private> kept_13_day: i32;
var<private> kept_13_r: f32;
var<private> kept_13_g: f32;
var<private> kept_13_b: f32;
var<private> sample_1_a: f32;
fn law_part_0() {
  let x_0 = site_17_x;
  let y_0 = site_17_y;
  let fp_0 = site_17_fp;
  let got_0 = law_gry_1(x_0, y_0);
  let r_0 = got_0[1];
  let m_0 = got_0[2];
  let i_0 = got_0[3];
  let by_0 = clamp(i32(i_0), 0, 4);
  let picked_0 = LAW_TABLE_0[by_0];
  let a_0 = (x_0 - picked_0);
  let picked_1 = LAW_TABLE_1[by_0];
  let b_0 = (y_0 - picked_1);
  let l_0 = select(1.0, length(vec2f(a_0, b_0)), (length(vec2f(a_0, b_0)) != 0.0));
  let X_0 = ((a_0 / l_0) * 1.6);
  let Y_0 = ((b_0 / l_0) * 1.6);
  let noise3D_0 = rock_noise3(X_0,Y_0,(m_0 / 3.4), u32(i32((284.0 + i_0))));
  let noise3D_1 = rock_noise3((X_0 * 2.6),(Y_0 * 2.6),(m_0 / 1.2), u32(i32((294.0 + i_0))));
  let smoothstep01_0 = law_smooth(0.35, 0.95, (noise3D_0 + (0.5 * noise3D_1)));
  let smoothstep01_1 = law_smooth(3.4, 1.6, r_0);
  let fl_0 = (smoothstep01_0 * smoothstep01_1);
  let noise3D_2 = rock_noise3(X_0,Y_0,(m_0 / 5.0), u32(i32((300.0 + i_0))));
  let smoothstep01_2 = law_smooth(1.2, 0.0, r_0);
  let smoothstep01_3 = law_smooth(0.8, 1.5, (noise3D_2 + (0.8 * smoothstep01_2)));
  let wet_0 = (smoothstep01_3 * fl_0);
  law_mud_2(vec3f(0.314196348, 0.289104698, 0.209260239), 0.22, 0.85, 305.0);
  let was_0 = site_17_slope;
  let smoothstep01_4 = law_smooth(0.9, 0.3, was_0);
  made_18_h = (made_18_h * ((smoothstep01_4 * 0.8) + 0.2));
  let noise3D_3 = rock_noise3((X_0 * 5.0),(Y_0 * 5.0),(m_0 / 2.5), u32(306));
  let rill_0 = abs(noise3D_3);
  let smoothstep01_5 = law_smooth(0.4, 0.0, rill_0);
  let was_1 = site_17_slope;
  let smoothstep01_6 = law_smooth(0.12, 0.5, was_1);
  made_18_h = (made_18_h - ((0.05 * smoothstep01_5) * smoothstep01_6));
  if ((fl_0 > 0.0)) {
    law_fresh_7();
    let noise2D_0 = rock_noise2((x_0 / 0.4),(y_0 / 0.4), u32(307));
    law_tint_9(vec3f(0.314196348, 0.289104698, 0.209260239), (0.72 + (0.07 * noise2D_0)));
    let noise2D_1 = rock_noise2((x_0 / 0.3),(y_0 / 0.3), u32(309));
    let noise2D_2 = rock_noise2((x_0 / 0.8),(y_0 / 0.8), u32(310));
    let wave_0 = law_wave_10(((m_0 / 0.09) + (0.6 * noise2D_1)), (noise2D_2 * 2.0), 1.0, 0.0, 0.5, 308.0);
    let got_1 = law_crest_11(wave_0, 0.5);
    let smoothstep01_7 = law_smooth(0.02, 0.008, fp_0);
    kept_13_h = ((0.05 * fl_0) + ((0.0022 * got_1) * smoothstep01_7));
    kept_13_a = 0.4;
    kept_13_wet = (0.9 * wet_0);
    let smoothstep01_8 = law_smooth(0.1, 0.4, fl_0);
    law_lay_12(smoothstep01_8);
  }
  if ((m_0 < 0.32)) {
    made_18_wet = 1.0;
    made_18_a = 0.3;
  }
}
fn law_gry_1(x_0: f32, y_0: f32) -> array<f32, 4> {
  var h_0: f32 = 0.0;
  var m_0: f32 = 0.0;
  var best_0: f32 = 9.0;
  var d0_0: i32 = 0;
  var i_0: i32 = 0;
  loop {
    {
      let noise2D_0 = rock_noise2(((x_0 - (-2.2)) / 1.3),((y_0 - 9.0) / 1.3), u32(281));
      let r_0 = (length(vec2f((x_0 - (-2.2)), (y_0 - 9.0))) * (1.0 + (0.1 * noise2D_0)));
      let square_0 = ((r_0 - 0.36) / 0.09);
      let smoothstep01_0 = law_smooth(0.33, 0.2, r_0);
      let k_0 = (((2.0 * exp((-pow(max((sqrt(max(((r_0 * r_0) + 0.1), 0.0)) / 1.1), 0.0), 0.95)))) + (0.05 * exp((-(square_0 * square_0))))) - (0.34 * smoothstep01_0));
      if (((r_0 / 1.1) < best_0)) {
        best_0 = (r_0 / 1.1);
        m_0 = r_0;
        d0_0 = i_0;
      }
      let was_0 = h_0;
      let was_1 = h_0;
      h_0 = (max(was_0, k_0) + (0.12 * min(was_1, k_0)));
      i_0 = i_0 + 1;
    }
    {
      let noise2D_1 = rock_noise2(((x_0 - 3.6) / 1.3),((y_0 - 13.0) / 1.3), u32(281));
      let r_1 = (length(vec2f((x_0 - 3.6), (y_0 - 13.0))) * (1.0 + (0.1 * noise2D_1)));
      let square_1 = ((r_1 - 0.36) / 0.09);
      let smoothstep01_1 = law_smooth(0.33, 0.2, r_1);
      let k_1 = (((2.8 * exp((-pow(max((sqrt(max(((r_1 * r_1) + 0.1), 0.0)) / 1.5), 0.0), 0.95)))) + (0.05 * exp((-(square_1 * square_1))))) - (0.34 * smoothstep01_1));
      if (((r_1 / 1.5) < best_0)) {
        best_0 = (r_1 / 1.5);
        m_0 = r_1;
        d0_0 = i_0;
      }
      let was_2 = h_0;
      let was_3 = h_0;
      h_0 = (max(was_2, k_1) + (0.12 * min(was_3, k_1)));
      i_0 = i_0 + 1;
    }
    {
      let noise2D_2 = rock_noise2(((x_0 - (-7.5)) / 1.3),((y_0 - 17.0) / 1.3), u32(281));
      let r_2 = (length(vec2f((x_0 - (-7.5)), (y_0 - 17.0))) * (1.0 + (0.1 * noise2D_2)));
      let square_2 = ((r_2 - 0.36) / 0.09);
      let smoothstep01_2 = law_smooth(0.33, 0.2, r_2);
      let k_2 = (((2.4 * exp((-pow(max((sqrt(max(((r_2 * r_2) + 0.1), 0.0)) / 1.6), 0.0), 0.95)))) + (0.05 * exp((-(square_2 * square_2))))) - (0.34 * smoothstep01_2));
      if (((r_2 / 1.6) < best_0)) {
        best_0 = (r_2 / 1.6);
        m_0 = r_2;
        d0_0 = i_0;
      }
      let was_4 = h_0;
      let was_5 = h_0;
      h_0 = (max(was_4, k_2) + (0.12 * min(was_5, k_2)));
      i_0 = i_0 + 1;
    }
    {
      let noise2D_3 = rock_noise2(((x_0 - 0.8) / 1.3),((y_0 - 24.0) / 1.3), u32(281));
      let r_3 = (length(vec2f((x_0 - 0.8), (y_0 - 24.0))) * (1.0 + (0.1 * noise2D_3)));
      let square_3 = ((r_3 - 0.36) / 0.09);
      let smoothstep01_3 = law_smooth(0.33, 0.2, r_3);
      let k_3 = (((3.0 * exp((-pow(max((sqrt(max(((r_3 * r_3) + 0.1), 0.0)) / 2.2), 0.0), 0.95)))) + (0.05 * exp((-(square_3 * square_3))))) - (0.34 * smoothstep01_3));
      if (((r_3 / 2.2) < best_0)) {
        best_0 = (r_3 / 2.2);
        m_0 = r_3;
        d0_0 = i_0;
      }
      let was_6 = h_0;
      let was_7 = h_0;
      h_0 = (max(was_6, k_3) + (0.12 * min(was_7, k_3)));
      i_0 = i_0 + 1;
    }
    {
      let noise2D_4 = rock_noise2(((x_0 - 10.0) / 1.3),((y_0 - 24.0) / 1.3), u32(281));
      let r_4 = (length(vec2f((x_0 - 10.0), (y_0 - 24.0))) * (1.0 + (0.1 * noise2D_4)));
      let square_4 = ((r_4 - 0.36) / 0.09);
      let smoothstep01_4 = law_smooth(0.33, 0.2, r_4);
      let k_4 = (((2.6 * exp((-pow(max((sqrt(max(((r_4 * r_4) + 0.1), 0.0)) / 1.7), 0.0), 0.95)))) + (0.05 * exp((-(square_4 * square_4))))) - (0.34 * smoothstep01_4));
      if (((r_4 / 1.7) < best_0)) {
        best_0 = (r_4 / 1.7);
        m_0 = r_4;
        d0_0 = i_0;
      }
      let was_8 = h_0;
      let was_9 = h_0;
      h_0 = (max(was_8, k_4) + (0.12 * min(was_9, k_4)));
      i_0 = i_0 + 1;
    }
    break;
  }
  let was_10 = h_0;
  let was_11 = best_0;
  let was_12 = m_0;
  let was_13 = d0_0;
  return array<f32, 4>(was_10, was_11, was_12, f32(was_13));
}
fn law_mud_2(c_0: vec3f, L_0: f32, dry_0: f32, s_0: f32) {
  let x_0 = site_17_x;
  let y_0 = site_17_y;
  let fp_0 = site_17_fp;
  let noise2D_0 = rock_noise2((x_0 / (3.0 * L_0)),(y_0 / (3.0 * L_0)), u32(i32(s_0)));
  let noise2D_1 = rock_noise2((x_0 / (0.3 * L_0)),(y_0 / (0.3 * L_0)), u32(i32((s_0 + 1.0))));
  law_tint_3(c_0, ((1.0 + (0.06 * noise2D_0)) + (0.04 * noise2D_1)));
  made_18_a = 0.85;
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
    law_cell2D_4((X_0 / l_0), (Y_0 / l_0), (seed_0 + i_0), 0.9);
    let noise2D_6 = rock_noise2(((x_0 / l_0) * 2.0),((y_0 / l_0) * 2.0), u32(i32((s_0 + 20.0))));
    let w_0 = ((wide_0 * pow(max(0.5, 0.0), i_0)) * (0.8 + (0.3 * noise2D_6)));
    let d_0 = (sample_0_e * l_0);
    var both_0 = (i_0 == 2.0);
    if (both_0) {
      let was_0 = id_0;
      let got_0 = law_bit_5(was_0, 7.0);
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
      let got_1 = law_bit_5(was_4, 0.0);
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
  made_18_r = (made_18_r * g_0);
  made_18_g = (made_18_g * g_0);
  made_18_b = (made_18_b * g_0);
  let fractalNoise2D_0 = law_fractalNoise2D_6(x_0, y_0, 0.09, 0.8, fp_0, (s_0 + 4.0), 6.0);
  made_18_h = (made_18_h + ((h_0 * smoothstep01_1) + (0.0016 * fractalNoise2D_0)));
  let was_7 = id_0;
  let got_2 = law_bit_5(was_7, 0.0);
  let t_0 = (1.0 + ((smoothstep01_1 * 0.12) * (got_2 - 0.5)));
  made_18_r = (made_18_r * t_0);
  made_18_g = (made_18_g * t_0);
  made_18_b = (made_18_b * t_0);
}
fn law_tint_3(c_0: vec3f, m_0: f32) {
  made_18_r = (c_0.x * m_0);
  made_18_g = (c_0.y * m_0);
  made_18_b = (c_0.z * m_0);
}
fn law_cell2D_4(x_0: f32, y_0: f32, s_0: f32, j_0: f32) {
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
fn law_bit_5(h_0: i32, k_0: f32) -> f32 {
  return (f32((i32(bitcast<u32>(h_0) >> u32(i32(k_0))) & 1023)) / 1023.0);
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
fn law_fresh_7() {
  law_reset_8();
  return;
}
fn law_reset_8() {
  kept_13_h = 0.0;
  kept_13_a = 1.0;
  kept_13_f0 = 0.04;
  kept_13_wet = 0.0;
  kept_13_soft = 0;
  kept_13_open = 1;
  kept_13_lost = 0;
  kept_13_metal = 0;
  kept_13_day = 0;
  return;
}
fn law_tint_9(c_0: vec3f, m_0: f32) {
  kept_13_r = (c_0.x * m_0);
  kept_13_g = (c_0.y * m_0);
  kept_13_b = (c_0.z * m_0);
}
fn law_wave_10(x_0: f32, y_0: f32, ux_0: f32, uy_0: f32, spread_0: f32, s_0: f32) -> f32 {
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
      let got_0 = law_bit_5(hash_0, 0.0);
      let X_0 = (((i0_0 + p_0) + got_0) * 2.2);
      let got_1 = law_bit_5(hash_0, 10.0);
      let Y_0 = (((j0_0 + q_0) + got_1) * 2.2);
      let px_0 = (x_0 - X_0);
      let py_0 = (y_0 - Y_0);
      let r_0 = ((((px_0 * px_0) + (py_0 * py_0)) * 1.4) / 4.84);
      if ((r_0 >= 1.4)) {
        continue;
      }
      let square_0 = (1.0 - (r_0 / 1.4));
      let k_0 = (exp((-r_0)) * (square_0 * square_0));
      let got_2 = law_bit_5(hash_0, 20.0);
      let a_0 = ((spread_0 * (got_2 - 0.5)) * 2.0);
      let c_0 = cos(a_0);
      let n_0 = sin(a_0);
      let hash_1 = law_hash(hash_0, 3, 0, 5);
      let got_3 = law_bit_5(hash_1, 0.0);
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
fn law_crest_11(ph_0: f32, lean_0: f32) -> f32 {
  let t_0 = ((ph_0 / 6.2831853) + 0.5);
  let c_0 = (0.5 + (0.35 * lean_0));
  return select((0.5 + (0.5 * cos(((3.14159265 * (t_0 - c_0)) / (1.0 - c_0))))), (0.5 - (0.5 * cos(((3.14159265 * t_0) / c_0)))), (t_0 < c_0));
}
fn law_lay_12(t_0: f32) {
  if ((t_0 <= 0.0)) {
    return;
  }
  loop {
    break;
  }
  let was_0 = made_18_r;
  let was_1 = kept_13_r;
  let got_0 = law_mix_13(was_0, was_1, t_0);
  made_18_r = got_0;
  let was_2 = made_18_g;
  let was_3 = kept_13_g;
  let got_1 = law_mix_13(was_2, was_3, t_0);
  made_18_g = got_1;
  let was_4 = made_18_b;
  let was_5 = kept_13_b;
  let got_2 = law_mix_13(was_4, was_5, t_0);
  made_18_b = got_2;
  let was_6 = made_18_a;
  let was_7 = kept_13_a;
  let got_3 = law_mix_13(was_6, was_7, t_0);
  made_18_a = got_3;
  let was_8 = made_18_f0;
  let was_9 = kept_13_f0;
  let got_4 = law_mix_13(was_8, was_9, t_0);
  made_18_f0 = got_4;
  let was_10 = made_18_wet;
  let was_11 = kept_13_wet;
  let got_5 = law_mix_13(was_10, was_11, t_0);
  made_18_wet = got_5;
  let was_12 = made_18_soft;
  let was_13 = kept_13_soft;
  let got_6 = law_mix_14(was_12, was_13, t_0);
  made_18_soft = got_6;
  let was_14 = made_18_open;
  let was_15 = kept_13_open;
  let got_7 = law_mix_14(was_14, was_15, t_0);
  made_18_open = got_7;
  let was_16 = made_18_lost;
  let was_17 = kept_13_lost;
  let got_8 = law_mix_14(was_16, was_17, t_0);
  made_18_lost = got_8;
  let was_18 = made_18_metal;
  let was_19 = kept_13_metal;
  let got_9 = law_mix_14(was_18, was_19, t_0);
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
  let got_10 = law_mix_13(was_22, was_23, t_0);
  made_18_h = got_10;
}
fn law_mix_13(a_0: f32, b_0: f32, t_0: f32) -> f32 {
  return (a_0 + ((b_0 - a_0) * t_0));
}
fn law_mix_14(a_0: f32, b_0: i32, t_0: f32) -> f32 {
  return (a_0 + ((f32(b_0) - a_0) * t_0));
}
fn law_wetted_15(dry_0: f32, wet_0: f32) -> f32 {
  let got_0 = law_wetter_16(dry_0);
  let got_1 = law_mix_13(dry_0, got_0, wet_0);
  return got_1;
}
fn law_wetter_16(r_0: f32) -> f32 {
  return (r_0 / ((1.777 * (1.0 - r_0)) + r_0));
}
fn law_part_17(x_0: f32, y_0: f32, fp_0: f32) -> f32 {
  let got_0 = law_gry_1(x_0, y_0);
  let was_0 = got_0[0];
  let fractalNoise2D_0 = law_fractalNoise2D_6(x_0, y_0, 5.0, 0.8, fp_0, 282.0, 4.0);
  let smoothstep01_0 = law_smooth(500.0, 2600.0, y_0);
  let noise2D_0 = rock_noise2((x_0 / 700.0),(y_0 / 700.0), u32(283));
  return ((was_0 + (0.05 * fractalNoise2D_0)) + ((70.0 * smoothstep01_0) * max(0.0, (0.3 + noise2D_0))));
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
const LAW_FINEST_M = 0.0032920656752037274;
const LAW_LIFT_M = 0.0;
fn lawBase(x: f32, y: f32, fp: f32) -> f32 { return law_part_17(x, y, fp); }
