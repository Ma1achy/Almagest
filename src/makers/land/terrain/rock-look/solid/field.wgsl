// #import ./columns.wgsl
// #import ./blocks-field.wgsl
// #import ./crag-field.wgsl
// #import ./boulders.wgsl

// source: unified solid law over a caller-supplied volumetric outline fn rock_field_outline(p: vec3f) -> f32
fn rock_columns_field_eval(pos_m: vec3f, pixel_m: f32, rec: array<f32, 32>) -> array<f32, 12> {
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
    return array<f32, 12>(o_here, max(abs(o_here) * 0.7, 0.0), err_bound, 0.0, 0.0, 0.78, 0.5, 9.0, 9.0, 0.0, 0.0, 1.0);
  }
  let over = o_here - 1.1 * w;
  if (over > w) {
    let d_far = 0.8 * over;
    return array<f32, 12>(d_far, d_far * 0.78, err_bound, 0.0, 0.0, 0.78, 0.5, 9.0, 9.0, 0.0, 0.0, 1.0);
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
      let dx = rock_col_px(ii, jj, uneven, tier_seed) - u_grid;
      let dy = rock_col_py(ii, jj, uneven, tier_seed) - py_w / w;
      let d2 = dx * dx + dy * dy;
      if (d2 < near_sq) {
        near_sq = d2;
        bi = ii;
        bj = jj;
      }
    }
  }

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
    let px_c = rock_col_px(ci, cj, uneven, tier_seed) * w;
    let py_c = rock_col_py(ci, cj, uneven, tier_seed) * w;
    let reach_z = pos_m.z - rock_field_outline(vec3f(px_c, py_c, pos_m.z));
    let r = rock_col_eval_one(pos_m, px_w, py_w, ci, cj, reach_z, w, uneven, piece_h, open_m, worn_m, tier_groove_m, seed, tier_seed, n_ord == 0, best);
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
    max(abs(d_scaled) * 0.72, 0.0),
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

fn rock_solid_field_eval(pos_m: vec3f, pixel_m: f32, rec: array<f32, 32>) -> array<f32, 12> {
  if (rec[18] > 0.001) {
    return rock_columns_field_eval(pos_m, pixel_m, rec);
  }
  let crag_share = clamp(rec[24], 0.0, 1.0);
  if (crag_share >= 0.99) {
    return rock_crag_field_eval(pos_m, pixel_m, rec);
  }
  return rock_blocks_field_eval(pos_m, pixel_m, rec);
}
