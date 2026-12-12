// #import ./bindings.wgsl
// #import ./hash.wgsl

// Charge arrives downstream of the photon statistics. Use detector pixels,
// independent of camera zoom, and draw each event from its own seeded cell.
fn particle_charge(p: vec2<f32>, seed: u32) -> vec3<f32> {
  let detector = u32(u_cam_opt.opt3.w);
  let ground = detector == 1u;
  let infrared = detector >= 2u;
  let pitch = select(select(79.0,114.0,ground),92.0,infrared);
  let cell = vec2<i32>(floor(p/pitch));
  var electrons = vec3<f32>(0);
  // Neighbouring cells contribute tracks across boundaries without clipping.
  for (var y = -1; y <= 1; y++) {
    for (var x = -1; x <= 1; x++) {
      let key = cell + vec2<i32>(x,y);
      let h = pcg3d_sky(bitcast<u32>(key.x),bitcast<u32>(key.y),seed ^ 887u);
      let centre = (vec2<f32>(key)+vec2<f32>(u32_to_u01(h.x),u32_to_u01(h.y))) * pitch;
      let d = p-centre;
      if (dot(d,d) > 1024.0) { continue; }
      let shape = pcg3d_sky(h.x,h.y,h.z);
      let incidence = u32_to_u01(shape.x);
      let angle = 6.2831853*u32_to_u01(h.z);
      let along = vec2<f32>(cos(angle),sin(angle));
      let normal = vec2<f32>(-along.y,along.x);
      let energy = exp(2.5*u32_to_u01(shape.y));
      // Coarse ground pixels favour compact hits. Oblique CCD crossings
      // leave a long tail of grazing tracks with a kink and uneven ionisation.
      let span = select(21.0,10.0,ground)*pow(incidence,5.5);
      let t = clamp(dot(d,along),0.0,span);
      let bend = (u32_to_u01(shape.z)-0.5)*t*(1.0-t/max(span,0.01));
      let r = d-along*t-normal*(bend+0.24*sin(t*1.45));
      let width = select(0.29,0.42,infrared)+0.18*u32_to_u01(h.y ^ h.z)+0.12*t/max(span,1.0);
      let bead = pcg3d_sky(h.x,u32(t*0.75),h.y);
      let deposit = 0.4+1.5*u32_to_u01(bead.x);
      var charge = select(2600.0,950.0,ground)*energy*deposit*exp(-0.5*dot(r,r)/(width*width));
      if (infrared && incidence > 0.85) {
        // Compact NIRCam snowballs and broader MIRI showers with scattered
        // secondaries. A diffuse charge halo surrounds the high-energy core.
        let radius = select(1.3,3.2,detector == 3u)+0.21*energy;
        let r2 = dot(d,d)/(radius*radius);
        charge = 105000.0*exp(-1.6*r2)+4200.0*exp(-0.13*r2);
        for (var k = 0u; k < 12u; k++) {
          let s = pcg3d_sky(h.z,h.y,k);
          let offset = vec2<f32>(u32_to_u01(s.x),u32_to_u01(s.y))-0.5;
          let delta = d-radius*7.0*offset;
          charge += 16000.0*u32_to_u01(s.z)*exp(-dot(delta,delta));
        }
      }
      // Separate filter exposures can record a hit in only one band.
      var hit = vec3<f32>(0);
      hit[(h.x ^ h.y) % 3u] = charge;
      electrons += hit;
    }
  }
  return electrons * u_cam_opt.opt1.z;
}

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
