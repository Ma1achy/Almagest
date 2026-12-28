const MOTION_PI: f32 = 3.14159265;
const MOTION_TAU: f32 = 6.28318531;
const MOTION_HALF_PI: f32 = 1.57079633;

// source: src/core/math/det.ts, Taylor series on [-pi/4, pi/4] from + - * / floor alone.
fn motion_sin(angle_rad: f32) -> f32 {
  let turns = angle_rad / MOTION_TAU;
  let u = turns - floor(turns);
  let q = i32(floor(u * 4.0 + 0.5));
  let x = (u - f32(q) * 0.25) * MOTION_TAU;
  let z = x * x;
  let s = x * (1.0 + z * (-0.16666667 + z * (0.0083333338 + z * (-0.00019841270 + z * 0.0000027557319))));
  let c = 1.0 + z * (-0.5 + z * (0.041666668 + z * (-0.0013888889 + z * 0.000024801588)));
  if (q == 0 || q == 4) {
    return s;
  } else if (q == 1) {
    return c;
  } else if (q == 2) {
    return -s;
  }
  return -c;
}

fn motion_cos(angle_rad: f32) -> f32 {
  return motion_sin(angle_rad + MOTION_HALF_PI);
}

// source: src/core/math/det.ts, range reduction by ln(2) and 7th-order Taylor polynomial.
fn motion_exp(x_raw: f32) -> f32 {
  let x = clamp(x_raw, -80.0, 80.0);
  let k = i32(floor(x * 1.44269504 + 0.5));
  let r = (x - f32(k) * 0.69314718) - f32(k) * 1.9082149e-10;
  let poly = 1.0 + r * (1.0 + r * (0.5 + r * (0.16666667 + r * (0.041666668 + r * (0.0083333338 + r * 0.0013888889)))));
  var scale: f32 = 1.0;
  var base: f32 = select(0.5, 2.0, k >= 0);
  var rem: i32 = abs(k);
  for (var b: i32 = 0; b < 7; b++) {
    if ((rem % 2) == 1) {
      scale = scale * base;
    }
    base = base * base;
    rem = rem / 2;
  }
  return poly * scale;
}

// source: src/core/math/det.ts, Padé/atanh series ln(m) = 2 s (1 + s^2/3 + s^4/5 + ...), s = (m-1)/(m+1).
fn motion_ln(x_raw: f32) -> f32 {
  var m: f32 = max(x_raw, 1e-30);
  var k: i32 = 0;
  for (var i: i32 = 0; i < 64; i++) {
    if (m > 1.41421356) {
      m = m * 0.5;
      k = k + 1;
    } else if (m < 0.70710678) {
      m = m * 2.0;
      k = k - 1;
    }
  }
  let s = (m - 1.0) / (m + 1.0);
  let z = s * s;
  let series = 1.0 + z * (0.33333334 + z * (0.2 + z * (0.14285715 + z * (0.11111111 + z * 0.09090909))));
  return f32(k) * 0.69314718 + 2.0 * s * series;
}

fn motion_pow(x: f32, exponent: f32) -> f32 {
  if (x <= 0.0) {
    return 0.0;
  }
  return motion_exp(exponent * motion_ln(x));
}

// source: OLD-exact-minds det.rs, half-angle argument reduction twice then odd Taylor series.
fn motion_atan(x: f32) -> f32 {
  let a = abs(x);
  let over = a > 1.0;
  var y: f32 = select(a, 1.0 / max(a, 1e-12), over);
  for (var i: i32 = 0; i < 2; i++) {
    y = y / (1.0 + sqrt(1.0 + y * y));
  }
  let z = y * y;
  let p = 1.0 + z * (-0.33333334 + z * (0.2 + z * (-0.14285715 + z * 0.11111111)));
  let r0 = 4.0 * y * p;
  let r = select(r0, MOTION_HALF_PI - r0, over);
  return select(r, -r, x < 0.0);
}

fn motion_atan2(y: f32, x: f32) -> f32 {
  if (x == 0.0 && y == 0.0) {
    return 0.0;
  }
  if (abs(x) >= abs(y)) {
    let r = motion_atan(y / x);
    if (x > 0.0) {
      return r;
    }
    return select(r - MOTION_PI, r + MOTION_PI, y >= 0.0);
  }
  let r = motion_atan(x / y);
  return select(-MOTION_HALF_PI - r, MOTION_HALF_PI - r, y > 0.0);
}

fn motion_acos(x: f32) -> f32 {
  let c = clamp(x, -1.0, 1.0);
  return motion_atan2(sqrt(max(0.0, 1.0 - c * c)), c);
}

fn motion_step3(lo: f32, hi: f32, x: f32) -> f32 {
  let t = clamp((x - lo) / max(hi - lo, 1e-9), 0.0, 1.0);
  return t * t * (3.0 - 2.0 * t);
}

fn vec_cross(a: vec3f, b: vec3f) -> vec3f {
  return vec3f(a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x);
}

fn quat_mul(a: vec4f, b: vec4f) -> vec4f {
  return vec4f(
    a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y,
    a.w * b.y - a.x * b.z + a.y * b.w + a.z * b.x,
    a.w * b.z + a.x * b.y - a.y * b.x + a.z * b.w,
    a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z
  );
}

fn quat_turn(v: vec3f, q: vec4f) -> vec3f {
  let t = 2.0 * vec_cross(q.xyz, v);
  return v + q.w * t + vec_cross(q.xyz, t);
}

fn quat_axis_angle(axis: vec3f, angle_rad: f32) -> vec4f {
  let len_a = length(axis);
  if (len_a < 1e-9) {
    return vec4f(0.0, 0.0, 0.0, 1.0);
  }
  let half = 0.5 * angle_rad;
  let u = axis / len_a;
  return vec4f(u * motion_sin(half), motion_cos(half));
}

fn quat_arc(dir_a: vec3f, dir_b: vec3f) -> vec4f {
  let len_a = length(dir_a);
  let len_b = length(dir_b);
  if (len_a < 1e-9 || len_b < 1e-9) {
    return vec4f(0.0, 0.0, 0.0, 1.0);
  }
  let a = dir_a / len_a;
  let b = dir_b / len_b;
  let cr = vec_cross(a, b);
  let s = length(cr);
  let d = dot(a, b);
  if (s < 1e-7) {
    if (d >= 0.0) {
      return vec4f(0.0, 0.0, 0.0, 1.0);
    }
    let ortho = select(vec_cross(a, vec3f(0.0, 1.0, 0.0)), vec_cross(a, vec3f(1.0, 0.0, 0.0)), abs(a.x) < 0.9);
    return quat_axis_angle(ortho, MOTION_PI);
  }
  return quat_axis_angle(cr / s, motion_atan2(s, d));
}

// source: Alexander & Jayes 1983, J. Zool. 201:135 — stride/h = 2.4 Fr^0.34, walk duty 0.52 Fr^-0.14, walk-run transition Fr ~ 0.5.
fn froude_gait(speed_mps: f32, hip_m: f32, gravity_mps2: f32, can_gallop: f32) -> array<f32, 5> {
  let h = max(hip_m, 0.02);
  let g = max(gravity_mps2, 0.05);
  let fr = max((speed_mps * speed_mps) / (g * h), 1e-6);
  let run_share = motion_step3(0.38, 0.72, fr);
  let gallop_share = can_gallop * motion_step3(2.0, 3.0, fr);
  let stride_m = 2.4 * h * max(motion_pow(fr, 0.34), 0.14) * (1.0 + 0.10 * gallop_share);
  let walk_duty = min(0.52 * motion_pow(fr, -0.14), 0.78);
  let run_duty = 0.48 * motion_pow(fr, -0.24);
  let raw_duty = walk_duty + (run_duty - walk_duty) * run_share;
  let duty = clamp(min(raw_duty, 1.22 * h / max(stride_m, 1e-4)), 0.12, 0.85);
  return array<f32, 5>(fr, stride_m, duty, run_share, gallop_share);
}

// source: Wilson 1966, Ann. Rev. Entomol. 11:103 (metachronal wave lag = 1 - duty); Alexander 1984 (quadruped walk/trot/gallop).
fn leg_phase_lag(pair_idx: i32, pair_count: i32, side: f32, duty: f32, run_share: f32, gallop_share: f32) -> f32 {
  let half = select(0.5, 0.0, side >= 0.0);
  var raw: f32 = half;
  if (pair_count <= 1) {
    raw = select(half, 0.0, side == 0.0);
  } else if (pair_count == 2) {
    let along = f32(pair_idx) * (0.22 + 0.28 * run_share);
    let walk_trot = along + half;
    var gal: f32 = 0.62;
    if (pair_idx == 0) {
      gal = select(0.10, 0.0, side >= 0.0);
    } else if (side >= 0.0) {
      gal = 0.52;
    }
    raw = walk_trot + (gal - walk_trot) * gallop_share;
  } else {
    let wave = clamp(1.0 - duty, 0.12, 0.5);
    raw = f32(pair_idx) * wave + half;
  }
  return raw;
}

// source: Alexander & Jayes 1983; Geyer, Seyfarth & Blickhan 2006, Proc. R. Soc. B 273:2861 (double-humped walk vs single-humped run force).
fn stance_push(stance_u: f32, run_share: f32) -> f32 {
  if (stance_u <= 0.0 || stance_u >= 1.0) {
    return 0.0;
  }
  let q = 0.38 - 0.44 * run_share;
  let num = max(0.0, motion_sin(MOTION_PI * stance_u) + q * motion_sin(3.0 * MOTION_PI * stance_u));
  let mean_val = (2.0 / MOTION_PI) * (1.0 + q / 3.0);
  return num / max(mean_val, 1e-4);
}

// source: Bainbridge 1958, J. Exp. Biol. 35:109; Lighthill 1960 (anguilliform to carangiform body wave).
fn swim_wave(along_u: f32, phase_u: f32, power: f32, turn_bias: f32, eel_share: f32) -> f32 {
  let carang = 0.02 - 0.0825 * along_u + 0.1625 * along_u * along_u;
  let anguil = 0.02 + 0.08 * along_u;
  let amp = carang + (anguil - carang) * eel_share;
  let k = 0.95 + 0.65 * eel_share;
  let bend_scale = select(0.6, 1.0, along_u > 0.35);
  let dx = along_u - 0.35;
  return power * amp * motion_sin(MOTION_TAU * (along_u * k - phase_u)) + turn_bias * 0.5 * dx * dx * bend_scale;
}

// source: Pennycuick 2008, Modelling the Flying Bird, ch. 3 — wingbeat frequency f ~ m^(3/8) g^(1/2) b^(-23/24) S^(-1/3) rho^(-3/8).
fn wing_beat_hz(mass_kg: f32, gravity_mps2: f32, span_m: f32, area_m2: f32, air_density_kg_m3: f32) -> f32 {
  return motion_pow(max(mass_kg, 1e-4), 0.375)
    * sqrt(max(gravity_mps2, 0.05))
    * motion_pow(max(span_m, 0.02), -0.9583333)
    * motion_pow(max(area_m2, 1e-4), -0.33333334)
    * motion_pow(max(air_density_kg_m3, 0.01), -0.375);
}

// source: |r0 + R(t) r1|^2 = |r0|^2 + |r1|^2 + 2 (along + b cos t + c sin t) for a turn t of r1 about hinge_axis; longest at atan2(c, b).
fn hinge_terms(r0_m: vec3f, r1_m: vec3f, hinge_axis: vec3f) -> vec3f {
  let along = dot(r0_m, hinge_axis) * dot(r1_m, hinge_axis);
  return vec3f(along, dot(r0_m, r1_m) - along, dot(r0_m, vec_cross(hinge_axis, r1_m)));
}

fn turn_between(angle_rad: f32, lo_rad: f32, hi_rad: f32) -> bool {
  return angle_rad >= lo_rad && angle_rad <= hi_rad;
}

fn wrap_turn(angle_rad: f32) -> f32 {
  return angle_rad - MOTION_TAU * floor((angle_rad + MOTION_PI) / MOTION_TAU);
}

fn hinge_reach(r0_m: vec3f, r1_m: vec3f, hinge_axis: vec3f, lo_rad: f32, hi_rad: f32) -> vec2f {
  let terms = hinge_terms(r0_m, r1_m, hinge_axis);
  let swing = sqrt(terms.y * terms.y + terms.z * terms.z);
  let straight = motion_atan2(terms.z, terms.y);
  let at_lo = terms.y * motion_cos(lo_rad) + terms.z * motion_sin(lo_rad);
  let at_hi = terms.y * motion_cos(hi_rad) + terms.z * motion_sin(hi_rad);
  let longest = select(max(at_lo, at_hi), swing, turn_between(straight, lo_rad, hi_rad));
  let shortest = select(min(at_lo, at_hi), -swing, turn_between(wrap_turn(straight + MOTION_PI), lo_rad, hi_rad));
  let base = dot(r0_m, r0_m) + dot(r1_m, r1_m) + 2.0 * terms.x;
  return vec2f(sqrt(max(base + 2.0 * shortest, 0.0)), sqrt(max(base + 2.0 * longest, 0.0)));
}

fn hinged_limb(r0_m: vec3f, r1_m: vec3f, hinge_axis: vec3f, lo_rad: f32, hi_rad: f32, goal_m: vec3f) -> array<f32, 6> {
  let terms = hinge_terms(r0_m, r1_m, hinge_axis);
  let swing = max(sqrt(terms.y * terms.y + terms.z * terms.z), 1e-9);
  let straight = motion_atan2(terms.z, terms.y);
  let reach = hinge_reach(r0_m, r1_m, hinge_axis, lo_rad, hi_rad);
  let wanted_m = length(goal_m);
  let far_m = clamp(wanted_m, reach.x, reach.y);
  let fold = motion_acos((0.5 * (far_m * far_m - dot(r0_m, r0_m) - dot(r1_m, r1_m)) - terms.x) / swing);
  let one = wrap_turn(straight + fold);
  let other = wrap_turn(straight - fold);
  let one_off = max(max(lo_rad - one, one - hi_rad), 0.0);
  let other_off = max(max(lo_rad - other, other - hi_rad), 0.0);
  let roomier = select(min(one, other), max(one, other), lo_rad + hi_rad >= 0.0);
  let nearer = select(other, one, one_off < other_off);
  let turn_rad = clamp(select(nearer, roomier, abs(one_off - other_off) < 1e-6), lo_rad, hi_rad);
  let chord_m = r0_m + quat_turn(r1_m, quat_axis_angle(hinge_axis, turn_rad));
  let hip = quat_arc(chord_m, goal_m);
  return array<f32, 6>(turn_rad, hip.x, hip.y, hip.z, hip.w, abs(wanted_m - length(chord_m)));
}

// source: steady-state frequency response of x'' + 2 zeta w0 x' + w0^2 x = w0^2 cos(w t): gain and phase lag (rad).
fn oscillator_response(drive_rad_s: f32, natural_hz: f32, damping_ratio: f32) -> vec2f {
  let w0 = max(MOTION_TAU * natural_hz, 1e-4);
  let r = drive_rad_s / w0;
  let a = 1.0 - r * r;
  let b = 2.0 * max(damping_ratio, 0.01) * r;
  return vec2f(1.0 / max(sqrt(a * a + b * b), 1e-5), motion_atan2(b, a));
}

// source: Moore & Maguire 2004, Can. J. For. Res. 34:1453 — natural sway frequency of trees from trunk diameter and height.
fn tree_sway_hz(diameter_m: f32, height_m: f32) -> f32 {
  return 0.095 + 3.44 * (100.0 * max(diameter_m, 0.002)) / max(height_m * height_m, 0.01);
}

// source: Vogel 1989, J. Exp. Bot. 40:941 — drag reconfiguration of foliage in wind.
fn vogel_wind_push(vel_mps: vec3f) -> vec3f {
  let s = length(vel_mps);
  return vel_mps * (s / (1.0 + s / 14.0));
}

fn pack_engine_joint(turn_q: vec4f, rest_pivot_m: vec3f, world_pivot_m: vec3f, size_scale: f32) -> array<f32, 8> {
  let turned_pivot = quat_turn(rest_pivot_m, turn_q);
  let at_m = world_pivot_m - turned_pivot * size_scale;
  return array<f32, 8>(turn_q.x, turn_q.y, turn_q.z, turn_q.w, at_m.x, at_m.y, at_m.z, size_scale);
}

fn pose_limb_joints(
  root_pos_m: vec3f,
  root_quat: vec4f,
  hip_rest_m: vec3f,
  thigh_rest_vec_m: vec3f,
  shin_rest_vec_m: vec3f,
  goal_pos_m: vec3f,
  hinge_axis: vec3f,
  hinge_limits_rad: vec2f
) -> array<f32, 16> {
  let hip_world_m = root_pos_m + quat_turn(hip_rest_m, root_quat);
  let goal_m = quat_turn(goal_pos_m - hip_world_m, vec4f(-root_quat.xyz, root_quat.w));
  let limb = hinged_limb(thigh_rest_vec_m, shin_rest_vec_m, hinge_axis, hinge_limits_rad.x, hinge_limits_rad.y, goal_m);
  let q_upper = quat_mul(root_quat, vec4f(limb[1], limb[2], limb[3], limb[4]));
  let q_lower = quat_mul(q_upper, quat_axis_angle(hinge_axis, limb[0]));
  let knee_world_m = hip_world_m + quat_turn(thigh_rest_vec_m, q_upper);
  let j0 = pack_engine_joint(q_upper, hip_rest_m, hip_world_m, 1.0);
  let j1 = pack_engine_joint(q_lower, hip_rest_m + thigh_rest_vec_m, knee_world_m, 1.0);
  return array<f32, 16>(
    j0[0], j0[1], j0[2], j0[3], j0[4], j0[5], j0[6], j0[7],
    j1[0], j1[1], j1[2], j1[3], j1[4], j1[5], j1[6], j1[7]
  );
}

fn pose_sway_joint(
  anchor_world_m: vec3f,
  rest_pivot_m: vec3f,
  diameter_m: f32,
  height_m: f32,
  wind_mean_mps: vec3f,
  gust_amp_mps: vec3f,
  gust_omega_rad_s: f32,
  gust_phase_rad: f32,
  damping_ratio: f32,
  compliance: f32,
  max_bend_rad: f32
) -> array<f32, 8> {
  let hz = tree_sway_hz(diameter_m, height_m);
  let resp = oscillator_response(gust_omega_rad_s, hz, damping_ratio);
  let gain = min(resp.x, 12.0);
  let felt = wind_mean_mps + gust_amp_mps * (gain * motion_cos(gust_phase_rad - resp.y));
  let push = vogel_wind_push(felt);
  let torque_axis = vec3f(-push.y, push.x, 0.0);
  let bend_rad = min(length(torque_axis) * compliance, max_bend_rad);
  let q = quat_axis_angle(torque_axis, bend_rad);
  return pack_engine_joint(q, rest_pivot_m, anchor_world_m, 1.0);
}
