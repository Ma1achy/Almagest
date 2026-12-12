// #import ./bindings.wgsl
// #import ./hash.wgsl

// Strong-lens deflection model (NIE + external shear + companion + cluster subhaloes), in display pixels,
// and the critical-curve debug overlay. Future O stage: O6 replaces this display-space remap with a lens
// plane in the scene stage; the critical curve is stage-6 overlay.

// Keeton (2001, Eqs. 23-25) Non-Singular Isothermal Ellipsoid deflection (px)
fn nie_deflection_px(
  dtheta: vec2<f32>,
  theta_e: f32,
  q_in: f32,
  s_c: f32,
  cos_pa: f32,
  sin_pa: f32,
) -> vec2<f32> {
  if (theta_e <= 1e-3) {
    return vec2<f32>(0.0);
  }
  let q = clamp(q_in, 0.15, 0.9999);
  let t1 = cos_pa * dtheta.x + sin_pa * dtheta.y;
  let t2 = -sin_pa * dtheta.x + cos_pa * dtheta.y;

  var a1 = 0.0;
  var a2 = 0.0;
  if (q > 0.998) {
    let r2 = t1 * t1 + t2 * t2;
    let fac = theta_e * (sqrt(r2 + s_c * s_c) - s_c) / max(r2, 1e-4);
    a1 = fac * t1;
    a2 = fac * t2;
  } else {
    let e = sqrt(max(1.0 - q * q, 1e-6));
    let psi = sqrt(q * q * (s_c * s_c + t1 * t1) + t2 * t2);
    let denom1 = max(q * q * s_c + psi, 1e-5);
    let denom2 = max(s_c + psi, 1e-5);
    let pref = (theta_e * sqrt(q)) / e;
    a1 = pref * atan(e * t1 / denom1);
    let arg_h = clamp((e * t2) / denom2, -0.9995, 0.9995);
    a2 = pref * 0.5 * log((1.0 + arg_h) / (1.0 - arg_h));
  }
  return vec2<f32>(cos_pa * a1 - sin_pa * a2, sin_pa * a1 + cos_pa * a2);
}

fn cluster_subhalo_params(k: u32, seed: u32) -> vec4<f32> {
  let h = pcg3d_sky(seed + 71u, k * 37u + 11u, k * 97u + 23u);
  let r_hr = 0.62 + 1.68 * u32_to_u01(h.x);
  let ang = 6.2831853 * (f32(k) / 7.0 + 0.12 * (u32_to_u01(h.y) - 0.5));
  let s_px = max(u_sky.lens_cosmo_time.w, 16.0);
  let lx = r_hr * cos(ang) * s_px;
  let ly = r_hr * sin(ang) * s_px * 0.76;
  let c_pa = obs.lens_cfg1.x;
  let s_pa = obs.lens_cfg1.y;
  let dx = c_pa * lx - s_pa * ly;
  let dy = s_pa * lx + c_pa * ly;
  let mass_w = 0.16 + 0.22 * u32_to_u01(h.z);
  let te_sub = obs.lens_cfg0.y * mass_w;
  let re_px = max(0.11 * (0.7 + 0.8 * u32_to_u01(h.z)) * s_px, 2.5);
  return vec4<f32>(dx, dy, te_sub, re_px);
}

fn total_lens_deflection_px(p_px: vec2<f32>) -> vec2<f32> {
  if (obs.lens_cfg0.x < 0.5) {
    return vec2<f32>(0.0);
  }
  let dt = p_px - u_sky.lens_centre.xy;
  var alpha = nie_deflection_px(
    dt,
    obs.lens_cfg0.y,
    obs.lens_cfg0.z,
    obs.lens_cfg0.w,
    obs.lens_cfg1.x,
    obs.lens_cfg1.y,
  );
  let g1 = obs.lens_cfg1.z;
  let g2 = obs.lens_cfg1.w;
  alpha = alpha + vec2<f32>(g1 * dt.x + g2 * dt.y, g2 * dt.x - g1 * dt.y);

  if (u_sky.lens_centre.z > 0.5) {
    let dt2 = p_px - u_sky.comp_and_src.xy;
    alpha = alpha + nie_deflection_px(dt2, u_sky.lens_centre.w, 0.85, obs.lens_cfg0.w * 0.7, 1.0, 0.0);
  }

  let lens_mode = u32(round(u_sky.band_lambdas_mode.w));
  if (lens_mode == 2u) {
    let seed = obs.counts_pad.y;
    for (var k: u32 = 0u; k < 7u; k = k + 1u) {
      let sh = cluster_subhalo_params(k, seed);
      let dts = dt - sh.xy;
      alpha = alpha + nie_deflection_px(dts, sh.z, 0.82, max(obs.lens_cfg0.w, 0.8), 1.0, 0.0);
    }
  }
  return alpha;
}

// Debug overlay: critical curves where the lens-map Jacobian determinant vanishes.
fn overlay_lens_critical_line_rgb(p_px: vec2<f32>) -> vec3<f32> {
  let ax1 = total_lens_deflection_px(p_px + vec2<f32>(1.0, 0.0));
  let ax0 = total_lens_deflection_px(p_px - vec2<f32>(1.0, 0.0));
  let ay1 = total_lens_deflection_px(p_px + vec2<f32>(0.0, 1.0));
  let ay0 = total_lens_deflection_px(p_px - vec2<f32>(0.0, 1.0));
  let da_dx = (ax1 - ax0) * 0.5;
  let da_dy = (ay1 - ay0) * 0.5;
  let det_j = (1.0 - da_dx.x) * (1.0 - da_dy.y) - da_dx.y * da_dy.x;
  let crit_line = exp(-abs(det_j) * 28.0);
  return vec3<f32>(0.08, 1.8, 2.2) * clamp(crit_line * 0.85, 0.0, 1.0);
}
