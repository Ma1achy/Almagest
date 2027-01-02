// #import ./atlas.wgsl

struct ReliefEval {
  delta_m: f32,
  lost_slope2: f32,
  lava_crack: f32,
  snow_cup: f32,
  ripple_phase: f32,
  tussock_bump: f32,
}

fn eval_relief(world_p: vec3f, page: PageData, fp_m: f32) -> ReliefEval {
  let seed = cfg.atlasInfo.w;
  var delta_m = 0.0;
  var lost2 = page.lost_slope2;
  let slope = length(page.grad_xy);
  let p_xy = select(world_p.xy, vec2f(dot(world_p, vec3f(1.0, 0.0, 0.0)), dot(world_p, vec3f(0.0, 1.0, 0.0))), is_sphere());
  let p3 = select(vec3f(world_p.x, world_p.y, page.height_m), world_p, is_sphere());
  let extra = relief_extra();

  let baked_page = page.albedo_w > 0.5;
  let sub_texel_gate = select(1.0, smoothstep(page.texel_m * 2.0, page.texel_m * 0.35, fp_m), baked_page);
  let sub_scale = min(page.texel_m * 1.4, 16.0);
  let baked_sand = baked_page && page.turf < 0.02 && page.rock < 0.02 && page.snow < 0.02 && page.ice < 0.02 && page.scree < 0.02 && page.rubble < 0.01 && cfg.lavaParams.x < 0.05 && page.water_depth_m < 0.05;
  let smooth_sand = select(clamp(cfg.sandParams.z * (1.0 - page.rock), 0.0, 1.0), 1.0, baked_sand);
  let stony = clamp(page.scree + page.rubble, 0.0, 1.0) * (1.0 - 0.85 * page.snow) * (1.0 - 0.92 * smooth_sand) * (1.0 - 0.70 * page.rock);
  if (sub_scale > 0.05 && sub_texel_gate > 0.005 && cfg.lavaParams.x < 0.1 && page.water_depth_m < 0.08) {
    let fbm_amp = min(0.048 * sub_scale, 0.44) * (1.0 - 0.65 * page.snow) * (1.0 - 0.98 * smooth_sand) * select(1.0, 0.52, baked_page);
    let w_med = g_shows(sub_scale * 0.45, fp_m) * sub_texel_gate;
    let w_mid = g_shows(2.4, fp_m) * sub_texel_gate;
    let w_fine = g_shows(0.45, fp_m) * sub_texel_gate;
    let n_med = g_fbm3(p3 / max(sub_scale * 0.7, 0.8), 0.55, fp_m / max(sub_scale * 0.7, 0.8), seed + 10u);
    let n_mid = g_gn3(p3 / 2.2, seed + 14u);
    let n_fine = g_fbm3(p3 * 2.1, 0.64, fp_m * 2.1, seed + 11u);
    let has_stones = cfg.stoneParams.x > 0.15 && !is_sphere();
    let scree_boost = select((1.0 + 0.95 * page.scree + 0.55 * page.rubble), (0.65 + 0.35 * page.scree), has_stones) * (1.0 - 0.98 * smooth_sand);
    delta_m += w_med * fbm_amp * n_med + w_mid * 0.08 * scree_boost * (1.0 - 0.78 * page.snow) * n_mid + w_fine * (0.042 + extra.y) * scree_boost * (1.0 - 0.78 * page.snow) * n_fine;
    let s_med = fbm_amp / max(sub_scale * 0.7, 0.8);
    let s_mid = 0.08 * scree_boost / 2.2;
    let s_fine = (0.042 + extra.y) * scree_boost * 2.1;
    lost2 += (1.0 - w_med * w_med) * s_med * s_med * 0.6 + (1.0 - w_mid * w_mid) * s_mid * s_mid * 0.5 + (1.0 - w_fine * w_fine) * s_fine * s_fine * 0.45;
  }

  if (stony > 0.04 && !is_sphere() && cfg.stoneParams.x <= 0.15 && !baked_page) {
    let w_c1 = g_shows(1.35, fp_m) * stony;
    let w_c2 = g_shows(0.42, fp_m) * stony;
    if (w_c1 > 0.005) {
      let c1 = g_cell2(p_xy / 1.35, 0.88, seed + 16u);
      let bump1 = smoothstep(0.0, 0.24, c1.edge) * (0.45 + 0.55 * g_unit(c1.id, 4u)) - 0.42;
      delta_m += w_c1 * 0.13 * bump1;
    }
    if (w_c2 > 0.005) {
      let c2 = g_cell2(p_xy / 0.42, 0.88, seed + 17u);
      let bump2 = smoothstep(0.0, 0.24, c2.edge) * (0.45 + 0.55 * g_unit(c2.id, 5u)) - 0.42;
      delta_m += w_c2 * 0.055 * bump2;
    }
    let sc1 = 0.13 / 1.35;
    let sc2 = 0.055 / 0.42;
    lost2 += (1.0 - w_c1 * w_c1) * sc1 * sc1 * stony * 0.7 + (1.0 - w_c2 * w_c2) * sc2 * sc2 * stony * 0.7;
  }

  let gully_amp = extra.x;
  if (gully_amp > 0.001 && !baked_page) {
    let down_dir = select(vec2f(1.0, 0.0), normalize(page.grad_xy), slope > 0.03);
    let across_dir = vec2f(-down_dir.y, down_dir.x);
    let u_along = dot(p_xy, down_dir);
    let v_across = dot(p_xy, across_dir);
    let w_g = g_shows(3.2, fp_m) * smoothstep(0.06, 0.35, slope) * (1.0 - 0.8 * page.snow);
    let warp = 1.8 * g_gn2(vec2f(v_across / 14.0, u_along / 42.0), seed + 22u);
    let rill = abs(g_gn2(vec2f((v_across + warp) / 4.2, u_along / 36.0), seed + 23u));
    delta_m -= w_g * gully_amp * (0.45 - rill);
    let gs = gully_amp / 4.2;
    lost2 += (1.0 - w_g * w_g) * gs * gs * smoothstep(0.06, 0.35, slope) * 0.35;
  }

  var ripple_phase = 0.0;
  let ripple_amp = cfg.sandColor.w;
  let ripple_wave = max(cfg.sandParams.x, 0.02);
  let dune_share = cfg.sandParams.z;
  if (ripple_amp > 0.0005 && dune_share > 0.01 && sub_texel_gate > 0.005) {
    let slip_slope = max(cfg.sandParams.y, 0.35);
    let slip_fade = 1.0 - smoothstep(slip_slope * 0.74, slip_slope * 0.96, slope);
    let wind_xy = normalize(vec2f(cfg.windDir.x, cfg.windDir.y) + vec2f(1e-5, 0.0));
    let across_w = vec2f(-wind_xy.y, wind_xy.x);
    let along = dot(p_xy, wind_xy);
    let across = dot(p_xy, across_w);
    let w_rip = g_shows(ripple_wave, fp_m) * sub_texel_gate * slip_fade * dune_share * (1.0 - page.snow) * (1.0 - page.rock);
    let ph = along / ripple_wave * 6.2831853 + 2.4 * g_gn2(vec2f(along / (ripple_wave * 7.0), across / (ripple_wave * 11.0)), seed + 41u);
    let asym = sin(ph) + 0.28 * sin(2.0 * ph - 0.6);
    ripple_phase = asym * w_rip;
    delta_m += w_rip * ripple_amp * asym;
    let rs = 6.2831853 * ripple_amp / ripple_wave;
    lost2 += (1.0 - w_rip * w_rip) * rs * rs * 0.5 * slip_fade * dune_share;
  }

  var snow_cup = 0.0;
  let snow_w = clamp(page.snow + cfg.snowColor.w * smoothstep(cfg.waterLevel.w - 80.0, cfg.waterLevel.w + 120.0, page.height_m), 0.0, 1.0);
  let cup_scale = cfg.snowParams.y;
  if (snow_w > 0.02 && cup_scale > 0.01 && !baked_page) {
    let w_cup = g_shows(cup_scale * 0.55, fp_m) * snow_w;
    let warp = vec2f(g_gn2(p_xy * 1.1, seed + 51u), g_gn2(p_xy * 1.1 + vec2f(7.3, 2.1), seed + 52u)) * 0.22;
    let c1 = g_cell2((p_xy + warp) / cup_scale, 0.9, seed + 53u);
    let c2 = g_cell2((p_xy + warp) / (cup_scale * 0.52), 0.9, seed + 54u);
    let cup = 0.6 * c1.d1 * c1.d1 + 0.4 * c2.d1 * c2.d1;
    snow_cup = (cup - 0.25) * w_cup;
    delta_m += w_cup * 0.14 * (cup - 0.25);
    let cs = 0.14 / max(cup_scale, 0.1);
    lost2 += (1.0 - w_cup * w_cup) * cs * cs * snow_w * 0.35;
  }

  var lava_crack = 0.0;
  let lava_cover = cfg.lavaParams.x;
  if (lava_cover > 0.01) {
    let crack_span = max(cfg.lavaParams.z, 0.15);
    let rope_amp = cfg.lavaParams.w;
    if (is_sphere()) {
      let up_s = normalize(world_p);
      let w_s = g_gn3(up_s * 5.5, seed + 61u) * 0.22;
      let rift = 1.0 - abs(g_gn3(up_s * 8.2 + vec3f(w_s, -w_s, w_s * 0.6), seed + 63u));
      let caldera = smoothstep(0.68, 0.94, g_ridge3(up_s * 4.5, 0.5, 3u, seed + 65u));
      let rift_hot = smoothstep(0.92, 0.992, rift) * smoothstep(0.32, 0.72, page.rock) + caldera * 0.35 * smoothstep(0.55, 0.85, page.rock);
      lava_crack = clamp(rift_hot, 0.0, 0.85) * lava_cover;
    } else {
      let warp_big = vec2f(g_gn2(p_xy / 280.0, seed + 60u), g_gn2(p_xy / 280.0 + vec2f(9.1, 3.7), seed + 61u)) * 110.0;
      let ch_n = abs(g_gn2((p_xy + warp_big) / 260.0, seed + 62u));
      let active_vent = smoothstep(0.055, 0.012, ch_n) * (1.0 - smoothstep(0.35, 0.75, page.rock));
      let w_fine = g_shows(crack_span * 0.6, fp_m);
      var fine_glow = 0.0;
      if (w_fine > 0.005 && active_vent > 0.01) {
        let cw = vec2f(g_gn2(p_xy / (crack_span * 3.0), seed + 66u), g_gn2(p_xy / (crack_span * 3.0) + vec2f(4.1, 9.2), seed + 67u)) * 0.42;
        let cell = g_cell2(p_xy / crack_span + cw, 0.85, seed + 68u);
        let crack_w = clamp(max(0.025, fp_m * 0.4 / crack_span), 0.025, 0.09);
        fine_glow = (1.0 - smoothstep(0.0, crack_w * 1.8, cell.edge)) * (0.025 / crack_w) * w_fine;
      }
      let hot_share = smoothstep(1050.0, 1380.0, cfg.lavaParams.y);
      let far_mean = active_vent * 0.08;
      let near_mix = active_vent * fine_glow * 0.85;
      lava_crack = clamp(mix(far_mean, near_mix, w_fine), 0.0, 1.0) * lava_cover * hot_share;
      if (rope_amp > 0.0005 && sub_texel_gate > 0.005) {
        let rope_ph = (p_xy.x * 0.72 + p_xy.y * 0.68 + 2.2 * g_gn2(p_xy * 0.42, seed + 69u)) * 6.8;
        let rope = sin(rope_ph) * 0.58 + sin(rope_ph * 2.1 + 0.5) * 0.24;
        let w_rope = g_shows(0.28, fp_m) * sub_texel_gate * lava_cover * (1.0 - page.rubble);
        let w_ves = g_shows(0.14, fp_m) * sub_texel_gate * lava_cover;
        let ves = g_fbm3(p3 * 3.8, 0.68, fp_m * 3.8, seed + 64u);
        delta_m += w_rope * rope_amp * rope + w_ves * 0.018 * ves - w_fine * 0.04 * page.wet;
        let ls = rope_amp * 6.8;
        lost2 += (1.0 - w_rope * w_rope) * ls * ls * 0.35 * lava_cover;
      }
    }
  }

  var tussock_bump = 0.0;
  let turf_h = cfg.turfGreen.w;
  if (page.turf > 0.05 && turf_h > 0.005 && !baked_page) {
    // source: planet-surfaces/height.ts, multi-scale organic tussocks and clods without regular cell grid
    let w_t1 = g_shows(0.42, fp_m) * page.turf;
    let w_t2 = g_shows(0.13, fp_m) * page.turf;
    let t_n = w_t1 * 0.35 * g_gn2(p_xy / 0.42, seed + 71u) + w_t2 * 0.16 * g_gn2(p_xy / 0.13, seed + 72u);
    tussock_bump = clamp(t_n + 0.25, 0.0, 1.0) * w_t1;
    delta_m += t_n * turf_h;
    let ts = turf_h / 0.35;
    lost2 += (1.0 - w_t1 * w_t1) * ts * ts * page.turf * 0.25;
  }

  return ReliefEval(delta_m, lost2, lava_crack, snow_cup, ripple_phase, tussock_bump);
}
