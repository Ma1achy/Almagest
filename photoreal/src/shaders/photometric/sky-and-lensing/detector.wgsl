// #import ./bindings.wgsl
// #import ./hash.wgsl

// Detector-side terms, applied in display space today: survey sky + shot noise (Mode B), the Mode A camera
// noise toggle, and the screen-space artefacts (satellite trail, pupil ghost, cosmic rays).
// Future O stage: detector (O3, O4); the trail moves to scene and the ghost to optics by origin (O4).

fn eval_detector_artefacts(p_px: vec2<f32>, screen_wh: vec2<f32>, seed: u32, mode_id: u32) -> vec3<f32> {
  if (mode_id == 0u) {
    return vec3<f32>(0.0);
  }
  let h0 = pcg3d_sky(seed + 401u, 19u, 73u);
  if (mode_id == 1u) {
    let ang = 0.42 + 0.75 * u32_to_u01(h0.x);
    let n_perp = vec2<f32>(-sin(ang), cos(ang));
    let t_dir = vec2<f32>(cos(ang), sin(ang));
    let anchor = screen_wh * vec2<f32>(0.5 + 0.22 * (u32_to_u01(h0.y) - 0.5), 0.5 + 0.22 * (u32_to_u01(h0.z) - 0.5));
    let d_perp = dot(p_px - anchor, n_perp);
    if (abs(d_perp) > 7.0) {
      return vec3<f32>(0.0);
    }
    let s_along = dot(p_px - anchor, t_dir);
    let glint = 0.65 + 0.55 * pow(0.5 + 0.5 * sin(s_along * 0.032 + u32_to_u01(h0.z) * 6.28), 3.0);
    let prof = exp(-d_perp * d_perp * 0.72) + 0.14 * exp(-d_perp * d_perp * 0.09);
    return vec3<f32>(0.96, 0.98, 1.05) * (prof * glint * 1.45);
  }
  if (mode_id == 2u) {
    let r_ghost = min(screen_wh.x, screen_wh.y) * (0.14 + 0.06 * u32_to_u01(h0.x));
    let g_ctr = screen_wh * vec2<f32>(0.34 + 0.32 * u32_to_u01(h0.y), 0.34 + 0.32 * u32_to_u01(h0.z));
    let dg = p_px - g_ctr;
    let rg = length(dg);
    if (rg > r_ghost * 1.25) {
      return vec3<f32>(0.0);
    }
    let outer_edge = smoothstep(r_ghost * 1.04, r_ghost * 0.92, rg);
    let inner_hole = smoothstep(r_ghost * 0.30, r_ghost * 0.40, rg);
    let rim_bright = 1.0 + 1.35 * exp(-pow((rg - r_ghost * 0.94) / max(r_ghost * 0.05, 1.5), 2.0));
    let spider_cut = 1.0 - 0.55 * max(
      exp(-pow((dg.x + dg.y) * 0.35, 2.0)),
      exp(-pow((dg.x - dg.y) * 0.35, 2.0)),
    );
    let pupil = outer_edge * inner_hole * rim_bright * spider_cut;
    return vec3<f32>(0.36, 0.52, 0.78) * (pupil * 0.22);
  }
  var cr_acc = vec3<f32>(0.0);
  for (var k: u32 = 0u; k < 7u; k = k + 1u) {
    let hc = pcg3d_sky(seed + 887u, k * 53u + 7u, k * 131u + 29u);
    let c0 = screen_wh * vec2<f32>(0.12 + 0.76 * u32_to_u01(hc.x), 0.12 + 0.76 * u32_to_u01(hc.y));
    let c_ang = u32_to_u01(hc.z) * 6.2831853;
    let c_len = 8.0 + 34.0 * u32_to_u01(hc.x ^ hc.z);
    let dir_c = vec2<f32>(cos(c_ang), sin(c_ang));
    let rel = p_px - c0;
    let t_seg = clamp(dot(rel, dir_c), 0.0, c_len);
    let dist2 = dot(rel - dir_c * t_seg, rel - dir_c * t_seg);
    if (dist2 < 4.5) {
      let bead = 0.75 + 0.45 * sin(t_seg * 1.9);
      cr_acc = cr_acc + vec3<f32>(0.95, 1.05, 0.88) * (exp(-dist2 * 1.65) * bead * 2.6);
    }
  }
  return cr_acc;
}

  // Optional Live Mode B Survey Post-Process ("View as SDSS / DECaLS / HST / JWST / Euclid / Roman / GALEX")
  // Non-destructive screen-space post-process: OFF by default (mode_b_id == 0 => pure Mode A).
// Survey pixel block & empirical correlated sky noise (calibrated to DEV survey cutouts)
fn detector_survey_noise(i_total_in: vec3<f32>, p_px: vec2<f32>, seed: u32, mode_b_id: u32) -> vec3<f32> {
  var i_total = i_total_in;
  var block_px = 1.0;
  var sky_sig = vec3<f32>(0.0);
  var corr_mix = 0.0;
  if (mode_b_id == 1u) {
    // SDSS DR17 (0.396"/px, uncorrelated single-epoch drift-scan sky noise)
    block_px = 2.0;
    sky_sig = vec3<f32>(0.044, 0.026, 0.016);
    corr_mix = 0.04;
  } else if (mode_b_id == 2u) {
    // DESI Legacy Surveys DR10 (0.262"/px, ~10x deeper Lanczos-3 correlated coadd sky)
    block_px = 1.5;
    sky_sig = vec3<f32>(0.0059, 0.0021, 0.0012);
    corr_mix = 0.55;
  } else if (mode_b_id == 3u) {
    // HST WFC3/ACS drizzled (0.04-0.05"/px)
    block_px = 1.0;
    sky_sig = vec3<f32>(0.0022, 0.0016, 0.0018);
    corr_mix = 0.48;
  } else if (mode_b_id == 4u) {
    // JWST NIRCam/MIRI drizzled (0.031-0.063"/px)
    block_px = 1.0;
    sky_sig = vec3<f32>(0.0014, 0.0011, 0.0013);
    corr_mix = 0.46;
  } else if (mode_b_id == 5u) {
    // ESA Euclid VIS + NISP (0.10"/px VIS, correlated stack)
    block_px = 1.0;
    sky_sig = vec3<f32>(0.0026, 0.0020, 0.0014);
    corr_mix = 0.52;
  } else if (mode_b_id == 6u) {
    // Nancy Grace Roman WFI (0.11"/px IMCOM coadd)
    block_px = 1.0;
    sky_sig = vec3<f32>(0.0018, 0.0015, 0.0015);
    corr_mix = 0.40;
  } else if (mode_b_id == 7u) {
    // GALEX FUV/NUV (1.5"/px coarse UV photon-counted sky)
    block_px = 4.0;
    sky_sig = vec3<f32>(0.0045, 0.0032, 0.0018);
    corr_mix = 0.39;
  }
  let q_cell = floor(p_px / block_px);
  let qx_u = u32(max(q_cell.x, 0.0));
  let qy_u = u32(max(q_cell.y, 0.0));
  let qxm_u = u32(max(q_cell.x - 1.0, 0.0));
  let qym_u = u32(max(q_cell.y - 1.0, 0.0));
  let h0 = pcg3d_sky(qx_u, qy_u, seed ^ 0x4d4f4442u);
  let h1 = pcg3d_sky(qxm_u, qy_u, seed ^ 0x4d4f4442u);
  let h2 = pcg3d_sky(qx_u, qym_u, seed ^ 0x4d4f4442u);
  let u0 = vec3<f32>(u32_to_u01(h0.x), u32_to_u01(h0.y), u32_to_u01(h0.z));
  let u1 = vec3<f32>(u32_to_u01(h1.x), u32_to_u01(h1.y), u32_to_u01(h1.z));
  let u2 = vec3<f32>(u32_to_u01(h2.x), u32_to_u01(h2.y), u32_to_u01(h2.z));
  // Approximate zero-mean unit-variance Gaussian via centered Irwin-Hall / Box-Muller-free sum
  let g0 = (u0 - vec3<f32>(0.5)) * 3.4641016;
  let g_nb = ((u1 + u2) * 0.5 - vec3<f32>(0.5)) * 4.8989795;
  let g_corr = normalize(vec2<f32>(1.0 - corr_mix, corr_mix)).x * g0 + normalize(vec2<f32>(1.0 - corr_mix, corr_mix)).y * g_nb;
  // Combine sky variance and source Poisson shot variance in quadrature (never linear sigma_sky + sigma_shot!)
  let total_sig = sqrt(sky_sig * sky_sig + max(i_total, vec3<f32>(0.0)) * 0.0015);
  i_total = max(i_total + g_corr * total_sig, vec3<f32>(0.0));
  return i_total;
}

  // Optional Mode A physical detector noise toggle (from PhysicalCameraConfig exposureTimeSec, stackCount, QE, readNoise, skyMag)
fn detector_camera_noise(i_total_in: vec3<f32>, px: u32, py: u32, seed: u32) -> vec3<f32> {
  var i_total = i_total_in;
  let h0 = pcg3d_sky(px, py, seed ^ 0x43414d4eu);
  let u0 = vec3<f32>(u32_to_u01(h0.x), u32_to_u01(h0.y), u32_to_u01(h0.z));
  let g_det = (u0 - vec3<f32>(0.5)) * 3.4641016;
  let sky_s = vec3<f32>(u_cam_opt.opt1.y);
  let inv_g = max(u_cam_opt.opt1.z, 0.0);
  let det_sig = sqrt(sky_s * sky_s + max(i_total, vec3<f32>(0.0)) * inv_g);
  i_total = max(i_total + g_det * det_sig, vec3<f32>(0.0));
  return i_total;
}

// The old full-well calibration used integrated stellar flux. Recover it
// locally from the optical image so extinction and pixel phase precede bleed.
fn detector_bleed(px: u32, py: u32) -> vec3<f32> {
  let strength = u_sky.sky_fx_cfg.w;
  if (strength <= 0.01 || u_cam_opt.opt3.z < 0.5) { return vec3<f32>(0); }
  let w = u32(obs.screen_cfg.x);
  let h = u32(obs.screen_cfg.y);
  let well = max(u_cam_opt.opt0.y, 0.85);
  let scale = obs.display_weights.xyz * obs.display_weights.w * 0.008;
  var bleed = vec3<f32>(0);
  for (var y = max(py,280u)-280u; y <= min(py+280u,h-1u); y++) {
    let i = y*w+px;
    let cell = telescope_flux[i].xyz * scale;
    let peak = max(cell.x,max(cell.y,cell.z));
    if (peak < well * 0.025) { continue; }
    // Count a flat-topped maximum only once along each column.
    let above = telescope_flux[max(y,1u)*w-w+px].xyz * scale;
    let below = telescope_flux[min(y+1u,h-1u)*w+px].xyz * scale;
    if ((y>0u && peak <= max(above.x,max(above.y,above.z))) ||
        peak < max(below.x,max(below.y,below.z))) { continue; }
    var charge = vec3<f32>(0);
    for (var row = max(y,3u)-3u; row <= min(y+3u,h-1u); row++) {
      for (var x = max(px,3u)-3u; x <= min(px+3u,w-1u); x++) {
        charge += telescope_flux[row*w+x].xyz;
      }
    }
    charge *= scale;
    let total = max(charge.x,max(charge.y,charge.z));
    let excess = total - well;
    if (excess <= 0.0) { continue; }
    let extent = min(34.0 * sqrt(excess) * strength,280.0);
    let dy = abs(f32(py)-f32(y));
    if (extent <= 1.5 || dy >= extent) { continue; }
    let profile = 1.0-smoothstep(0.22*extent,extent,dy);
    let column = smoothstep(0.025,0.16,peak/total);
    let colour = mix(charge/total,vec3<f32>(1),0.72);
    bleed += colour * (min(excess,18.0)*strength*0.38*column*profile);
  }
  return bleed;
}
