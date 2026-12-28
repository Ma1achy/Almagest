// source: Jarzynski & Olano 2020 (JCGT 9(3), 20-38), PCG4D counter-based hash for deterministic stateless particle draws
const PARTICLE_INV_24: f32 = 1.0 / 16777216.0;
const PARTICLE_INV_32: f32 = 1.0 / 4294967296.0;
const PARTICLE_TAU: f32 = 6.283185307;

fn particle_u32_wrap(x: u32) -> u32 {
  return ((x >> 16u) & 65535u) * 65536u + (x & 65535u);
}

fn particle_mul32(a: u32, b: u32) -> u32 {
  let a0: u32 = a & 65535u;
  let a1: u32 = (a >> 16u) & 65535u;
  let b0: u32 = b & 65535u;
  let b1: u32 = (b >> 16u) & 65535u;
  let p0: u32 = a0 * b0;
  let mid: u32 = ((p0 >> 16u) + a0 * b1 + a1 * b0) & 65535u;
  return mid * 65536u + (p0 & 65535u);
}

fn particle_add32(a: u32, b: u32) -> u32 {
  return particle_u32_wrap(a + b);
}

fn particle_xor32(a: u32, b: u32) -> u32 {
  let lo: u32 = (a & 65535u) ^ (b & 65535u);
  let hi: u32 = ((a >> 16u) & 65535u) ^ ((b >> 16u) & 65535u);
  return hi * 65536u + lo;
}

fn particle_hash4(a: u32, b: u32, c: u32, d: u32) -> vec4u {
  var vx: u32 = particle_add32(particle_mul32(a, 1664525u), 1013904223u);
  var vy: u32 = particle_add32(particle_mul32(b, 1664525u), 1013904223u);
  var vz: u32 = particle_add32(particle_mul32(c, 1664525u), 1013904223u);
  var vw: u32 = particle_add32(particle_mul32(d, 1664525u), 1013904223u);
  vx = particle_add32(vx, particle_mul32(vy, vw));
  vy = particle_add32(vy, particle_mul32(vz, vx));
  vz = particle_add32(vz, particle_mul32(vx, vy));
  vw = particle_add32(vw, particle_mul32(vy, vz));
  vx = particle_xor32(vx, (vx >> 16u) & 65535u);
  vy = particle_xor32(vy, (vy >> 16u) & 65535u);
  vz = particle_xor32(vz, (vz >> 16u) & 65535u);
  vw = particle_xor32(vw, (vw >> 16u) & 65535u);
  vx = particle_add32(vx, particle_mul32(vy, vw));
  vy = particle_add32(vy, particle_mul32(vz, vx));
  vz = particle_add32(vz, particle_mul32(vx, vy));
  vw = particle_add32(vw, particle_mul32(vy, vz));
  return vec4u(vx, vy, vz, vw);
}

fn particle_unit(u: u32) -> f32 {
  return f32((u >> 8u) & 16777215u) * PARTICLE_INV_24;
}

fn particle_mul_ticks(sec_part: u32, sub_part: u32, factor: u32) -> vec2u {
  let a0: u32 = sub_part & 65535u;
  let a1: u32 = (sub_part >> 16u) & 65535u;
  let f0: u32 = factor & 65535u;
  let f1: u32 = (factor >> 16u) & 65535u;
  let p00: u32 = a0 * f0;
  let p01: u32 = a0 * f1;
  let p10: u32 = a1 * f0;
  let p11: u32 = a1 * f1;
  let mid: u32 = ((p00 >> 16u) & 65535u) + (p01 & 65535u) + (p10 & 65535u);
  let res_sub: u32 = (mid & 65535u) * 65536u + (p00 & 65535u);
  let carry_hi: u32 = p11 + ((p01 >> 16u) & 65535u) + ((p10 >> 16u) & 65535u) + (mid >> 16u);
  let res_sec: u32 = particle_add32(particle_mul32(sec_part, factor), carry_hi);
  return vec2u(res_sec, res_sub);
}

fn particle_add_ticks(a: vec2u, b: vec2u) -> vec2u {
  let low: u32 = particle_add32(a.y, b.y);
  let carry: u32 = select(0u, 1u, low < a.y);
  return vec2u(particle_add32(particle_add32(a.x, b.x), carry), low);
}

fn particle_slot_timing(
  seed: u32,
  first_lo: u32,
  first_hi: u32,
  slot_index: u32,
  timing_words: array<u32, 9>,
  grid_step_s: f32,
) -> array<f32, 5> {
  let num_lo: u32 = particle_add32(first_lo, slot_index);
  let num_carry: u32 = select(0u, 1u, num_lo < first_lo);
  let num_hi: u32 = particle_add32(first_hi, num_carry);

  let slot_sec: u32 = timing_words[0u];
  let slot_sub: u32 = timing_words[1u];
  let slot_off: vec2u = particle_mul_ticks(slot_sec, slot_sub, slot_index);

  let h0: vec4u = particle_hash4(seed, num_lo, num_hi, 0u);
  let jit16: u32 = (h0.x >> 16u) & 65535u;
  let jit_prod: vec2u = particle_mul_ticks(slot_sec, slot_sub, jit16);
  let jit_off: vec2u = vec2u((jit_prod.x >> 16u) & 65535u, (jit_prod.x & 65535u) * 65536u + ((jit_prod.y >> 16u) & 65535u));
  let born_off: vec2u = particle_add_ticks(slot_off, jit_off);

  let now_sec: i32 = i32(timing_words[2u]);
  let now_sub: u32 = timing_words[3u];
  let borrow: i32 = select(0, 1, now_sub < born_off.y);
  let age_sub: u32 = select(now_sub - born_off.y, (4294967295u - born_off.y) + now_sub + 1u, now_sub < born_off.y);
  let age_sec: i32 = now_sec - i32(born_off.x) - borrow;
  let age_s: f32 = f32(age_sec) + f32(age_sub) * PARTICLE_INV_32;

  let grid_exp: u32 = timing_words[4u];
  let grid_ticks: vec2u = particle_add_ticks(vec2u(timing_words[5u], timing_words[6u]), born_off);
  var grid_rem_s: f32 = 0.0;
  if (grid_exp < 32u) {
    let mask_low: u32 = (1u << grid_exp) - 1u;
    grid_rem_s = f32(grid_ticks.y & mask_low) * PARTICLE_INV_32;
  } else if (grid_exp == 32u) {
    grid_rem_s = f32(grid_ticks.y) * PARTICLE_INV_32;
  } else {
    let mask_hi: u32 = (1u << (grid_exp - 32u)) - 1u;
    grid_rem_s = f32(grid_ticks.x & mask_hi) + f32(grid_ticks.y) * PARTICLE_INV_32;
  }
  let raw_first_dt: f32 = grid_step_s - grid_rem_s;
  let first_dt_s: f32 = select(raw_first_dt, grid_step_s, raw_first_dt <= 1e-7);

  let wind_ticks: vec2u = particle_add_ticks(vec2u(timing_words[7u], timing_words[8u]), born_off);
  let born_clock_s: f32 = f32(wind_ticks.x & 65535u) + f32(wind_ticks.y) * PARTICLE_INV_32;
  let rate_draw: f32 = particle_unit(h0.y);

  return array<f32, 5>(age_s, born_clock_s, first_dt_s, rate_draw, f32(jit16) / 65536.0);
}

fn particle_lattice_noise(cell_x: i32, cell_y: i32, cell_z: i32, seed: u32) -> f32 {
  let ux: u32 = u32(cell_x + 1073741824);
  let uy: u32 = u32(cell_y + 1073741824);
  let uz: u32 = u32(cell_z + 1073741824);
  let h: vec4u = particle_hash4(ux, uy, uz, seed);
  return 2.0 * particle_unit(h.x) - 1.0;
}

fn particle_smooth_value3(p: vec3f, seed: u32) -> f32 {
  let fl: vec3f = floor(p);
  let fr: vec3f = p - fl;
  let u: vec3f = fr * fr * (3.0 - 2.0 * fr);
  let ix: i32 = i32(fl.x);
  let iy: i32 = i32(fl.y);
  let iz: i32 = i32(fl.z);

  let c000: f32 = particle_lattice_noise(ix, iy, iz, seed);
  let c100: f32 = particle_lattice_noise(ix + 1, iy, iz, seed);
  let c010: f32 = particle_lattice_noise(ix, iy + 1, iz, seed);
  let c110: f32 = particle_lattice_noise(ix + 1, iy + 1, iz, seed);
  let c001: f32 = particle_lattice_noise(ix, iy, iz + 1, seed);
  let c101: f32 = particle_lattice_noise(ix + 1, iy, iz + 1, seed);
  let c011: f32 = particle_lattice_noise(ix, iy + 1, iz + 1, seed);
  let c111: f32 = particle_lattice_noise(ix + 1, iy + 1, iz + 1, seed);

  let x00: f32 = c000 + (c100 - c000) * u.x;
  let x10: f32 = c010 + (c110 - c010) * u.x;
  let x01: f32 = c001 + (c101 - c001) * u.x;
  let x11: f32 = c011 + (c111 - c011) * u.x;
  let y0: f32 = x00 + (x10 - x00) * u.y;
  let y1: f32 = x01 + (x11 - x01) * u.y;
  return y0 + (y1 - y0) * u.z;
}

fn particle_ground_height(cfg: array<f32, 46>, x: f32, y: f32) -> f32 {
  return cfg[36u] + cfg[37u] * (x - cfg[0u]) + cfg[38u] * (y - cfg[1u]);
}

fn particle_wind_at(pos: vec3f, clock_s: f32, cfg: array<f32, 46>, seed: u32) -> vec3f {
  let base_wind: vec3f = vec3f(cfg[29u], cfg[30u], cfg[31u]);
  let rough_m: f32 = cfg[33u];
  let ground_z: f32 = particle_ground_height(cfg, pos.x, pos.y);
  let height_above_m: f32 = max(pos.z - ground_z, 0.02);

  // source: Prandtl logarithmic boundary-layer wind profile U(z) = U_10 * ln(z / z_0) / ln(10 / z_0)
  var profile: f32 = 1.0;
  if (rough_m > 1e-5) {
    let denom: f32 = log(max(10.0 / rough_m, 1.5));
    profile = clamp(log(max(height_above_m, 1.5 * rough_m) / rough_m) / denom, 0.0, 1.35);
  }
  var wind_vel: vec3f = vec3f(base_wind.x * profile, base_wind.y * profile, base_wind.z);

  let gust_mps: f32 = cfg[32u];
  if (gust_mps > 1e-5) {
    let advected: vec3f = pos - base_wind * (0.75 * clock_s);
    let coarse: vec3f = vec3f(
      particle_smooth_value3(advected * 0.14, seed ^ 3001u),
      particle_smooth_value3(advected * 0.14, seed ^ 3002u),
      0.55 * particle_smooth_value3(advected * 0.14, seed ^ 3003u),
    );
    let fine: vec3f = vec3f(
      particle_smooth_value3(advected * 0.45, seed ^ 3011u),
      particle_smooth_value3(advected * 0.45, seed ^ 3012u),
      0.55 * particle_smooth_value3(advected * 0.45, seed ^ 3013u),
    );
    let near_wall: f32 = clamp(height_above_m * 0.5, 0.0, 1.0);
    let eddy: vec3f = (coarse * 0.7 + fine * 0.3) * gust_mps;
    wind_vel = wind_vel + vec3f(eddy.x, eddy.y, eddy.z * near_wall);
  }

  let core_m: f32 = cfg[34u];
  let spin_mps: f32 = cfg[35u];
  if (core_m > 1e-4 && abs(spin_mps) > 1e-5) {
    // source: Burgers-Rott / algebraic Rankine vortex v_theta(r) = V_max * 2 * (r / r_c) / (1 + (r / r_c)^2)
    let rx: f32 = pos.x - cfg[0u];
    let ry: f32 = pos.y - cfg[1u];
    let r: f32 = sqrt(rx * rx + ry * ry);
    if (r > 1e-4) {
      let norm_r: f32 = r / core_m;
      let swirl: f32 = spin_mps * (2.0 * norm_r) / (1.0 + norm_r * norm_r);
      let inflow: f32 = -0.22 * abs(spin_mps) * norm_r / ((1.0 + norm_r * norm_r) * (1.0 + 0.15 * height_above_m));
      let inv_r: f32 = 1.0 / r;
      wind_vel = wind_vel + vec3f((-ry * swirl + rx * inflow) * inv_r, (rx * swirl + ry * inflow) * inv_r, 0.0);
    }
  }

  let lift_mps: f32 = cfg[26u];
  if (abs(lift_mps) > 1e-5) {
    let lift_scale_m: f32 = max(cfg[27u], 0.25);
    let rel_z: f32 = max(pos.z - cfg[2u], 0.0);
    wind_vel = wind_vel + vec3f(0.0, 0.0, lift_mps * exp(-rel_z / lift_scale_m));
  }
  return wind_vel;
}

fn particle_free_path(
  cfg: array<f32, 46>,
  solver_code: f32,
  spawn_off: vec3f,
  v0: vec3f,
  const_acc: vec3f,
  drag_k: f32,
  age_s: f32,
) -> array<f32, 6> {
  let origin: vec3f = vec3f(cfg[0u], cfg[1u], cfg[2u]);
  if (solver_code < 1.5) {
    // source: Hill 1878 / Clohessy & Wiltshire 1960 (J. Aerospace Sci. 27, 653), closed-form relative Keplerian motion
    let omega: f32 = cfg[28u];
    let wt: f32 = omega * age_s;
    let cwt: f32 = cos(wt);
    let swt: f32 = sin(wt);
    let inv_w: f32 = 1.0 / omega;
    return array<f32, 6>(
      origin.x + (4.0 - 3.0 * cwt) * spawn_off.x + swt * inv_w * v0.x + 2.0 * inv_w * (1.0 - cwt) * v0.y,
      origin.y + 6.0 * (swt - wt) * spawn_off.x + spawn_off.y - 2.0 * inv_w * (1.0 - cwt) * v0.x + inv_w * (4.0 * swt - 3.0 * wt) * v0.y,
      origin.z + spawn_off.z * cwt + v0.z * inv_w * swt,
      3.0 * omega * swt * spawn_off.x + cwt * v0.x + 2.0 * swt * v0.y,
      6.0 * omega * (cwt - 1.0) * spawn_off.x - 2.0 * swt * v0.x + (4.0 * cwt - 3.0) * v0.y,
      -spawn_off.z * omega * swt + v0.z * cwt,
    );
  }
  var pos: vec3f = origin + spawn_off + v0 * age_s + 0.5 * const_acc * (age_s * age_s);
  var vel: vec3f = v0 + const_acc * age_s;
  if (solver_code > 2.5) {
    // source: linear drag dv/dt = a + k (W - v), k = |g_eff| / v_term, its exact integral
    let decay: f32 = exp(-drag_k * age_s);
    let v_inf: vec3f = vec3f(cfg[29u], cfg[30u], cfg[31u]) + const_acc / drag_k;
    vel = v_inf + (v0 - v_inf) * decay;
    pos = origin + spawn_off + v_inf * age_s + (v0 - v_inf) * ((1.0 - decay) / drag_k);
  }
  return array<f32, 6>(pos.x, pos.y, pos.z, vel.x, vel.y, vel.z);
}

fn particle_met(cfg: array<f32, 46>, flags: u32, has_water: bool, pos: vec3f) -> f32 {
  let ground_z: f32 = particle_ground_height(cfg, pos.x, pos.y);
  let water_z: f32 = cfg[39u];
  let ends_ground: bool = (flags & 4u) != 0u;
  let ends_water: bool = (flags & 8u) != 0u && has_water;
  let through_water: bool = select(pos.z <= water_z && water_z >= ground_z, pos.z >= water_z, (flags & 16u) != 0u);
  if (ends_water && through_water) {
    return 5.0;
  }
  return select(0.0, 4.0, ends_ground && pos.z <= ground_z);
}

fn particle_tint(colour: u32, across_px: f32) -> u32 {
  let cover: f32 = clamp(across_px * across_px, 0.0, 1.0);
  let alpha: u32 = u32(f32((colour >> 24u) & 255u) * cover + 0.5);
  return alpha * 16777216u + (colour & 16777215u);
}

fn particle_evaluate(
  cfg: array<f32, 46>,
  words: array<u32, 8>,
  num_lo: u32,
  num_hi: u32,
  age_s: f32,
  born_clock_s: f32,
  grid_step_s: f32,
  first_grid_dt_s: f32,
  rate_draw: f32,
) -> array<f32, 14> {
  if (age_s < 0.0) {
    return array<f32, 14>(0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0);
  }
  if (rate_draw >= cfg[19u]) {
    return array<f32, 14>(0.0, 2.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0);
  }

  let seed: u32 = words[0u];
  let flags: u32 = words[1u];
  let grid_steps: u32 = words[2u];
  let stride: u32 = max(words[3u], 1u);
  let stands_for: f32 = f32(stride) * select(1.0 - cfg[44u], 1.0 + 15.0 * cfg[44u], (num_lo & (stride * 16u - 1u)) == 0u);
  let has_water: bool = words[7u] != 0u;

  let h1: vec4u = particle_hash4(seed, num_lo, num_hi, 1u);
  let h2: vec4u = particle_hash4(seed, num_lo, num_hi, 2u);

  let life_jitter: f32 = cfg[11u];
  let own_life_s: f32 = cfg[10u] * (1.0 + life_jitter * (2.0 * particle_unit(h1.x) - 1.0));
  if (age_s >= own_life_s) {
    return array<f32, 14>(0.0, 3.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, own_life_s, 0.0, 0.0, 0.0);
  }

  let u_size: f32 = particle_unit(h1.y);
  let single_diam_m: f32 = cfg[12u] + (cfg[13u] - cfg[12u]) * u_size;
  let cover_diam_m: f32 = single_diam_m * sqrt(stands_for);

  let origin: vec3f = vec3f(cfg[0u], cfg[1u], cfg[2u]);
  let half_ext: vec3f = vec3f(cfg[3u], cfg[4u], cfg[5u]);
  var spawn_off: vec3f = vec3f(
    (2.0 * particle_unit(h1.z) - 1.0) * half_ext.x,
    (2.0 * particle_unit(h1.w) - 1.0) * half_ext.y,
    (2.0 * particle_unit(h2.x) - 1.0) * half_ext.z,
  );
  if ((flags & 1u) != 0u) {
    let rad: f32 = sqrt(particle_unit(h1.z)) * half_ext.x;
    let ang: f32 = PARTICLE_TAU * particle_unit(h1.w);
    spawn_off = vec3f(rad * cos(ang), rad * sin(ang), (2.0 * particle_unit(h2.x) - 1.0) * half_ext.z);
  }
  let p0: vec3f = origin + spawn_off;

  let spread: f32 = cfg[9u];
  let vel_rand: vec3f = vec3f(
    2.0 * particle_unit(h2.y) - 1.0,
    2.0 * particle_unit(h2.z) - 1.0,
    2.0 * particle_unit(h2.w) - 1.0,
  );
  let v0: vec3f = vec3f(cfg[6u], cfg[7u], cfg[8u]) + vel_rand * spread;

  let rho_p: f32 = max(cfg[14u], 1e-6);
  let rho_f: f32 = max(cfg[15u], 0.0);
  // source: Batchelor 1967 Fluid Dynamics 6.8, buoyancy with spherical added mass 0.5 * rho_f
  let buoy_factor: f32 = (rho_p - rho_f) / (rho_p + 0.5 * rho_f);
  let grav: vec3f = vec3f(cfg[20u], cfg[21u], cfg[22u]);
  let light_acc: vec3f = vec3f(cfg[23u], cfg[24u], cfg[25u]);
  let const_acc: vec3f = grav * buoy_factor + light_acc;

  let orbit_omega: f32 = cfg[28u];
  let ref_diam_m: f32 = max(0.5 * (cfg[12u] + cfg[13u]), 1e-7);
  let term_speed: f32 = select(0.0, cfg[16u] * sqrt(single_diam_m / ref_diam_m), rho_f > 0.0 && cfg[16u] > 0.0);
  let grav_mag: f32 = length(grav * buoy_factor);

  let ends_ground: bool = (flags & 4u) != 0u;
  let ends_water: bool = (flags & 8u) != 0u && has_water;
  let underwater: bool = (flags & 16u) != 0u;
  let quad_drag: bool = (flags & 2u) != 0u;

  var pos: vec3f = p0;
  var vel: vec3f = v0;
  var solver_code: f32 = 1.0;
  var work_steps: f32 = 1.0;

  let steady_wind: bool = cfg[32u] <= 1e-5 && cfg[33u] <= 1e-5 && cfg[34u] <= 1e-4 && abs(cfg[26u]) <= 1e-5;

  let still_air: bool = rho_f <= 1e-6 || term_speed <= 1e-6;
  let drag_k: f32 = max(grav_mag, 0.1) / max(term_speed, 1e-4);
  if (abs(orbit_omega) > 1e-8) {
    solver_code = 1.0;
  } else if (still_air) {
    solver_code = 2.0;
  } else if (grid_steps == 0u || (steady_wind && !quad_drag)) {
    solver_code = 3.0;
  } else {
    solver_code = 4.0;
  }

  if (solver_code < 3.5) {
    let path: array<f32, 6> = particle_free_path(cfg, solver_code, spawn_off, v0, const_acc, drag_k, age_s);
    pos = vec3f(path[0u], path[1u], path[2u]);
    vel = vec3f(path[3u], path[4u], path[5u]);
    let end_code: f32 = particle_met(cfg, flags, has_water, pos);
    if (end_code > 0.0) {
      var before_s: f32 = 0.0;
      var met_s: f32 = age_s;
      for (var i: u32 = 0u; i < 24u; i = i + 1u) {
        let middle_s: f32 = 0.5 * (before_s + met_s);
        let there: array<f32, 6> = particle_free_path(cfg, solver_code, spawn_off, v0, const_acc, drag_k, middle_s);
        if (particle_met(cfg, flags, has_water, vec3f(there[0u], there[1u], there[2u])) > 0.0) {
          met_s = middle_s;
        } else {
          before_s = middle_s;
        }
      }
      let there: array<f32, 6> = particle_free_path(cfg, solver_code, spawn_off, v0, const_acc, drag_k, met_s);
      let met_z: f32 = select(particle_ground_height(cfg, there[0u], there[1u]), cfg[39u], end_code > 4.5);
      return array<f32, 14>(0.0, end_code, solver_code, there[0u], there[1u], met_z, there[3u], there[4u], there[5u], cover_diam_m, met_s, 0.0, 0.0, 25.0);
    }
  } else {
    var elapsed: f32 = 0.0;
    var steps_run: u32 = 0u;
    let base_k: f32 = max(grav_mag, 0.1) / max(term_speed, 1e-4);
    let quad_c: f32 = max(grav_mag, 0.1) / max(term_speed * term_speed, 1e-6);

    for (var s: u32 = 0u; s < 18u; s = s + 1u) {
      if (elapsed >= age_s) {
        break;
      }
      let goal_end: f32 = select(first_grid_dt_s + f32(s - 1u) * grid_step_s, first_grid_dt_s, s == 0u);
      let next_elapsed: f32 = min(goal_end, age_s);
      let dt: f32 = next_elapsed - elapsed;
      if (dt > 1e-7) {
        steps_run = steps_run + 1u;
        let sample_clock: f32 = born_clock_s + elapsed + 0.5 * dt;
        let wind_here: vec3f = particle_wind_at(pos, sample_clock, cfg, seed);
        let slip: f32 = length(wind_here - vel);
        var step_k: f32 = max(base_k, 1e-3);
        if (quad_drag) {
          step_k = max(quad_c * max(slip, 0.15 * term_speed), 1e-3);
          for (var round: u32 = 0u; round < 2u; round = round + 1u) {
            let kept: f32 = exp(-step_k * dt);
            let settled_slip: f32 = length((const_acc / step_k) * (1.0 - kept) + (vel - wind_here) * kept);
            let early: f32 = (1.0 - kept) / (step_k * dt);
            let mean_slip: f32 = settled_slip + (slip - settled_slip) * early;
            step_k = max(sqrt(step_k * quad_c * max(mean_slip, 0.15 * term_speed)), 1e-3);
          }
        }
        let decay: f32 = exp(-step_k * dt);
        let v_inf: vec3f = wind_here + const_acc / step_k;
        let next_vel: vec3f = v_inf + (vel - v_inf) * decay;
        let next_pos: vec3f = pos + v_inf * dt + (vel - v_inf) * ((1.0 - decay) / step_k);

        let g_z: f32 = particle_ground_height(cfg, next_pos.x, next_pos.y);
        let w_z: f32 = cfg[39u];
        if (!underwater) {
          let hit_water: bool = ends_water && next_pos.z <= w_z && w_z >= g_z;
          let hit_ground: bool = ends_ground && next_pos.z <= g_z;
          if (hit_water || hit_ground) {
            let surf_z: f32 = select(g_z, w_z, hit_water);
            let denom: f32 = max(pos.z - next_pos.z, 1e-5);
            let frac: f32 = clamp((pos.z - surf_z) / denom, 0.0, 1.0);
            let hit_pos: vec3f = pos + (next_pos - pos) * frac;
            let end_code: f32 = select(4.0, 5.0, hit_water);
            return array<f32, 14>(0.0, end_code, solver_code, hit_pos.x, hit_pos.y, surf_z, next_vel.x, next_vel.y, next_vel.z, cover_diam_m, elapsed + frac * dt, 0.0, 0.0, f32(steps_run));
          }
        } else {
          if (ends_water && next_pos.z >= w_z) {
            let denom: f32 = max(next_pos.z - pos.z, 1e-5);
            let frac: f32 = clamp((w_z - pos.z) / denom, 0.0, 1.0);
            let hit_pos: vec3f = pos + (next_pos - pos) * frac;
            return array<f32, 14>(0.0, 5.0, solver_code, hit_pos.x, hit_pos.y, w_z, next_vel.x, next_vel.y, next_vel.z, cover_diam_m, elapsed + frac * dt, 0.0, 0.0, f32(steps_run));
          }
          if (ends_ground && next_pos.z <= g_z) {
            return array<f32, 14>(0.0, 4.0, solver_code, next_pos.x, next_pos.y, g_z, next_vel.x, next_vel.y, next_vel.z, cover_diam_m, elapsed + dt, 0.0, 0.0, f32(steps_run));
          }
        }
        pos = next_pos;
        vel = next_vel;
      }
      elapsed = next_elapsed;
    }
    work_steps = f32(max(steps_run, 1u));
  }

  let flutter_amp: f32 = cfg[17u];
  let flutter_hz: f32 = cfg[18u];
  if (flutter_amp > 1e-5 && flutter_hz > 1e-5) {
    let h3: vec4u = particle_hash4(seed, num_lo, num_hi, 3u);
    let phase0: f32 = PARTICLE_TAU * particle_unit(h3.x);
    let phase1: f32 = PARTICLE_TAU * particle_unit(h3.y);
    let omega_f: f32 = PARTICLE_TAU * flutter_hz;
    let wob: vec3f = vec3f(
      sin(omega_f * age_s + phase0),
      cos(omega_f * 0.87 * age_s + phase1),
      0.0,
    ) * flutter_amp;
    let wob_vel: vec3f = vec3f(
      omega_f * cos(omega_f * age_s + phase0),
      -omega_f * 0.87 * sin(omega_f * 0.87 * age_s + phase1),
      0.0,
    ) * flutter_amp;
    pos = pos + wob;
    vel = vel + wob_vel;
  }

  var kelvin_k: f32 = 0.0;
  var emission_w: f32 = cfg[42u] * stands_for;

  if ((flags & 128u) != 0u && cfg[40u] > 0.0) {
    // source: Lumped thermal capacity C = rho_p * c_p * (d / 6) cooling by Stefan-Boltzmann sigma = 5.670374419184432e-8 W m-2 K-4 and convection h = 60 W m-2 K-1
    kelvin_k = cfg[40u];
    let cool_dt: f32 = age_s / 8.0;
    let heat_cap: f32 = max(rho_p * 950.0 * (single_diam_m / 6.0), 0.05);
    for (var c: u32 = 0u; c < 8u; c = c + 1u) {
      let tk: f32 = kelvin_k * 0.001;
      let rad_loss: f32 = 5.670374419184432e4 * 0.88 * (tk * tk * tk * tk - 0.00707);
      let conv_loss: f32 = 60.0 * max(kelvin_k - 290.0, 0.0);
      kelvin_k = max(kelvin_k - ((rad_loss + conv_loss) * cool_dt) / heat_cap, 290.0);
    }
    let hot_share: f32 = clamp((kelvin_k - 550.0) / max(cfg[40u] - 550.0, 100.0), 0.0, 1.0);
    emission_w = emission_w * hot_share * hot_share;
  }

  if ((flags & 64u) != 0u && cfg[41u] > 1e-3) {
    let h4: vec4u = particle_hash4(seed, num_lo, num_hi, 4u);
    let cycle_u: f32 = fract((born_clock_s + age_s) / cfg[41u] + particle_unit(h4.x)) * cfg[41u];
    let pulse_x: f32 = (cycle_u - 0.22) / 0.11;
    let flash_env: f32 = exp(-pulse_x * pulse_x);
    emission_w = emission_w * flash_env;
  }

  return array<f32, 14>(
    1.0,
    1.0,
    solver_code,
    pos.x,
    pos.y,
    pos.z,
    vel.x,
    vel.y,
    vel.z,
    cover_diam_m,
    own_life_s,
    emission_w,
    kelvin_k,
    work_steps,
  );
}
