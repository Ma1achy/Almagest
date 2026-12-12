// #import ./sky-and-lensing/bindings.wgsl
// #import ./sky-and-lensing/hash.wgsl
// #import ./sky-and-lensing/sky-geometry.wgsl
// #import ./sky-and-lensing/stars.wgsl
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
// turbulence texture), Subtle Kroupa-IMF 3D Milky Way Stars, 64x64 Tile-Masked Dynamic Near-Field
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
  var out: VsOut;
  out.pos = vec4<f32>(x * 2.0 - 1.0, 1.0 - y * 2.0, 0.0, 1.0);
  out.uv = vec2<f32>(x, y);
  return out;
}

@fragment
fn fs_main(in: VsOut) -> @location(0) vec4<f32> {
  let w_u = u32(obs.screen_cfg.x);
  let h_u = u32(obs.screen_cfg.y);
  let px = min(u32(floor(in.pos.x)), w_u - 1u);
  let py = min(u32(floor(in.pos.y)), h_u - 1u);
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

  let p_px = vec2<f32>(in.pos.x, in.pos.y);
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

    let in_disc_w = observer_in_disc_weight(eye_3d);

    // Mode A Extragalactic Skybox (`i_bg + i_cluster_members`):
    // Contains ONLY Cosmological Deep-Field galaxies (`z = 0.05..5.5`) and 3D neighboring group/cluster galaxies —
    // ZERO spherical skybox star shells! Every star in Mode A is a true 3D `ARCHETYPE_POINT_STAR` splat living
    // physically inside the 3D galaxy disc, spiral arms, bar, bulge, and 3D octree cells (`camera-starfield.ts`).
    var i_scene = i_fg + t_fg * (i_bg + i_cluster_members);

    // Layer 3 & 4 (Milky Way Observer Foreground — ONLY active when emulating an Earth/L2 survey cutout in Mode B!):
    let mw_obs_w = select(0.0, 1.0 - in_disc_w, mode_b_active);
    if (cirrus_str > 1e-3 && (mode_b_active || cirrus_str > 0.35) && (obs.sky_cfg.x > 0.5 || obs.sky_cfg.y > 0.5)) {
      i_scene = scene_galactic_cirrus(i_scene, eye_3d, dir_unlens, lam_um, seed, cirrus_str, in_disc_w);
    }

    let i_mw_fg_stars = scene_milky_way_foreground_stars(
      eye_3d, dir_unlens, p_px, px_per_rad, lam_um, w_u, h_u, seed, mw_obs_w, spike_mode, spike_str, star_rings, ccd_bleed,
    );

    i_total = i_scene + i_mw_fg_stars;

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
