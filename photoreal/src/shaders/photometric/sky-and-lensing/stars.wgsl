// #import ./bindings.wgsl
// #import ./hash.wgsl
// #import ./sky-geometry.wgsl
// #import ./spectra.wgsl
// #import ./optics.wgsl

// Sky star shells (Milky Way foreground and intragroup stars) and their line-of-sight dust transmittance.
// Future O stage: scene point-source list (O2), stamped by optics.

// Exact 3D line-of-sight dust transmittance T_star(eye -> star_pos) for Milky Way & background shell stars:
//   1. t_star <= t_box_enter (true foreground star in front of galaxy): 0 taps -> T = 1.0
//   2. t_star >= t_box_exit (star behind galaxy): 1 full-res read of `fg_trans` at `star_px` (the star's own
//      projected pixel, NOT `p_px`!), preserving razor-sharp 1080p dark Bok globule voids & stopping behind-dust
//      stars from poking phantom spikes out into adjacent clear gaps!
//   3. t_box_enter < t_star < t_box_exit (camera inside S5 disc): 4-point Gauss-Legendre `t_ext3d` integral!
fn star_los_transmittance_world(
  eye_world: vec3<f32>,
  star_ray: vec3<f32>,
  t_star: f32,
  star_px: vec2<f32>,
  w_u: u32,
  h_u: u32,
) -> vec3<f32> {
  if (obs.flux_cfg.w < 0.5 || u_vol.casc0_center.w <= 1e-5 || t_star <= 1e-4) {
    return vec3<f32>(1.0);
  }
  let e0_xy = 1.0 / max(u_vol.casc0_center.w, 1e-5);
  let e0_z = 1.0 / max(u_vol.casc_z_cfg.x, 1e-5);
  let b_min = u_vol.casc0_center.xyz - vec3<f32>(e0_xy, e0_xy, e0_z);
  let b_max = u_vol.casc0_center.xyz + vec3<f32>(e0_xy, e0_xy, e0_z);

  let inv_d = vec3<f32>(
    1.0 / select(min(star_ray.x, -1e-6), max(star_ray.x, 1e-6), star_ray.x >= 0.0),
    1.0 / select(min(star_ray.y, -1e-6), max(star_ray.y, 1e-6), star_ray.y >= 0.0),
    1.0 / select(min(star_ray.z, -1e-6), max(star_ray.z, 1e-6), star_ray.z >= 0.0),
  );
  let tb0 = (b_min - eye_world) * inv_d;
  let tb1 = (b_max - eye_world) * inv_d;
  let t_enter_raw = max(min(tb0.x, tb1.x), max(min(tb0.y, tb1.y), min(tb0.z, tb1.z)));
  let t_exit_raw = min(max(tb0.x, tb1.x), min(max(tb0.y, tb1.y), max(tb0.z, tb1.z)));

  if (t_exit_raw <= max(t_enter_raw, 0.0) + 1e-4 || t_star <= max(t_enter_raw, 0.0) + 1e-4) {
    return vec3<f32>(1.0);
  }

  let sx_i = i32(floor(star_px.x));
  let sy_i = i32(floor(star_px.y));
  let in_screen = sx_i >= 0 && sx_i < i32(w_u) && sy_i >= 0 && sy_i < i32(h_u);
  if (t_star >= t_exit_raw && in_screen) {
    let tr_s = fg_trans[u32(sy_i) * w_u + u32(sx_i)].xyz;
    return clamp(tr_s, vec3<f32>(0.0), vec3<f32>(1.0));
  }

  let t0 = max(t_enter_raw, 0.0);
  let t1 = min(t_star, t_exit_raw);
  let span = max(t1 - t0, 0.0);
  if (span <= 1e-4) {
    return vec3<f32>(1.0);
  }
  let mp_u = array<f32, 5>(0.10, 0.30, 0.50, 0.70, 0.90);
  var tau_v = 0.0;
  for (var s: u32 = 0u; s < 5u; s = s + 1u) {
    let p_s = eye_world + star_ray * (t0 + span * mp_u[s]);
    let kv = sample_ext3d_dual(
      t_ext3d,
      s_ext3d,
      p_s,
      u_vol.casc0_center,
      u_vol.casc1_center,
      u_vol.casc_z_cfg,
      0.0,
    );
    tau_v = tau_v + kv * 0.20;
  }
  return exp(-min((tau_v * span) * obs.k_ext_flags.xyz, vec3<f32>(28.0)));
}

fn eval_stellar_shell_3d(
  eye_world: vec3<f32>,
  dir_world: vec3<f32>,
  r_shell: f32,
  use_near_root: bool,
  apply_gal_dust: bool,
  plane_lat_k: f32,
  p_px: vec2<f32>,
  px_per_rad: f32,
  grid_res: f32,
  spawn_prob: f32,
  lum_scale: f32,
  spike_mode: u32,
  spike_str: f32,
  star_rings: f32,
  ccd_bleed: f32,
  lam_um: f32,
  w_u: u32,
  h_u: u32,
  seed_salt: u32,
) -> vec3<f32> {
  if (spawn_prob <= 1e-5 || lum_scale <= 1e-5) {
    return vec3<f32>(0.0);
  }
  // Always enclose the camera across 4*pi steradians (never `use_near_root = true`, which created a finite 3D ball
  // silhouette that sliced & foreshortened star diffraction spikes/halos onto a curved 3D sphere at grazing angles!).
  let _unused_near = use_near_root;
  let hit = intersect_world_shell_3d_ex(eye_world, dir_world, r_shell, false);
  if (hit.t_hit < 0.0) {
    return vec3<f32>(0.0);
  }
  let dir_s = hit.u_dir;
  let p3 = dir_s * grid_res;
  let fl_p3 = floor(p3);
  let base_c = vec3<i32>(fl_p3);
  let fr = p3 - fl_p3;
  let max_ang_rad = 0.84 / grid_res;
  // Exact upper bound on world-sphere chord per camera radian: `||du_sphere / dd_cam|| <= (t_hit / r_shell) / cos(gamma)`
  // plus off-axis flat-sensor tangent factor `1 + r_scr^2 / f^2`, guaranteeing 100% pure 2D camera-facing screen-space
  // billboarding with ZERO oblique 3D sphere-surface clipping or foreshortening!
  let cos_gamma = select(max(dot(dir_s, dir_world), 0.65), 1.0, r_shell >= 1e5);
  let t_over_r = select(hit.t_hit / max(r_shell, 1e-3), 1.0, r_shell >= 1e5);
  let cam_to_sphere_jac = clamp(t_over_r / cos_gamma, 0.45, 2.25);
  let safe_px_bound = (max_ang_rad / cam_to_sphere_jac) * px_per_rad * 0.92;
  let has_wide_psf = (spike_str > 1e-3 && spike_mode != 3u) || star_rings > 0.01;
  let wide_r = select(min(144.0, safe_px_bound), min(116.0, safe_px_bound), spike_mode == 2u && u_cam_opt.opt0.x < 0.5);
  let max_r_px = select(min(7.5, safe_px_bound), wide_r, has_wide_psf);
  let has_bleed_shell = (ccd_bleed > 0.01 || u_cam_opt.opt0.z > 0.5) && lum_scale >= 0.8;
  let eff_reach_px = select(max_r_px, max(max_r_px, 280.0), has_bleed_shell);
  let eff_ang_rad = min(max_ang_rad, ((eff_reach_px + 4.0) / max(px_per_rad, 64.0)) * cam_to_sphere_jac * 1.15);
  let broad_chord2 = (eff_ang_rad * 1.18) * (eff_ang_rad * 1.18);
  let faint_ang_rad = min(max_ang_rad, (11.0 / max(px_per_rad, 64.0)) * cam_to_sphere_jac * 1.18);
  let faint_chord2 = faint_ang_rad * faint_ang_rad;

  let reach_v = 0.505 * abs(dir_s) + vec3<f32>(eff_ang_rad * grid_res + 0.035);
  let dx_lo = select(0, -1, fr.x <= reach_v.x);
  let dx_hi = select(0,  1, fr.x >= 1.0 - reach_v.x);
  let dy_lo = select(0, -1, fr.y <= reach_v.y);
  let dy_hi = select(0,  1, fr.y >= 1.0 - reach_v.y);
  let dz_lo = select(0, -1, fr.z <= reach_v.z);
  let dz_hi = select(0,  1, fr.z >= 1.0 - reach_v.z);

  let lum_persp = pow(clamp(hit.persp_scale, 0.62, 2.15), 1.35);
  var acc = vec3<f32>(0.0);

  for (var dz: i32 = dz_lo; dz <= dz_hi; dz = dz + 1) {
    for (var dy: i32 = dy_lo; dy <= dy_hi; dy = dy + 1) {
      for (var dx: i32 = dx_lo; dx <= dx_hi; dx = dx + 1) {
        let cx = base_c.x + dx;
        let cy = base_c.y + dy;
        let cz = base_c.z + dz;
        let h = pcg3d_voxel(cx, cy, cz, seed_salt);
        let q = vec3<f32>(
          f32(cx) + u32_to_u01(h.y),
          f32(cy) + u32_to_u01(h.z),
          f32(cz) + u32_to_u01(h.x ^ (h.y >> 3u)),
        );
        let q_norm = length(q);
        if (q_norm < grid_res - 0.5 || q_norm >= grid_res + 0.5) {
          continue;
        }
        let s_dir = q / max(q_norm, 1e-6);
        let lat_mod = select(1.0, 0.42 + 0.58 * exp(-abs(s_dir.z) * plane_lat_k), plane_lat_k > 0.01);
        if (u32_to_u01(h.x) > spawn_prob * lat_mod) {
          continue;
        }
        let h2 = pcg3d_sky(h.y, bitcast<u32>(cx) + 59u, bitcast<u32>(cy) + 83u);
        let u_bright = u32_to_u01(h2.x);
        let is_spiky_cand = has_wide_psf && u_bright > 0.72;
        let diff = dir_s - s_dir;
        // Conservative broad-phase only (generously padded by `cam_to_sphere_jac * 1.18`); exact PSF footprint
        // clipping happens strictly in 2D camera screen space `d_px` below so every star always faces the camera!
        let req_chord2 = select(faint_chord2, broad_chord2, is_spiky_cand);
        if (dot(diff, diff) > req_chord2) {
          continue;
        }
        let star_pos_w = s_dir * r_shell;
        let star_vec = star_pos_w - hit.eye_eff;
        let t_star_dist = select(length(star_vec), 1e6, r_shell >= 1e5);
        let star_ray = select(star_vec / max(t_star_dist, 1e-5), s_dir, r_shell >= 1e5);
        let star_proj = world_dir_to_pixel(star_ray);
        if (star_proj.z <= 0.0) {
          continue;
        }
        let min_wh_s = max(min(obs.screen_cfg.x, obs.screen_cfg.y), 1.0);
        let d_px_scale = select(1.0, 256.0 / min_wh_s, obs.counts_pad.z == 2u);
        let d_px = (p_px - star_proj.xy) * d_px_scale;
        if (!is_spiky_cand && dot(d_px, d_px) > 56.25) {
          continue;
        }

        // Foreground Milky Way observer stars (`apply_gal_dust == false`) sit at 50 pc - 3 kpc inside OUR Milky Way
        // (10^5x closer than an external 100-Mpc target galaxy -> T_los = 1.0, never occluded by external galaxy dust!),
        // whereas Target-Galaxy 3D disc/halo stars (`apply_gal_dust == true`) march exact 3D `t_ext3d` / `fg_trans`!
        var t_los_s = vec3<f32>(1.0);
        if (apply_gal_dust) {
          let los_vec = star_pos_w - eye_world;
          let t_los_dist = select(length(los_vec), 1e6, r_shell >= 1e5);
          let los_ray = select(los_vec / max(t_los_dist, 1e-5), s_dir, r_shell >= 1e5);
          t_los_s = star_los_transmittance_world(eye_world, los_ray, t_los_dist, star_proj.xy, w_u, h_u);
          if (max(t_los_s.x, max(t_los_s.y, t_los_s.z)) <= 1e-4) {
            continue;
          }
        }

        let s_spec = star_teff_rgb_3band(u32_to_u01(h2.y));
        // Steep Euclidean N(>F) ~ F^(-3/2) bright-star power-law on spiky shell candidates (`has_wide_psf && u_bright > 0.72`)
        // so genuinely bright foreground stars saturate their core and project long 80-140 px Fraunhofer spikes!
        let bright_tail = select(
          0.0,
          42.0 * pow((u_bright - 0.72) / 0.28, 2.35),
          is_spiky_cand,
        );
        let lum_int = lum_scale * lum_persp * s_spec.w * (0.085 + 2.4 * pow(u_bright, 4.5) + bright_tail);
        let s_rgb_obs = s_spec.xyz * t_los_s;
        let star_sp_str = select(0.0, spike_str * smoothstep(0.72, 0.86, u_bright), is_spiky_cand);
        let eff_rings = select(0.0, star_rings, is_spiky_cand && u_bright > 0.85);
        let eff_bleed = select(0.0, ccd_bleed, is_spiky_cand && u_bright > 0.85);
        let obs_peak = lum_int * max(s_rgb_obs.x, max(s_rgb_obs.y, s_rgb_obs.z));
        let star_r_lim = select(
          min(7.5, max_r_px),
          min(max_r_px, clamp(34.0 * sqrt(max(obs_peak, 0.25)), 42.0, max_r_px)),
          star_sp_str > 1e-3,
        );
        acc = acc + eval_diffraction_psf_ex(
          d_px, s_rgb_obs, lum_int, spike_mode, star_sp_str, star_r_lim, true, eff_rings, eff_bleed,
        );
      }
    }
  }
  return acc;
}

// Layer 4 (Milky Way observer foreground stars, Mode B only).
fn scene_milky_way_foreground_stars(
  eye_3d: vec3<f32>,
  dir_unlens: vec3<f32>,
  p_px: vec2<f32>,
  px_per_rad: f32,
  lam_um: f32,
  w_u: u32,
  h_u: u32,
  seed: u32,
  mw_obs_w: f32,
  spike_mode: u32,
  spike_str: f32,
  star_rings: f32,
  ccd_bleed: f32,
) -> vec3<f32> {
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
  return i_mw_fg_stars;
}
