// #import ./cliff.wgsl
// #import ./wall.wgsl

const STONE_OCTAVES = 14u;

struct StoneInstance {
  present: bool,
  center_m: vec3f,
  size_m: f32,
  radius_m: f32,
  tall_m: f32,
  axes: vec3f,
  yaw: f32,
  tilt: vec2f,
  seed: u32,
  ochre: f32,
  tone: f32,
  pick_b: f32,
}

// source: Golombek et al. 2021, cumulative rock cover F_k(D) = k * exp(-(1.79 + 0.152 / k) * D)
fn golombek_cover(d_m: f32, k_total: f32) -> f32 {
  let k = clamp(k_total, 0.002, 0.65);
  let q = 1.79 + 0.152 / k;
  return k * exp(-q * max(d_m, 0.0));
}

// source: photo-real/src/valley.rs (stones), 0.62x step per octave from 6.5 m boulders down to 1.3 cm pebbles
fn stone_octave_diam(oct: u32, scale_k: f32) -> f32 {
  let diams = array<f32, 14>(6.50, 4.03, 2.50, 1.55, 0.96, 0.60, 0.37, 0.23, 0.142, 0.088, 0.055, 0.034, 0.021, 0.013);
  return clamp(scale_k * diams[oct], 0.012, 7.5);
}

// source: Verdian et al. 2021, talus median block size tracks cliff joint spacing
fn coupled_stone_scale(scree: f32) -> f32 {
  let joint_link = clamp(cfg.rockJoints.x * 0.010, 0.06, 0.36);
  let base_mid = mix(cfg.stoneParams.y, max(cfg.stoneParams.y, joint_link), scree * 0.50);
  return max(base_mid, 0.03) / 0.14;
}

// source: photo-real/src/valley.rs (stones), broad size cover around median plus Golombek tail
fn stone_octave_prob(dd_m: f32, mid_m: f32, rub: f32) -> f32 {
  let l = log(max(dd_m, 1e-4) / max(mid_m, 0.02));
  let tail = select(exp(l * 0.16), exp(-l * 1.15), l > 0.0);
  let sh = max(rub, 0.0) * 0.30 * tail;
  return clamp(sh * (4.0 / 0.55), 0.0, 0.80);
}

fn local_stone_rub(world_p: vec3f, page: PageData) -> f32 {
  let density = cfg.stoneParams.x;
  if (density <= 0.001) { return 0.0; }
  let seed = cfg.atlasInfo.w;
  let wide = pr_gn(vec3f(world_p.x / 45.0, world_p.y / 45.0, 0.5), seed + 13u)
    + 0.5 * pr_gn(vec3f(world_p.x / 14.0, world_p.y / 14.0, 0.5), seed + 14u);
  let fine = pr_gn(vec3f(world_p.x / 5.5, world_p.y / 5.5, 0.5), seed + 17u);
  if (page.albedo_w > 0.95) {
    if (page.rubble <= 0.005 || page.water_depth_m > 0.05) { return 0.0; }
    let rub_p = page.rubble * (0.85 + 0.25 * wide + 0.20 * fine);
    return clamp(density * rub_p * (1.0 - 0.90 * page.rock) * (1.0 - 0.85 * page.snow), 0.0, 1.0);
  }
  let rub_base = select(
    0.22 + 0.45 * page.scree - 0.12 * page.turf + 0.17 * wide + 0.16 * fine + 0.28 * page.rubble,
    page.rubble + 0.17 * wide + 0.16 * fine,
    sd_wall_count() > 0u,
  );
  let snow_mod = select(
    1.0,
    0.22 * pr_sm(0.12, 0.55, pr_gn(vec3f(world_p.x / 7.0, world_p.y / 12.0, 0.5), seed + 38u) + 0.35 * pr_gn(vec3f(world_p.x * 0.45, world_p.y * 0.45, 0.5), seed + 39u)),
    page.snow > 0.15,
  );
  return clamp(density * rub_base * snow_mod * (1.0 - 0.90 * page.rock), 0.0, 1.0);
}

fn local_stone_mid(world_p: vec3f, page: PageData) -> f32 {
  let seed = cfg.atlasInfo.w;
  let wide = pr_gn(vec3f(world_p.x / 45.0, world_p.y / 45.0, 0.5), seed + 13u)
    + 0.5 * pr_gn(vec3f(world_p.x / 14.0, world_p.y / 14.0, 0.5), seed + 14u);
  let base_mid = select(
    cfg.stoneParams.y * (0.72 + 1.15 * page.scree),
    0.10 + page.scree * 0.34,
    sd_wall_count() > 0u,
  );
  return clamp(base_mid * exp(1.05 * pr_gn(vec3f(world_p.x / 8.0, world_p.y / 8.0, 0.5), seed + 18u) + 0.55 * wide), 0.03, 1.6);
}

fn stone_at_cell(
  ix: i32,
  iy: i32,
  oct: u32,
  dd_m: f32,
  cell_m: f32,
  ground_h: f32,
  grad_xy: vec2f,
  rub: f32,
  mid_m: f32,
) -> StoneInstance {
  let h = pr_hash(ix, iy, i32(oct), cfg.atlasInfo.w + 77u);
  let q = pr_bit(h, 3u);
  if (q > 0.80) {
    return StoneInstance(false, vec3f(0.0), 0.0, 0.0, 0.0, vec3f(1.0), 0.0, vec2f(0.0), h, 0.0, 0.0, 0.0);
  }
  let prob = stone_octave_prob(dd_m, mid_m, rub);
  if (q > prob) {
    return StoneInstance(false, vec3f(0.0), 0.0, 0.0, 0.0, vec3f(1.0), 0.0, vec2f(0.0), h, 0.0, 0.0, 0.0);
  }
  let cx = (f32(ix) + pr_bit(h, 1u)) * cell_m;
  let cy = (f32(iy) + pr_bit(h, 2u)) * cell_m;
  // source: photo-real/src/valley.rs (stones), keep large boulders (> 0.5 m) clear of the camera foot
  if (sd_wall_count() > 0u && dd_m > 0.5) {
    let dist_eye_xy = length(vec2f(cx, cy) - cfg.eyeM.xy);
    if (dist_eye_xy < 9.0 + 4.0 * dd_m) {
      return StoneInstance(false, vec3f(0.0), 0.0, 0.0, 0.0, vec3f(1.0), 0.0, vec2f(0.0), h, 0.0, 0.0, 0.0);
    }
  }
  let size_m = dd_m * (0.72 + 0.60 * pr_bit(h, 8u));
  // source: photo-real/src/valley.rs (stones) & Verdian et al. 2021
  let ax_b = 0.55 + 0.40 * pr_bit(h, 4u);
  let ax_c = select(0.36 + 0.38 * pr_bit(h, 5u), 0.14 + 0.18 * pr_bit(h, 5u), pr_bit(h, 6u) < 0.40);
  let half_z = 0.5 * size_m * ax_c;
  let sink_share = clamp(stone_color_a().w * (0.36 + 1.40 * pow(pr_bit(h, 11u), 1.3)), 0.10, 0.58);
  let cz = ground_h + half_z * (1.0 - 2.0 * sink_share);
  let tall_m = max(half_z * (2.0 - 2.0 * sink_share), 0.01 * size_m);
  let yaw = pr_bit(h, 9u) * 6.2831853;
  let tilt = clamp(-grad_xy * 0.80, vec2f(-0.55), vec2f(0.55)) + vec2f(0.22 * pr_bell(h, 6u), 0.22 * pr_bell(h, 7u));
  let oc_n = clamp(
    0.10 + 0.9 * pr_gn(vec3f(cx / 9.0, cy / 9.0, 0.5), 91u) + 0.5 * pr_gn(vec3f(cx / 2.7, cy / 2.7, 0.5), 92u) - 0.12,
    0.0,
    1.0,
  );
  let ochre = select(0.0, 1.0, pr_bit(h, 13u) < oc_n * stone_color_b().w);
  let pick_b = select(0.0, 1.0, pr_bit(h, 14u) > 0.86);
  let tone = 1.0 + 0.16 * pr_bell(h, 12u);
  return StoneInstance(true, vec3f(cx, cy, cz), size_m, 0.56 * size_m, tall_m, vec3f(0.5, 0.5 * ax_b, 0.5 * ax_c), yaw, tilt, h, ochre, tone, pick_b);
}

fn stone_basis(st: StoneInstance) -> mat3x3f {
  let n = normalize(vec3f(st.tilt.x, st.tilt.y, 1.0));
  let t0 = normalize(cross(vec3f(0.0, 1.0, 0.0), n));
  let b0 = cross(n, t0);
  let c = cos(st.yaw);
  let s = sin(st.yaw);
  let tx = t0 * c + b0 * s;
  let ty = cross(n, tx);
  return mat3x3f(tx, ty, n);
}

// source: photo-real/src/stone.rs — sharp angular broken polyhedron + planar facets + bedding step/seam
fn stone_local_sdf(p_local: vec3f, axes: vec3f, roundness: f32, seed: u32, fp_rel: f32) -> f32 {
  let k = 0.004 + 0.22 * roundness;
  var d = -1e9;
  for (var i = 0u; i < 6u; i++) {
    let a = i / 2u;
    let s = select(-1.0, 1.0, (i & 1u) != 0u);
    var n = vec3f(
      0.42 * (pr_bit(seed, 20u + i * 3u) + pr_bit(seed, 21u + i * 3u) - 1.0),
      0.42 * (pr_bit(seed, 22u + i * 3u) + pr_bit(seed, 23u + i * 3u) - 1.0),
      0.30 * (pr_bit(seed, 24u + i * 3u) + pr_bit(seed, 25u + i * 3u) - 1.0),
    );
    n[a] += s;
    n = normalize(n);
    let plane_d = axes[a] * (0.92 + 0.16 * (pr_bit(seed, 40u + i) + pr_bit(seed, 50u + i) - 1.0));
    d = g_smax(d, dot(p_local, n) - plane_d, k);
  }
  for (var j = 0u; j < 7u; j++) {
    let n = normalize(vec3f(
      pr_bit(seed, 60u + j * 3u) + pr_bit(seed, 90u + j * 3u) - 1.0,
      pr_bit(seed, 61u + j * 3u) + pr_bit(seed, 91u + j * 3u) - 1.0,
      pr_bit(seed, 62u + j * 3u) + pr_bit(seed, 92u + j * 3u) - 1.0,
    ) + vec3f(1e-4, 0.0, 0.0));
    let reach = length(n * axes);
    let plane_d = reach * (1.02 + 0.30 * (pr_bit(seed, 120u + j) + pr_bit(seed, 130u + j) - 1.0));
    d = g_smax(d, dot(p_local, n) - plane_d, k);
  }
  if (roundness > 0.02) {
    let ell = (length(p_local / max(axes, vec3f(0.05))) - 0.97) * min(axes.x, min(axes.y, axes.z));
    d = mix(d, ell, roundness);
  }
  let q_ang = 1.0 - 0.85 * roundness;
  if (q_ang > 0.02 && fp_rel < 0.25) {
    let sd = seed * 977u;
    var chip = 0.030 * pr_fbm(p_local * 2.2, 0.52, fp_rel * 0.7, sd);
    let w_f1 = pr_sm(0.24, 0.06, fp_rel);
    if (w_f1 > 0.0) {
      chip += w_f1 * 0.065 * pr_facet(p_local * 3.1, 0.9, sd + 31u);
    }
    let w_f2 = pr_sm(0.09, 0.025, fp_rel);
    if (w_f2 > 0.0) {
      chip += w_f2 * 0.028 * pr_facet(p_local * 7.3, 0.9, sd + 32u);
      let bed = (p_local.z + 0.25 * p_local.x + 0.02 * pr_gn(p_local * 3.0, sd + 7u)) * 11.0;
      let bi = floor(bed);
      let bf = bed - bi;
      let bh = pr_hash(i32(bi), 0, 0, sd + 8u);
      let seam = (1.0 - min(min(bf, 1.0 - bf) * 9.0, 1.0)) * select(0.0, 1.0, pr_bit(bh, 2u) > 0.55);
      let step_c = 0.030 * pr_sm(0.0, 0.05 + fp_rel * 0.5, pr_gn(p_local * 2.6 + vec3f(pr_bit(bh, 1u) * 3.0), sd + 9u) - 0.12);
      chip += w_f2 * (0.4 * step_c + 0.012 * seam);
    }
    d += q_ang * chip;
  }
  return d;
}

fn to_stone_local(world_p: vec3f, st: StoneInstance) -> vec3f {
  let d = (world_p - st.center_m) / max(st.size_m, 1e-4);
  let m = stone_basis(st);
  return vec3f(dot(d, m[0]), dot(d, m[1]), dot(d, m[2]));
}

fn from_stone_local_dir(n_loc: vec3f, st: StoneInstance) -> vec3f {
  let m = stone_basis(st);
  return normalize(m[0] * n_loc.x + m[1] * n_loc.y + m[2] * n_loc.z);
}

struct BankEval {
  rise_m: f32,
  fine_share: f32,
  contact_ao: f32,
  far_cover: f32,
  far_slope2: f32,
}

// source: photo-real/src/contact.rs (Bank) & Golombek et al. 2021 sub-pixel cover
fn eval_stone_bank(world_p: vec3f, page: PageData, fp_m: f32, want_collar: bool) -> BankEval {
  let density = cfg.stoneParams.x;
  if (density <= 0.001) {
    return BankEval(0.0, 0.0, 1.0, 0.0, 0.0);
  }
  let rub = local_stone_rub(world_p, page);
  let k_total = clamp(rub * 0.45, 0.0, 0.58);
  if (k_total <= 0.002) {
    return BankEval(0.0, 0.0, 1.0, 0.0, 0.0);
  }
  let scale_k = coupled_stone_scale(page.scree);
  let mid_m = local_stone_mid(world_p, page);
  let slope = length(page.grad_xy);
  let bank_k = cfg.stoneParams.w;
  let dist_eye = length(world_p.xy - cfg.eyeM.xy);
  let near_ground = want_collar && bank_k > 0.001 && !is_sphere() && dist_eye < 65.0 && abs(world_altitude(world_p) - page.height_m) < 0.30;
  let lee = select(normalize(vec2f(cfg.windDir.x, cfg.windDir.y) + vec2f(1e-5, 0.0)), normalize(-page.grad_xy), slope > 0.05);

  let d_px = max(fp_m * 1.4, 0.004);
  let sub_cover = clamp(golombek_cover(0.0, k_total) - golombek_cover(d_px, k_total), 0.0, 0.85);
  let far_cover = clamp(sub_cover / max(k_total, 0.01) * min(k_total * 1.35, 0.82), 0.0, 0.82);
  let far_slope2 = sub_cover * 0.52;

  var rise_m = 0.0;
  var fine_share = 0.0;
  var ao = 1.0 - 0.22 * sub_cover * (0.45 + 0.55 * clamp(0.5 + 0.8 * pr_gn(vec3f(world_p.xy / max(fp_m * 2.6, 0.12), 0.5), cfg.atlasInfo.w + 88u), 0.0, 1.0));

  if (near_ground) {
    let bank_fade = pr_sm(65.0, 42.0, dist_eye);
    for (var oct = 0u; oct < 6u; oct++) {
      let dd_m = stone_octave_diam(oct, scale_k);
      if (dd_m < 0.18) { break; }
      let on_px = dd_m / max(fp_m, 1e-5);
      if (on_px < 2.0) { continue; }
      let solid_w = pr_sm(1.8, 3.8, on_px) * bank_fade;
      let cell_m = dd_m * 2.0;
      let base_i = vec2i(floor(world_p.xy / cell_m));
      for (var dy = -1; dy <= 1; dy++) {
        for (var dx = -1; dx <= 1; dx++) {
          let st = stone_at_cell(base_i.x + dx, base_i.y + dy, oct, dd_m, cell_m, page.height_m, page.grad_xy, rub, mid_m);
          if (!st.present) { continue; }
          let diff = world_p.xy - st.center_m.xy;
          let d2 = dot(diff, diff);
          let r_eff = st.size_m * 0.42;
          let max_r = r_eff * 2.4;
          if (d2 > max_r * max_r) { continue; }
          let len_d = sqrt(d2);
          let dist_r = len_d / max(r_eff, 0.008);
          let side = dot(diff, lee) / max(len_d, 1e-4);
          let lobe = pr_gn(vec3f(diff.x / r_eff * 1.7, diff.y / r_eff * 1.7, pr_bit(st.seed, 40u) * 50.0), 611u);
          let b = pr_bank(dist_r, side, st.tall_m * bank_k, lobe);
          rise_m = max(rise_m, b.x * solid_w);
          fine_share = max(fine_share, b.y * solid_w);
          let foot = exp(-pow(max(dist_r - 0.85, 0.0) / 0.36, 2.0));
          let ao_fade = pr_sm(2.0, 5.0, on_px);
          ao = min(ao, 1.0 - 0.56 * foot * solid_w * ao_fade * clamp(st.tall_m / max(r_eff, 0.015), 0.35, 1.0));
        }
      }
    }
  }
  return BankEval(rise_m, clamp(fine_share, 0.0, 1.0), clamp(ao, 0.20, 1.0), far_cover, far_slope2);
}

struct StoneHit {
  hit: bool,
  t_m: f32,
  pos_m: vec3f,
  normal: vec3f,
  color: vec3f,
  rough: f32,
  ao: f32,
  seed: u32,
}

// source: photo-real/src/draw.rs (worn) — 4-scale grain, lichen & warm-cool stone patina
fn apply_stone_worn(col_in: vec3f, n_in: vec3f, lp: vec3f, size_m: f32, fp_m: f32, seed: u32) -> array<vec3f, 2> {
  let q = lp * size_m;
  var n = n_in;
  var col = col_in;
  var c = 1.0;
  let scales = array<vec2f, 4>(vec2f(0.05, 0.16), vec2f(0.018, 0.16), vec2f(0.006, 0.15), vec2f(0.002, 0.12));
  for (var i = 0u; i < 4u; i++) {
    let l = scales[i].x;
    let a = scales[i].y;
    let k = pr_sm(1.5, 4.0, l / max(fp_m, 1e-5));
    if (k > 0.0) {
      let e = 0.25 * l;
      let s_id = 500u + i;
      let g0 = pr_gn(q / l, s_id);
      c += a * k * g0;
      let t = vec3f(
        pr_gn((q + vec3f(e, 0.0, 0.0)) / l, s_id) - g0,
        pr_gn((q + vec3f(0.0, e, 0.0)) / l, s_id) - g0,
        pr_gn((q + vec3f(0.0, 0.0, e)) / l, s_id) - g0,
      ) * (0.30 * k);
      n = normalize(n - (t - n * dot(t, n)));
    }
  }
  let k_lic = pr_sm(1.5, 4.0, 0.03 / max(fp_m, 1e-5)) * cfg.rockSecondary.w;
  if (k_lic > 0.0) {
    let o = lp * 40.0 + vec3f(col.r * 300.0);
    let h = pr_fbm(q * 22.0 + o, 0.65, fp_m * 22.0, 520u);
    let grey = pr_sm(0.18, 0.30, h) * k_lic;
    col = mix(col, vec3f(0.33, 0.33, 0.29), 0.55 * grey);
    let black = pr_sm(0.28, 0.36, pr_fbm(q * 45.0 + o, 0.6, fp_m * 45.0, 521u)) * k_lic;
    col = mix(col, vec3f(0.07, 0.068, 0.06), 0.65 * black);
    let gold = pr_sm(0.50, 0.56, pr_fbm(q * 30.0 - o, 0.6, fp_m * 30.0, 522u)) * k_lic;
    col = mix(col, vec3f(0.42, 0.22, 0.05), 0.7 * gold);
  }
  let luma = dot(col, vec3f(0.2126, 0.7152, 0.0722));
  let r = 0.5 + 0.7 * pr_gn(q * 5.0, 523u);
  col = mix(col, vec3f(luma * 1.05, luma, luma * 0.89), 0.6 * clamp(r, 0.0, 1.0)) * c;
  return array<vec3f, 2>(col, n);
}

fn test_stone_ray(
  ray_o: vec3f,
  ray_d: vec3f,
  st: StoneInstance,
  gh: f32,
  roundness: f32,
  best: ptr<function, StoneHit>,
) {
  let oc = ray_o - st.center_m;
  let b_dot = dot(oc, ray_d);
  let r_bound = st.radius_m * 1.18;
  let c_val = dot(oc, oc) - r_bound * r_bound;
  let disc = b_dot * b_dot - c_val;
  if (disc <= 0.0) { return; }
  let sq = sqrt(disc);
  let t0 = max(-b_dot - sq, cfg.originM.w);
  let t1 = min(-b_dot + sq, (*best).t_m);
  if (t0 >= t1) { return; }

  var t = t0;
  let fp_at = max(t0 / max(cfg.rightM.w, 1.0), 1e-4);
  let fp_rel = fp_at / max(st.size_m, 1e-4);
  var hit_stone = false;
  for (var s = 0u; s < 16u; s++) {
    let wp = ray_o + ray_d * t;
    let lp = to_stone_local(wp, st);
    let dist = stone_local_sdf(lp, st.axes, roundness, st.seed, fp_rel) * st.size_m;
    if (dist < max(0.0010 * st.size_m, 0.20 * fp_at)) {
      hit_stone = true;
      break;
    }
    t += max(dist * 0.82, 0.003 * st.size_m);
    if (t >= t1) { break; }
  }
  if (!hit_stone || t >= (*best).t_m) { return; }

  let wp = ray_o + ray_d * t;
  let lp = to_stone_local(wp, st);
  let eps = max(0.0022, fp_rel * 0.55);
  let nx = stone_local_sdf(lp + vec3f(eps, 0.0, 0.0), st.axes, roundness, st.seed, fp_rel)
    - stone_local_sdf(lp - vec3f(eps, 0.0, 0.0), st.axes, roundness, st.seed, fp_rel);
  let ny = stone_local_sdf(lp + vec3f(0.0, eps, 0.0), st.axes, roundness, st.seed, fp_rel)
    - stone_local_sdf(lp - vec3f(0.0, eps, 0.0), st.axes, roundness, st.seed, fp_rel);
  let nz = stone_local_sdf(lp + vec3f(0.0, 0.0, eps), st.axes, roundness, st.seed, fp_rel)
    - stone_local_sdf(lp - vec3f(0.0, 0.0, eps), st.axes, roundness, st.seed, fp_rel);
  var n_world = from_stone_local_dir(normalize(vec3f(nx, ny, nz) + vec3f(0.0, 0.0, 1e-6)), st);

  var col = select(stone_color_a().rgb, stone_color_b().rgb, st.pick_b > 0.5);
  if (st.ochre > 0.5) { col = vec3f(0.40, 0.30, 0.20); }
  col *= st.tone;
  // source: photo-real/src/stone.rs (tone: hollows keep dust, faces differ a little)
  let sd = st.seed * 977u;
  let stone_tone = 1.0 + 0.26 * pr_fbm(lp * 3.0, 0.72, fp_rel, sd + 20u)
    - 0.35 * pr_sm(0.25, 0.6, pr_fbm(lp * 7.0, 0.7, fp_rel, sd + 21u));
  col *= clamp(stone_tone, 0.45, 1.45);

  let worn = apply_stone_worn(col, n_world, lp, st.size_m, fp_at, st.seed);
  col = worn[0];
  n_world = worn[1];

  let foot_h = clamp((wp.z - gh) / max(st.tall_m, 0.015), 0.0, 1.0);
  let foot_ao = 0.38 + 0.62 * smoothstep(0.0, 0.45, foot_h);
  *best = StoneHit(true, t, wp, n_world, col, mix(cfg.rockWeathered.w, 0.45, roundness), foot_ao, st.seed);
}

fn trace_stones_near(ray_o: vec3f, ray_d: vec3f, t_ground: f32, ground_p: vec3f, page: PageData, fp_m: f32) -> StoneHit {
  var best = StoneHit(false, t_ground, ground_p, vec3f(0.0, 0.0, 1.0), vec3f(0.25), 0.75, 1.0, 0u);
  let density = cfg.stoneParams.x;
  if (density <= 0.001 || is_sphere() || page.rock > 0.78) { return best; }

  let rub = local_stone_rub(ground_p, page);
  if (rub <= 0.003) { return best; }
  let mid_m = local_stone_mid(ground_p, page);
  let scale_k = coupled_stone_scale(page.scree);
  let roundness = cfg.stoneParams.z;
  let rel_dz = ray_d.z - dot(ray_d.xy, page.grad_xy);

  let rd_xy = ray_d.xy;
  let rd_xy_l2 = max(dot(rd_xy, rd_xy), 1e-8);

  for (var oct = 0u; oct < STONE_OCTAVES; oct++) {
    let dd_m = stone_octave_diam(oct, scale_k);
    if (dd_m < 1.30 * fp_m) { break; }
    let cell_m = dd_m * 2.0;
    let max_h = dd_m * 0.75;
    let back_t = select(min(max_h / max(-rel_dz, 0.08), cell_m * 3.5), cell_m * 2.5, rel_dz >= -0.02);
    let t_start = max(t_ground - back_t, cfg.originM.w);
    let steps = u32(clamp(ceil((t_ground - t_start) / max(cell_m * 0.75, 0.02)), 1.0, 5.0));
    var prev_cell = vec2i(999999, 999999);

    for (var step_i = 0u; step_i <= steps; step_i++) {
      let frac = f32(step_i) / f32(steps);
      let t_samp = mix(t_start, t_ground, frac);
      if (t_samp > best.t_m + cell_m) { break; }
      let p_s = ray_o + ray_d * t_samp;
      let cur_cell = vec2i(floor(p_s.xy / cell_m));
      if (cur_cell.x == prev_cell.x && cur_cell.y == prev_cell.y) { continue; }
      prev_cell = cur_cell;
      for (var dy = -1; dy <= 1; dy++) {
        for (var dx = -1; dx <= 1; dx++) {
          let ci = cur_cell.x + dx;
          let cj = cur_cell.y + dy;
          var st = stone_at_cell(ci, cj, oct, dd_m, cell_m, page.height_m, page.grad_xy, rub, mid_m);
          if (!st.present) { continue; }
          let r_b = st.radius_m * 1.25;
          let d_xy = st.center_m.xy - ray_o.xy;
          let t_c = clamp(dot(d_xy, rd_xy) / rd_xy_l2, max(t_start - r_b, cfg.originM.w), best.t_m + r_b);
          let miss_xy = d_xy - rd_xy * t_c;
          if (dot(miss_xy, miss_xy) > r_b * r_b) { continue; }
          let p_st = sample_page(vec3f(st.center_m.x, st.center_m.y, ground_p.z), max(fp_m, cell_m * 0.25));
          let gh = p_st.height_m;
          st = stone_at_cell(ci, cj, oct, dd_m, cell_m, gh, p_st.grad_xy, rub, mid_m);
          test_stone_ray(ray_o, ray_d, st, gh, roundness, &best);
        }
      }
    }
  }
  return best;
}

fn stone_shadow_vis(world_p: vec3f, sun_dir: vec3f, page: PageData, fp_m: f32, ignore_seed: u32) -> f32 {
  let density = cfg.stoneParams.x;
  if (density <= 0.001 || is_sphere() || page.rock > 0.78) { return 1.0; }
  let rub = local_stone_rub(world_p, page);
  if (rub <= 0.003) { return 1.0; }
  let mid_m = local_stone_mid(world_p, page);
  let scale_k = coupled_stone_scale(page.scree);
  let s_xy = sun_dir.xy;
  let s_xy_l2 = max(dot(s_xy, s_xy), 1e-8);
  var vis = 1.0;
  for (var oct = 0u; oct < STONE_OCTAVES; oct++) {
    let dd_m = stone_octave_diam(oct, scale_k);
    let on_px = dd_m / max(fp_m, 1e-5);
    if (on_px < 1.35) { break; }
    let fade_sh = pr_sm(1.35, 3.4, on_px);
    let cell_m = dd_m * 2.0;
    let base_i = vec2i(floor(world_p.xy / cell_m));
    for (var dy = -1; dy <= 1; dy++) {
      for (var dx = -1; dx <= 1; dx++) {
        let ci = base_i.x + dx;
        let cj = base_i.y + dy;
        var st = stone_at_cell(ci, cj, oct, dd_m, cell_m, page.height_m, page.grad_xy, rub, mid_m);
        if (!st.present || (ignore_seed != 0u && st.seed == ignore_seed)) { continue; }
        let d_xy = st.center_m.xy - world_p.xy;
        let proj_xy = dot(d_xy, s_xy) / s_xy_l2;
        if (proj_xy < -st.radius_m) { continue; }
        let perp_xy = d_xy - s_xy * max(proj_xy, 0.0);
        if (dot(perp_xy, perp_xy) > st.radius_m * st.radius_m) { continue; }
        let p_st = sample_page(vec3f(st.center_m.x, st.center_m.y, world_p.z), max(fp_m, cell_m * 0.25));
        st = stone_at_cell(ci, cj, oct, dd_m, cell_m, p_st.height_m, p_st.grad_xy, rub, mid_m);
        let to_c = st.center_m - world_p;
        let proj = dot(to_c, sun_dir);
        if (proj <= st.radius_m * 0.06) { continue; }
        let perp2 = dot(to_c, to_c) - proj * proj;
        let r_eff = st.radius_m * 0.88;
        if (perp2 < r_eff * r_eff) {
          let soft = mix(1.0, pr_sm(r_eff * 0.55, r_eff, sqrt(max(perp2, 0.0))), fade_sh);
          vis = min(vis, soft);
        }
      }
    }
  }
  return vis;
}
