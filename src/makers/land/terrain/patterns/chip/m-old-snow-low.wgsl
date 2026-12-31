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
var<private> sample_0_d1: f32;
var<private> sample_0_d2: f32;
var<private> sample_0_e: f32;
var<private> sample_0_id: i32;
var<private> sample_0_id2: i32;
var<private> sample_0_cx: f32;
var<private> sample_0_cy: f32;
fn law_part_0() {
  law_snow_1(5.0, 1.0, 1.1, 1.0);
}
fn law_snow_1(s_0: f32, cups_0: f32, wind_0: f32, dirt_0: f32) {
  let x_0 = site_17_x;
  let y_0 = site_17_y;
  let fp_0 = site_17_fp;
  law_tint_2(vec3f(0.948, 0.97, 0.973666667), 0.97);
  made_18_a = 0.75;
  made_18_f0 = 0.03;
  if ((cups_0 < 1.0)) {
    let gx_0 = cos(wind_0);
    let gy_0 = sin(wind_0);
    let a_0 = (((x_0 * gx_0) + (y_0 * gy_0)) / 2.6);
    let b_0 = ((y_0 * gx_0) - (x_0 * gy_0));
    let fractalNoise2D_0 = law_fractalNoise2D_3(a_0, (b_0 * 0.9), 0.9, 0.95, fp_0, s_0, 7.0);
    let noise2D_0 = rock_noise2((a_0 / 0.5),(b_0 / 0.42), u32(i32((s_0 + 9.0))));
    let noise2D_1 = rock_noise2((a_0 / 2.0),(b_0 / 2.0), u32(i32((s_0 + 10.0))));
    let smoothstep01_0 = law_smooth(0.0, 1.0, noise2D_1);
    made_18_h = (made_18_h + (((1.0 - cups_0) * 0.022) * (fractalNoise2D_0 + ((0.7 * max(0.0, noise2D_0)) * smoothstep01_0))));
  }
  if ((cups_0 > 0.0)) {
    if ((0.42 > (2.0 * fp_0))) {
      let noise2D_2 = rock_noise2((x_0 / 0.42),(y_0 / 0.42), u32(i32((s_0 + 3.0))));
      let wx_0 = (0.12 * noise2D_2);
      let noise2D_3 = rock_noise2(((x_0 / 0.42) + 7.0),(y_0 / 0.42), u32(i32((s_0 + 4.0))));
      let wy_0 = (0.12 * noise2D_3);
      law_cell2D_4(((x_0 / 0.42) + wx_0), ((y_0 / 0.42) + wy_0), (s_0 + 5.0), 0.8);
      let e_0 = sample_0_e;
      let smoothstep01_1 = law_smooth(2.0, 5.0, (0.42 / fp_0));
      made_18_h = (made_18_h + ((((cups_0 * 0.42) * 0.42) * (min((sample_0_d1 * sample_0_d1), 0.6) + (0.1 * exp(((-e_0) * 7.0))))) * smoothstep01_1));
      if ((dirt_0 != 0.0)) {
        let smoothstep01_2 = law_smooth(0.25, 0.0, e_0);
        law_stain_6(((dirt_0 * 0.1) * smoothstep01_2));
      }
    }
  }
  let fractalNoise2D_1 = law_fractalNoise2D_3(x_0, y_0, 0.05, 0.6, fp_0, (s_0 + 6.0), 4.0);
  made_18_h = (made_18_h + (0.0009 * fractalNoise2D_1));
  made_18_soft = 0.6;
  if ((fp_0 < 0.0016)) {
    let smoothstep01_3 = law_smooth(0.0016, 0.0006, fp_0);
    law_cell2D_4((x_0 / 0.0011), (y_0 / 0.0011), (s_0 + 7.0), 0.95);
    made_18_h = (made_18_h + (((smoothstep01_3 * 0.0003) * (0.5 - sample_0_d1)) * 2.0));
    let was_0 = sample_0_id;
    let got_0 = law_bit_5(was_0, 0.0);
    if ((got_0 > 0.965)) {
      made_18_a = 0.12;
      made_18_f0 = ((0.3 * smoothstep01_3) + 0.03);
    }
  }
}
fn law_tint_2(c_0: vec3f, m_0: f32) {
  made_18_r = (c_0.x * m_0);
  made_18_g = (c_0.y * m_0);
  made_18_b = (c_0.z * m_0);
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
fn law_stain_6(t_0: f32) {
  if ((t_0 <= 0.0)) {
    return;
  }
  made_18_r = (made_18_r * exp(((-t_0) * 1.12701176)));
  made_18_g = (made_18_g * exp(((-t_0) * 1.60943791)));
  made_18_b = (made_18_b * exp(((-t_0) * 2.83021784)));
}
fn law_wetted_7(dry_0: f32, wet_0: f32) -> f32 {
  let got_0 = law_wetter_8(dry_0);
  let got_1 = law_mix_9(dry_0, got_0, wet_0);
  return got_1;
}
fn law_wetter_8(r_0: f32) -> f32 {
  return (r_0 / ((1.777 * (1.0 - r_0)) + r_0));
}
fn law_mix_9(a_0: f32, b_0: f32, t_0: f32) -> f32 {
  return (a_0 + ((b_0 - a_0) * t_0));
}
fn law_part_10(x_0: f32, y_0: f32, fp_0: f32) -> f32 {
  let fractalNoise2D_0 = law_fractalNoise2D_3(x_0, y_0, 2.3, 1.1, fp_0, 3.0, 4.0);
  let smoothstep01_0 = law_smooth(6.0, 120.0, length(vec2f(x_0, y_0)));
  let noise2D_0 = rock_noise2((x_0 / 60.0),(y_0 / 60.0), u32(4));
  let smoothstep01_1 = law_smooth(30.0, 0.0, abs(y_0));
  return ((0.05 * (fractalNoise2D_0 + ((2.0 * smoothstep01_0) * noise2D_0))) + ((0.0 * y_0) * smoothstep01_1));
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
  let sent = vec3f(law_wetted_7(made_18_r, made_18_wet), law_wetted_7(made_18_g, made_18_wet), law_wetted_7(made_18_b, made_18_wet));
  return LawMatter(sent, made_18_h, made_18_a, made_18_f0, made_18_wet, made_18_soft, made_18_open, made_18_lost);
}
const LAW_FINEST_M = 0.0006;
const LAW_LIFT_M = 0.0;
fn lawBase(x: f32, y: f32, fp: f32) -> f32 { return law_part_10(x, y, fp); }
