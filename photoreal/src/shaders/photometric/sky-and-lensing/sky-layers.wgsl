// #import ./bindings.wgsl
// #import ./hash.wgsl
// #import ./sky-geometry.wgsl
// #import ./spectra.wgsl

// Scene-stage sky layers: cosmic-web modulation, Galactic cirrus and the multi-shell 3D deep field.
// Future O stage: scene.

// Fast 1-tap hardware-trilinear cosmic-web filament modulation (replaces 5x analytical vnoise3_f32!)
fn eval_cosmic_web_3d(u_dir: vec3<f32>, seed: u32) -> f32 {
  let off = seed_offset_uvw(seed);
  let tap = textureSampleLevel(t_turb3d, s_turb3d, u_dir * 0.42 + off, 0.0);
  let ridge = clamp(0.5 + 0.85 * (tap.x - 0.5) + 0.45 * (tap.z - 0.5), 0.0, 1.0);
  return pow(ridge, 2.15);
}

// Fast 2-tap hardware-trilinear Galactic Integrated Flux Nebula (IFN) dust cirrus
fn eval_galactic_cirrus_3d(u_dir: vec3<f32>, persp_scale: f32, lam_um: f32, seed: u32, strength: f32) -> vec4<f32> {
  if (strength <= 1e-3) {
    return vec4<f32>(0.0);
  }
  let gal_n = normalize(vec3<f32>(0.28, -0.46, 0.84));
  let lat_env = 0.35 + 0.65 * exp(-abs(dot(u_dir, gal_n)) * 2.2);
  let off = seed_offset_uvw(seed ^ 0x7f4a7c15u);
  let t0 = textureSampleLevel(t_turb3d, s_turb3d, u_dir * 0.38 + off, 0.0);
  let t1 = textureSampleLevel(t_turb3d, s_turb3d, u_dir * 1.12 + off * 1.73 + vec3<f32>(t0.w * 0.08), 0.0);
  let fbm = 0.62 * t0.w + 0.38 * t1.z;
  let wisp = pow(smoothstep(0.45, 0.84, fbm), 1.75) * lat_env * strength;
  if (wisp <= 1e-4) {
    return vec4<f32>(0.0);
  }
  let col_opt = vec3<f32>(0.32, 0.38, 0.52);
  let col_mir = vec3<f32>(0.95, 0.48, 0.22);
  let col = select(col_opt, col_mir, lam_um > 4.5);
  let amp = select(0.012, 0.026, lam_um > 4.5) * clamp(persp_scale, 0.75, 1.4);
  let tau = select(0.18, 0.03, lam_um > 2.0) * wisp;
  return vec4<f32>(col * (wisp * amp), tau);
}

fn eval_deep_field_shell_3d(
  eye_world: vec3<f32>,
  dir_bg: vec3<f32>,
  r_shell: f32,
  px_per_rad: f32,
  grid_res: f32,
  spawn_prob: f32,
  size_cells: f32,
  flux_scale: f32,
  z_min: f32,
  z_max: f32,
  pre_web: f32,
  seed_salt: u32,
  lam_um: f32,
) -> vec4<f32> {
  if (spawn_prob <= 1e-5) {
    return vec4<f32>(0.0);
  }
  let hit = intersect_world_shell_3d(eye_world, dir_bg, r_shell);
  let dir_s = hit.u_dir;
  let p3 = dir_s * grid_res;
  let fl_p3 = floor(p3);
  let base_c = vec3<i32>(fl_p3);
  let fr = p3 - fl_p3;
  let p_size = clamp(hit.persp_scale, 0.62, 1.45);
  let ang_scale = max((size_cells * p_size) / grid_res, 1e-5);
  let max_ang = ang_scale * 1.25;
  let max_chord = 4.1833 * max_ang;
  let max_chord2 = max_chord * max_chord;

  // Conservative half-cell reach pruning: accounts for both angular footprint AND |q_norm - grid_res| <= 0.5 radial band!
  let reach_v = 0.505 * abs(dir_s) + vec3<f32>(max_chord * grid_res + 0.02);
  let dx_lo = select(0, -1, fr.x <= reach_v.x);
  let dx_hi = select(0,  1, fr.x >= 1.0 - reach_v.x);
  let dy_lo = select(0, -1, fr.y <= reach_v.y);
  let dy_hi = select(0,  1, fr.y >= 1.0 - reach_v.y);
  let dz_lo = select(0, -1, fr.z <= reach_v.z);
  let dz_hi = select(0,  1, fr.z >= 1.0 - reach_v.z);

  let eff_spawn_thresh = min(spawn_prob * mix(0.14, 1.65, pre_web), 0.68);
  let flux_persp = pow(clamp(hit.persp_scale, 0.65, 2.0), 1.3);

  var acc_rgb = vec3<f32>(0.0);
  var acc_tau = 0.0;

  for (var dz: i32 = dz_lo; dz <= dz_hi; dz = dz + 1) {
    for (var dy: i32 = dy_lo; dy <= dy_hi; dy = dy + 1) {
      for (var dx: i32 = dx_lo; dx <= dx_hi; dx = dx + 1) {
        let cx = base_c.x + dx;
        let cy = base_c.y + dy;
        let cz = base_c.z + dz;
        let h0 = pcg3d_voxel(cx, cy, cz, seed_salt);
        let u_spawn = u32_to_u01(h0.x);
        if (u_spawn > eff_spawn_thresh) {
          continue;
        }
        let h1 = pcg3d_sky(h0.y, bitcast<u32>(cx) + 17u, bitcast<u32>(cy) + 31u);

        let q = vec3<f32>(
          f32(cx) + u32_to_u01(h0.y),
          f32(cy) + u32_to_u01(h0.z),
          f32(cz) + u32_to_u01(h1.x),
        );
        let q_norm = length(q);
        if (q_norm < grid_res - 0.5 || q_norm >= grid_res + 0.5) {
          continue;
        }
        let s_dir = q / max(q_norm, 1e-6);
        let diff = dir_s - s_dir;
        if (dot(diff, diff) > max_chord2) {
          continue;
        }
        let h2 = pcg3d_sky(h0.z, bitcast<u32>(cz) + 47u, h1.x);

        let rv = vec3<f32>(
          u32_to_u01(h1.y) * 2.0 - 1.0,
          u32_to_u01(h1.z) * 2.0 - 1.0,
          u32_to_u01(h2.x) * 2.0 - 1.0 + 0.0013,
        );
        var t1 = cross(s_dir, rv);
        if (dot(t1, t1) < 1e-5) {
          t1 = cross(
            s_dir,
            select(vec3<f32>(1.0, 0.0, 0.0), vec3<f32>(0.0, 1.0, 0.0), abs(s_dir.x) > 0.8),
          );
        }
        t1 = normalize(t1);
        let t2 = cross(s_dir, t1);

        let size_jit = 0.42 + 0.86 * pow(u32_to_u01(h1.y ^ h2.z), 1.65);
        let gal_ang_rad = ang_scale * size_jit;
        let rel = vec2<f32>(dot(diff, t1), dot(diff, t2)) / gal_ang_rad;
        let r2_rel = dot(rel, rel);
        if (r2_rel > 16.5) {
          continue;
        }

        let outer_taper = smoothstep(16.5, 9.0, r2_rel);
        // Uniform random 3D disc inclination -> broad distribution from thin edge-on streaks (q=0.14) to face-on ellipses!
        let q_ax = 0.14 + 0.84 * u32_to_u01(h2.y);
        let u_g = rel.x;
        let v_disc = rel.y / q_ax;
        let r_disc = sqrt(u_g * u_g + v_disc * v_disc + 0.025);
        let q_bulge = mix(0.65, 1.0, q_ax);
        let r_bulge = sqrt(u_g * u_g + (rel.y / q_bulge) * (rel.y / q_bulge) + 0.018);

        let z_gal = mix(z_min, z_max, pow(u32_to_u01(h2.z), 0.78));
        let early_thresh = mix(0.30, 0.60, pre_web);
        let is_early = u32_to_u01(h0.z) < early_thresh;
        let is_clumpy_irr = !is_early && (u32_to_u01(h1.z ^ h0.y) > 0.72);
        // Steep Schechter + group-brightest luminosity draw
        let u_lum_g = u32_to_u01(h0.x ^ h2.y);
        let lum_draw = 0.18 + 3.10 * pow(u_lum_g, 2.7) + select(0.0, 4.2 * pow((u_lum_g - 0.90) / 0.10, 2.2), u_lum_g > 0.90);
        // Cosmological AB f_nu Tolman dimming (1+z)^-3 combined with van der Wel+14 / Madau-Dickinson+14
        // cosmic-noon size-luminosity surface-brightness evolution (1 + min(z, 3.0))^1.95 so HUDF/JADES z=1..5 galaxies remain genuinely visible!
        let cosmic_sb_evol = pow(1.0 + min(z_gal, 3.0), 1.95);
        let tolman = cosmic_sb_evol / pow(1.0 + z_gal, 3.0);

        // Sub-pixel Nyquist anti-aliasing gate only below 2 px radius (keeps Mode A HST/JWST deep-field sharp!)
        let r_gal_px = gal_ang_rad * px_per_rad;
        let res_arm_gate = smoothstep(2.0, 4.5, r_gal_px);
        let res_knot_gate = smoothstep(3.2, 7.8, r_gal_px);

        var bulge_i = select(1.45, 0.42, is_clumpy_irr) * exp(-2.35 * pow(r_bulge, 0.66));
        var disc_i = exp(-1.28 * r_disc);
        var hii_i = 0.0;
        var gal_tau = 0.0;

        if (!is_early) {
          if (is_clumpy_irr && res_arm_gate > 1e-3) {
            // High-z / Cosmic-Noon clumpy chain & tadpole irregulars (HST UDF / JWST JADES morphology!)
            let cl_w = max(sin(u_g * 5.4 + 1.7 * cos(v_disc * 4.3)) * cos(v_disc * 4.9 - 1.4 * sin(u_g * 4.1)), 0.0);
            disc_i = disc_i * (0.62 + 1.25 * res_arm_gate * cl_w);
            hii_i = 1.15 * res_arm_gate * exp(-1.05 * r_disc) * pow(cl_w, 2.1);
          } else if (res_arm_gate > 1e-3) {
            let theta = atan2(v_disc, u_g);
            let wind = select(-1.0, 1.0, (h1.x & 256u) == 0u);
            let m_arms = select(2.0, 3.0, (h1.z & 7u) == 0u);
            let arm_phase = m_arms * (theta - wind * 2.45 * log(r_disc + 0.26));
            let arm_wave = max(cos(arm_phase), -0.45);
            disc_i = disc_i * (1.0 + 0.55 * res_arm_gate * smoothstep(0.18, 0.82, r_disc) * arm_wave);

            if (z_gal < 1.35 && res_knot_gate > 1e-3) {
              let knot_wave = max(
                sin(u_g * 7.5 + cos(v_disc * 6.8)) * cos(v_disc * 7.1 - sin(u_g * 6.3)),
                0.0,
              );
              hii_i =
                0.85 *
                res_knot_gate *
                exp(-1.15 * r_disc) *
                smoothstep(0.25, 0.85, r_disc) *
                max(arm_wave, 0.0) *
                pow(knot_wave, 2.6);
            }
          }

          let incl_sin = sqrt(max(1.0 - q_ax * q_ax, 0.0));
          if (incl_sin > 0.52 && lam_um < 3.5 && r_gal_px > 4.0) {
            let near_sign = select(-1.0, 1.0, (h2.x & 512u) == 0u);
            let lane_offset = near_sign * 0.14 * incl_sin * (1.0 - q_ax);
            let dy_lane = (rel.y - lane_offset) / max(0.065 + 0.14 * q_ax, 0.05);
            let lane_profile = exp(-dy_lane * dy_lane) * exp(-0.65 * abs(u_g));
            let dust_strength = clamp((incl_sin - 0.52) * 2.05, 0.0, 0.88) * smoothstep(4.0, 9.0, r_gal_px);
            let near_mask = smoothstep(-0.08, 0.16, rel.y * near_sign + 0.06);
            bulge_i = bulge_i * (1.0 - 0.84 * dust_strength * lane_profile * near_mask);
            disc_i = disc_i * (1.0 - 0.66 * dust_strength * lane_profile);
            gal_tau = 0.55 * dust_strength * lane_profile * outer_taper;
          } else {
            gal_tau = 0.12 * exp(-1.25 * r_disc) * outer_taper;
          }
        } else {
          disc_i = 0.34 * exp(-1.02 * r_bulge);
          gal_tau = 0.05 * exp(-1.6 * r_bulge) * outer_taper;
        }

        let col_disc = k_corrected_3band_rgb(z_gal, select(1u, 0u, is_early));
        let col_bulge = k_corrected_3band_rgb(min(z_gal + 0.35, 4.5), 0u);
        let col_hii = k_corrected_3band_rgb(z_gal, 2u);
        let scale_f = flux_scale * flux_persp * lum_draw * tolman * outer_taper;
        let gal_rgb =
          (col_bulge * bulge_i * 0.58 + col_disc * disc_i * 0.88 + col_hii * hii_i * 0.38) * scale_f;
        acc_rgb = acc_rgb + gal_rgb;
        acc_tau = acc_tau + gal_tau;
      }
    }
  }
  return vec4<f32>(acc_rgb, min(acc_tau, 3.2));
}

