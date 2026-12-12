// #import ./bindings.wgsl
// #import ./hash.wgsl
// #import ./sky-geometry.wgsl
// #import ./spectra.wgsl
// #import ./lens-model.wgsl
// #import ./optics.wgsl

// Lensed background sources (calibrated source galaxy, RGSS images) and lens-cluster member galaxies.
// Future O stage: scene, through the lens plane (O6).

// Evaluate a calibrated background source galaxy with high-contrast JWST "Sparkler" star-forming knots!
fn eval_source_galaxy_at_dir(
  dir_bg: vec3<f32>,
  center_dir: vec3<f32>,
  ang_scale: f32,
  z_src: f32,
  q_incl: f32,
  rot_rad: f32,
  is_early: bool,
  flux_calib: f32,
) -> vec3<f32> {
  if (dot(dir_bg, center_dir) < 0.86) {
    return vec3<f32>(0.0);
  }
  let up_ref = select(vec3<f32>(0.0, 0.0, 1.0), vec3<f32>(0.0, 1.0, 0.0), abs(center_dir.z) > 0.9);
  let t_x = normalize(cross(up_ref, center_dir));
  let t_y = cross(center_dir, t_x);

  let dx = dot(dir_bg - center_dir, t_x) / max(ang_scale, 1e-4);
  let dy = dot(dir_bg - center_dir, t_y) / max(ang_scale, 1e-4);
  let cr = cos(rot_rad);
  let sr = sin(rot_rad);
  let u = cr * dx + sr * dy;
  let v = (-sr * dx + cr * dy) / max(q_incl, 0.25);
  let r2 = u * u + v * v;
  if (r2 > 14.5) {
    return vec3<f32>(0.0);
  }
  let env_outer = smoothstep(14.5, 3.8, r2);
  let r = sqrt(r2 + 0.014);

  if (is_early) {
    let col_e = k_corrected_3band_rgb(z_src, 0u);
    let prof = 1.65 * exp(-2.55 * pow(r, 0.58));
    return col_e * (prof * env_outer * flux_calib);
  }

  let th = atan2(v, u);
  let arm = 0.5 + 0.5 * cos(2.0 * (th - 2.55 * log(r + 0.24)));
  let clumps = pow(max(sin(u * 6.2 + cos(v * 6.8)) * cos(v * 5.9 - sin(u * 5.5)), 0.0), 2.8);
  // Crisp sub-arcsecond JWST "Sparkler" star-cluster beads embedded along the magnified tangential arc!
  let sparkler = pow(max(sin(u * 13.7 - cos(v * 11.9)) * cos(v * 12.8 + sin(u * 10.7)), 0.0), 7.0);
  let c_core = k_corrected_3band_rgb(z_src + 0.25, 0u);
  let c_arm = k_corrected_3band_rgb(z_src, 1u);
  let c_hii = k_corrected_3band_rgb(z_src, 2u);

  let core = 1.15 * exp(-2.9 * pow(r, 0.68));
  let disc = 0.72 * exp(-1.18 * r) * (0.46 + 0.96 * arm);
  let hii = exp(-1.02 * r) * (0.68 * arm * clumps + 1.55 * smoothstep(0.22, 0.85, arm) * sparkler);
  return (c_core * core + c_arm * disc + c_hii * hii) * (env_outer * flux_calib);
}

fn eval_calibrated_lensed_sources_rgss(p_px: vec2<f32>, alpha_center: vec2<f32>) -> vec3<f32> {
  if (obs.lens_cfg0.x < 0.5 || u_sky.comp_and_src.z < 0.5) {
    return vec3<f32>(0.0);
  }
  let dt_c = p_px - u_sky.lens_centre.xy;
  let max_lens_reach = max(obs.lens_cfg0.y * 4.4, 240.0);
  if (dot(dt_c, dt_c) > max_lens_reach * max_lens_reach) {
    return vec3<f32>(0.0);
  }

  let lens_mode = u32(round(u_sky.band_lambdas_mode.w));
  let src_dir = normalize(u_sky.source_dir_z.xyz);
  let z_src = u_sky.source_dir_z.w;
  let ang_scale = max(u_sky.comp_and_src.w, 1e-4);
  let flux_calib = max(u_sky.artefact_cfg.y, 1e-5);
  let m_time = u_sky.lens_cosmo_time.z;

  let up_ref = select(vec3<f32>(0.0, 0.0, 1.0), vec3<f32>(0.0, 1.0, 0.0), abs(src_dir.z) > 0.9);
  let t_x = normalize(cross(up_ref, src_dir));
  let t_y = cross(src_dir, t_x);

  let rgss = array<vec2<f32>, 4>(
    vec2<f32>(-0.375, -0.125),
    vec2<f32>(0.125, -0.375),
    vec2<f32>(0.375, 0.125),
    vec2<f32>(-0.125, 0.375),
  );

  let z_ratio = clamp(z_src / 1.85, 0.35, 2.4);
  var acc = vec3<f32>(0.0);
  for (var tap: u32 = 0u; tap < 4u; tap = tap + 1u) {
    let p_sub = p_px + rgss[tap];
    let alpha_sub = select(total_lens_deflection_px(p_sub), alpha_center, tap == 0u && lens_mode == 0u);

    if (lens_mode == 0u) {
      let dir_s = pixel_to_world_dir(p_sub - alpha_sub);
      acc = acc + eval_source_galaxy_at_dir(dir_s, src_dir, ang_scale, z_src, 0.68, 0.35, false, flux_calib);
    } else if (lens_mode == 1u) {
      let dir_s = pixel_to_world_dir(p_sub - alpha_sub);
      var tap_rgb = eval_source_galaxy_at_dir(
        dir_s, src_dir, ang_scale * 1.45, z_src, 0.75, 0.5, false, flux_calib * 0.42,
      );
      if (dot(dir_s, src_dir) > 0.94) {
        let qu = dot(dir_s - src_dir, t_x) / max(ang_scale * 0.24, 1e-4);
        let qv = dot(dir_s - src_dir, t_y) / max(ang_scale * 0.24, 1e-4);
        let qr2 = qu * qu + qv * qv;
        if (qr2 < 10.0) {
          let theta_norm = (p_sub - u_sky.lens_centre.xy) / max(obs.lens_cfg0.y, 8.0);
          let fermat_delay = 0.5 * dot(theta_norm, theta_norm) - length(theta_norm);
          let flare = 1.0 + 0.55 * sin(m_time * 0.85 - fermat_delay * 4.2);
          let qso_col = k_corrected_3band_rgb(z_src * 0.4, 2u) * vec3<f32>(0.78, 0.96, 1.38);
          let qso_prof = 6.5 * exp(-2.8 * qr2);
          tap_rgb = tap_rgb + qso_col * (qso_prof * flux_calib * flare);
        }
      }
      acc = acc + tap_rgb;
    } else if (lens_mode == 2u) {
      let dir1 = pixel_to_world_dir(p_sub - alpha_sub * 0.86);
      let dir2 = pixel_to_world_dir(p_sub - alpha_sub * 1.02);
      let dir3 = pixel_to_world_dir(p_sub - alpha_sub * 1.14);
      let c1 = normalize(src_dir + t_x * (ang_scale * 0.95) - t_y * (ang_scale * 0.45));
      let c2 = normalize(src_dir - t_x * (ang_scale * 0.55) + t_y * (ang_scale * 0.82));
      let c3 = normalize(src_dir + t_x * (ang_scale * 0.25) + t_y * (ang_scale * 0.35));
      acc = acc +
        eval_source_galaxy_at_dir(dir1, c1, ang_scale * 0.92, 1.35 * z_ratio, 0.55, 0.9, false, flux_calib * 1.08) +
        eval_source_galaxy_at_dir(dir2, c2, ang_scale * 0.78, 2.25 * z_ratio, 0.65, -0.5, false, flux_calib * 0.88) +
        eval_source_galaxy_at_dir(dir3, c3, ang_scale * 0.65, 3.35 * z_ratio, 0.78, 0.2, true, flux_calib * 0.75);
    } else {
      let eta_in = clamp(u_sky.lens_cosmo_time.y, 0.48, 0.82);
      let p_in_img = p_sub - alpha_sub * eta_in;
      let dir_in = pixel_to_world_dir(p_in_img);
      let c_in = normalize(src_dir + t_x * (ang_scale * 0.12));
      var tap_rgb = eval_source_galaxy_at_dir(
        dir_in, c_in, ang_scale * 0.85, 0.61, 0.82, 0.2, true, flux_calib * 1.18,
      );
      let inner_proj = world_dir_to_pixel(c_in);
      var alpha_compound = alpha_sub;
      if (inner_proj.z > 0.0) {
        let dt_in = p_in_img - inner_proj.xy;
        alpha_compound = alpha_compound + nie_deflection_px(dt_in, obs.lens_cfg0.y * 0.22, 0.86, 1.5, 1.0, 0.0);
      }
      let dir_out = pixel_to_world_dir(p_sub - alpha_compound * 1.08);
      let c_out = normalize(src_dir - t_y * (ang_scale * 0.16));
      let z_outer = max(0.95 + 0.58 * z_src, 1.25);
      tap_rgb = tap_rgb + eval_source_galaxy_at_dir(
        dir_out, c_out, ang_scale * 0.95, z_outer, 0.62, -0.7, false, flux_calib * 0.92,
      );
      acc = acc + tap_rgb;
    }
  }
  var out_lens = acc * 0.25;

  // Image-plane Newton-solved Einstein-Cross Quasar images -> straight, camera-aligned Fraunhofer `|FFT(pupil(lambda))|^2`
  // diffraction spikes, optical rings & CCD bleed on ALL 4 lensed quasar images (attenuated downstream by foreground lens dust `t_fg`!)
  if (lens_mode == 1u && obs.counts_pad.z == 1u && obs.lens_cfg0.y > 4.0) {
    let src_proj = world_dir_to_pixel(src_dir);
    if (src_proj.z > 0.0) {
      let beta_px = src_proj.xy;
      let r_e = obs.lens_cfg0.y;
      let e_maj = vec2<f32>(obs.lens_cfg1.x, obs.lens_cfg1.y);
      let e_min = vec2<f32>(-obs.lens_cfg1.y, obs.lens_cfg1.x);
      let seeds = array<vec2<f32>, 4>(
        u_sky.lens_centre.xy + e_maj * (r_e * 1.14),
        u_sky.lens_centre.xy - e_maj * (r_e * 1.14),
        u_sky.lens_centre.xy + e_min * (r_e * 0.86),
        u_sky.lens_centre.xy - e_min * (r_e * 0.86),
      );
      let qso_col = k_corrected_3band_rgb(z_src * 0.4, 2u) * vec3<f32>(0.82, 0.98, 1.36);
      let q_sp_mode = u32(round(obs.sky_cfg.z));
      let q_sp_str = obs.sky_cfg.w;
      var roots = array<vec2<f32>, 4>(vec2<f32>(-1e6), vec2<f32>(-1e6), vec2<f32>(-1e6), vec2<f32>(-1e6));
      for (var k: u32 = 0u; k < 4u; k = k + 1u) {
        var th = seeds[k];
        var det_j = 1.0;
        for (var it: u32 = 0u; it < 5u; it = it + 1u) {
          let a_c = total_lens_deflection_px(th);
          let f_err = th - a_c - beta_px;
          let ax = (total_lens_deflection_px(th + vec2<f32>(0.75, 0.0)) - a_c) * (1.0 / 0.75);
          let ay = (total_lens_deflection_px(th + vec2<f32>(0.0, 0.75)) - a_c) * (1.0 / 0.75);
          let j00 = 1.0 - ax.x;
          let j01 = -ay.x;
          let j10 = -ax.y;
          let j11 = 1.0 - ay.y;
          det_j = j00 * j11 - j01 * j10;
          if (abs(det_j) < 1e-4) {
            break;
          }
          let inv_d = 1.0 / det_j;
          let step = vec2<f32>(j11 * f_err.x - j01 * f_err.y, -j10 * f_err.x + j00 * f_err.y) * inv_d;
          th = th - clamp(step, vec2<f32>(-r_e * 0.55), vec2<f32>(r_e * 0.55));
        }
        let res_err = th - total_lens_deflection_px(th) - beta_px;
        var dup = false;
        for (var prev: u32 = 0u; prev < k; prev = prev + 1u) {
          let dp_r = th - roots[prev];
          if (dot(dp_r, dp_r) < 49.0) {
            dup = true;
          }
        }
        if (!dup && dot(res_err, res_err) < 9.0) {
          roots[k] = th;
          let d_qso = p_px - th;
          if (abs(d_qso.x) < 118.0 && abs(d_qso.y) < 118.0) {
            let theta_n = (th - u_sky.lens_centre.xy) / max(r_e, 8.0);
            let fermat_d = 0.5 * dot(theta_n, theta_n) - length(theta_n);
            let flare_k = 1.0 + 0.55 * sin(m_time * 0.85 - fermat_d * 4.2);
            let mag_k = clamp(1.0 / max(abs(det_j), 0.14), 0.6, 8.5);
            let qso_lum = flux_calib * flare_k * mag_k * 24.0;
            out_lens = out_lens + eval_diffraction_psf_ex(
              d_qso, qso_col, qso_lum, q_sp_mode, q_sp_str, 112.0, true, u_sky.sky_fx_cfg.z, u_sky.sky_fx_cfg.w,
            );
          }
        }
      }
    }
  }
  return out_lens;
}

fn eval_cluster_member_galaxies(p_px: vec2<f32>) -> vec3<f32> {
  if (obs.lens_cfg0.x < 0.5 || u32(round(u_sky.band_lambdas_mode.w)) != 2u) {
    return vec3<f32>(0.0);
  }
  let dt = p_px - u_sky.lens_centre.xy;
  let seed = obs.counts_pad.y;
  let col_mem = k_corrected_3band_rgb(0.24, 0u);
  let calib = max(u_sky.artefact_cfg.y, 1e-5) * 1.35;
  var acc = vec3<f32>(0.0);
  for (var k: u32 = 0u; k < 7u; k = k + 1u) {
    let sh = cluster_subhalo_params(k, seed);
    let h = pcg3d_sky(seed + 199u, k + 3u, k * 17u);
    let ang = u32_to_u01(h.x) * 3.14159;
    let q_m = 0.58 + 0.38 * u32_to_u01(h.y);
    let rel = dt - sh.xy;
    let u = (cos(ang) * rel.x + sin(ang) * rel.y) / sh.w;
    let v = (-sin(ang) * rel.x + cos(ang) * rel.y) / (sh.w * q_m);
    let r = sqrt(u * u + v * v + 0.008);
    if (r < 7.5) {
      let prof = exp(-2.65 * pow(r, 0.52)) * smoothstep(7.5, 3.5, r);
      acc = acc + col_mem * (prof * calib * (0.65 + 0.55 * u32_to_u01(h.z)));
    }
  }
  return acc;
}
