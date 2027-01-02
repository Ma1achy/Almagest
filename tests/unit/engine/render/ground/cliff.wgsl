// #import ./relief.wgsl

struct CliffFace {
  protrude_m: f32,
  fresh: f32,
  crack: f32,
  bed_tone: f32,
  bed_warm: f32,
  hard: f32,
  kind: f32,
  runoff: f32,
  rust: f32,
  lichen: f32,
  snow_shelf: f32,
}

// source: photo-real/src/rock.rs (Strata::face), 3D steep rock face evaluated in (s along wall, z up)
fn eval_cliff(world_p: vec3f, wall_n: vec3f, fp_m: f32) -> CliffFace {
  let seed = cfg.atlasInfo.w + 101u;
  let up = world_up(world_p);
  let z_m = world_altitude(world_p);
  let tang = normalize(cross(up, wall_n + vec3f(1e-5, 0.0, 0.0)));
  let s_m = dot(world_p, tang);

  let bed_scale = max(cfg.rockBeds.x, 0.25);
  let bed_step = cfg.rockBeds.y;
  let dip_z = dot(world_p.xy, cfg.rockBeds.zw);
  let y_strat = z_m + dip_z
    + 4.5 * g_gn3(vec3f(s_m / 240.0, z_m / 460.0, 1.5), seed + 1u)
    + 0.35 * g_gn3(vec3f(s_m / 11.0, z_m / 16.0, 0.5), seed + 2u);

  let unit_span = bed_scale * 9.5;
  let unit_row = g_row(y_strat / unit_span, 0.55, seed + 3u);
  let unit_id = i32(unit_row.x);
  let unit_h = g_hash(unit_id, 71, 0, seed);
  let u_pick = g_unit(unit_h, 1u);
  // source: photo-real/src/rock.rs (Strata::carbonate), 62% cliff-forming hard limestone, 25% bedded, 13% soft marl bench
  let unit_kind = select(select(2.0, 1.0, u_pick < 0.87), 0.0, u_pick < 0.62);
  let unit_hard = select(select(0.24, 0.66, unit_kind < 1.5), 1.0, unit_kind < 0.5);
  let unit_edge = min(unit_row.y, unit_row.z) / max(unit_row.w, 1e-4);
  let unit_bevel = smoothstep(0.0, max(0.10, fp_m * 0.9 / max(unit_span, 1.0)), unit_edge);
  let local_bed_thick = bed_scale * select(select(0.36, 0.68, unit_kind < 1.5), 1.25, unit_kind < 0.5);

  let bed_row = g_row(y_strat / max(local_bed_thick, 0.14), 0.58, seed + 4u);
  let bed_id = i32(bed_row.x);
  let bed_h = g_hash(bed_id, unit_id, 5, seed);
  let bed_thick = max(bed_row.w * local_bed_thick, 0.14);
  let up_in_bed = clamp(bed_row.y / max(bed_row.w, 1e-4), 0.0, 1.0);
  let bed_bevel = smoothstep(0.0, max(0.12, fp_m * 0.75 / bed_thick), min(up_in_bed, 1.0 - up_in_bed));

  let scar = g_fbm3(vec3f(s_m / 38.0, z_m / 26.0, 4.5), 0.55, 0.1, seed + 5u);
  let wear = g_fbm3(vec3f(s_m / 14.0, z_m / 6.0, 9.5), 0.6, 0.15, seed + 6u);

  var protrude = 0.0;
  var fresh = 0.0;
  var crack = 0.0;

  let buttress = g_ridge3(vec3f(s_m / 72.0, z_m / 420.0, 2.1), 0.48, 3u, seed + 70u) - 0.48;
  let flute = g_ridge3(vec3f(s_m / 22.0, z_m / 150.0, 4.3), 0.48, 2u, seed + 71u) - 0.48;
  let chimney = smoothstep(0.55, 0.92, 1.0 - abs(g_gn3(vec3f(s_m / 58.0, z_m / 360.0, 6.2), seed + 72u)));
  protrude += bed_step * (1.55 * buttress + 0.62 * flute - 0.85 * chimney) * (0.45 + 0.55 * unit_hard);

  let j1_span = max(cfg.rockJoints.x, 1.5);
  let j2_span = j1_span * 0.31;
  let j_depth = cfg.rockJoints.y;
  let r1 = g_row((s_m + 0.06 * z_m + 1.4 * g_gn3(vec3f(s_m / 21.0, z_m / 17.0, 2.5), seed + 7u)) / j1_span, 0.78, seed + 8u);
  let r2 = g_row((s_m - 0.10 * z_m + 0.7 * g_gn3(vec3f(s_m / 8.0, z_m / 9.0, 3.5), seed + 9u)) / j2_span, 0.82, seed + 10u);
  let g1 = g_hash(i32(r1.x), unit_id, 1, seed + 11u);
  let g2 = g_hash(i32(r2.x), unit_id * 3, 2, seed + 11u);
  let e1 = min(r1.y, r1.z) * j1_span;
  let e2 = min(r2.y, r2.z) * j2_span;
  let b1 = smoothstep(0.0, max(0.65, fp_m * 1.8), e1);
  let b2 = smoothstep(0.0, max(0.35, fp_m * 1.8), e2);

  protrude += unit_hard * bed_step * (0.90 * g_bell(g1, 1u) * b1 + 0.34 * g_bell(g2, 1u) * b2);
  protrude += unit_hard * bed_step * ((r1.y - r1.z) * 0.045 * j1_span * g_bell(g1, 2u) * b1 + (r2.y - r2.z) * 0.045 * j2_span * g_bell(g2, 2u) * b2);

  let a1 = 0.14 + 0.42 * pow(g_unit(g_hash(i32(r1.x), 3, 3, seed), 1u), 2.5);
  let a2 = 0.06 + 0.16 * pow(g_unit(g_hash(i32(r2.x), 4, 3, seed), 1u), 2.5);
  let w1 = max(a1, 1.35 * fp_m);
  let w2 = max(a2, 1.35 * fp_m);
  let j1 = exp(-(e1 / w1) * (e1 / w1)) * (a1 / w1) * unit_hard;
  let j2 = exp(-(e2 / w2) * (e2 / w2)) * (a2 / w2) * unit_hard;
  protrude -= j_depth * (1.05 * a1 * 1.8 * j1 + a2 * 1.6 * j2);

  let t_clamp = min(bed_thick, 3.0);
  let w_bed = g_shows(bed_thick * 0.6, fp_m);
  let ledge = (unit_hard - 0.56) * 2.10 * bed_step * unit_bevel + w_bed * t_clamp * bed_step * 0.36 * g_bell(bed_h, 1u) * (0.5 + unit_hard) * bed_bevel;
  protrude += ledge + 0.10 * t_clamp * bed_step * g_gn3(vec3f(s_m / 11.0, g_unit(bed_h, 4u) * 90.0, 0.5), seed + 12u);

  let block_w = max(bed_thick * (0.7 + 1.1 * g_unit(bed_h, 5u)), 0.24);
  if (block_w > 2.2 * fp_m) {
    let br = g_row((s_m + 0.10 * (y_strat - f32(bed_id) * local_bed_thick) * g_bell(bed_h, 6u)) / block_w + 31.0 * g_unit(bed_h, 7u), 0.72, bed_h);
    let q = g_hash(i32(br.x), 0, 7, bed_h);
    let eb = min(br.y, br.z) * block_w;
    let bb = smoothstep(0.0, max(0.10, fp_m * 0.9), eb) * bed_bevel;
    let lost_prob = cfg.rockJoints.z * (0.16 + 0.58 * smoothstep(0.05, 0.55, scar) + 0.18 * clamp(wear, 0.0, 1.0));
    let gone = select(0.0, 1.0, g_unit(q, 1u) < lost_prob);
    protrude -= t_clamp * bed_step * bb * (0.09 * g_bell(q, 2u) + gone * (0.22 + 0.52 * g_unit(q, 3u)));
    fresh = max(fresh, gone * (0.35 + 0.65 * g_unit(q, 4u)) * smoothstep(-0.15, 0.50, scar));
    protrude += bb * ((br.y - br.z) * 0.35 * block_w * 0.09 * g_bell(q, 5u) + (up_in_bed - 0.5) * t_clamp * 0.10 * g_bell(q, 6u));
    let ab = 0.02 + 0.05 * pow(g_unit(q, 7u), 2.0);
    let wb = max(ab, 1.10 * fp_m);
    let jb = exp(-(eb / wb) * (eb / wb)) * (ab / wb);
    protrude -= 1.6 * ab * j_depth * jb;
    crack = max(crack, jb * 0.80);
  }

  let e_part = min(up_in_bed, 1.0 - up_in_bed) * bed_thick;
  let part_h = g_hash(bed_id + select(1, 0, up_in_bed < 0.5), 0, 9, seed);
  let ap = 0.04 + 0.14 * pow(g_unit(part_h, 1u), 2.5) * (0.4 + min(bed_thick, 1.5));
  let wp = max(ap, 1.15 * fp_m);
  let jp = exp(-(e_part / wp) * (e_part / wp)) * (ap / wp) * smoothstep(-0.55, 0.25, g_gn3(vec3f(s_m / 6.0, g_unit(part_h, 2u) * 70.0, 0.5), seed + 13u) + 0.40);
  protrude -= 2.0 * ap * j_depth * jp;
  crack = max(crack, max(jp * 0.85, max(0.70 * j1, 0.50 * j2)));

  let col_span = cfg.rockSlope.z;
  if (col_span > 0.05) {
    let w_col = g_shows(col_span * 0.7, fp_m);
    if (w_col > 0.005) {
      let cc = g_cell2(world_p.xy / col_span, 0.32, seed + 25u);
      let c_w = max(0.035, fp_m * 0.9 / col_span);
      let c_crack = (1.0 - smoothstep(0.0, c_w * 2.5, cc.edge)) * w_col;
      let c_step = (g_unit(cc.id, 2u) - 0.5) * col_span * 0.58 * w_col;
      let cross_j = abs(fract((z_m + g_unit(cc.id, 3u) * 4.0) / (col_span * 1.4)) - 0.5);
      let h_crack = (1.0 - smoothstep(0.0, 0.06, 0.5 - cross_j)) * w_col;
      protrude += c_step - c_crack * col_span * 0.20 - h_crack * 0.05;
      crack = max(crack, max(c_crack * 0.85, h_crack * 0.55));
    }
  }

  let slot_cut = cfg.rockSlope.w;
  if (slot_cut > 0.01) {
    let w_sl = g_shows(1.8, fp_m);
    let wave = sin(z_m * 0.95 + 1.4 * g_gn3(vec3f(s_m / 9.5, z_m / 6.0, 0.5), seed + 30u));
    let flute_s = sin(z_m * 2.6 + 0.8 * g_gn3(vec3f(s_m / 3.5, z_m / 3.5, 1.5), seed + 31u));
    protrude += slot_cut * w_sl * (0.35 * wave + 0.10 * flute_s);
  }

  let fk = 0.4 + 0.6 * unit_hard;
  let w9 = g_shows(9.0, fp_m);
  let w3 = g_shows(3.4, fp_m);
  let w13 = g_shows(1.3, fp_m);
  let w05 = g_shows(0.5, fp_m);
  if (w9 > 0.0) { protrude += fk * 0.72 * bed_step * w9 * g_facet2(vec2f(s_m / 9.0, z_m / 7.2), 1.0, seed + 40u); }
  if (w3 > 0.0) { protrude += fk * 0.30 * bed_step * w3 * g_facet2(vec2f(s_m / 3.4, z_m / 2.7), 1.0, seed + 41u); }
  if (w13 > 0.0) { protrude += fk * 0.14 * bed_step * w13 * g_facet2(vec2f(s_m / 1.3, z_m / 1.0), 1.0, seed + 42u); }
  if (w05 > 0.0) { protrude += fk * 0.06 * bed_step * w05 * g_facet2(vec2f(s_m / 0.5, z_m / 0.4), 1.0, seed + 43u); }
  protrude += 0.20 * fk * bed_step * g_fbm3(vec3f(s_m / 4.2, z_m / 3.1, 0.5), 0.56, fp_m / 4.0, seed + 44u);
  protrude = clamp(protrude, -cfg.rockJoints.w, cfg.rockJoints.w);

  fresh = max(fresh, smoothstep(0.42, 0.75, scar) * 0.8 * cfg.rockJoints.z);
  let rs = g_gn3(vec3f(s_m / 2.4, z_m / 85.0, 0.5), seed + 50u) + 0.60 * g_gn3(vec3f(s_m / 0.9, z_m / 48.0, 0.5), seed + 51u);
  let runoff = select(0.0, 0.68 * smoothstep(0.24, 0.85, rs + 0.75 * g_gn3(vec3f(s_m / 70.0, z_m / 60.0, 0.5), seed + 52u) - 0.18) * (1.0 - 0.8 * fresh), unit_kind < 1.5);
  let rust = select(0.0, smoothstep(0.35, 0.80, g_gn3(vec3f(s_m / 7.0, z_m / 40.0, 0.5), seed + 53u) + 0.4 * g_gn3(vec3f(s_m / 1.7, z_m / 25.0, 0.5), seed + 54u)) * cfg.rockStain.w, unit_kind < 1.5);
  let lichen = clamp(0.65 + 0.5 * g_gn3(vec3f(s_m / 45.0, z_m / 45.0, 0.5), seed + 55u), 0.0, 1.0) * (1.0 - fresh) * cfg.rockSecondary.w;

  let up_in_unit = clamp(unit_row.y / max(unit_row.w, 1e-4), 0.0, 1.0);
  let ledge_top = select(0.0, smoothstep(0.12, 0.55, up_in_unit) * (1.0 - smoothstep(0.65, 0.96, up_in_unit)), unit_kind > 1.5);
  let chimney_snow = chimney * smoothstep(0.10, 0.55, g_gn3(vec3f(s_m / 60.0, z_m / 90.0, 2.2), seed + 59u));
  let bench_ribbon = clamp(ledge_top * smoothstep(-0.10, 0.45, g_gn3(vec3f(s_m / 120.0, z_m / 65.0, 0.5), seed + 58u)) + 0.72 * chimney_snow, 0.0, 1.0);

  return CliffFace(
    protrude,
    fresh,
    clamp(crack, 0.0, 1.0),
    g_bell(bed_h, 21u),
    g_bell(bed_h, 22u),
    unit_hard,
    unit_kind,
    runoff,
    rust,
    lichen,
    bench_ribbon,
  );
}
