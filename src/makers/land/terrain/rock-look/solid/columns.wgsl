// #import ./noise.wgsl

// source: legacy rock-look/rock-look/columns.ts blunt
fn rock_blunt(a: f32, b: f32, r: f32) -> f32 {
  let aa = a + r;
  let bb = b + r;
  let ma = max(aa, 0.0);
  let mb = max(bb, 0.0);
  return min(max(aa, bb), 0.0) + sqrt(ma * ma + mb * mb) - r;
}

fn rock_col_axis(ci: i32, cj: i32, uneven: f32, h_c: u32) -> vec2f {
  let odd = select(0.0, 0.5, (cj & 1) != 0);
  return vec2f(f32(ci) + odd + uneven * (rock_bit(h_c, 0u) - 0.5), (f32(cj) + uneven * (rock_bit(h_c, 10u) - 0.5)) * ROCK_R3);
}

fn rock_col_joint_z(k: i32, pillar_id: u32, piece_h: f32) -> f32 {
  return (f32(k) + 0.8 * (rock_bit(rock_hash_u(u32(k), pillar_id, 5u), 0u) - 0.5)) * piece_h;
}

// source: legacy rock-look/rock-look/columns.ts pillar + one (exact 5x5 Voronoi prism with stepped ball-and-socket top)
fn rock_col_eval_one(
  pos_m: vec3f,
  px_w: f32,
  py_w: f32,
  ci: i32,
  cj: i32,
  h_c: u32,
  reach_z: f32,
  w: f32,
  uneven: f32,
  piece_h: f32,
  open_m: f32,
  worn_m: f32,
  tier_groove_m: f32,
  seed: u32,
  tier_seed: u32,
  own: bool,
  cur_best: f32
) -> array<f32, 7> {
  let axis = rock_col_axis(ci, cj, uneven, h_c);
  let qx = px_w - axis.x * w;
  let qy = py_w - axis.y * w;
  let pillar_id = rock_hash_u(h_c, 1u, 7u);
  let g_lim = reach_z + 0.9 * w * (rock_bit(pillar_id, 0u) - 0.5);
  let k0 = i32(floor(g_lim / piece_h));
  let k_top = select(k0, k0 - 1, rock_col_joint_z(k0, pillar_id, piece_h) > g_lim);
  let top_z = rock_col_joint_z(k_top, pillar_id, piece_h);

  if (!own && pos_m.z - top_z - 0.1 * w > cur_best) {
    return array<f32, 7>(cur_best, 0.0, 0.0, 9.0, 9.0, 0.0, 0.0);
  }

  let bow = 0.10 * (rock_bit(pillar_id, 20u) - 0.35);
  let cap = pos_m.z - top_z - bow * (0.25 * w * w - qx * qx - qy * qy) / w;
  if (cap > cur_best) {
    return array<f32, 7>(cur_best, 0.0, 0.0, 9.0, 9.0, 0.0, 0.0);
  }

  var edge_max: f32 = -9e9;
  var edge_second: f32 = -9e9;
  var face_idx: u32 = 0u;
  for (var db: i32 = -2; db <= 2; db++) {
    for (var da: i32 = -2; da <= 2; da++) {
      if (da == 0 && db == 0) {
        continue;
      }
      let ni = ci + da;
      let nj = cj + db;
      let to = (rock_col_axis(ni, nj, uneven, rock_hash2(ni, nj, tier_seed)) - axis) * w;
      let dx = to.x;
      let dy = to.y;
      let nd = sqrt(dx * dx + dy * dy);
      if (nd < 1e-5) {
        continue;
      }
      let d_plane = (qx * dx + qy * dy) / nd - 0.5 * nd;
      if (d_plane > edge_max) {
        edge_second = edge_max;
        edge_max = d_plane;
        face_idx = u32((db + 2) * 5 + (da + 2));
      } else if (d_plane > edge_second) {
        edge_second = d_plane;
      }
    }
  }

  let plain = max(edge_max, cap);
  if (plain > cur_best) {
    return array<f32, 7>(cur_best, 0.0, 0.0, 9.0, 9.0, 0.0, 0.0);
  }
  if (plain > 0.16 * w) {
    return array<f32, 7>(plain, 0.0, f32(pillar_id & 16777215u), max(0.0, -edge_max), 9.0, f32(face_idx), 1.0);
  }

  var zj: f32 = 9.0;
  var pc: i32 = 0;
  for (var q: i32 = 0; q < 24; q++) {
    let zq = rock_col_joint_z(k_top - q, pillar_id, piece_h);
    let dt = abs(pos_m.z - zq);
    if (dt < zj) {
      zj = dt;
    }
    if (pos_m.z < zq) {
      pc = q;
    } else {
      break;
    }
  }

  let h1 = rock_hash_u(pillar_id, u32(pc), 9u);
  let b0 = rock_bit(h1, 0u);
  let chip = 0.10 + 1.3 * b0 * b0 * b0;
  let r_wear = worn_m * (0.6 + 0.8 * rock_bit(h1, 10u));
  let r_edge = worn_m * 1.6;
  let edge_m = max(0.0, r_edge - abs(edge_max - edge_second)) / max(r_edge, 1e-4);
  let b3 = rock_bit(h1, 3u);
  let t_j = zj / (0.05 * w);
  var side_d = edge_max + 0.5 * open_m + 0.010 * w * (rock_bit(h1, 20u) - 0.5)
    + 0.25 * edge_m * edge_m * r_edge
    + (0.10 + 0.25 * b3 * b3 * b3) * r_wear * exp(-zj / max(0.5 * r_wear, 1e-4))
    + tier_groove_m;
  if (t_j < 2.5) {
    let chip_n = 0.5 + rock_noise3(pos_m.x / 0.09, pos_m.y / 0.09, pos_m.z / 0.09, seed + 5u) * 0.35
      + rock_noise3(pos_m.x / 0.03, pos_m.y / 0.03, pos_m.z / 0.03, seed + 6u) * 0.15;
    side_d += chip_n * chip * 0.055 * w * exp(-t_j * t_j);
  }
  var cap_r = r_wear * 0.7;
  if (abs(side_d - cap) < 3.0 * r_wear) {
    cap_r = r_wear * (0.7 + 0.8 * max(0.0, 0.5 + 0.6 * rock_noise3(pos_m.x / 0.11, pos_m.y / 0.11, pos_m.z / 0.11, seed + 7u)));
  }
  let d_final = rock_blunt(side_d, cap, cap_r);
  if (d_final < cur_best) {
    return array<f32, 7>(d_final, f32(h1 & 16777215u), f32(pillar_id & 16777215u), max(0.0, -edge_max), zj, f32(face_idx), 1.0);
  }
  return array<f32, 7>(cur_best, 0.0, 0.0, 9.0, 9.0, 0.0, 0.0);
}

// source: legacy rock-look/rock-look/columns.ts close-up surface facets & 3-octave roughness
fn rock_col_surface_detail(pos_m: vec3f, d_in: f32, pixel_m: f32, seed: u32) -> f32 {
  var d_val = d_in;
  if (d_val < 0.04) {
    let env = rock_step(0.04, 0.025, d_val);
    var add_d: f32 = 0.0;
    if (pixel_m < 0.04) {
      add_d += rock_facets3(pos_m.x, pos_m.y, pos_m.z, 0.20, 0.07, seed + 20u, 0.15);
    }
    if (pixel_m < 0.015) {
      add_d += rock_facets3(pos_m.x, pos_m.y, pos_m.z, 0.055, 0.05, seed + 21u, 0.15);
    }
    var l_n: f32 = 0.09;
    var am_n: f32 = 0.0011;
    for (var q: i32 = 0; q < 3; q++) {
      if (l_n <= 3.0 * pixel_m) {
        break;
      }
      add_d += am_n * rock_noise3(pos_m.x / l_n, pos_m.y / l_n + f32(q) * 3.0, pos_m.z / l_n, seed + 22u + u32(q));
      l_n *= 0.45;
      am_n *= 0.55;
    }
    d_val += env * add_d;
  }
  return d_val;
}

// source: legacy rock-look/rock-look/columns.ts columns, over the outline its caller gives as fn rock_field_outline(p: vec3f) -> f32
// source: measured against steps of an eighth of a pixel: at 0.6 as many pixels agree as at 0.36, at 0.9 a tenth no longer do
const ROCK_COLUMN_STEP: f32 = 0.6;

fn rock_columns_eval(pos_m: vec3f, pixel_m: f32, rec: array<f32, 32>) -> array<f32, 12> {
  let seed = u32(rec[0]);
  let open_m = rec[14];
  let worn_m = rec[15];
  let w = max(rec[18], 0.05);
  let uneven = rec[19];
  let piece_h = max(rec[20], 0.4) * w;
  let tier_m = rec[21];

  let far_blend = rock_step(0.32, 0.68, pixel_m / w);
  let err_bound = (0.35 + 0.50 * far_blend) * w;
  let o_here = rock_field_outline(pos_m);
  if (far_blend >= 1.0) {
    return array<f32, 12>(o_here, abs(o_here) * 0.35, err_bound, 0.0, 0.0, 0.78, 0.5, 9.0, w, 0.0, 0.0, 1.0);
  }
  let over = o_here - 1.1 * w;
  if (over > w) {
    let d_far = 0.8 * over;
    return array<f32, 12>(d_far, d_far * 0.39, err_bound, 0.0, 0.0, 0.78, 0.5, 9.0, w, 0.0, 0.0, 1.0);
  }

  let tier_seed = seed;
  var tier_bend_m: f32 = 0.0;
  var tier_groove_m: f32 = 0.0;
  if (tier_m > 1.0) {
    let t_coord = pos_m.z / tier_m + 0.16 * rock_noise2(pos_m.x / (tier_m * 4.0), pos_m.y / (tier_m * 4.0), seed + 83u);
    let tier_idx = rock_stretch(t_coord, seed + 89u, 0.42);
    let t_lo = rock_line(tier_idx, seed + 89u, 0.42) * tier_m;
    let t_hi = rock_line(tier_idx + 1, seed + 89u, 0.42) * tier_m;
    let tz = t_coord * tier_m;
    let t_span = max(t_hi - t_lo, 0.1);
    let t_edge = min(tz - t_lo, t_hi - tz);
    let t_frac = clamp((tz - t_lo) / t_span, 0.0, 1.0);
    tier_bend_m = select(0.14, 0.0, (tier_idx & 1) == 0) * t_span * 0.25 * sin(ROCK_PI * t_frac);
    tier_groove_m = 0.18 * w * exp(-max(t_edge, 0.0) / max(0.28 * w, 0.05));
  }

  let lean_amp = 0.05 * w;
  let px_w = pos_m.x + tier_bend_m + lean_amp * rock_noise2(pos_m.z / (5.0 * w), pos_m.y / (9.0 * w), tier_seed + 3u);
  let py_w = pos_m.y + lean_amp * rock_noise2(pos_m.z / (5.0 * w), pos_m.x / (9.0 * w) + 9.0, tier_seed + 4u);
  let u_grid = px_w / w;
  let v_grid = py_w / (w * ROCK_R3);
  let j0 = i32(floor(v_grid + 0.5));
  var bi: i32 = 0;
  var bj: i32 = j0;
  var near_sq: f32 = 1e9;
  for (var db: i32 = -1; db <= 1; db++) {
    let jj = j0 + db;
    let odd = select(0.0, 0.5, (jj & 1) != 0);
    let i0 = i32(floor(u_grid - odd + 0.5));
    for (var da: i32 = -1; da <= 1; da++) {
      let ii = i0 + da;
      let axis = rock_col_axis(ii, jj, uneven, rock_hash2(ii, jj, tier_seed));
      let dx = axis.x - u_grid;
      let dy = axis.y - py_w / w;
      let d2 = dx * dx + dy * dy;
      if (d2 < near_sq) {
        near_sq = d2;
        bi = ii;
        bj = jj;
      }
    }
  }

  // source: legacy rock-look/rock-look/columns.ts pillar, the top follows the height of the ground over the axis; the outline is a distance, which a rise of one metre changes by less on a steeper wall
  let rise = 1.0 / max((rock_field_outline(pos_m + vec3f(0.0, 0.0, w)) - o_here) / w, 0.14);
  var best: f32 = 9e9;
  var hit_id: f32 = 0.0;
  var hit_pillar: f32 = 0.0;
  var hit_side: f32 = 9.0;
  var hit_joint: f32 = 9.0;
  var hit_face: f32 = 0.0;
  for (var n_ord: i32 = 0; n_ord < 9; n_ord++) {
    let na = select(select(select(-1, 1, n_ord == 1 || n_ord == 5 || n_ord == 8), 0, n_ord == 0 || n_ord == 3 || n_ord == 4), -1, n_ord == 2 || n_ord == 6 || n_ord == 7);
    let nb = select(select(-1, 1, n_ord == 4 || n_ord == 7 || n_ord == 8), 0, n_ord <= 2);
    let ci = bi + na;
    let cj = bj + nb;
    let h_c = rock_hash2(ci, cj, tier_seed);
    let axis_m = rock_col_axis(ci, cj, uneven, h_c) * w;
    if (length(vec2f(px_w, py_w) - axis_m) - 0.85 * w > best) {
      continue;
    }
    let reach_z = pos_m.z - rise * rock_field_outline(vec3f(axis_m, pos_m.z));
    let r = rock_col_eval_one(pos_m, px_w, py_w, ci, cj, h_c, reach_z, w, uneven, piece_h, open_m, worn_m, tier_groove_m, seed, tier_seed, n_ord == 0, best);
    if (r[6] > 0.5) {
      best = r[0];
      hit_id = r[1];
      hit_pillar = r[2];
      hit_side = r[3];
      hit_joint = r[4];
      hit_face = r[5];
    }
  }
  let d_val = rock_col_surface_detail(pos_m, best, pixel_m, seed);
  let d_scaled = mix(d_val * 0.8, o_here, far_blend);
  return array<f32, 12>(
    d_scaled,
    abs(d_scaled) * ROCK_COLUMN_STEP,
    err_bound,
    hit_id,
    hit_pillar,
    0.78,
    0.5,
    min(hit_side, hit_joint),
    hit_joint,
    0.0,
    hit_face,
    1.0
  );
}
