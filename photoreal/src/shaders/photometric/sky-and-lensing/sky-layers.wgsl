// #import ./bindings.wgsl
// #import ./hash.wgsl
// #import ./sky-geometry.wgsl
// #import ./spectra.wgsl
// #import ./lensed-sources.wgsl

// Scene-stage sky layers: cosmic-web modulation, the multi-shell 3D deep field, the background composite
// behind the foreground, and Galactic cirrus. Future O stage: scene.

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

// Table header: three (offset, length, deg^-2, maximum Re) rows and
// mean radiance. Each source occupies two rows (see deep-field.ts).

// Cox process. The covariance of each randomly occupied cell grid is
// proportional to its overlap volume prod(max(1-|delta_i|/L,0)).
// Combine three scales with decreasing variance to approximate a falling w(theta).
fn contrast(p: vec3f, scale: f32, seed: u32) -> f32 {
  let cell = vec3i(floor(p/scale));
  return select(-0.5,2.0,u32_to_u01(pcg3d_voxel(cell.x,cell.y,cell.z,seed).x)<0.2);
}

fn field_gauss(uv: vec2f, axes: vec2f, pitch: f32) -> f32 {
  let v = max(vec2f(0.26*pitch*pitch),axes*axes+vec2f(pitch*pitch/12.0));
  return 0.15915494*exp(-0.5*dot(uv,uv/v))*inverseSqrt(v.x*v.y);
}

// Nonnegative Gaussian mixtures fitted to the enclosed Sersic light,
// convolved component by component with the detector pixel response.
fn field_profile(uv: vec2f, re: f32, shape: vec4f, pitch: f32, phase: f32) -> f32 {
  let axes = re*vec2f(1,shape.x);
  let n = shape.y;
  let a = field_gauss(uv,axes*.68,pitch);
  let b = field_gauss(uv,axes*1.2,pitch);
  var light = .572*a + .428*b;
  if (n>.8) {
    let c = field_gauss(uv,axes*.32,pitch);
    let d = field_gauss(uv,axes*2.3,pitch);
    light = .104*c+.386*a+.463*b+.047*d;
    if (n>1.5) {
      let e = field_gauss(uv,axes*.09,pitch);
      light = .032*e+.183*c+.271*a+.311*b+.203*d;
      if (n>3.0) { light = 1.035*(.117*e+.205*c+.181*a+.207*b+.290*d); }
    }
  }
  let detail = smoothstep(.8,2.5,re/pitch);
  if (detail>0.0) {
    let u = uv/axes;
    if (shape.z>0.5) {
      // Three displaced knots, sharing a fixed fraction of total flux.
      var knots = 0.0;
      for(var k=0; k<3; k++) {
        let t = phase + (2.4+.65*sin(phase*5.0))*f32(k);
        let centre = axes*vec2f(cos(t),sin(t))*(.4+.46*f32(k)+.21*sin(7.0*t));
        knots += field_gauss(uv-centre,vec2f(re*(.13+.025*f32(k))),pitch);
      }
      light = mix(light,knots/3.0,(.29+.13*sin(phase))*detail);
    } else {
      if (n>3.0) { return light; }
      // Zero angular mean at each radius. Suppress unresolved structure.
      let r = length(u);
      let az = atan2(u.y,u.x+1e-7)*select(-1.0,1.0,phase>3.141593);
      light *= 1.0+.68*detail*smoothstep(.35,1.0,r)*cos(2.0*az-5.0*log(1.0+r)+phase);
    }
  }
  return light;
}

struct FieldSource {
  centre: vec3f,
  index: u32,
  cell: vec3i,
  angle: u32,
  phase: u32,
}

// Both traversals use the same catalogue and acceptance rules. Index zero
// is empty (four table rows are reserved for the header).
fn field_candidate(cell: vec3i, layer: u32, cohort: u32, seed: u32, radius: f32,
                   layers: f32, rate: f32, row: vec4f) -> FieldSource {
  let x = cell.x;
  let y = cell.y;
  let z = cell.z;
  let stars = cohort == 3u;
  let h = pcg3d_voxel(x,y,z,seed+layer+cohort*821u);
  let toss = u32_to_u01(h.x)*layers/rate;
  if (toss>select(3.94,1.0,stars)) { return FieldSource(); }
  let a = pcg3d_sky(h.x,h.y,h.z);
  let q = vec3f(f32(x),f32(y),f32(z))+vec3f(u32_to_u01(h.y),u32_to_u01(h.z),u32_to_u01(a.x));
  let r = length(q);
  if (abs(r-radius)>=.5) { return FieldSource(); }
  let centre = q/r;
  if (stars) { return FieldSource(centre,1u,cell,a.y,a.z); }
  let idx = u32(row.x)+2u*min(u32(row.y)-1u,u32(u32_to_u01(a.y)*row.y));
  let p = centre*206264.806;
  let modulator = 1.0+1.16*contrast(p,2.6,seed)+.20*contrast(p,9,seed+17u)+.11*contrast(p,27,seed+31u);
  if (toss>modulator) { return FieldSource(); }
  return FieldSource(centre,idx,cell,a.z,pcg3d_sky(a.x,a.y,a.z).x);
}

fn field_light(hit: FieldSource, dir: vec3f, pitch: f32, extent: f32, stars: bool) -> vec3f {
  let centre = hit.centre;
  let idx = hit.index;
  let delta = (dir-centre)*206264.806;
  let dist = dot(delta,delta);
  if (dist>extent*extent) { return vec3f(0); }
  if (stars) {
    // High-latitude MW point sources. Optics supplies the pupil PSF.
    let mag = 21.0+5.5*sqrt(u32_to_u01(hit.angle));
    let l = max(vec3f(.1),u_sky.band_lambdas_mode.xyz);
    let c = 14388.0/(3100.0+4700.0*u32_to_u01(hit.phase));
    let colour = pow(vec3f(.59)/l,vec3f(3))*(exp(c/.59)-1.0)/(exp(vec3f(c)/l)-1.0);
    return colour*pow(10.0,.4*(22.5-mag))*field_gauss(vec2f(sqrt(dist),0),vec2f(0),pitch);
  }
  let source = field[idx];
  let limit = max(4.5*source.w,2.3*pitch);
  if (dist>limit*limit) { return vec3f(0); }
  let pole = select(vec3f(0,0,1),vec3f(1,0,0),abs(centre.z)>.9);
  let t = normalize(cross(centre,pole));
  let theta = 3.14159265*u32_to_u01(hit.angle);
  let axis = t*cos(theta)+cross(centre,t)*sin(theta);
  let uv = vec2f(dot(delta,axis),dot(delta,cross(centre,axis)));
  let phase = 6.2831853*u32_to_u01(hit.phase);
  return source.rgb*field_profile(uv,source.w,field[idx+1u],pitch,phase);
}

fn field_shell(dir: vec3f, pitch: f32, density: f32, seed: u32, radius: f32, cohort: u32) -> vec3f {
  let row = field[cohort];
  let stars = cohort==3u;
  let rate = select(density*row.z,1750.0,stars)*3282.80635/(radius*radius);
  let pos = dir*radius;
  let extent = max(4.5*row.w,2.3*pitch);
  let reach = .52*abs(dir)+vec3f(.02+extent*radius/206264.806);
  let lo = vec3i(floor(pos-reach));
  let hi = vec3i(floor(pos+reach));
  var sky = vec3f(0);
  let layers = ceil(rate*select(3.94,1.0,stars));
  for (var layer=0u; f32(layer)<layers; layer++) {
    for (var z=lo.z; z<=hi.z; z++) {
      for (var y=lo.y; y<=hi.y; y++) {
        for (var x=lo.x; x<=hi.x; x++) {
          let hit = field_candidate(vec3i(x,y,z),layer,cohort,seed,radius,layers,rate,row);
          if (hit.index != 0u) { sky += field_light(hit,dir,pitch,extent,stars); }
        }
      }
    }
  }
  return sky;
}

fn faint_field(dir: vec3f, density: f32, seed: u32) -> vec3f {
  let pitch = sqrt(obs.flux_cfg.x);
  let resolved = 1.0-smoothstep(1.25,1.75,pitch);
  let mean = field[3].rgb*density;
  if (resolved==0.0) { return mean; }
  let sky = field_shell(dir,pitch,density,seed,101000,0u)
          + field_shell(dir,pitch,density,seed,69000,1u)
          + field_shell(dir,pitch,density,seed,18000,2u);
  return mix(mean,sky,resolved);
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
  // Compact sources can be smaller than two arcseconds. A larger radius
  // floor would overrun the one-cell neighbour search and cut off profiles.
  let ang_scale = (size_cells * p_size) / grid_res;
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
        // Hogg (1999), eqs. 21–22. Tolman dims bolometric radiance by
        // (1+z)^4. The observed bandwidth contracts by 1+z for AB I_nu.
        let stretch = 1.0 + z_gal;
        let tolman = stretch / pow(stretch, 4.0);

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

// Deep-field background behind the foreground: cosmic-web glow, the D4..D0 shells and the lensed sources.
fn scene_background_sky(
  p_px: vec2<f32>,
  eye_3d: vec3<f32>,
  px_per_rad: f32,
  alpha_px: vec2<f32>,
  has_lens: bool,
  dir_unlens: vec3<f32>,
  lam_um: f32,
  dens_raw: f32,
  bg_visible: bool,
  seed: u32,
) -> vec3<f32> {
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

    // Softened isothermal halo (sigma_v ~140 km/s, distant sources).
    // Use the full ray trace instead whenever the explicit lens is active.
    if (obs.lens_cfg0.x<.5) {
      let pitch = sqrt(obs.flux_cfg.x);
      let d = (p_px-u_sky.lens_centre.xy)*pitch;
      dir_bg_inf = pixel_to_world_dir(p_px-.5*d/(pitch*sqrt(dot(d,d)+4.0)));
    }
    let web_inf = eval_cosmic_web_3d(dir_bg_inf, seed ^ 0x10203040u);
    let hit_web_mid = intersect_world_shell_3d(eye_3d, dir_bg_mid, 152.0);
    let web_mid = eval_cosmic_web_3d(hit_web_mid.u_dir, seed ^ 0x50607080u);

    let void_sky = vec3<f32>(0.00004, 0.00004, 0.00005) * min(dens, 0.45);
    let web_col = k_corrected_3band_rgb(0.85, 0u) * 0.00065;
    // Linearly responsive deep-field density with smooth C1 ramp near 0 (dens_raw == 0 => exact 0.000 pitch-black!)
    let dens_eff = dens_raw * smoothstep(0.0, 0.06, dens_raw);
    i_bg = void_sky + web_col * (pow(0.45 * web_inf + 0.55 * web_mid, 1.65) * min(dens_eff, 1.35));

    // D4 uses measured apparent counts at the default Scene density.
    if (u_sky.sky_fx_cfg.z > .5) {
      i_bg += telescope_flux[u32(p_px.y)*u32(obs.screen_cfg.x)+u32(p_px.x)].xyz;
    } else {
      i_bg += faint_field(dir_bg_inf, dens_eff / 0.35, seed ^ 0x9e3779b9u);
    }
    // Optional scene population for arcminute fields. The wide-field shells
    // above have degree-scale spacing. Keep this in angular sky coordinates
    // before foreground attenuation, PSF, detector and all presentation.
    if (u_sky.sky_fx_cfg.x > .5) {
      i_bg += eval_deep_field_shell_3d(
        eye_3d, dir_bg_inf, 1e6, px_per_rad, 44000.0, min(.26*dens_eff,.65),
        .105, 9.0, .35, 2.75, web_inf, seed ^ 0x3916fab1u, lam_um,
      ).xyz;
    }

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
  return i_bg;
}

// Layer 3 (Milky Way IFN cirrus over the composed scene).
fn scene_galactic_cirrus(
  i_scene_in: vec3<f32>,
  eye_3d: vec3<f32>,
  dir_unlens: vec3<f32>,
  lam_um: f32,
  seed: u32,
  cirrus_str: f32,
  in_disc_w: f32,
) -> vec3<f32> {
  var i_scene = i_scene_in;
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
  return i_scene;
}
