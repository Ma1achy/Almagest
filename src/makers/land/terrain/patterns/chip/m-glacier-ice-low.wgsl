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
var<private> made_18_metal: i32;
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
fn law_part_0() {
  law_ice_1(5.0);
}
fn law_ice_1(s_0: f32) {
  let x_0 = site_17_x;
  let y_0 = site_17_y;
  let z_0 = site_17_z;
  let fp_0 = site_17_fp;
  let u_0 = ((x_0 * 0.980066578) + (y_0 * 0.198669331));
  let v_0 = ((y_0 * 0.980066578) - (x_0 * 0.198669331));
  let noise2D_0 = rock_noise2((u_0 / 4.0),(v_0 / 4.0), u32(i32(s_0)));
  let noise2D_1 = rock_noise2((u_0 / 0.5),(v_0 / 0.5), u32(i32((s_0 + 1.0))));
  let zz_0 = (((v_0 + (0.7 * z_0)) + (0.4 * noise2D_0)) + (0.06 * noise2D_1));
  law_tint_2(vec3f(0.821377551, 0.8, 0.725), 0.9);
  law_bed_3(zz_0, 0.55, (s_0 + 2.0));
  let smoothstep01_0 = law_smooth(1.0, 3.0, (0.55 / fp_0));
  let was_0 = sample_4_id;
  let got_0 = law_bit_4(was_0, 0.0);
  let smoothstep01_1 = law_smooth(0.25, 0.6, got_0);
  let was_1 = sample_4_e;
  let smoothstep01_2 = law_smooth(0.0, 0.14, was_1);
  let blue_0 = ((smoothstep01_0 * smoothstep01_1) * smoothstep01_2);
  law_bed_3(zz_0, 0.09, (s_0 + 3.0));
  let was_2 = sample_4_id;
  let got_1 = law_bit_4(was_2, 0.0);
  let b2_0 = (blue_0 * (0.55 + (0.45 * got_1)));
  let was_3 = sample_4_id;
  let got_2 = law_bit_4(was_3, 10.0);
  law_tint_2(vec3f(0.821377551, 0.8, 0.725), (0.74 + (0.1 * (got_2 - 0.5))));
  let got_3 = law_sat_5(((b2_0 * 0.6) * 1.6));
  law_over_6(vec3f(0.13, 0.36, 0.5), got_3, 1.0);
  let got_4 = law_mix_7(0.55, 0.16, b2_0);
  made_18_a = got_4;
  made_18_f0 = 0.02;
  let fractalNoise2D_0 = law_fractalNoise2D_8(x_0, y_0, 0.8, 0.95, fp_0, (s_0 + 4.0), 6.0);
  made_18_h = (made_18_h + (((-0.03) * blue_0) + (0.016 * fractalNoise2D_0)));
  made_18_soft = 0.6;
  if ((0.13 > (2.0 * fp_0))) {
    law_cell2D_9((x_0 / 0.13), (y_0 / 0.13), (s_0 + 5.0), 1.0);
    let id_0 = sample_0_id;
    let got_5 = law_bit_4(id_0, 0.0);
    let R_0 = (0.1 + (0.22 * got_5));
    let got_6 = law_bit_4(id_0, 10.0);
    let k_0 = select(0, 1, (got_6 < (0.4 * (1.0 - (0.7 * b2_0)))));
    if (((k_0 != 0) && (sample_0_d1 < R_0))) {
      let was_4 = sample_0_d1;
      let smoothstep01_3 = law_smooth(R_0, (R_0 * 0.8), was_4);
      made_18_h = (made_18_h - (0.028 * smoothstep01_3));
      let was_5 = sample_0_d1;
      let smoothstep01_4 = law_smooth((0.95 * R_0), (0.5 * R_0), was_5);
      law_over_6(vec3f(0.342174255, 0.313273382, 0.246358331), ((0.75 * smoothstep01_3) * smoothstep01_4), 0.35);
      let was_6 = made_18_wet;
      made_18_wet = max(was_6, (0.8 * smoothstep01_3));
    }
  }
  if ((fp_0 < 0.006)) {
    let smoothstep01_5 = law_smooth(0.006, 0.002, fp_0);
    law_cell3D_10((x_0 / 0.012), (y_0 / 0.012), (z_0 / 0.012), (s_0 + 6.0));
    made_18_h = (made_18_h + (((smoothstep01_5 * 0.001) * (0.5 - sample_0_d1)) * (1.0 - (0.8 * b2_0))));
    let was_7 = sample_0_id;
    let got_7 = law_bit_4(was_7, 0.0);
    let t_0 = (1.0 + ((smoothstep01_5 * 0.1) * (got_7 - 0.5)));
    made_18_r = (made_18_r * t_0);
    made_18_g = (made_18_g * t_0);
    made_18_b = (made_18_b * t_0);
    let was_8 = sample_0_id;
    let got_8 = law_bit_4(was_8, 10.0);
    if ((got_8 > 0.8)) {
      made_18_a = 0.12;
    }
  }
  let was_9 = made_18_wet;
  let noise2D_2 = rock_noise2((x_0 / 0.8),(y_0 / 0.8), u32(i32((s_0 + 8.0))));
  let smoothstep01_6 = law_smooth((-0.2), 0.8, noise2D_2);
  made_18_wet = max(was_9, (0.35 * smoothstep01_6));
}
fn law_tint_2(c_0: vec3f, m_0: f32) {
  made_18_r = (c_0.x * m_0);
  made_18_g = (c_0.y * m_0);
  made_18_b = (c_0.z * m_0);
}
fn law_bed_3(z_0: f32, L_0: f32, s_0: f32) {
  let u_0 = (z_0 / L_0);
  let i_0 = floor(u_0);
  let hash_0 = law_hash(i32(i_0), 3, 0, i32(s_0));
  let got_0 = law_bit_4(hash_0, 0.0);
  let b_0 = ((i_0 + (0.7 * (got_0 - 0.5))) + 0.35);
  let k_0 = select(i_0, (i_0 - 1.0), (u_0 < b_0));
  let hash_1 = law_hash(i32(k_0), 3, 0, i32(s_0));
  let got_1 = law_bit_4(hash_1, 0.0);
  let lo_0 = ((k_0 + (0.7 * (got_1 - 0.5))) + 0.35);
  let hash_2 = law_hash(i32((k_0 + 1.0)), 3, 0, i32(s_0));
  let got_2 = law_bit_4(hash_2, 0.0);
  let hi_0 = (((k_0 + 1.0) + (0.7 * (got_2 - 0.5))) + 0.35);
  let hash_3 = law_hash(i32(k_0), 11, 0, i32(s_0));
  sample_4_id = hash_3;
  sample_4_t = ((u_0 - lo_0) / (hi_0 - lo_0));
  sample_4_e = min((u_0 - lo_0), (hi_0 - u_0));
}
fn law_bit_4(h_0: i32, k_0: f32) -> f32 {
  return (f32((i32(bitcast<u32>(h_0) >> u32(i32(k_0))) & 1023)) / 1023.0);
}
fn law_sat_5(x_0: f32) -> f32 {
  return select(select(x_0, 1.0, (x_0 > 1.0)), 0.0, (x_0 < 0.0));
}
fn law_over_6(c_0: vec3f, t_0: f32, m_0: f32) {
  let was_0 = made_18_r;
  let got_0 = law_mix_7(was_0, (c_0.x * m_0), t_0);
  made_18_r = got_0;
  let was_1 = made_18_g;
  let got_1 = law_mix_7(was_1, (c_0.y * m_0), t_0);
  made_18_g = got_1;
  let was_2 = made_18_b;
  let got_2 = law_mix_7(was_2, (c_0.z * m_0), t_0);
  made_18_b = got_2;
}
fn law_mix_7(a_0: f32, b_0: f32, t_0: f32) -> f32 {
  return (a_0 + ((b_0 - a_0) * t_0));
}
fn law_fractalNoise2D_8(x_0: f32, y_0: f32, L_0: f32, H_0: f32, fp_0: f32, s_0: f32, n_0: f32) -> f32 {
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
fn law_cell3D_10(x_0: f32, y_0: f32, z_0: f32, s_0: f32) {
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
        let got_0 = law_bit_4(hash3_0, 0.0);
        let X_0 = ((((i0_0 + p_0) + 0.5) + (0.62 * (got_0 - 0.5))) - x_0);
        let got_1 = law_bit_4(hash3_0, 10.0);
        let Y_0 = ((((j0_0 + q_0) + 0.5) + (0.62 * (got_1 - 0.5))) - y_0);
        let got_2 = law_bit_4(hash3_0, 20.0);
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
fn law_wetted_11(dry_0: f32, wet_0: f32) -> f32 {
  let got_0 = law_wetter_12(dry_0);
  let got_1 = law_mix_7(dry_0, got_0, wet_0);
  return got_1;
}
fn law_wetter_12(r_0: f32) -> f32 {
  return (r_0 / ((1.777 * (1.0 - r_0)) + r_0));
}
fn law_part_13(x_0: f32, y_0: f32, fp_0: f32) -> f32 {
  let fractalNoise2D_0 = law_fractalNoise2D_8(x_0, y_0, 2.3, 1.1, fp_0, 3.0, 4.0);
  let smoothstep01_0 = law_smooth(6.0, 120.0, length(vec2f(x_0, y_0)));
  let noise2D_0 = rock_noise2((x_0 / 60.0),(y_0 / 60.0), u32(4));
  let smoothstep01_1 = law_smooth(30.0, 0.0, abs(y_0));
  return ((0.1 * (fractalNoise2D_0 + ((2.0 * smoothstep01_0) * noise2D_0))) + ((0.0 * y_0) * smoothstep01_1));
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
  let sent = vec3f(law_wetted_11(made_18_r, made_18_wet), law_wetted_11(made_18_g, made_18_wet), law_wetted_11(made_18_b, made_18_wet));
  return LawMatter(sent, made_18_h, made_18_a, made_18_f0, made_18_wet, made_18_soft, made_18_open, made_18_lost);
}
const LAW_FINEST_M = 0.0006;
const LAW_LIFT_M = 0.0;
fn lawBase(x: f32, y: f32, fp: f32) -> f32 { return law_part_13(x, y, fp); }
