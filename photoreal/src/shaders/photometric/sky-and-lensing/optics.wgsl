// #import ./bindings.wgsl

// Polychromatic FFT PSF sprite stamping (diffraction core, spikes, rings), shared by stars and lensed images.
// Future O stage: optics (O2). Note: it also applies full-well saturation and CCD bleed, which belong to the detector.

// Evaluate polychromatic Fraunhofer Fourier-Optics PSF Sprite (`t_psf_sprite`: 512x256 Dual-Scale Atlas
// storing exact |FFT(pupil(lambda))|^2 + Racine/Sandin wide-angle scattering glare wing) + physical full-well
// detector saturation and CCD-only vertical charge bleeding, strictly scaled by post-extinction observed flux!
fn eval_diffraction_psf_ex(
  d_px: vec2<f32>,
  star_rgb: vec3<f32>,
  lum: f32,
  spike_mode: u32,
  spike_str: f32,
  max_r_px: f32,
  include_core: bool,
  star_rings: f32,
  ccd_bleed: f32,
) -> vec3<f32> {
  let max_c = max(star_rgb.x, max(star_rgb.y, star_rgb.z));
  let obs_lum = lum * max_c;
  if (obs_lum <= 1e-5) {
    return vec3<f32>(0.0);
  }
  let col_unit = star_rgb / max(max_c, 1e-6);

  let r2 = dot(d_px, d_px);
  let full_well_norm = max(u_cam_opt.opt0.y, 0.85);
  // Only render vertical CCD full-well bleed columns when `ccd_bleed` is explicitly enabled (never forced onto clean Mode A renders!)
  let eff_bleed_str = ccd_bleed;
  let has_bleed = eff_bleed_str > 0.01 && obs_lum > full_well_norm;
  if (!has_bleed && r2 > max_r_px * max_r_px) {
    return vec3<f32>(0.0);
  }
  let r_px = sqrt(r2);
  let outer_fade = smoothstep(max_r_px, max_r_px * 0.45, r_px);

  var out_rgb = vec3<f32>(0.0);
  let use_fourier = u_cam_opt.opt0.x > 0.5 && spike_mode != 3u && spike_str > 1e-3;

  if (use_fourier && r_px <= max_r_px) {
    let inner_half = max(u_cam_opt.opt3.z, 16.0);
    let outer_half = max(u_cam_opt.opt3.w, 64.0);
    var psf_samp = vec4<f32>(0.0);

    if (max(abs(d_px.x), abs(d_px.y)) < inner_half * 0.96) {
      let uv_in = vec2<f32>(
        0.25 + (d_px.x / (2.0 * inner_half)) * 0.492,
        0.5 + (d_px.y / (2.0 * inner_half)) * 0.984,
      );
      psf_samp = textureSampleLevel(t_psf_sprite, s_psf_sprite, uv_in, 0.0);
    }
    if (r_px > inner_half * 0.52) {
      let uv_out = vec2<f32>(
        0.75 + clamp(d_px.x / (2.0 * outer_half), -0.495, 0.495) * 0.984 * 0.5,
        0.5 + clamp(d_px.y / (2.0 * outer_half), -0.495, 0.495) * 0.984,
      );
      let psf_wide = textureSampleLevel(t_psf_sprite, s_psf_sprite, uv_out, 0.0);
      let w_wide = smoothstep(inner_half * 0.52, inner_half * 0.88, r_px);
      psf_samp = mix(psf_samp, psf_wide, w_wide);
    }

    // Undo fp16 subnormal guard factor (`1 / 64.0 = 0.015625`) to recover physical `I_psf(dx_px, dy_px)` (`px^-2`)!
    let psf_phys = psf_samp * 0.015625;
    let f_tot_star = select(obs_lum * 380.0, obs_lum, !include_core);
    let opt_gain = clamp(spike_str, 0.0, 1.6);

    // The point raster already deposited a pixel-integrated core. Apply the pupil PSF wings
    // outside that core with the post-extinction flux, including the atlas's optical aureole.
    let core_wing_handoff = select(1.0, smoothstep(0.55, 1.85, r_px), !include_core);
    let psf_wing_rgb = psf_phys.xyz * (opt_gain * core_wing_handoff);

    let r_sat = clamp(0.095 * pow(max(f_tot_star, 1.0), 0.34), 1.05, 10.5);
    let survey_detector = u32(round(u_sky.artefact_cfg.w)) != 0u;
    let bloom_gate = select(0.0, smoothstep(90.0, 440.0, f_tot_star), survey_detector);
    let bloom_col = mix(col_unit, vec3<f32>(1.0, 0.99, 0.97), smoothstep(260.0, 2800.0, f_tot_star) * 0.72);
    // Continuous two-component Moffat + exponential HDR optical glow on genuinely bright stars (keeps S3/S4 moderate stars razor-sharp!):
    let inner_bloom = min(f_tot_star * 0.0095, 18.0) * bloom_gate * opt_gain / pow(1.0 + (r2 / max(r_sat * r_sat * 1.15, 1.35)), 1.95);
    let wide_glow = min(f_tot_star * 0.00070, 0.85) * bloom_gate * opt_gain * exp(-r_px / max(r_sat * 2.45, 5.5)) / (1.0 + r2 * 0.012);

    if (!include_core) {
      out_rgb = out_rgb + (bloom_col * inner_bloom + col_unit * wide_glow) * outer_fade;
    } else {
      let shell_core = obs_lum * 1.85 * exp(-0.82 * r2) + inner_bloom + wide_glow;
      out_rgb = out_rgb + mix(col_unit, bloom_col, 0.55) * (shell_core * outer_fade);
    }
    out_rgb = out_rgb + (col_unit * psf_wing_rgb) * (f_tot_star * outer_fade);
  } else if (include_core && r_px <= max_r_px) {
    // Crisp 1.1-px diffraction-limited space-telescope point star core
    let core = obs_lum * (1.82 * exp(-0.96 * r2) + 0.042 / pow(1.0 + r2 * 0.36, 2.0)) * outer_fade;
    out_rgb = out_rgb + col_unit * core;
  }

  let eff_lum_norm = select(obs_lum, obs_lum * 0.008, !include_core);

  // Optional subtle dichroic filter ghost (strictly opt-in via `star_rings`, soft & translucent — never an opaque peach disc!)
  if (star_rings > 0.01 && eff_lum_norm > 6.5 && r_px <= max_r_px) {
    let over_gate = smoothstep(6.5, 18.0, eff_lum_norm);
    let r_pupil = clamp(7.0 * pow(eff_lum_norm, 0.32), 14.0, max_r_px * 0.36);
    let outer_edge = smoothstep(r_pupil * 1.14, r_pupil * 0.72, r_px);
    let inner_obst = smoothstep(r_pupil * 0.24, r_pupil * 0.44, r_px);
    let pupil_ghost = outer_edge * inner_obst;
    let ring_chroma = vec3<f32>(0.84, 0.94, 1.14);
    out_rgb = out_rgb + col_unit * ring_chroma * (min(eff_lum_norm, 18.0) * over_gate * star_rings * 0.0018 * pupil_ghost * outer_fade);
  }

  // Physical CCD vertical full-well charge bleed column (strictly post-extinction & CCD-only!)
  if (eff_bleed_str > 0.01 && eff_lum_norm > full_well_norm) {
    let excess_lum = max(eff_lum_norm - full_well_norm, 0.0);
    let bleed_len = min(34.0 * sqrt(excess_lum) * eff_bleed_str, 280.0);
    if (bleed_len > 1.5 && abs(d_px.x) < 2.1 && abs(d_px.y) < bleed_len) {
      let bx = exp(-d_px.x * d_px.x * 1.45);
      let by = smoothstep(bleed_len, bleed_len * 0.22, abs(d_px.y));
      let sat_col = mix(col_unit, vec3<f32>(1.0), 0.72);
      out_rgb = out_rgb + sat_col * (min(excess_lum, 18.0) * eff_bleed_str * 0.38 * bx * by);
    }
  }

  return out_rgb;
}
