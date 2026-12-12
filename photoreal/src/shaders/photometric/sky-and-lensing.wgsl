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
    let gr_dims = textureDimensions(t_godray_half);
    let max_gr = vec2<i32>(i32(gr_dims.x) - 1, i32(gr_dims.y) - 1);
    let gr_f = p_px * 0.5 - vec2<f32>(0.5);
    let gr_i0 = vec2<i32>(floor(gr_f));
    let gr_fr = clamp(gr_f - floor(gr_f), vec2<f32>(0.0), vec2<f32>(1.0));

    let c00 = clamp(gr_i0, vec2<i32>(0), max_gr);
    let c10 = clamp(gr_i0 + vec2<i32>(1, 0), vec2<i32>(0), max_gr);
    let c01 = clamp(gr_i0 + vec2<i32>(0, 1), vec2<i32>(0), max_gr);
    let c11 = clamp(gr_i0 + vec2<i32>(1, 1), vec2<i32>(0), max_gr);

    let g00 = textureLoad(t_godray_half, c00, 0);
    let g10 = textureLoad(t_godray_half, c10, 0);
    let g01 = textureLoad(t_godray_half, c01, 0);
    let g11 = textureLoad(t_godray_half, c11, 0);

    let w00 = (1.0 - gr_fr.x) * (1.0 - gr_fr.y) * exp(-abs(g00.w - tau_v) * 1.45);
    let w10 = gr_fr.x * (1.0 - gr_fr.y) * exp(-abs(g10.w - tau_v) * 1.45);
    let w01 = (1.0 - gr_fr.x) * gr_fr.y * exp(-abs(g01.w - tau_v) * 1.45);
    let w11 = gr_fr.x * gr_fr.y * exp(-abs(g11.w - tau_v) * 1.45);
    let w_sum = w00 + w10 + w01 + w11;

    var gr_samp = vec4<f32>(0.0);
    if (w_sum > 1e-5) {
      gr_samp = (g00 * w00 + g10 * w10 + g01 * w01 + g11 * w11) / w_sum;
    } else {
      gr_samp = mix(mix(g00, g10, gr_fr.x), mix(g01, g11, gr_fr.x), gr_fr.y);
    }

    // Sub-voxel full-res dust silhouette preservation (stamps crisp 1440x900 turbulent pillar silhouettes onto shafts!)
    let t_grid_est = exp(-min(gr_samp.w * obs.k_ext_flags.xyz, vec3<f32>(20.0)));
    let m_sil = clamp(t_fg / max(t_grid_est, vec3<f32>(0.14)), vec3<f32>(0.22), vec3<f32>(1.05));
    i_fg = i_fg + gr_samp.xyz * m_sil * godray_str;
  }

  // Global Focal-Plane Camera Core PSF (`opt2.z = excess_focal_psf_sigma_px`):
  // Convolves ALL foreground light emitters when aperture D is reduced, in JWST MIRI mid-IR (7.7-21 um),
  // ground seeing (SDSS 2.5m / DECam), GALEX UV MCP optics, or Human Eye (7 mm); 0.0 px at nominal space-telescope Mode A!
  let excess_psf_sig = u_cam_opt.opt2.z;
  if (debug_mode == 0u && obs.counts_pad.z == 1u && excess_psf_sig > 0.16) {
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
  }

  // Global Extended-Source Telescope Optical Glare (`t_psf_sprite` Fraunhofer inner halo/vane glow across bright
  // extended galactic cores, bars & blazing H II complexes):
  // Uses a 3-radius continuous monotonic tap ladder (4.0, 8.5, 14.0 px) on EXTENDED surface brightness
  // (`min(src_c, src_adj)` filters out 1-px `POINT_STAR` impulses which already render exact `prepped_spikes`!)
  // and applies uniformly across the viewport (zero `local_fg_peak > 0.022` galaxy-disc silhouette clipping!).
  if (debug_mode == 0u && obs.counts_pad.z == 1u && u_cam_opt.opt0.x > 0.5 && obs.sky_cfg.w > 1e-3 && u32(round(obs.sky_cfg.z)) != 3u) {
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
  }

  // Optional camera-velocity flight motion blur on linear foreground radiance (OFF by default: mb_v == (0, 0))
  if (debug_mode == 0u && obs.counts_pad.z == 1u) {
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
  }

  // World-Locked 3D Tonry & Schneider (1988) Poisson SBF micro-star granulation on old spheroids & S5 nuclear bulges!
  // Silhouetted cleanly behind foreground dark dust (`t_fg`), giving S5 Galactic Centre views (`roman_30`) rich micro-star texture!
  let sbf_str = u_sky.sky_fx_cfg.x;
  if (debug_mode == 0u && obs.counts_pad.z == 1u && sbf_str > 0.01) {
    let fg_sum = i_fg.x + i_fg.y + i_fg.z;
    if (fg_sum > 2e-4) {
      let ellip_w = u_sky.artefact_cfg.z;
      // Warm stellar bulge gate (active on warm golden-amber bulge light in S2..S5 without adding noise to blue H II nebulae)
      let warm_gate = clamp((i_fg.x / max(i_fg.z * 1.05 + 1e-4, 1e-4)) - 0.62, 0.0, 1.0);
      let sbf_gate = max(ellip_w, warm_gate * 0.65 * clamp(0.35 + 0.65 * t_fg.x, 0.0, 1.0));
      if (sbf_gate > 0.02) {
        let dir_sbf = pixel_to_world_dir(p_px);
        let sbf_off = seed_offset_uvw(seed ^ 0x31415926u);
        let n_sbf1 = textureSampleLevel(t_turb3d, s_turb3d, dir_sbf * 14.5 + sbf_off, 0.0).w - 0.5;
        let n_sbf2 = textureSampleLevel(t_turb3d, s_turb3d, dir_sbf * 41.0 + sbf_off * 1.63, 0.0).z - 0.5;
        let zoom_fade = smoothstep(0.7, 2.5, u_sky.wave_and_flags.w);
        let grain = (0.55 * n_sbf1 + 0.45 * n_sbf2) * sbf_str * sbf_gate * (0.048 + 0.095 * zoom_fade);
        let sqrt_i = sqrt(max(i_fg, vec3<f32>(1e-6)));
        i_fg = max(i_fg + sqrt_i * vec3<f32>(1.16, 0.97, 0.74) * grain, vec3<f32>(0.0));
      }
    }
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

    var i_bg = vec3<f32>(0.0);

    // Zero-floor continuous deep-field density: dens_raw == 0 => 100% pitch-black sky!
    // Skip occluded background sky shells behind opaque foreground dust (`max(t_fg) <= 1.5e-3`).
    if (bg_visible && obs.sky_cfg.x > 0.5 && dens_raw > 1e-4) {
      let dens = select(dens_raw, dens_raw * (dens_raw / 0.35), dens_raw < 0.35);
      var dir_bg_inf = dir_unlens;
      var dir_bg_deep = dir_unlens;
      var dir_bg_mid = dir_unlens;
      var dir_bg_near = dir_unlens;
      if (has_lens) {
        dir_bg_inf = pixel_to_world_dir(p_px - alpha_px);
        dir_bg_deep = pixel_to_world_dir(p_px - alpha_px * 0.88);
        dir_bg_mid = pixel_to_world_dir(p_px - alpha_px * 0.65);
        dir_bg_near = pixel_to_world_dir(p_px - alpha_px * 0.30);
      }

      let web_inf = eval_cosmic_web_3d(dir_bg_inf, seed ^ 0x10203040u);
      let hit_web_mid = intersect_world_shell_3d(eye_3d, dir_bg_mid, 152.0);
      let web_mid = eval_cosmic_web_3d(hit_web_mid.u_dir, seed ^ 0x50607080u);

      let void_sky = vec3<f32>(0.00004, 0.00004, 0.00005) * min(dens, 0.45);
      let web_col = k_corrected_3band_rgb(0.85, 0u) * 0.00065;
      // Linearly responsive deep-field density with smooth C1 ramp near 0 (dens_raw == 0 => exact 0.000 pitch-black!)
      let dens_eff = dens_raw * smoothstep(0.0, 0.06, dens_raw);
      i_bg = void_sky + web_col * (pow(0.45 * web_inf + 0.55 * web_mid, 1.65) * min(dens_eff, 1.35));

      // Layer 1 (Farthest: z = 0.04 .. 5.5 Cosmological Deep Field, strictly BEHIND target galaxy & lens!)
      // D4: High-z Early Universe / JADES / HUDF compact galaxies (z = 1.8 .. 5.5, soft 0.9-2.4 px knots, zero star spikes!)
      let sh4 = eval_deep_field_shell_3d(
        eye_3d, dir_bg_inf, 1e6, px_per_rad, 158.0, min(0.52 * dens_eff, 0.66), 0.115, 0.072, 1.80, 5.50, web_inf, seed ^ 0x9e3779b9u, lam_um,
      );
      i_bg = i_bg + sh4.xyz;

      i_bg = i_bg + eval_calibrated_lensed_sources_rgss(p_px, alpha_px);

      // D3: Cosmic Noon field & filament galaxy groups (z = 0.75 .. 2.10, 1.8-5.0 px discs, irregulars & red spheroids)
      let sh3 = eval_deep_field_shell_3d(
        eye_3d, dir_bg_deep, 390.0, px_per_rad, 98.0, min(0.42 * dens_eff, 0.58), 0.105, 0.102, 0.75, 2.10, web_inf, seed ^ 0x3c6ef372u, lam_um,
      );
      i_bg = i_bg * exp(-sh3.w) + sh3.xyz;

      // D2: Intermediate-z extragalactic field (z = 0.22 .. 0.85, 3.5-10 px inclined spirals, edge-on needles & ellipticals)
      let sh2 = eval_deep_field_shell_3d(
        eye_3d, dir_bg_mid, 152.0, px_per_rad, 54.0, min(0.30 * dens_eff, 0.48), 0.088, 0.138, 0.22, 0.85, web_mid, seed ^ 0x517cc1b7u, lam_um,
      );
      i_bg = i_bg * exp(-sh2.w) + sh2.xyz;

      // D1: Nearby background supercluster volume (z = 0.05 .. 0.24, 9-24 px resolved background spirals & lenticulars)
      let sh1 = eval_deep_field_shell_3d(
        eye_3d, dir_bg_near, 64.0, px_per_rad, 22.0, min(0.12 * dens_eff, 0.28), 0.078, 0.165, 0.05, 0.24, 0.5 * (web_inf + web_mid), seed ^ 0xbb67ae85u, lam_um,
      );
      i_bg = i_bg * exp(-sh1.w) + sh1.xyz;

      // D0: Local Galaxy Group / Cluster 3D Environment (`R = 26 h_R`, strong 3D parallax as you orbit/fly around
      // the target galaxy so the galaxy genuinely lives inside a 3D galaxy group rather than an infinite static skybox!)
      let sh0_group = eval_deep_field_shell_3d(
        eye_3d, dir_unlens, 26.0, px_per_rad, 11.5, min(0.065 * dens_eff, 0.16), 0.068, 0.195, 0.012, 0.055, 0.65, seed ^ 0x6a09e667u, lam_um,
      );
      i_bg = i_bg * exp(-sh0_group.w) + sh0_group.xyz;
    } else if (bg_visible) {
      i_bg = eval_calibrated_lensed_sources_rgss(p_px, alpha_px);
    }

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

    let eye_r = length(eye_3d);
    // Physically grounded 3D observer location:
    // - Outside the galaxy (`eye_r > 3.2 h_R` or high above the disc `|eye_z| > 0.85 h_R`), the camera is in 3D
    //   intergalactic/intragroup space: NO giant Milky Way spiky foreground stars float around the galaxy in 3D!
    //   Instead, subtle 3D outer-halo / intragroup pinpoint stars (`R = 16 & 34 h_R`) + 3D Local-Group galaxies (`sh0_group`)
    //   provide rich multi-depth 3D parallax around the galaxy!
    // - ONLY when the camera physically enters the galaxy's stellar disc/bulge (`in_disc_w -> 1`, e.g. S5 Milky-Way-like
    //   views inside the plane!), nearby 3D in-galaxy stars surround the camera with bright near-field diffraction spikes!
    // - When `mode_b_active` is enabled ("View as SDSS / DECaLS / HST / JWST / Euclid / Roman"), the telescope observes
    //   from Earth/L2 through our Milky Way foreground, enabling the foreground Milky Way star & IFN cirrus layers!
    let r_cyl_eye = length(eye_3d.xy);
    let z_eff_eye = mix(abs(eye_3d.z), eye_r * 0.30, clamp(u_sky.artefact_cfg.z, 0.0, 1.0));
    let u_in_r = 1.0 - smoothstep(1.90, 3.35, r_cyl_eye);
    let u_in_z = 1.0 - smoothstep(0.28, 0.88, z_eff_eye);
    let in_disc_t = clamp(u_in_r * u_in_z, 0.0, 1.0);
    // C^2 quintic smooth transition into the stellar disc -> zero popping on S6 fly-throughs!
    let in_disc_w = in_disc_t * in_disc_t * in_disc_t * (in_disc_t * (in_disc_t * 6.0 - 15.0) + 10.0);

    // Mode A Extragalactic Skybox (`i_bg + i_cluster_members`):
    // Contains ONLY Cosmological Deep-Field galaxies (`z = 0.05..5.5`) and 3D neighboring group/cluster galaxies —
    // ZERO spherical skybox star shells! Every star in Mode A is a true 3D `ARCHETYPE_POINT_STAR` splat living
    // physically inside the 3D galaxy disc, spiral arms, bar, bulge, and 3D octree cells (`camera-starfield.ts`).
    var i_scene = i_fg + t_fg * (i_bg + i_cluster_members);

    // Layer 3 & 4 (Milky Way Observer Foreground — ONLY active when emulating an Earth/L2 survey cutout in Mode B!):
    let mw_obs_w = select(0.0, 1.0 - in_disc_w, mode_b_active);
    if (cirrus_str > 1e-3 && (mode_b_active || cirrus_str > 0.35) && (obs.sky_cfg.x > 0.5 || obs.sky_cfg.y > 0.5)) {
      let eye_mw_local = eye_3d * 0.035;
      let hit_cirrus = intersect_world_shell_3d(eye_mw_local, dir_unlens, 40.0);
      let cirrus = eval_galactic_cirrus_3d(
        hit_cirrus.u_dir,
        hit_cirrus.persp_scale,
        lam_um,
        seed,
        cirrus_str * (1.0 - in_disc_w),
      );
      i_scene = i_scene * exp(-cirrus.w) + cirrus.xyz;
    }

    var i_mw_fg_stars = vec3<f32>(0.0);
    if (obs.sky_cfg.y > 0.5 && mw_obs_w > 1e-3) {
      let eye_mw_fg = eye_3d * 0.045;
      let mode_b_bleed = select(ccd_bleed, max(ccd_bleed, 0.45), u_cam_opt.opt0.z > 0.5);
      i_mw_fg_stars = i_mw_fg_stars + mw_obs_w * eval_stellar_shell_3d(
        eye_mw_fg, dir_unlens, 120.0, false, false, 0.0, p_px, px_per_rad, 25.0, 0.042, 0.34, 3u, 0.0, 0.0, 0.0, lam_um, w_u, h_u, seed ^ 0x3c6ef372u,
      );
      i_mw_fg_stars = i_mw_fg_stars + mw_obs_w * eval_stellar_shell_3d(
        eye_mw_fg, dir_unlens, 48.0, false, false, 0.0, p_px, px_per_rad, 4.8, 0.165, 1.45, spike_mode, spike_str, star_rings, mode_b_bleed, lam_um, w_u, h_u, seed ^ 0xd1b54a35u,
      );
    }

    i_total = i_scene + i_mw_fg_stars;

    // presentMode == 2u: Canonical full-scene Mode A linear flux readback in resolution-invariant nMgy/px
    if (obs.counts_pad.z == 2u) {
      let min_wh = max(min(obs.screen_cfg.x, obs.screen_cfg.y), 1.0);
      let px_area_scale = (256.0 / min_wh) * (256.0 / min_wh);
      return vec4<f32>(max(i_total, vec3<f32>(0.0)) * px_area_scale, tau_v);
    }

    // 64x64 Tile-Masked Dynamic Near-Field & Placed Foreground Star Diffraction Spikes (>85% pixels do 0 iterations!)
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

    let art_mode = u32(round(u_sky.artefact_cfg.x));
    if (art_mode > 0u) {
      extra_disp_rgb = extra_disp_rgb + eval_detector_artefacts(p_px, obs.screen_cfg.xy, seed, art_mode);
    }

    if (obs.lens_cfg0.x > 0.5 && u_sky.wave_and_flags.z > 0.5) {
      let ax1 = total_lens_deflection_px(p_px + vec2<f32>(1.0, 0.0));
      let ax0 = total_lens_deflection_px(p_px - vec2<f32>(1.0, 0.0));
      let ay1 = total_lens_deflection_px(p_px + vec2<f32>(0.0, 1.0));
      let ay0 = total_lens_deflection_px(p_px - vec2<f32>(0.0, 1.0));
      let da_dx = (ax1 - ax0) * 0.5;
      let da_dy = (ay1 - ay0) * 0.5;
      let det_j = (1.0 - da_dx.x) * (1.0 - da_dy.y) - da_dx.y * da_dy.x;
      let crit_line = exp(-abs(det_j) * 28.0);
      extra_disp_rgb = extra_disp_rgb + vec3<f32>(0.08, 1.8, 2.2) * clamp(crit_line * 0.85, 0.0, 1.0);
    }
  }

  // Optional Live Mode B Survey Post-Process ("View as SDSS / DECaLS / HST / JWST / Euclid / Roman / GALEX")
  // Non-destructive screen-space post-process: OFF by default (mode_b_id == 0 => pure Mode A).
  let mode_b_id = u32(round(u_sky.artefact_cfg.w));
  if (debug_mode == 0u && mode_b_id > 0u) {
    // Survey pixel block & empirical correlated sky noise (calibrated to DEV survey cutouts)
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
  } else if (debug_mode == 0u && u_cam_opt.opt1.x > 0.5) {
    // Optional Mode A physical detector noise toggle (from PhysicalCameraConfig exposureTimeSec, stackCount, QE, readNoise, skyMag)
    let h0 = pcg3d_sky(px, py, seed ^ 0x43414d4eu);
    let u0 = vec3<f32>(u32_to_u01(h0.x), u32_to_u01(h0.y), u32_to_u01(h0.z));
    let g_det = (u0 - vec3<f32>(0.5)) * 3.4641016;
    let sky_s = vec3<f32>(u_cam_opt.opt1.y);
    let inv_g = max(u_cam_opt.opt1.z, 0.0);
    let det_sig = sqrt(sky_s * sky_s + max(i_total, vec3<f32>(0.0)) * inv_g);
    i_total = max(i_total + g_det * det_sig, vec3<f32>(0.0));
  }

  // HDR Exposure (incorporating GPU log2-luminance histogram auto-exposure & physical aperture/exposure radiometry!)
  let w_rgb = obs.display_weights.xyz;
  let ae_mult = clamp(auto_exp_ro[0], 0.02, 24.0);
  let cam_gain_mult = max(u_cam_opt.opt1.w, 1e-4);
  let gain = max(obs.display_weights.w, 1e-4) * ae_mult * cam_gain_mult;
  var c_lin = max(i_total * w_rgb * gain + extra_disp_rgb * ae_mult, vec3<f32>(0.0));

  // Optional human-eye scotopic/mesopic Purkinje rod desaturation on faint nebulae/outer arms
  if (u_cam_opt.opt3.y > 0.5) {
    let y_rod = 0.14 * c_lin.x + 0.56 * c_lin.y + 0.30 * c_lin.z;
    let scotopic_w = 1.0 - smoothstep(0.03, 0.45, y_rod);
    c_lin = mix(c_lin, vec3<f32>(0.82, 0.96, 1.14) * y_rod, 0.78 * scotopic_w);
  }

  // Extended-range float16 HDR swapchain path (`rgba16float` canvas with `toneMapping: { mode: 'extended' }`):
  if (u_cam_opt.opt2.w > 0.5) {
    let lum_hdr = max(0.28 * c_lin.x + 0.44 * c_lin.y + 0.28 * c_lin.z, 1e-7);
    let q_hdr = select(5.5, obs.reserved0.w, obs.reserved0.w > 0.5);
    let norm_hdr = log(q_hdr + sqrt(1.0 + q_hdr * q_hdr)) * 0.95;
    // Preserve up to 8x SDR peak white (>1.0 linear) for blazing star cores & galactic nuclei on Apple XDR displays!
    let f_hdr = log(q_hdr * lum_hdr + sqrt(1.0 + q_hdr * q_hdr * lum_hdr * lum_hdr)) / (norm_hdr * lum_hdr);
    return vec4<f32>(clamp(c_lin * f_hdr, vec3<f32>(0.0), vec3<f32>(8.0)), 1.0);
  }

  let lum_i = max(0.28 * c_lin.x + 0.44 * c_lin.y + 0.28 * c_lin.z, 1e-7);
  var rgb = vec3<f32>(0.0);
  let tonemap_mode = u32(round(u_cam_opt.opt0.w));

  if (tonemap_mode == 1u) {
    // Chromaticity-preserving Filmic / ACES-fitted HDR curve (preserves calibrated astronomical colour ratios!)
    let x_a = lum_i * 1.35;
    let lum_aces = clamp((x_a * (2.51 * x_a + 0.03)) / (x_a * (2.43 * x_a + 0.59) + 0.14), 0.0, 1.0);
    rgb = c_lin * (lum_aces / lum_i);
  } else {
    // Chromaticity-Preserving Lupton et al. (2004, PASP 116, 133) Asinh HDR Tonemap!
    let q_asinh = select(5.5, obs.reserved0.w, obs.reserved0.w > 0.5);
    let norm_denom = log(q_asinh + sqrt(1.0 + q_asinh * q_asinh)) * 0.95;
    let f_stretch = log(q_asinh * lum_i + sqrt(1.0 + q_asinh * q_asinh * lum_i * lum_i)) / (norm_denom * lum_i);
    rgb = c_lin * f_stretch;
  }

  // Smooth C^infinity L^2.4-norm highlight shoulder (zero circular plateau on Sersic n=4 ellipticals
  // while keeping spiral cores & PAH rings richly chromatic!)
  let peak_c = max(rgb.x, max(rgb.y, rgb.z));
  if (peak_c > 1e-5) {
    let p24 = pow(peak_c, 2.4);
    let mapped = peak_c * pow(1.0 + p24, -1.0 / 2.4);
    rgb = rgb * (mapped / peak_c);
    if (peak_c > 2.2) {
      let sat_core = clamp((peak_c - 2.2) / (peak_c + 3.8), 0.0, 0.62);
      rgb = mix(rgb, vec3<f32>(1.0, 0.99, 0.96), sat_core);
    }
  }

  let srgb = pow(clamp(rgb, vec3<f32>(0.0), vec3<f32>(1.0)), vec3<f32>(1.0 / 2.2));
  return vec4<f32>(srgb, 1.0);
}
