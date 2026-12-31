// Written by tools/build/law/write.mjs from patterns/lands; change it there.
fn law_hash(x: i32, y: i32, z: i32, s: i32) -> i32 { return bitcast<i32>(lattice_terrain(bitcast<u32>(x), bitcast<u32>(y), bitcast<u32>(z), bitcast<u32>(s))); }
fn law_smooth(from_: f32, to_: f32, x: f32) -> f32 { let t = clamp((x - from_) / (to_ - from_), 0.0, 1.0); return t * t * (3.0 - 2.0 * t); }
struct LawMatter { sent: vec3f, heightM: f32, rough: f32, f0: f32, wet: f32, soft: f32, open: f32, lost: f32 }
const LAW_TABLE_0 = array<f32, 34>(0.888329588, 0.278336959, (-0.439229926), (-0.872651779), 0.951451426, 0.32497656, (-0.480240598), (-0.960217876), 0.894071281, 0.388247247, (-0.391308583), (-0.86070724), 0.956975336, 0.275378144, (-0.512903277), (-0.921051749), 0.960285895, 0.490793827, (-0.510257539), (-0.83251219), 0.902046046, 0.556344487, (-0.408554996), (-0.952111372), 0.949323017, 0.523228508, (-0.491007343), (-0.89226922), 0.975562457, 0.531657897, (-0.468796697), (-0.89609837), 0.98345021, 0.443001567);
const LAW_TABLE_1 = array<f32, 34>(0.459206428, 0.960483491, 0.898374684, 0.488342987, 0.307798935, 0.945722071, 0.877136801, 0.279251914, 0.447924708, 0.921555248, 0.920259525, 0.509100233, 0.290169271, 0.961335986, 0.858446404, 0.389440207, 0.279017919, 0.871275743, 0.860021653, 0.554006727, 0.431639816, 0.830951751, 0.912733704, 0.305751427, 0.314302099, 0.852192425, 0.871155433, 0.451503754, 0.219722309, 0.846959197, 0.883306094, 0.443855508, 0.181178598, 0.896520837);
const LAW_TABLE_2 = array<f32, 34>((-9754.64321), (-9123.16716), (-11914.956), (-13044.9658), 16202.346, 1844.57478, 9189.63832, (-1611.92571), 1678.39687, (-4104.59433), 12513.1965, 6032.25806, (-15072.3363), 83.0889541, 415.44477, 2808.40665, (-7826.97947), (-1744.86804), (-2043.98827), (-16667.6442), 17000.0, (-10652.0039), (-6165.20039), (-15604.1056), (-1611.92571), 15238.5142, 11250.2444, 15570.87, (-10818.1818), 9688.17204, 3971.652, (-15703.8123), (-15238.5142), (-6896.38319));
const LAW_TABLE_3 = array<f32, 34>(157.409906, 348.692082, 196.527859, 156.293255, 407.903552, 229.449006, 241.756598, 332.466276, 155.719778, 158.002933, 310.581949, 157.818182, 158.524275, 306.555556, 478.886934, 155.187683, 460.950147, 274.659824, 267.274031, 431.390029, 160.763767, 165.208211, 183.164223, 217.796025, 172.087325, 313.295536, 300.832845, 395.990551, 455.293255, 620.0, 620.0, 620.0, 620.0, 620.0);
const LAW_TABLE_4 = array<f32, 34>(0.0, 1.0, 2.0, 3.0, 4.0, 5.0, 6.0, 7.0, 8.0, 9.0, 10.0, 11.0, 12.0, 13.0, 14.0, 15.0, 16.0, 17.0, 18.0, 19.0, 20.0, 21.0, 22.0, 23.0, 24.0, 25.0, 26.0, 27.0, 28.0, 29.0, 30.0, 31.0, 32.0, 33.0);
const LAW_TABLE_5 = array<f32, 34>(58.3939972, 129.353514, 72.9054962, 57.9797559, 151.319059, 85.1181797, 89.6838993, 123.334264, 57.7670146, 58.6139911, 115.215884, 58.5454545, 58.8073923, 113.722222, 177.651604, 57.5696244, 170.997635, 101.889935, 99.1500436, 160.031785, 59.6381715, 61.286917, 67.9480182, 80.7952995, 63.8388463, 116.222538, 111.599281, 146.89972, 168.899111, 230.0, 230.0, 230.0, 230.0, 230.0);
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
var<private> kept_15_h: f32;
var<private> kept_15_a: f32;
var<private> kept_15_f0: f32;
var<private> kept_15_wet: i32;
var<private> kept_15_soft: i32;
var<private> kept_15_open: i32;
var<private> kept_15_lost: i32;
var<private> kept_15_metal: i32;
var<private> kept_15_day: i32;
var<private> kept_15_r: f32;
var<private> kept_15_g: f32;
var<private> kept_15_b: f32;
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
var<private> sample_1_d1: f32;
var<private> sample_1_d2: f32;
var<private> sample_1_e: f32;
var<private> sample_1_id: i32;
var<private> sample_5_id: i32;
var<private> sample_5_t: f32;
var<private> sample_5_e: f32;
var<private> kept_9_r: f32;
var<private> kept_9_g: f32;
var<private> kept_9_b: f32;
fn law_part_0() {
  law_icy_1();
  let was_0 = site_18_x;
  let was_1 = site_18_y;
  let was_2 = site_18_fp;
  let got_0 = law_eur_33(was_0, was_1, was_2);
  let was_3 = site_18_x;
  let was_4 = site_18_y;
  let was_5 = site_18_fp;
  let fractalNoise2D_0 = law_fractalNoise2D_3(was_3, was_4, 400.0, 0.5, was_5, 607.0, 7.0);
  let got_1 = law_sat_14((got_0 * (0.8 + (0.3 * fractalNoise2D_0))));
  law_over_34(vec3f(0.453867254, 0.236625378, 0.10024591), (0.72 * got_1));
}
fn law_icy_1() {
  law_country_2();
}
fn law_country_2() {
  let was_0 = site_18_x;
  let was_1 = site_18_y;
  let was_2 = site_18_fp;
  let fractalNoise2D_0 = law_fractalNoise2D_3(was_0, was_1, 189.0, 0.55, was_2, 300.0, 8.0);
  let hollow_0 = lawHollow(67.5);
  let smoothstep01_0 = law_smooth(0.45, 0.65, ((site_18_slope + (0.07 * fractalNoise2D_0)) - (0.9 * hollow_0)));
  sample_0_rock = smoothstep01_0;
  sample_0_scree = 0;
  if ((smoothstep01_0 < 1.0)) {
    law_part_4();
  }
  if ((smoothstep01_0 > 0.0)) {
    law_fresh_20();
    law_rock_22(380.0, 9.0);
    law_lay_32(smoothstep01_0);
  }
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
fn law_part_4() {
  let was_0 = site_18_x;
  let was_1 = site_18_y;
  let was_2 = site_18_fp;
  let fractalNoise2D_0 = law_fractalNoise2D_3(was_0, was_1, 360.0, 0.4, was_2, 606.0, 7.0);
  law_tint_5(vec3f(0.646162975, 0.74690225, 0.710389758), (0.96 + (0.05 * fractalNoise2D_0)));
  let was_3 = site_18_x;
  let was_4 = site_18_y;
  let was_5 = site_18_fp;
  let fractalNoise2D_1 = law_fractalNoise2D_3(was_3, was_4, 45.0, 0.85, was_5, 607.0, 7.0);
  made_19_h = (0.18 * fractalNoise2D_1);
  made_19_a = 0.9;
  law_fresh_6();
  law_rubble_8(9.0, 0.1, 0.0, 0.5, 608.0, vec3f(0.646162975, 0.74690225, 0.710389758), 0.45, 1.1);
  law_lay_17(0.9);
  let was_6 = made_19_r;
  let was_7 = made_19_g;
  let was_8 = made_19_b;
  law_tint_19(vec3f(was_6, was_7, was_8));
  made_19_soft = 0.3;
}
fn law_tint_5(c_0: vec3f, m_0: f32) {
  made_19_r = (c_0.x * m_0);
  made_19_g = (c_0.y * m_0);
  made_19_b = (c_0.z * m_0);
}
fn law_fresh_6() {
  law_reset_7();
  return;
}
fn law_reset_7() {
  kept_15_h = 0.0;
  kept_15_a = 1.0;
  kept_15_f0 = 0.04;
  kept_15_wet = 0;
  kept_15_soft = 0;
  kept_15_open = 1;
  kept_15_lost = 0;
  kept_15_metal = 0;
  kept_15_day = 0;
  return;
}
fn law_rubble_8(D_0: f32, cover_0: f32, round_0: f32, flat_0: f32, s_0: f32, bedC_0: vec3f, small_0: f32, grow_0: f32) {
  let fp_0 = site_18_fp;
  law_tint_9(bedC_0);
  let was_0 = site_18_x;
  let was_1 = site_18_y;
  let fractalNoise2D_0 = law_fractalNoise2D_3(was_0, was_1, (4.0 * D_0), 0.7, fp_0, (s_0 + 3.0), 3.0);
  kept_15_h = (kept_15_h + (((0.1 * D_0) * fractalNoise2D_0) * 0.3));
  let was_2 = site_18_x;
  let was_3 = site_18_y;
  law_pack_10(was_2, was_3, D_0, max(small_0, (D_0 / pow(max(2.0, 0.0), max(0.0, floor(log2((D_0 / (1.3 * fp_0)))))))), cover_0, round_0, flat_0, fp_0, s_0, grow_0);
  let far_0 = max(0.0, (1.0 - (D_0 / (1.6 * fp_0))));
  kept_15_a = 1.0;
  let smoothstep01_0 = law_smooth(0.3, 2.0, (fp_0 / small_0));
  let lost_0 = ((cover_0 * (0.5 + (0.5 * far_0))) * smoothstep01_0);
  let got_0 = law_sat_14(lost_0);
  law_over_15(vec3f(0.50030625, 0.645274392, 0.681150066), got_0, 0.92);
  if ((sample_4_h > 0.0)) {
    kept_15_h = (kept_15_h + sample_4_h);
    let id_0 = sample_4_id;
    let got_1 = law_bit_12(id_0, 0.0);
    let was_4 = site_18_x;
    let was_5 = site_18_y;
    let noise2D_0 = rock_noise2((was_4 / (0.2 * sample_4_D)),(was_5 / (0.6 * sample_4_D)), u32((id_0 & 1023)));
    let t_0 = ((1.0 + (0.34 * (got_1 - 0.5))) + (0.1 * noise2D_0));
    let was_6 = sample_4_r;
    let smoothstep01_1 = law_smooth(1.0, 0.5, was_6);
    law_tint_16(vec3f(0.50030625, 0.645274392, 0.681150066), (t_0 * (0.8 + (0.2 * smoothstep01_1))));
    let was_7 = site_18_x;
    let was_8 = site_18_y;
    let fractalNoise2D_1 = law_fractalNoise2D_3(was_7, was_8, (0.5 * sample_4_D), 0.8, fp_0, (s_0 + 9.0), 5.0);
    let was_9 = sample_4_r;
    let smoothstep01_2 = law_smooth(1.0, 0.6, was_9);
    kept_15_h = (kept_15_h + (((0.03 * sample_4_D) * fractalNoise2D_1) * smoothstep01_2));
    kept_15_a = 0.6;
  }
}
fn law_tint_9(c_0: vec3f) {
  kept_15_r = c_0.x;
  kept_15_g = c_0.y;
  kept_15_b = c_0.z;
}
fn law_pack_10(x_0: f32, y_0: f32, D_0: f32, small_0: f32, cover_0: f32, round_0: f32, flat_0: f32, fp_0: f32, s_0: f32, grow_0: f32) {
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
    let stone_0 = law_stone_11((x_0 + ((k_0 * 3.7) * D_0)), (y_0 - ((k_0 * 1.9) * D_0)), was_0, (cover_0 * pow(max(grow_0, 0.0), k_0)), round_0, flat_0, (s_0 + (31.0 * k_0)));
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
fn law_stone_11(x_0: f32, y_0: f32, D_0: f32, cover_0: f32, round_0: f32, flat_0: f32, s_0: f32) -> f32 {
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
      let got_0 = law_bit_12(hash_0, 20.0);
      if ((got_0 > cover_0)) {
        continue;
      }
      let hash_1 = law_hash(hash_0, 5, 0, i32(s_0));
      let got_1 = law_bit_12(hash_1, 0.0);
      let R_0 = ((0.5 * D_0) * (0.55 + (0.45 * got_1)));
      let got_2 = law_bit_12(hash_0, 0.0);
      let px_0 = ((((((X_0 - i0_0) - p_0) - 0.5) - (0.7 * (got_2 - 0.5))) * g_0) / R_0);
      let got_3 = law_bit_12(hash_0, 10.0);
      let py_0 = ((((((Y_0 - j0_0) - q_0) - 0.5) - (0.7 * (got_3 - 0.5))) * g_0) / R_0);
      if ((((px_0 * px_0) + (py_0 * py_0)) > 2.2)) {
        continue;
      }
      let got_4 = law_bit_12(hash_1, 10.0);
      let a_0 = (got_4 * 6.283);
      let c_0 = cos(a_0);
      let n_0 = sin(a_0);
      let got_5 = law_bit_12(hash_1, 20.0);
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
        let got_6 = law_mix_13(was_0, was_1, round_0);
        r_0 = got_6;
      }
      if ((r_0 >= 1.0)) {
        continue;
      }
      let hash_3 = law_hash(hash_1, 2, 0, 3);
      let got_7 = law_bit_12(hash_3, 0.0);
      let hash_4 = law_hash(hash_1, 2, 0, 3);
      let got_8 = law_bit_12(hash_4, 10.0);
      let tilt_0 = (((1.0 - round_0) * 0.35) * (((got_7 - 0.5) * u_0) + ((got_8 - 0.5) * v_0)));
      let got_9 = law_mix_13((min(1.0, ((1.0 - r_0) * 3.2)) * (0.8 + tilt_0)), sqrt(max((1.0 - (r_0 * r_0)), 0.0)), (0.35 + (0.65 * round_0)));
      let got_10 = law_bit_12(hash_1, 5.0);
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
fn law_bit_12(h_0: i32, k_0: f32) -> f32 {
  return (f32((i32(bitcast<u32>(h_0) >> u32(i32(k_0))) & 1023)) / 1023.0);
}
fn law_mix_13(a_0: f32, b_0: f32, t_0: f32) -> f32 {
  return (a_0 + ((b_0 - a_0) * t_0));
}
fn law_sat_14(x_0: f32) -> f32 {
  return select(select(x_0, 1.0, (x_0 > 1.0)), 0.0, (x_0 < 0.0));
}
fn law_over_15(c_0: vec3f, t_0: f32, m_0: f32) {
  let was_0 = kept_15_r;
  let got_0 = law_mix_13(was_0, (c_0.x * m_0), t_0);
  kept_15_r = got_0;
  let was_1 = kept_15_g;
  let got_1 = law_mix_13(was_1, (c_0.y * m_0), t_0);
  kept_15_g = got_1;
  let was_2 = kept_15_b;
  let got_2 = law_mix_13(was_2, (c_0.z * m_0), t_0);
  kept_15_b = got_2;
}
fn law_tint_16(c_0: vec3f, m_0: f32) {
  kept_15_r = (c_0.x * m_0);
  kept_15_g = (c_0.y * m_0);
  kept_15_b = (c_0.z * m_0);
}
fn law_lay_17(t_0: f32) {
  if ((t_0 <= 0.0)) {
    return;
  }
  loop {
    break;
  }
  let was_0 = made_19_r;
  let was_1 = kept_15_r;
  let got_0 = law_mix_13(was_0, was_1, t_0);
  made_19_r = got_0;
  let was_2 = made_19_g;
  let was_3 = kept_15_g;
  let got_1 = law_mix_13(was_2, was_3, t_0);
  made_19_g = got_1;
  let was_4 = made_19_b;
  let was_5 = kept_15_b;
  let got_2 = law_mix_13(was_4, was_5, t_0);
  made_19_b = got_2;
  let was_6 = made_19_a;
  let was_7 = kept_15_a;
  let got_3 = law_mix_13(was_6, was_7, t_0);
  made_19_a = got_3;
  let was_8 = made_19_f0;
  let was_9 = kept_15_f0;
  let got_4 = law_mix_13(was_8, was_9, t_0);
  made_19_f0 = got_4;
  let was_10 = made_19_wet;
  let was_11 = kept_15_wet;
  let got_5 = law_mix_18(was_10, was_11, t_0);
  made_19_wet = got_5;
  let was_12 = made_19_soft;
  let was_13 = kept_15_soft;
  let got_6 = law_mix_18(was_12, was_13, t_0);
  made_19_soft = got_6;
  let was_14 = made_19_open;
  let was_15 = kept_15_open;
  let got_7 = law_mix_18(was_14, was_15, t_0);
  made_19_open = got_7;
  let was_16 = made_19_lost;
  let was_17 = kept_15_lost;
  let got_8 = law_mix_18(was_16, was_17, t_0);
  made_19_lost = got_8;
  let was_18 = made_19_metal;
  let was_19 = kept_15_metal;
  let got_9 = law_mix_18(was_18, was_19, t_0);
  made_19_metal = got_9;
  var one_0: i32;
  if ((t_0 > 0.5)) {
    let was_20 = kept_15_day;
    one_0 = was_20;
  } else {
    let was_21 = made_19_day;
    one_0 = was_21;
  }
  made_19_day = one_0;
  let was_22 = made_19_h;
  let was_23 = kept_15_h;
  let got_10 = law_mix_13(was_22, was_23, t_0);
  made_19_h = got_10;
}
fn law_mix_18(a_0: f32, b_0: i32, t_0: f32) -> f32 {
  return (a_0 + ((f32(b_0) - a_0) * t_0));
}
fn law_tint_19(c_0: vec3f) {
  made_19_r = c_0.x;
  made_19_g = c_0.y;
  made_19_b = c_0.z;
}
fn law_fresh_20() {
  law_reset_21();
  return;
}
fn law_reset_21() {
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
fn law_rock_22(s_0: f32, big_0: f32) {
  let fp_0 = site_18_fp;
  let x_0 = site_18_x;
  let y_0 = site_18_y;
  let z_0 = site_18_z;
  let zc_0 = site_18_at;
  var h_0: f32 = 0.0;
  var tone_0: f32 = 0.0;
  var gap_0: f32 = 1.0;
  var age_0: f32 = 1.0;
  var glossy_0: f32 = 0.45;
  var edge_0: f32 = 9.0;
  var lost_0: f32 = 0.012;
  let wall_0 = (site_18_slope > 0.8);
  let L_0 = (1.2 * big_0);
  if ((L_0 > (2.5 * fp_0))) {
    let smoothstep01_0 = law_smooth(2.5, 5.0, (L_0 / fp_0));
    law_jointed_23(x_0, y_0, z_0, L_0, 1.3, 0.5, (s_0 + 40.0));
    let id_0 = sample_6_id;
    let e_0 = sample_6_e;
    let noise3D_0 = rock_noise3((x_0 / (0.35 * L_0)),(y_0 / (0.35 * L_0)),(z_0 / (0.35 * L_0)), u32(i32((s_0 + 43.0))));
    let wob_0 = (1.0 + (0.5 * noise3D_0));
    let got_0 = law_bit_12(id_0, 16.0);
    let wide_0 = ((0.05 * wob_0) * select(1.0, 0.15, (got_0 < 0.35)));
    edge_0 = e_0;
    let smoothstep01_1 = law_smooth((0.3 * wide_0), (wide_0 + fp_0), e_0);
    gap_0 = (1.0 - ((smoothstep01_0 * (1.0 - smoothstep01_1)) * min(1.0, (wide_0 / ((0.7 * fp_0) + 0.000001)))));
    let worn_0 = ((0.049 * big_0) + 0.05);
    var one_0: f32;
    if ((e_0 < worn_0)) {
      let square_0 = (1.0 - (e_0 / worn_0));
      one_0 = (worn_0 * (1.0 - sqrt(max((1.0 - (square_0 * square_0)), 0.0))));
    } else {
      one_0 = 0.0;
    }
    let got_1 = law_bit_12(id_0, 0.0);
    let was_0 = sample_6_a;
    let got_2 = law_bit_12(id_0, 10.0);
    let was_1 = sample_6_b;
    let got_3 = law_bit_12(id_0, 20.0);
    let was_2 = sample_6_c;
    let got_4 = law_bit_12(id_0, 4.0);
    let smoothstep01_2 = law_smooth(0.0, ((2.0 * fp_0) + (0.4 * worn_0)), e_0);
    h_0 = (h_0 + (smoothstep01_0 * (((((0.14 * big_0) * (((got_1 - 0.5) * 1.3) + (0.8 * (((was_0 * (got_2 - 0.5)) + (was_1 * (got_3 - 0.5))) + (was_2 * (got_4 - 0.5)))))) * smoothstep01_2) - (0.7 * one_0)) - ((1.0 - gap_0) * min((0.07 * big_0), 0.125)))));
    let got_5 = law_bit_12(id_0, 5.0);
    tone_0 = (tone_0 + (0.05 * (got_5 - 0.5)));
    let got_6 = law_bit_12(id_0, 8.0);
    age_0 = got_6;
    let l2_0 = (0.33 * L_0);
    if ((l2_0 > (3.0 * fp_0))) {
      law_cell3D_28((x_0 / l2_0), (y_0 / l2_0), (z_0 / l2_0), (s_0 + 44.0));
      let was_3 = sample_1_id;
      let got_7 = law_bit_12(was_3, 0.0);
      if ((got_7 < 0.4)) {
        let was_4 = sample_1_id;
        let got_8 = law_bit_12(was_4, 0.0);
        let was_5 = sample_1_e;
        let smoothstep01_3 = law_smooth(0.0, 0.12, was_5);
        h_0 = (h_0 - (((((0.14 * big_0) * 0.3) * (0.4 - got_8)) * 2.5) * smoothstep01_3));
      }
    }
  } else {
    gap_0 = (1.0 - (0.0075 / L_0));
    lost_0 = (lost_0 + 0.0272222222);
  }
  let noise2D_0 = rock_noise2((x_0 / (6.0 * big_0)),(y_0 / (6.0 * big_0)), u32(i32((s_0 + 20.0))));
  var zz_0: f32 = (((z_0 + (0.0 * x_0)) + (0.0 * y_0)) + ((0.12 * big_0) * noise2D_0));
  let was_6 = site_18_slope;
  let vis_0 = max((fp_0 * min(((was_6 + 0.0) + 0.05), 1.0)), 0.000001);
  if ((big_0 > (1.5 * vis_0))) {
    let was_7 = zz_0;
    law_bed_29(was_7, big_0, (s_0 + 23.0));
    var id_1: i32 = sample_5_id;
    let smoothstep01_4 = law_smooth(1.5, 4.0, (big_0 / vis_0));
    let was_8 = id_1;
    let got_9 = law_bit_12(was_8, 10.0);
    let was_9 = id_1;
    let got_10 = law_bit_12(was_9, 0.0);
    tone_0 = (tone_0 + (((smoothstep01_4 * 0.05) * (got_10 - 0.5)) * 1.5));
    let was_10 = sample_5_e;
    let smoothstep01_5 = law_smooth(0.1, 0.0, was_10);
    let got_11 = law_sat_14((0.25 + site_18_slope));
    h_0 = (h_0 + ((((smoothstep01_4 * 0.06) * big_0) * (((got_9 - 0.5) * 1.6) - (smoothstep01_5 * 0.7))) * got_11));
    if ((site_18_slope > 0.4)) {
      let was_11 = gap_0;
      let was_12 = sample_5_e;
      let smoothstep01_6 = law_smooth(0.05, 0.0, was_12);
      gap_0 = min(was_11, (1.0 - ((0.35 * smoothstep01_4) * smoothstep01_6)));
    }
  }
  var one_1: f32;
  if (wall_0) {
    let fractalNoise3D_0 = law_fractalNoise3D_30(x_0, y_0, z_0, min(big_0, 9.0), 0.8, fp_0, (s_0 + 1.0), 8.0);
    one_1 = fractalNoise3D_0;
  } else {
    let fractalNoise2D_0 = law_fractalNoise2D_3(x_0, y_0, big_0, 0.8, fp_0, (s_0 + 1.0), 8.0);
    one_1 = fractalNoise2D_0;
  }
  h_0 = (h_0 + (((0.02 * pow(max(big_0, 0.0), 0.8)) * 0.55) * one_1));
  let smoothstep01_7 = law_smooth(0.0004, 0.02, fp_0);
  lost_0 = (lost_0 + ((1.66666667 * smoothstep01_7) * 0.1));
  let noise3D_1 = rock_noise3((x_0 / (0.9 * big_0)),(y_0 / (0.9 * big_0)),(zc_0 / (0.9 * big_0)), u32(i32((s_0 + 5.0))));
  let fractalNoise3D_1 = law_fractalNoise3D_30(x_0, y_0, zc_0, (0.22 * big_0), 0.25, fp_0, (s_0 + 15.0), 4.0);
  law_tint_31(vec3f(0.50030625, 0.645274392, 0.681150066), max(0.3, ((1.0 + tone_0) + (0.05 * ((0.9 * noise3D_1) + (0.6 * fractalNoise3D_1))))));
  let hollow_0 = lawHollow(max(0.5, (60.0 * fp_0)));
  let got_12 = law_sat_14((0.5 + (4.0 * hollow_0)));
  let got_13 = law_sat_14((0.45 + (0.7 * site_18_nz)));
  let fractalNoise3D_2 = law_fractalNoise3D_30(x_0, y_0, (0.75 * zc_0), (1.3 * big_0), 0.55, fp_0, (s_0 + 7.0), 5.0);
  if ((edge_0 < (0.05 * big_0))) {
    let was_13 = edge_0;
    let smoothstep01_8 = law_smooth((0.2 * big_0), (0.02 * big_0), fp_0);
    let t_0 = (((1.0 - (was_13 / (0.05 * big_0))) * smoothstep01_8) * 0.04);
    kept_9_r = (kept_9_r * (1.0 + t_0));
    kept_9_g = (kept_9_g * (1.0 + t_0));
    kept_9_b = (kept_9_b * (1.0 + t_0));
  }
  kept_9_open = (kept_9_open * (1.0 - (0.7 * (1.0 - gap_0))));
  kept_9_h = (kept_9_h + h_0);
  kept_9_a = glossy_0;
  kept_9_f0 = 0.02;
  let was_14 = kept_9_lost;
  let was_15 = lost_0;
  kept_9_lost = max(was_14, was_15);
}
fn law_jointed_23(x_0: f32, y_0: f32, z_0: f32, L_0: f32, long_0: f32, way_0: f32, s_0: f32) {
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
  let got_0 = law_stretch_24(c_0, s_0, 0.7);
  let got_1 = law_line_25(got_0, s_0, 0.7);
  let got_2 = law_line_25((got_0 + 1.0), s_0, 0.7);
  let hash_0 = law_hash((i32(got_0) >> u32(1)), 5, 0, i32(s_0));
  let got_3 = law_bit_12(hash_0, 0.0);
  let hash_1 = law_hash((i32(got_0) >> u32(select(0, 1, (got_3 < 0.6)))), 1, 0, i32(s_0));
  let got_4 = law_bit_12(hash_1, 0.0);
  let A_0 = (a_0 + got_4);
  let got_5 = law_stretch_26(A_0, hash_1, 0.7);
  let got_6 = law_line_27(got_5, hash_1, 0.7);
  let got_7 = law_line_27((got_5 + 1.0), hash_1, 0.7);
  let hash_2 = law_hash(i32(got_5), i32(got_0), 0, i32(s_0));
  let got_8 = law_bit_12(hash_2, 0.0);
  let hash_3 = law_hash(hash_1, i32(select(0.0, got_5, (got_8 < 0.5))), 0, 5);
  let got_9 = law_bit_12(hash_3, 0.0);
  let B_0 = (b_0 + got_9);
  let got_10 = law_stretch_26(B_0, hash_3, 0.7);
  let got_11 = law_line_27(got_10, hash_3, 0.7);
  let got_12 = law_line_27((got_10 + 1.0), hash_3, 0.7);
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
fn law_stretch_24(u_0: f32, s_0: f32, j_0: f32) -> f32 {
  let i_0 = floor(u_0);
  let got_0 = law_line_25(i_0, s_0, j_0);
  var one_0: f32;
  if ((u_0 < got_0)) {
    one_0 = (i_0 - 1.0);
  } else {
    let got_1 = law_line_25((i_0 + 1.0), s_0, j_0);
    one_0 = select(i_0, (i_0 + 1.0), (u_0 >= got_1));
  }
  return one_0;
}
fn law_line_25(i_0: f32, s_0: f32, j_0: f32) -> f32 {
  let hash_0 = law_hash(i32(i_0), 3, 0, i32(s_0));
  let got_0 = law_bit_12(hash_0, 0.0);
  return (i_0 + (j_0 * (got_0 - 0.5)));
}
fn law_stretch_26(u_0: f32, s_0: i32, j_0: f32) -> f32 {
  let i_0 = floor(u_0);
  let got_0 = law_line_27(i_0, s_0, j_0);
  var one_0: f32;
  if ((u_0 < got_0)) {
    one_0 = (i_0 - 1.0);
  } else {
    let got_1 = law_line_27((i_0 + 1.0), s_0, j_0);
    one_0 = select(i_0, (i_0 + 1.0), (u_0 >= got_1));
  }
  return one_0;
}
fn law_line_27(i_0: f32, s_0: i32, j_0: f32) -> f32 {
  let hash_0 = law_hash(i32(i_0), 3, 0, s_0);
  let got_0 = law_bit_12(hash_0, 0.0);
  return (i_0 + (j_0 * (got_0 - 0.5)));
}
fn law_cell3D_28(x_0: f32, y_0: f32, z_0: f32, s_0: f32) {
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
        let got_0 = law_bit_12(hash3_0, 0.0);
        let X_0 = ((((i0_0 + p_0) + 0.5) + (0.62 * (got_0 - 0.5))) - x_0);
        let got_1 = law_bit_12(hash3_0, 10.0);
        let Y_0 = ((((j0_0 + q_0) + 0.5) + (0.62 * (got_1 - 0.5))) - y_0);
        let got_2 = law_bit_12(hash3_0, 20.0);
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
fn law_bed_29(z_0: f32, L_0: f32, s_0: f32) {
  let u_0 = (z_0 / L_0);
  let i_0 = floor(u_0);
  let hash_0 = law_hash(i32(i_0), 3, 0, i32(s_0));
  let got_0 = law_bit_12(hash_0, 0.0);
  let b_0 = ((i_0 + (0.7 * (got_0 - 0.5))) + 0.35);
  let k_0 = select(i_0, (i_0 - 1.0), (u_0 < b_0));
  let hash_1 = law_hash(i32(k_0), 3, 0, i32(s_0));
  let got_1 = law_bit_12(hash_1, 0.0);
  let lo_0 = ((k_0 + (0.7 * (got_1 - 0.5))) + 0.35);
  let hash_2 = law_hash(i32((k_0 + 1.0)), 3, 0, i32(s_0));
  let got_2 = law_bit_12(hash_2, 0.0);
  let hi_0 = (((k_0 + 1.0) + (0.7 * (got_2 - 0.5))) + 0.35);
  let hash_3 = law_hash(i32(k_0), 11, 0, i32(s_0));
  sample_5_id = hash_3;
  sample_5_t = ((u_0 - lo_0) / (hi_0 - lo_0));
  sample_5_e = min((u_0 - lo_0), (hi_0 - u_0));
}
fn law_fractalNoise3D_30(x_0: f32, y_0: f32, z_0: f32, L_0: f32, H_0: f32, fp_0: f32, s_0: f32, n_0: f32) -> f32 {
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
fn law_tint_31(c_0: vec3f, m_0: f32) {
  kept_9_r = (c_0.x * m_0);
  kept_9_g = (c_0.y * m_0);
  kept_9_b = (c_0.z * m_0);
}
fn law_lay_32(t_0: f32) {
  if ((t_0 <= 0.0)) {
    return;
  }
  loop {
    break;
  }
  let was_0 = made_19_r;
  let was_1 = kept_9_r;
  let got_0 = law_mix_13(was_0, was_1, t_0);
  made_19_r = got_0;
  let was_2 = made_19_g;
  let was_3 = kept_9_g;
  let got_1 = law_mix_13(was_2, was_3, t_0);
  made_19_g = got_1;
  let was_4 = made_19_b;
  let was_5 = kept_9_b;
  let got_2 = law_mix_13(was_4, was_5, t_0);
  made_19_b = got_2;
  let was_6 = made_19_a;
  let was_7 = kept_9_a;
  let got_3 = law_mix_13(was_6, was_7, t_0);
  made_19_a = got_3;
  let was_8 = made_19_f0;
  let was_9 = kept_9_f0;
  let got_4 = law_mix_13(was_8, was_9, t_0);
  made_19_f0 = got_4;
  let was_10 = made_19_wet;
  let was_11 = kept_9_wet;
  let got_5 = law_mix_18(was_10, was_11, t_0);
  made_19_wet = got_5;
  let was_12 = made_19_soft;
  let was_13 = kept_9_soft;
  let got_6 = law_mix_18(was_12, was_13, t_0);
  made_19_soft = got_6;
  let was_14 = made_19_open;
  let was_15 = kept_9_open;
  let got_7 = law_mix_13(was_14, was_15, t_0);
  made_19_open = got_7;
  let was_16 = made_19_lost;
  let was_17 = kept_9_lost;
  let got_8 = law_mix_13(was_16, was_17, t_0);
  made_19_lost = got_8;
  let was_18 = made_19_metal;
  let was_19 = kept_9_metal;
  let got_9 = law_mix_18(was_18, was_19, t_0);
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
  let got_10 = law_mix_13(was_22, was_23, t_0);
  made_19_h = got_10;
}
fn law_eur_33(x_0: f32, y_0: f32, fp_0: f32) -> f32 {
  var heightM_0: i32 = 0;
  var stain_0: f32 = 0.0;
  let northM_0 = (y_0 - 9000.0);
  for (var row_0 = 0; row_0 < 34; row_0++) {
    let picked_0 = LAW_TABLE_0[row_0];
    let picked_1 = LAW_TABLE_1[row_0];
    let picked_2 = LAW_TABLE_2[row_0];
    let offsetM_0 = (((northM_0 * picked_0) - (x_0 * picked_1)) - picked_2);
    let picked_3 = LAW_TABLE_3[row_0];
    if ((abs(offsetM_0) > ((3.0 * picked_3) + 2086.2))) {
      continue;
    }
    let picked_4 = LAW_TABLE_0[row_0];
    let picked_5 = LAW_TABLE_1[row_0];
    let alongM_0 = ((x_0 * picked_4) + (northM_0 * picked_5));
    let picked_6 = LAW_TABLE_4[row_0];
    let noise2D_0 = rock_noise2((alongM_0 / 16000.0),picked_6, u32(603));
    let acrossM_0 = (offsetM_0 + (900.0 * noise2D_0));
    let picked_7 = LAW_TABLE_3[row_0];
    let t_0 = (abs(acrossM_0) / picked_7);
    if ((t_0 > 3.0)) {
      continue;
    }
    let smoothstep01_0 = law_smooth(1.9, 1.0, t_0);
    let was_0 = stain_0;
    let smoothstep01_1 = law_smooth(0.45, 0.05, t_0);
    let smoothstep01_2 = law_smooth(2.9, 1.0, t_0);
    let noise2D_1 = rock_noise2((x_0 / 900.0),(y_0 / 900.0), u32(605));
    stain_0 = max((was_0 * (1.0 - (0.6 * smoothstep01_0))), (smoothstep01_1 + ((0.7 * smoothstep01_2) * (0.55 + (0.4 * noise2D_1)))));
  }
  return stain_0;
}
fn law_over_34(c_0: vec3f, t_0: f32) {
  let was_0 = made_19_r;
  let got_0 = law_mix_13(was_0, c_0.x, t_0);
  made_19_r = got_0;
  let was_1 = made_19_g;
  let got_1 = law_mix_13(was_1, c_0.y, t_0);
  made_19_g = got_1;
  let was_2 = made_19_b;
  let got_2 = law_mix_13(was_2, c_0.z, t_0);
  made_19_b = got_2;
}
fn law_wetted_35(dry_0: f32, wet_0: f32) -> f32 {
  let got_0 = law_wetter_36(dry_0);
  let got_1 = law_mix_13(dry_0, got_0, wet_0);
  return got_1;
}
fn law_wetter_36(r_0: f32) -> f32 {
  return (r_0 / ((1.777 * (1.0 - r_0)) + r_0));
}
fn law_eur_37(x_0: f32, y_0: f32, fp_0: f32) -> f32 {
  let fractalNoise2D_0 = law_fractalNoise2D_3(x_0, y_0, 2600.0, 0.8, fp_0, 602.0, 7.0);
  var heightM_0: f32 = (14.0 * fractalNoise2D_0);
  var stain_0: i32 = 0;
  let northM_0 = (y_0 - 9000.0);
  for (var row_0 = 0; row_0 < 34; row_0++) {
    let picked_0 = LAW_TABLE_0[row_0];
    let picked_1 = LAW_TABLE_1[row_0];
    let picked_2 = LAW_TABLE_2[row_0];
    let offsetM_0 = (((northM_0 * picked_0) - (x_0 * picked_1)) - picked_2);
    let picked_3 = LAW_TABLE_3[row_0];
    if ((abs(offsetM_0) > ((3.0 * picked_3) + 2086.2))) {
      continue;
    }
    let picked_4 = LAW_TABLE_0[row_0];
    let picked_5 = LAW_TABLE_1[row_0];
    let alongM_0 = ((x_0 * picked_4) + (northM_0 * picked_5));
    let picked_6 = LAW_TABLE_4[row_0];
    let noise2D_0 = rock_noise2((alongM_0 / 16000.0),picked_6, u32(603));
    let acrossM_0 = (offsetM_0 + (900.0 * noise2D_0));
    let picked_7 = LAW_TABLE_3[row_0];
    let t_0 = (abs(acrossM_0) / picked_7);
    if ((t_0 > 3.0)) {
      continue;
    }
    let smoothstep01_0 = law_smooth(1.9, 1.0, t_0);
    let picked_8 = LAW_TABLE_5[row_0];
    let picked_9 = LAW_TABLE_3[row_0];
    let picked_10 = LAW_TABLE_3[row_0];
    let picked_11 = LAW_TABLE_4[row_0];
    let noise2D_1 = rock_noise2((alongM_0 / (1.3 * picked_9)),(acrossM_0 / picked_10), u32(i32((604.0 + picked_11))));
    let peakM_0 = (picked_8 * (1.0 + (0.16 * noise2D_1)));
    let square_0 = ((t_0 - 0.62) / 0.36);
    let smoothstep01_1 = law_smooth(2.6, 0.6, t_0);
    let profile_0 = ((0.92 * exp((-(square_0 * square_0)))) + (0.25 * smoothstep01_1));
    let was_0 = heightM_0;
    heightM_0 = ((was_0 * (1.0 - (0.92 * smoothstep01_0))) + (peakM_0 * profile_0));
  }
  return heightM_0;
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
  let sent = vec3f(law_wetted_35(made_19_r, made_19_wet), law_wetted_35(made_19_g, made_19_wet), law_wetted_35(made_19_b, made_19_wet));
  return LawMatter(sent, made_19_h, made_19_a, made_19_f0, made_19_wet, made_19_soft, made_19_open, made_19_lost);
}
const LAW_FINEST_M = 2.717192454799115;
const LAW_LIFT_M = 0.0;
fn lawBase(x: f32, y: f32, fp: f32) -> f32 { return law_eur_37(x, y, fp); }
