// #import ../../../../engine/render/shaders/srgb.wgsl
// #import ./skin.wgsl

// source: legacy crags/photo-real/src/valley.rs snow_col
fn rock_snow_col(pos: vec3f, dirt: f32, seed: u32) -> vec3f {
  let base = vec3f(0.86, 0.885, 0.905);
  let grit = vec3f(0.33, 0.27, 0.20);
  let q = clamp(dirt * (0.55 + 0.9 * rock_crag_fbm3(pos.x * 0.2, pos.y * 0.2, pos.z * 0.2, 0.7, 0.01, seed)), 0.0, 1.0);
  return mix(base, grit, 0.45 * q);
}

struct RockCragTone {
  skin: vec3f,
  soft_col: vec3f,
  fresh: vec3f,
  iron: vec3f,
  black: vec3f,
  pale: vec3f,
  vary: f32,
  lichen: f32,
  snow: f32,
  green_h: f32,
  grain_kind: u32,
  seed: u32,
}

// source: legacy crags/crags/src/crag.rs Crag::paint
fn rock_crag_paint(
  pos: vec3f,
  n: vec3f,
  up_strat: f32,
  blk_id: u32,
  bed_id: u32,
  b_hard: f32,
  b_thick: f32,
  edge_m: f32,
  dry_shelter: f32,
  drain_area: f32,
  sun: vec3f,
  fp: f32,
  is_rubble: bool,
  tone: RockCragTone
) -> RockSkinOut {
  let sd = tone.seed;
  let speck = rock_crag_grain(pos, 1.3, fp, sd + 420u);
  let drift = rock_crag_fbm3(pos.x / 26.0, pos.y / 26.0, pos.z / 26.0, 0.62, fp / 26.0, sd + 421u);

  if (is_rubble) {
    let gr = rock_crag_grain(pos, 2.4, fp, sd + 422u);
    var c = mix(tone.skin, tone.fresh, 0.32) * max(0.25, 1.0 + 0.75 * gr + 0.25 * drift);
    let green = rock_step(tone.green_h + 40.0, tone.green_h - 80.0, pos.z + 60.0 * drift)
      * rock_step(0.05, 0.35, drift + 0.25 * crag_gn(pos.x * 0.2, pos.y * 0.2, pos.z * 0.2, sd + 423u));
    c = mix(c, vec3f(0.085, 0.092, 0.036) * (1.0 + 0.6 * gr), 0.8 * green);
    return RockSkinOut(max(c, vec3f(0.012)), 0.004 * rock_f3_oct(pos.x, pos.y, pos.z, 0.3, 0.8, fp, sd + 424u, 5), 0.90, 0.0, 0.95, 0.0);
  }

  let ut = crag_hash(i32(floor(up_strat / 38.0)), 3, 3, sd);
  var old = mix(tone.soft_col, tone.skin, rock_step(0.25, 0.70, b_hard)) * max(0.4, 1.0 + 0.8 * tone.vary * rock_crag_bell(ut, 2u));
  let hue = tone.vary * abs(rock_crag_bell(ut, 3u));
  old = vec3f(old.x * (1.0 + 0.10 * hue), old.y, old.z * (1.0 - 0.45 * hue));
  let bed_c = old * max(0.15, 1.0 + tone.vary * rock_crag_bell(bed_id, 9u) * rock_step(0.4, 1.5, b_thick / max(fp, 1e-4)));

  let grp = crag_gn(pos.x / 85.0, pos.y / 85.0, pos.z / 85.0, sd + 424u) + 0.5 * crag_gn(pos.x / 30.0, pos.y / 30.0, pos.z / 30.0, sd + 425u);
  let fresh_u = crag_bit(blk_id, 21u);
  let fresh_thr = 0.24 * rock_step(-0.15, 0.70, grp);
  let fresh = select(0.0, 1.0 - 0.75 * fresh_u / max(fresh_thr, 1e-4), fresh_u < fresh_thr);
  let dry = clamp(dry_shelter + rock_step(0.0, -0.5, n.z) * 0.40, 0.0, 1.0);

  let wide = crag_gn(pos.x / 140.0, pos.y / 140.0, pos.z / 140.0, sd + 436u) + 0.6 * crag_gn(pos.x / 52.0, pos.y / 52.0, pos.z / 52.0, sd + 437u);
  let blk_b = rock_crag_bell(blk_id, 33u);
  let far_grain = 0.55 * rock_step(0.3, 1.2, fp) * rock_crag_grain(pos, max(6.0 * fp, 0.2), fp, sd + 449u);
  var c = bed_c * exp(0.34 * wide + 0.40 * drift + 0.05 * blk_b + speck * (0.30 + 0.50 * rock_step(0.12, 1.0, fp)) + far_grain);
  let warm = crag_gn(pos.x / 40.0, pos.y / 40.0, pos.z / 40.0, sd + 426u) + 0.9 * crag_gn(pos.x / 150.0, pos.y / 150.0, pos.z / 150.0, sd + 438u);
  let c_lum = max(0.01, rec709_luma(c));
  let i_lum = max(0.01, rec709_luma(tone.iron));
  c = mix(c, tone.iron * (c_lum / i_lum), 0.38 * rock_step(0.0, 0.7, warm));
  c = vec3f(c.x * (1.0 + 0.04 * warm), c.y, c.z * (1.0 - 0.06 * warm));

  if (fp < 0.48) {
    let crack_fade = rock_step(0.48, 0.16, fp);
    let crack_w = max(0.008 + 0.03 * crag_bit(blk_id, 41u), 0.7 * fp);
    let crack_k = rock_step(-0.1, 0.35, crag_gn(pos.x * 0.25, pos.y * 0.25, pos.z * 0.25, sd + 440u));
    c *= 1.0 - 0.52 * crack_fade * crack_k * exp(-pow(edge_m / crack_w, 2.0));
  }

  if (tone.grain_kind == 2u && fp < 0.45) {
    let y_l = up_strat + 0.35 * min(b_thick, 1.5) * crag_gn(pos.x * 0.35, pos.y * 0.35, pos.z * 0.35, bed_id);
    c *= 1.0 + 0.16 * rock_step(0.45, 0.08, fp) * crag_gn(y_l / 0.11, crag_bit(bed_id, 6u) * 50.0, 0.5, sd + 445u);
  }

  c = mix(c, mix(tone.fresh, tone.iron, clamp(0.45 + 0.8 * drift + 0.3 * warm, 0.0, 1.0)), 0.55 * dry * rock_step(-0.35, 0.25, drift + 0.5 * warm));
  let inner = mix(tone.fresh, tone.iron, 0.75 * rock_step(0.0, 0.5, crag_gn(pos.x / 7.0, pos.y / 7.0, pos.z / 7.0, sd + 427u) + 0.4 * crag_gn(pos.x / 2.2, pos.y / 2.2, pos.z / 2.2, sd + 428u))) * (1.0 + 0.22 * speck);
  c = mix(c, inner, 0.85 * fresh);

  let wet_exp = (1.0 - dry) * (1.0 - fresh);
  let li = rock_step(-0.05, 0.45, rock_crag_fbm3(pos.x * 0.35, pos.y * 0.35, pos.z * 0.35, 0.72, fp * 0.35, sd + 429u) + 0.25 * drift + 0.35 * (tone.lichen - 0.5));
  c = mix(c, tone.black * 1.9, 0.52 * tone.lichen * li * wet_exp);
  if (fp < 0.12 && tone.lichen > 0.05) {
    let kl = rock_step(0.12, 0.03, fp);
    let ed = clamp(6.0 * fp, 0.02, 0.14);
    let fl1 = rock_crag_fbm3(pos.x * 5.0, pos.y * 5.0, pos.z * 5.0, 0.66, fp * 5.0, sd + 430u);
    c = mix(c, tone.pale * (1.0 + 0.5 * crag_gn(pos.x * 60.0, pos.y * 60.0, pos.z * 60.0, sd + 446u)), 0.72 * kl * rock_step(0.22, 0.22 + ed, fl1) * tone.lichen * wet_exp);
    let fl2 = rock_crag_fbm3(pos.x * 9.0 + 7.0, pos.y * 9.0 + 7.0, pos.z * 9.0 + 7.0, 0.66, fp * 9.0, sd + 447u);
    c = mix(c, tone.black, 0.75 * kl * rock_step(0.25, 0.25 + ed, fl2) * tone.lichen * wet_exp);
    let fl3 = rock_crag_fbm3(pos.x * 14.0 + 3.0, pos.y * 14.0 + 3.0, pos.z * 14.0 + 3.0, 0.60, fp * 14.0, sd + 448u);
    c = mix(c, vec3f(0.40, 0.21, 0.04), 0.70 * kl * rock_step(0.42, 0.42 + ed, fl3) * tone.lichen * wet_exp);
  }

  let seep = rock_step(0.12, 0.55, crag_gn(pos.x / 9.0, pos.y / 9.0, pos.z / 90.0, sd + 431u) + 0.18 * max(log2(max(drain_area, 1.0) / 900.0) * 0.30103, -0.5));
  let sline = rock_step(0.0, 0.55, crag_gn(pos.x / 1.3, pos.y / 1.3, pos.z / 45.0, sd + 432u) + 0.55 * crag_gn(pos.x / 3.6, pos.y / 3.6, pos.z / 70.0, sd + 433u) + 0.40 * crag_gn(pos.x / 0.35, pos.y / 0.35, pos.z / 20.0, sd + 434u) * rock_step(0.25, 0.08, fp));
  let run_s = seep * sline * rock_step(0.75, 0.45, n.z) * wet_exp;
  c = mix(c, tone.black, 0.78 * run_s);

  if (tone.snow > 0.0) {
    let sn_k = rock_step(0.70, 0.86, n.z + 0.10 * speck)
      * rock_step(0.0, 0.18, crag_gn(pos.x / 38.0, pos.y / 38.0, pos.z / 38.0, sd + 450u) + 0.5 * crag_gn(pos.x / 11.0, pos.y / 11.0, pos.z / 11.0, sd + 451u) + 0.9 * (tone.snow - 0.62) - 0.5 * max(dot(n, sun) - 0.55, 0.0));
    if (sn_k > 0.5) {
      return RockSkinOut(rock_snow_col(pos, 0.5, sd + 5u), 0.001 * speck, 0.72, 0.0, 1.0, 1.0);
    }
  }

  let lie_k = rock_step(0.62, 0.82, n.z);
  c = mix(c, mix(tone.skin, tone.fresh, 0.25) * (1.0 + 0.6 * speck), 0.6 * lie_k);
  if (tone.green_h > -40.0) {
    let gr_k = rock_step(tone.green_h + 60.0, tone.green_h - 60.0, pos.z + 70.0 * drift) * rock_step(0.50, 0.72, n.z + 0.25 * speck) * rock_step(-0.15, 0.15, drift + 0.3 * crag_gn(pos.x * 0.15, pos.y * 0.15, pos.z * 0.15, sd + 435u));
    c = mix(c, vec3f(0.075, 0.085, 0.032) * (1.0 + 0.5 * speck), 0.85 * gr_k);
  }
  let h_mic = 0.011 * pow(0.35, 0.8) * 0.55 * rock_f3_oct(pos.x, pos.y, pos.z, 0.35, 0.8, fp, sd + 1u, 7);
  let open_close = mix(0.65, 1.0, rock_step(0.0, 0.02 + 1.5 * fp, edge_m));
  let open_out = mix(1.0, open_close, rock_step(0.50, 0.12, fp));
  return RockSkinOut(max(c, vec3f(0.012)), h_mic, 0.86, 0.0, open_out, 0.0);
}
