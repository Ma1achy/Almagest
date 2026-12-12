// #import ./bindings.wgsl

// Optics: polychromatic FFT PSF sprite stamping (shared by stars and lensed images), the placed-star spikes,
// the focal-plane core PSF, extended-source glare and flight motion blur. Future O stage: optics (O2).
// The sprite stamp also applies full-well saturation and CCD bleed, which belong to the detector (O3).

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

  // Global Focal-Plane Camera Core PSF (`opt2.z = excess_focal_psf_sigma_px`):
  // Convolves ALL foreground light emitters when aperture D is reduced, in JWST MIRI mid-IR (7.7-21 um),
  // ground seeing (SDSS 2.5m / DECam), GALEX UV MCP optics, or Human Eye (7 mm); 0.0 px at nominal space-telescope Mode A!
fn optics_focal_core_psf(
  i_fg_in: vec3<f32>,
  px: u32,
  py: u32,
  w_u: u32,
  h_u: u32,
  excess_psf_sig: f32,
) -> vec3<f32> {
  var i_fg = i_fg_in;
  let r1 = clamp(excess_psf_sig * 0.95, 0.45, 3.8);
  let r2_k = r1 * 1.41421356;
  let w_c = 0.34;
  let w_a = 0.115;
  let w_d = 0.05;
  let load_fg = vec2<i32>(i32(px), i32(py));
  let max_xy = vec2<i32>(i32(w_u) - 1, i32(h_u) - 1);
  let o_ax = i32(round(r1));
  let o_dg = max(1, i32(round(r2_k * 0.7071)));
  let p_n = clamp(load_fg + vec2<i32>(0, -o_ax), vec2<i32>(0), max_xy);
  let p_s = clamp(load_fg + vec2<i32>(0,  o_ax), vec2<i32>(0), max_xy);
  let p_e = clamp(load_fg + vec2<i32>( o_ax, 0), vec2<i32>(0), max_xy);
  let p_w = clamp(load_fg + vec2<i32>(-o_ax, 0), vec2<i32>(0), max_xy);
  let p_ne = clamp(load_fg + vec2<i32>( o_dg, -o_dg), vec2<i32>(0), max_xy);
  let p_nw = clamp(load_fg + vec2<i32>(-o_dg, -o_dg), vec2<i32>(0), max_xy);
  let p_se = clamp(load_fg + vec2<i32>( o_dg,  o_dg), vec2<i32>(0), max_xy);
  let p_sw = clamp(load_fg + vec2<i32>(-o_dg,  o_dg), vec2<i32>(0), max_xy);
  i_fg = i_fg * w_c +
    (max(fg_emission[u32(p_n.y) * w_u + u32(p_n.x)].xyz, vec3<f32>(0.0)) +
     max(fg_emission[u32(p_s.y) * w_u + u32(p_s.x)].xyz, vec3<f32>(0.0)) +
     max(fg_emission[u32(p_e.y) * w_u + u32(p_e.x)].xyz, vec3<f32>(0.0)) +
     max(fg_emission[u32(p_w.y) * w_u + u32(p_w.x)].xyz, vec3<f32>(0.0))) * w_a +
    (max(fg_emission[u32(p_ne.y) * w_u + u32(p_ne.x)].xyz, vec3<f32>(0.0)) +
     max(fg_emission[u32(p_nw.y) * w_u + u32(p_nw.x)].xyz, vec3<f32>(0.0)) +
     max(fg_emission[u32(p_se.y) * w_u + u32(p_se.x)].xyz, vec3<f32>(0.0)) +
     max(fg_emission[u32(p_sw.y) * w_u + u32(p_sw.x)].xyz, vec3<f32>(0.0))) * w_d;
  return i_fg;
}

  // Global Extended-Source Telescope Optical Glare (`t_psf_sprite` Fraunhofer inner halo/vane glow across bright
  // extended galactic cores, bars & blazing H II complexes):
  // Uses a 3-radius continuous monotonic tap ladder (4.0, 8.5, 14.0 px) on EXTENDED surface brightness
  // (`min(src_c, src_adj)` filters out 1-px `POINT_STAR` impulses which already render exact `prepped_spikes`!)
  // and applies uniformly across the viewport (zero `local_fg_peak > 0.022` galaxy-disc silhouette clipping!).
fn optics_extended_glare(i_fg_in: vec3<f32>, p_px: vec2<f32>, px: u32, py: u32, w_u: u32, h_u: u32) -> vec3<f32> {
  var i_fg = i_fg_in;
  let inner_h = max(u_cam_opt.opt3.z, 16.0);
  let dirs4 = array<vec2<f32>, 4>(
    vec2<f32>(0.70710678, 0.70710678), vec2<f32>(-0.70710678, 0.70710678),
    vec2<f32>(0.70710678, -0.70710678), vec2<f32>(-0.70710678, -0.70710678),
  );
  let dirs6 = array<vec2<f32>, 6>(
    vec2<f32>(0.0, 1.0), vec2<f32>(0.0, -1.0),
    vec2<f32>(0.8660254, 0.5), vec2<f32>(-0.8660254, -0.5),
    vec2<f32>(0.8660254, -0.5), vec2<f32>(-0.8660254, 0.5),
  );
  let radii3 = array<f32, 3>(4.5, 9.0, 15.0);
  let r_weights3 = array<f32, 3>(0.52, 0.31, 0.17);
  let sp_m = u32(round(obs.sky_cfg.z));
  let is_hex_like = sp_m == 0u || sp_m == 4u || sp_m == 5u;
  let n_dirs = select(4u, 6u, is_hex_like);
  var glare_acc = vec3<f32>(0.0);
  let max_xy_g = vec2<i32>(i32(w_u) - 1, i32(h_u) - 1);
  let w_disp_peak = max(obs.display_weights.w, 1e-4);
  // Cheap 18-px bounding probe: only evaluate 3-radius directional taps if a bright extended core/bar is nearby!
  let p_pr0 = clamp(vec2<i32>(i32(px) + 9, i32(py)), vec2<i32>(0), max_xy_g);
  let p_pr1 = clamp(vec2<i32>(i32(px) - 9, i32(py)), vec2<i32>(0), max_xy_g);
  let p_pr2 = clamp(vec2<i32>(i32(px), i32(py) + 9), vec2<i32>(0), max_xy_g);
  let p_pr3 = clamp(vec2<i32>(i32(px), i32(py) - 9), vec2<i32>(0), max_xy_g);
  let near_peak = max(
    max(i_fg.x, max(i_fg.y, i_fg.z)),
    max(
      max(fg_emission[u32(p_pr0.y) * w_u + u32(p_pr0.x)].y, fg_emission[u32(p_pr1.y) * w_u + u32(p_pr1.x)].y),
      max(fg_emission[u32(p_pr2.y) * w_u + u32(p_pr2.x)].y, fg_emission[u32(p_pr3.y) * w_u + u32(p_pr3.x)].y),
    ),
  ) * w_disp_peak;
  if (near_peak > 1.45) {
    for (var d_i: u32 = 0u; d_i < n_dirs; d_i = d_i + 1u) {
      let dir_g = select(dirs4[min(d_i, 3u)], dirs6[d_i], is_hex_like);
      for (var r_i: u32 = 0u; r_i < 3u; r_i = r_i + 1u) {
        let d_off = dir_g * radii3[r_i];
        let s_xy = clamp(vec2<i32>(i32(round(p_px.x - d_off.x)), i32(round(p_px.y - d_off.y))), vec2<i32>(0), max_xy_g);
        let s_adj = clamp(s_xy + vec2<i32>(select(-2, 2, s_xy.x < 4), 0), vec2<i32>(0), max_xy_g);
        // Extended-emitter guard (`min(src_c, src_adj)`): rejects 1-px `POINT_STAR` cores so stars never get detached 15-px ghost dots!
        let src_e = min(
          max(fg_emission[u32(s_xy.y) * w_u + u32(s_xy.x)].xyz, vec3<f32>(0.0)),
          max(fg_emission[u32(s_adj.y) * w_u + u32(s_adj.x)].xyz, vec3<f32>(0.0)) * 1.35,
        );
        let src_disp = max(src_e.x, max(src_e.y, src_e.z)) * w_disp_peak;
        if (src_disp > 1.95) {
          let uv_g = vec2<f32>(
            0.25 + (d_off.x / (2.0 * inner_h)) * 0.492,
            0.5 + (d_off.y / (2.0 * inner_h)) * 0.984,
          );
          let psf_g = textureSampleLevel(t_psf_sprite, s_psf_sprite, uv_g, 0.0).xyz * 0.015625;
          let excess_w = smoothstep(1.95, 6.2, src_disp) * r_weights3[r_i];
          glare_acc = glare_acc + src_e * psf_g * (26.0 * excess_w * clamp(obs.sky_cfg.w, 0.0, 1.5));
        }
      }
    }
    i_fg = i_fg + glare_acc * 0.36;
  }
  return i_fg;
}

  // Optional camera-velocity flight motion blur on linear foreground radiance (OFF by default: mb_v == (0, 0))
fn optics_motion_blur(i_fg_in: vec3<f32>, p_px: vec2<f32>, w_u: u32, h_u: u32) -> vec3<f32> {
  var i_fg = i_fg_in;
  let mb_v = u_cam_opt.opt2.xy;
  if (dot(mb_v, mb_v) > 0.35) {
    var mb_acc = i_fg * 0.36;
    let taps = array<f32, 4>(-1.0, -0.45, 0.45, 1.0);
    let ws = array<f32, 4>(0.12, 0.20, 0.20, 0.12);
    for (var k: u32 = 0u; k < 4u; k = k + 1u) {
      let sx_m = u32(clamp(i32(round(p_px.x + mb_v.x * taps[k])), 0, i32(w_u) - 1));
      let sy_m = u32(clamp(i32(round(p_px.y + mb_v.y * taps[k])), 0, i32(h_u) - 1));
      mb_acc = mb_acc + max(fg_emission[sy_m * w_u + sx_m].xyz, vec3<f32>(0.0)) * ws[k];
    }
    i_fg = mb_acc;
  }
  return i_fg;
}

  // 64x64 Tile-Masked Dynamic Near-Field & Placed Foreground Star Diffraction Spikes (>85% pixels do 0 iterations!)
fn optics_placed_star_spikes(
  extra_disp_in: vec3<f32>,
  p_px: vec2<f32>,
  px: u32,
  py: u32,
  w_u: u32,
  spike_mode: u32,
  spike_str: f32,
  star_rings: f32,
  ccd_bleed: f32,
) -> vec3<f32> {
  var extra_disp_rgb = extra_disp_in;
  let mtx_cnt = (w_u + SPIKE_MACRO_TILE_PX - 1u) / SPIKE_MACRO_TILE_PX;
  let mt_base = ((py / SPIKE_MACRO_TILE_PX) * mtx_cnt + (px / SPIKE_MACRO_TILE_PX)) * 8u;
  for (var mw: u32 = 0u; mw < 8u; mw = mw + 1u) {
    var mask = spike_tile_masks_ro[mt_base + mw];
    while (mask != 0u) {
      let bit = firstTrailingBit(mask);
      mask = mask & (mask - 1u);
      let s = (mw << 5u) + bit;
      let sp = prepped_spikes_ro[s];
      let lum_eff = sp.col_lum.w;
      if (lum_eff <= 1e-4) {
        continue;
      }
      let d_px = p_px - sp.pos_rad.xy;
      if (abs(d_px.x) > sp.pos_rad.z || abs(d_px.y) > sp.pos_rad.w) {
        continue;
      }
      extra_disp_rgb = extra_disp_rgb + eval_diffraction_psf_ex(
        d_px, sp.col_lum.xyz, lum_eff, spike_mode, spike_str, sp.pos_rad.z, false, star_rings, ccd_bleed,
      );
    }
  }
  return extra_disp_rgb;
}
