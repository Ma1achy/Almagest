// #import ./sky-and-lensing/bindings.wgsl
// #import ./sky-and-lensing/hash.wgsl
// #import ./sky-and-lensing/sky-geometry.wgsl
// #import ./sky-and-lensing/lens-model.wgsl
// #import ./sky-and-lensing/spectra.wgsl
// #import ./sky-and-lensing/sky-layers.wgsl
// #import ./sky-and-lensing/lensed-sources.wgsl
// #import ./sky-and-lensing/optics.wgsl
// #import ./sky-and-lensing/detector.wgsl
// #import ./sky-and-lensing/display.wgsl
// #import ./sky-and-lensing/scene-light.wgsl

// Pass 6: Calibrated Multi-Mode Keeton (2001) Strong Gravitational Lensing (4-Tap RGSS + Tolman AB
// Surface-Brightness Conservation + Sparkler Clumps across Einstein Rings, Einstein Cross Quasars
// with Fermat Time-Delay Flares, Multi-Subhalo Galaxy Clusters & Compound Double Rings), Zero-Floor
// [0..2.5] 4-Pi Multi-Shell 3D Cosmological Deep Field (conservative half-cell voxel pruning + 3D
// turbulence texture), 64x64 Tile-Masked Dynamic Near-Field
// Star Diffraction Spikes, SBF Grain, Detector Artefacts, and Chromaticity-Preserving Lupton HDR.
//
// The helpers live in ./sky-and-lensing/ (one module per concern); this file keeps the entry points.

struct VsOut {
  @builtin(position) pos: vec4<f32>,
  @location(0) uv: vec2<f32>,
}

@vertex
fn vs_main(@builtin(vertex_index) vi: u32) -> VsOut {
  let x = f32((vi << 1u) & 2u);
  let y = f32(vi & 2u);
  var vertex: VsOut;
  vertex.pos = vec4<f32>(x * 2.0 - 1.0, 1.0 - y * 2.0, 0.0, 1.0);
  vertex.uv = vec2<f32>(x, y);
  return vertex;
}

@fragment
fn fs_main(input: VsOut) -> @location(0) vec4<f32> {
  let w_u = u32(obs.screen_cfg.x);
  let h_u = u32(obs.screen_cfg.y);
  let px = min(u32(floor(input.pos.x)), w_u - 1u);
  let py = min(u32(floor(input.pos.y)), h_u - 1u);
  let pix_idx = py * w_u + px;

  let em = fg_emission[pix_idx];
  let tr = fg_trans[pix_idx];
  var i_fg = max(em.xyz, vec3<f32>(0.0));
  let tau_v = em.w;
  let t_fg = clamp(tr.xyz, vec3<f32>(0.0), vec3<f32>(1.0));
  let overdraw = tr.w;

  if (obs.counts_pad.z == 0u) {
    return vec4<f32>(i_fg, 1.0);
  }

  if (obs.counts_pad.z == 2u && obs.counts_pad.w == 1u) {
    let min_wh = max(min(obs.screen_cfg.x, obs.screen_cfg.y), 1.0);
    let px_area_scale = (256.0 / min_wh) * (256.0 / min_wh);
    return vec4<f32>(i_fg * px_area_scale, tau_v);
  }

  let debug_mode = obs.counts_pad.w;
  if (debug_mode == 1u) {
    return vec4<f32>(colormap_inferno(1.0 - exp(-tau_v * 0.55)), 1.0);
  }
  if (debug_mode == 2u) {
    return vec4<f32>(t_fg, 1.0);
  }
  if (debug_mode == 5u) {
    return vec4<f32>(colormap_turbo(clamp(overdraw / 240.0, 0.0, 1.0)), 1.0);
  }

  let p_px = vec2<f32>(input.pos.x, input.pos.y);
  let seed = obs.counts_pad.y;

  // 4-Tap Optical-Depth-Guided Bilateral Upsample of Half-Res 3D Crepuscular God-Rays + Sub-Voxel Dust Silhouettes!
  let godray_str = u_vol.cfg0.y;
  if ((debug_mode == 0u || debug_mode == 6u) && godray_str > 1e-3) {
    i_fg = scene_godray_upsample(i_fg, p_px, tau_v, t_fg, godray_str);
  }

  let excess_psf_sig = u_cam_opt.opt2.z;
  if (debug_mode == 0u && obs.counts_pad.z == 1u && excess_psf_sig > 0.16) {
    i_fg = optics_focal_core_psf(i_fg, px, py, w_u, h_u, excess_psf_sig);
  }

  if (debug_mode == 0u && obs.counts_pad.z == 1u && u_cam_opt.opt0.x > 0.5 && obs.sky_cfg.w > 1e-3 && u32(round(obs.sky_cfg.z)) != 3u) {
    i_fg = optics_extended_glare(i_fg, p_px, px, py, w_u, h_u);
  }

  if (debug_mode == 0u && obs.counts_pad.z == 1u) {
    i_fg = optics_motion_blur(i_fg, p_px, w_u, h_u);
  }

  let sbf_str = u_sky.sky_fx_cfg.x;
  if (debug_mode == 0u && obs.counts_pad.z == 1u && sbf_str > 0.01) {
    i_fg = scene_sbf_grain(i_fg, p_px, t_fg, seed, sbf_str);
  }

  var i_total = i_fg;
  var extra_disp_rgb = vec3<f32>(0.0);

  if (debug_mode == 0u) {
    let fp = sky_focal_and_pan_px();
    let px_per_rad = fp.x;
    let eye_3d = camera_eye_world_3d(obs);
    let alpha_px = total_lens_deflection_px(p_px);
    let has_lens = dot(alpha_px, alpha_px) > 1e-6;
    let dir_unlens = pixel_to_world_dir(p_px);
    let lam_um = u_sky.wave_and_flags.x;
    let dens_raw = clamp(u_sky.wave_and_flags.y, 0.0, 2.5);
    let bg_visible = max(t_fg.x, max(t_fg.y, t_fg.z)) > 1.5e-3;

    let i_bg = scene_background_sky(
      p_px, eye_3d, px_per_rad, alpha_px, has_lens, dir_unlens, lam_um, dens_raw, bg_visible, seed,
    );

    var i_cluster_members = vec3<f32>(0.0);
    if (bg_visible) {
      i_cluster_members = eval_cluster_member_galaxies(p_px);
    }

    let spike_mode = u32(round(obs.sky_cfg.z));
    let spike_str = select(obs.sky_cfg.w, 0.0, obs.counts_pad.z == 2u);
    let cirrus_str = u_sky.sky_fx_cfg.y;
    let star_rings = select(u_sky.sky_fx_cfg.z, 0.0, obs.counts_pad.z == 2u);
    let ccd_bleed = select(u_sky.sky_fx_cfg.w, 0.0, obs.counts_pad.z == 2u);
    let mode_b_active = u32(round(u_sky.artefact_cfg.w)) > 0u;

    i_total = i_fg + t_fg * (i_bg + i_cluster_members);

    // Galactic cirrus is an Earth-observer foreground that will move to the observing context with the survey foreground.
    if (cirrus_str > 1e-3 && (mode_b_active || cirrus_str > 0.35) && obs.sky_cfg.x > 0.5) {
      let in_disc_w = observer_in_disc_weight(eye_3d);
      i_total = scene_galactic_cirrus(i_total, eye_3d, dir_unlens, lam_um, seed, cirrus_str, in_disc_w);
    }

    // presentMode == 2u: Canonical full-scene Mode A linear flux readback in resolution-invariant nMgy/px
    if (obs.counts_pad.z == 2u) {
      let min_wh = max(min(obs.screen_cfg.x, obs.screen_cfg.y), 1.0);
      let px_area_scale = (256.0 / min_wh) * (256.0 / min_wh);
      return vec4<f32>(max(i_total, vec3<f32>(0.0)) * px_area_scale, tau_v);
    }

    extra_disp_rgb = optics_placed_star_spikes(
      extra_disp_rgb, p_px, px, py, w_u, spike_mode, spike_str, star_rings, ccd_bleed,
    );

    let art_mode = u32(round(u_sky.artefact_cfg.x));
    if (art_mode > 0u) {
      extra_disp_rgb = extra_disp_rgb + eval_detector_artefacts(p_px, obs.screen_cfg.xy, seed, art_mode);
    }

    if (obs.lens_cfg0.x > 0.5 && u_sky.wave_and_flags.z > 0.5) {
      extra_disp_rgb = extra_disp_rgb + overlay_lens_critical_line_rgb(p_px);
    }
  }

  // Optional Live Mode B Survey Post-Process ("View as SDSS / DECaLS / HST / JWST / Euclid / Roman / GALEX")
  // Non-destructive screen-space post-process: OFF by default (mode_b_id == 0 => pure Mode A).
  let mode_b_id = u32(round(u_sky.artefact_cfg.w));
  if (debug_mode == 0u && mode_b_id > 0u) {
    i_total = detector_survey_noise(i_total, p_px, seed, mode_b_id);
  } else if (debug_mode == 0u && u_cam_opt.opt1.x > 0.5) {
    i_total = detector_camera_noise(i_total, px, py, seed);
  }

  let c_lin = display_exposure(i_total, extra_disp_rgb);
  return display_tonemap(c_lin);
}
