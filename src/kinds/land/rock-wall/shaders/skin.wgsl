// #import ./skin-noise.wgsl

// source: legacy rock-look/land-kinds/matter.ts Beer-Lambert stain & crustose lichen
fn rock_coat_stain(col: vec3f, coat_k: vec3f, amount: f32) -> vec3f {
  let t = max(0.0, amount);
  return col * vec3f(exp(-t * coat_k.x), exp(-t * coat_k.y), exp(-t * coat_k.z));
}

fn rock_apply_lichen(share_in: f32, pos: vec3f, nz: f32, fp: f32, seed: u32, gold: f32, col_in: vec3f, h_in: f32, a_in: f32) -> array<f32, 5> {
  var col = col_in;
  var h = h_in;
  var a = a_in;
  let like = clamp(0.35 + 0.75 * nz, 0.0, 1.0) * clamp(0.45 + 0.8 * rock_noise3(pos.x / 0.9, pos.y / 0.9, pos.z / 0.7, seed + 20u), 0.0, 1.0);
  let share = share_in * like;
  if (share < 0.01) {
    return array<f32, 5>(col.x, col.y, col.z, h, a);
  }
  for (var q: i32 = 0; q < 3; q++) {
    let l = select(select(0.026, 0.07, q == 1), 0.17, q == 0);
    if (l < 2.0 * fp) {
      col = mix(col, vec3f(0.3243, 0.3021, 0.2014), clamp(share * 0.16, 0.0, 1.0));
      break;
    }
    let wob = 0.10 * rock_noise3(pos.x / l * 3.0, pos.y / l * 3.0, pos.z / l * 3.0, seed + u32(q))
      + 0.06 * rock_noise3(pos.x / l * 8.0, pos.y / l * 8.0, pos.z / l * 8.0, seed + 5u + u32(q));
    let cell = rock_c3_cell(pos.x / l, pos.y / l, pos.z / l, seed + 10u + u32(q));
    let cid = u32(cell.w);
    let thr = share * select(1.2, 0.8, q == 0);
    if (rock_bit(cid, 0u) > thr) {
      continue;
    }
    let rad = 0.10 + 0.34 * pow(rock_bit(cid, 10u), 1.6);
    let d = cell.x + wob;
    if (d > rad) {
      continue;
    }
    let k = rock_bit(cid, 20u);
    var lc = vec3f(0.3504, 0.3607, 0.1630);
    if (k < gold) {
      lc = vec3f(0.5129, 0.2400, 0.0225);
    } else if (k < 0.62) {
      lc = vec3f(0.3243, 0.3021, 0.2014);
    } else if (k < 0.86) {
      lc = vec3f(0.0453, 0.0394, 0.0314);
    }
    let rim = rock_step(rad, rad - 0.07, d);
    let crumb = 0.45 + 0.55 * clamp(0.7 + 0.8 * rock_noise3(pos.x / l * 13.0, pos.y / l * 13.0, pos.z / l * 13.0, seed + 30u), 0.0, 1.0);
    let old = 1.0 - 0.35 * rock_step(0.6 * rad, 0.0, d);
    let w_ov = 0.62 * rim * crumb * old * rock_step(2.0, 4.0, l / max(fp, 1e-6));
    let tone_l = 0.80 + 0.25 * rock_step(0.6 * rad, rad, d);
    col = mix(col, lc * tone_l, clamp(w_ov, 0.0, 1.0));
    h += 0.0006 * rim * crumb;
    a = mix(a, 1.0, rim);
  }
  return array<f32, 5>(col.x, col.y, col.z, h, a);
}

struct RockSkinSpec {
  body_col: vec3f,
  rough_rock: f32,
  base_a: f32,
  mottle_k: f32,
  rust_w: f32,
  dark_w: f32,
  lich_w: f32,
  pit_l: f32,
  pit_deep: f32,
  pit_share: f32,
  grain_m: f32,
  lam_m: f32,
  cross_k: f32,
  bed_tone: f32,
  big_s: f32,
  bed_m: f32,
  dip: f32,
  dip_way: f32,
  column_width_m: f32,
  shore_wet_top_m: f32,
  sea_level_m: f32,
  flint_spacing_m: f32,
  top_turf_z_m: f32,
  seed: u32,
}

struct RockSkinOut {
  albedo: vec3f,
  height_m: f32,
  rough_a: f32,
  wet: f32,
  open: f32,
  is_snow: f32,
}

// source: legacy rock-look/{land-kinds/matter.ts rock, rock-look/skins.ts columnSkin, land-kinds/lands/wet.ts bedFlint}
fn rock_skin_eval(
  pos: vec3f,
  n: vec3f,
  pid: u32,
  bed_id: i32,
  edge_m: f32,
  age_in: f32,
  col_id: u32,
  col_face: i32,
  is_stone: bool,
  fp: f32,
  spec: RockSkinSpec
) -> RockSkinOut {
  let rust_k = vec3f(1.0745, 1.6814, 3.1925);
  let dark_k = vec3f(3.2459, 3.3881, 3.4890);
  let skin_seed = select(spec.seed + 20u, spec.seed + 40u + (pid & 7u), is_stone);

  if (spec.top_turf_z_m > 0.0 && !is_stone && n.z > 0.70 && pos.z > spec.top_turf_z_m) {
    let gr_c = vec3f(0.0794, 0.0916, 0.0333) * (1.0 + 0.16 * rock_f2_oct(pos.x, pos.y, 3.0, 0.35, fp, 392u, 6));
    return RockSkinOut(gr_c, 0.03 * rock_f2_oct(pos.x, pos.y, 0.4, 0.6, fp, 393u, 4), 0.95, 0.0, 0.92, 0.0);
  }

  let l1 = min(1.0, 1.2) * spec.big_s;
  let age = 0.25 + 0.75 * age_in;
  var h: f32 = 0.0;
  var tone: f32 = spec.mottle_k * 1.4 * (rock_bit(pid, 5u) - 0.5);
  let gap = rock_step(0.0, 0.012 + 1.5 * fp, edge_m);
  var glossy = spec.base_a;
  var open_v: f32 = 1.0;

  if (spec.bed_tone > 0.001) {
    let b_l = max(spec.bed_m, 0.3) * spec.big_s;
    let zz = pos.z + spec.dip * (cos(spec.dip_way) * pos.x + sin(spec.dip_way) * pos.y)
      + 0.12 * b_l * rock_noise2(pos.x / (6.0 * b_l), pos.y / (6.0 * b_l), skin_seed + 20u);
    let vis = max(fp * min(length(n.xy) / max(abs(n.z), 0.08) + spec.dip + 0.05, 1.0), 1e-6);
    if (b_l > 1.5 * vis) {
      let bd = rock_bed_eval(zz, b_l, skin_seed + 23u);
      let bid = rock_hash2(bed_id, 3, skin_seed);
      let fb = rock_step(1.5, 4.0, b_l / vis);
      tone += fb * spec.bed_tone * (rock_bit(bid, 0u) - 0.5) * 1.5;
      if (spec.lam_m > 0.001 && spec.lam_m * spec.big_s > 1.6 * vis) {
        let a_cr = spec.cross_k * (0.3 + rock_bit(bid, 15u));
        let an = 0.6 + (rock_bit(bid, 20u) - 0.5) * 1.6;
        let lm = spec.lam_m * spec.big_s;
        let sl = zz + a_cr * (0.45 + 0.55 * bd.y) * (cos(an) * pos.x + sin(an) * pos.y)
          + 0.10 * lm * rock_noise2(pos.x / (9.0 * lm), pos.y / (9.0 * lm), skin_seed + 26u);
        let on = rock_step(-0.9, 0.8, rock_noise3(pos.x / (30.0 * lm), pos.y / (30.0 * lm), pos.z / (8.0 * lm), skin_seed + 27u));
        var wl = lm * 2.6;
        for (var q: i32 = 0; q < 2; q++) {
          if (wl < 1.6 * vis) { break; }
          let lb = rock_bed_eval(sl, wl, skin_seed + 25u + u32(9 * q));
          let lg = rock_step(1.6, 4.0, wl / vis) * on;
          let lid = u32(lb.x);
          tone += lg * spec.bed_tone * 0.55 * (rock_bit(lid, 0u) - 0.5);
          h += lg * wl * 0.09 * (rock_bit(lid, 10u) - 0.5 - rock_step(0.18, 0.0, lb.z) * 0.5);
          wl /= 2.6;
        }
      }
    }
  }

  let rf_l = min(l1, 0.35);
  h += spec.rough_rock * pow(l1, 0.8) * 0.55 * rock_f3_oct(pos.x, pos.y, pos.z, rf_l, 0.8, fp, skin_seed + 1u, 8) * pow(min(1.0, 0.35 / l1), 0.8);

  if (spec.pit_l > 0.001 && spec.pit_l * spec.big_s > 2.0 * fp) {
    let pl = spec.pit_l * spec.big_s;
    let cl = spec.pit_share * (0.4 + 1.2 * clamp(0.5 + 0.8 * rock_noise3(pos.x / (pl * 9.0), pos.y / (pl * 9.0), pos.z / (pl * 5.0), skin_seed + 33u), 0.0, 1.0));
    for (var q: i32 = 0; q < 2; q++) {
      let lq = pl * select(1.0, 0.38, q == 1);
      if (lq < 2.0 * fp) { break; }
      let cc = rock_c3_cell(pos.x / lq + f32(q) * 3.0, pos.y / lq, pos.z / lq, skin_seed + 30u + u32(q));
      let cid = u32(cc.w);
      let rad = 0.22 + 0.30 * rock_bit(cid, 10u);
      let d = cc.x * (1.0 + 0.25 * rock_noise3(pos.x / (0.4 * lq), pos.y / (0.4 * lq), pos.z / (0.4 * lq), skin_seed + 34u));
      if (rock_bit(cid, 0u) < cl && d < rad) {
        let q2 = sqrt(max(0.0, 1.0 - (d / rad) * (d / rad))) * rock_step(2.0, 4.0, lq / max(fp, 1e-6));
        h -= spec.pit_deep * lq * rad * 2.0 * q2;
        open_v *= 1.0 - 0.35 * q2;
      }
    }
  }

  let mot = max(0.3, 1.0 + tone + spec.mottle_k * (0.9 * rock_noise3(pos.x / (0.9 * l1), pos.y / (0.9 * l1), pos.z / (0.9 * l1), skin_seed + 5u) + 0.6 * rock_f3_oct(pos.x, pos.y, pos.z, 0.22 * l1, 0.25, fp, skin_seed + 15u, 4)));
  var col = spec.body_col * mot;

  if (spec.grain_m > 0.0005 && spec.grain_m > 0.8 * fp) {
    let f_g = rock_step(0.8, 2.2, spec.grain_m / max(fp, 1e-6));
    let wx = 0.35 * rock_noise3(pos.x / spec.grain_m * 0.8, pos.y / spec.grain_m * 0.8, pos.z / spec.grain_m * 0.8, skin_seed + 12u);
    let cc = rock_c3_cell(pos.x / spec.grain_m + wx, pos.y / spec.grain_m - wx, pos.z / spec.grain_m + wx, skin_seed + 10u);
    let cid = u32(cc.w);
    let r_g = rock_bit(cid, 0u);
    var gc = vec3f(0.2932, 0.2781, 0.2525);
    if (r_g <= 0.30) {
      gc = vec3f(0.2030, 0.1916, 0.1774);
    } else if (r_g <= 0.66) {
      gc = vec3f(0.2700, 0.2252, 0.1729);
    }
    let v_g = 1.0 + 0.24 * (rock_bit(cid, 10u) - 0.5);
    col = mix(col, (col / max(spec.body_col, vec3f(0.01))) * gc * v_g, f_g);
    h += f_g * spec.grain_m * 0.10 * (rock_bit(cid, 20u) - 0.5);
    if (rock_bit(cid, 14u) > 0.88) {
      glossy = mix(glossy, 0.32, f_g);
    }
    let g2 = spec.grain_m * 0.5;
    let cf = rock_c3_cell(pos.x / g2, pos.y / g2 + wx, pos.z / g2, skin_seed + 13u);
    let fn_s = 0.10 * (1.0 + 0.7 * rock_noise3(pos.x / (5.0 * spec.grain_m), pos.y / (5.0 * spec.grain_m), pos.z / (5.0 * spec.grain_m), skin_seed + 14u));
    if (rock_bit(u32(cf.w), 0u) < fn_s) {
      col = mix(col, vec3f(0.0499, 0.0435, 0.0363), 0.92 * f_g);
    } else {
      col *= 1.0 + f_g * 0.10;
    }
  }

  let sky_up = clamp(0.45 + 0.7 * n.z, 0.0, 1.0);
  let patch_v = rock_f3_oct(pos.x, pos.y, 0.75 * pos.z, 1.3 * l1, 0.55, fp, skin_seed + 7u, 5);
  if (spec.rust_w > 0.001) {
    col = rock_coat_stain(col, rust_k, spec.rust_w * (0.30 * exp(-edge_m / (0.05 * l1 + fp)) * (0.5 + age) + 0.28 * rock_step(0.1, 1.7, patch_v + 0.6 * age - 0.3)));
  }
  if (spec.dark_w > 0.001) {
    col = rock_coat_stain(col, dark_k, 0.30 * spec.dark_w * rock_step(-0.9, 1.3, 0.8 * patch_v + 0.8 * (age - 0.5)) * (0.35 + 0.65 * sky_up) * 0.95);
  }
  if (edge_m < 0.05 * l1) {
    let t_ed = (1.0 - edge_m / (0.05 * l1)) * rock_step(0.2 * l1, 0.02 * l1, fp) * 0.10;
    col *= 1.0 + t_ed;
  }

  var wet_v: f32 = 0.0;
  if (spec.column_width_m > 0.001 && !is_stone) {
    let side = abs(n.z) < 0.6;
    if (side) {
      let bl = 0.085 * spec.column_width_m / 0.5 * (0.8 + 0.5 * rock_bit(rock_hash2(i32(col_id), col_face, 3u), 0u));
      if (bl > 2.5 * fp) {
        let bd = rock_bed_eval(pos.z + 0.012 * rock_noise3(pos.x / 0.12, pos.y / 0.12, pos.z / 0.12, spec.seed + 61u), bl, rock_hash2(i32(col_id), col_face, 7u));
        let kb = rock_step(2.5, 6.0, bl / max(fp, 1e-6)) * (0.4 + 0.6 * clamp(0.5 + rock_noise3(pos.x / 0.4, pos.y / 0.4, pos.z / 0.3, spec.seed + 62u), 0.0, 1.0));
        h += kb * bl * (0.022 * rock_step(0.0, 0.5, bd.y) * rock_step(1.0, 0.8, bd.y) + 0.016 * (rock_bit(u32(bd.x), 0u) - 0.5));
      }
    }
    col *= 0.9 + 0.2 * rock_bit(col_id, 10u);
    if (spec.shore_wet_top_m > 0.01) {
      let wet_top = spec.shore_wet_top_m;
      let up_sea = pos.z - spec.sea_level_m + 0.25 * rock_noise3(pos.x / 1.4, pos.y / 1.4, pos.z / 0.8, spec.seed + 63u) + 0.12 * rock_noise3(pos.x / 0.3, pos.y / 0.3, pos.z / 0.3, spec.seed + 64u);
      let weed = rock_step(0.55 * wet_top, 0.15 * wet_top, up_sea) * rock_step(-0.5, 0.5, rock_f3_oct(pos.x, pos.y, pos.z, 0.45, 0.5, fp, spec.seed + 65u, 5) + 0.4);
      let tar = rock_step(0.35 * wet_top, 0.70 * wet_top, up_sea) * rock_step(1.5 * wet_top, 1.05 * wet_top, up_sea);
      col = mix(col, vec3f(0.0453, 0.0394, 0.0314), clamp(0.62 * tar * rock_step(-0.9, 0.4, rock_f3_oct(pos.x, pos.y, pos.z, 0.7, 0.45, fp, spec.seed + 66u, 6)), 0.0, 1.0));
      col = mix(col, vec3f(0.0582, 0.0459, 0.0220), clamp(0.85 * weed, 0.0, 1.0));
      glossy = mix(glossy, 0.9, weed);
      wet_v = 0.95 * rock_step(1.0 * wet_top, 0.55 * wet_top, up_sea);
      let dry_u = rock_step(1.3 * wet_top, 1.9 * wet_top, up_sea);
      if (dry_u > 0.01) {
        let lr = rock_apply_lichen(0.85 * dry_u * select(1.0, 0.35, side), pos, n.z, fp, spec.seed + 67u, 0.10 * rock_step(1.6 * wet_top, 2.4 * wet_top, up_sea), col, h, glossy);
        col = vec3f(lr[0], lr[1], lr[2]); h = lr[3]; glossy = lr[4];
      }
    }
  } else if (spec.lich_w > 0.01) {
    let lr = rock_apply_lichen(spec.lich_w * (0.3 + 0.9 * age), pos, n.z, fp, skin_seed + 70u, 0.03, col, h, glossy);
    col = vec3f(lr[0], lr[1], lr[2]); h = lr[3]; glossy = lr[4];
  }

  if (spec.flint_spacing_m > 0.01 && !is_stone) {
    let sp = spec.flint_spacing_m;
    let zf = pos.z + 0.10 * rock_noise2(pos.x / 9.0, pos.y / 9.0, 401u) + 0.02 * pos.x;
    let kf = i32(floor(zf / sp));
    let z0 = (f32(kf) + 0.5 + 0.35 * (rock_bit(rock_hash2(kf, 4, 402u), 0u) - 0.5)) * sp;
    let much = rock_step(0.25, 0.90, rock_bit(rock_hash2(kf, 5, 402u), 0u)) * rock_step(-0.6, 0.7, rock_noise2(pos.x / 6.0, pos.y / 6.0 + f32(kf) * 7.0, 403u));
    if (much > 0.02 && abs(zf - z0) < 0.40 && fp < 0.25) {
      let wob = 0.5 * rock_noise3(pos.x / 0.11, pos.y / 0.11, zf / 0.09, 404u);
      let cc = rock_c3_cell(pos.x / 0.42, pos.y / 0.42, 0.5 + (zf - z0) / 0.34, 405u + (u32(kf) & 63u));
      let cid = u32(cc.w);
      if (rock_bit(cid, 0u) <= 0.8 * much) {
        let rad = 0.13 + 0.22 * rock_bit(cid, 10u);
        let d = cc.x + 0.16 * wob - rad;
        let ff = rock_step(0.25, 0.08, fp) * rock_step(0.02 + fp, -0.02 - fp, d);
        if (ff > 0.0) {
          let rind = rock_step(-0.03, -0.09, d);
          col = mix(col, vec3f(0.8074, 0.7893, 0.7364), 0.35 * ff * (1.0 - rind));
          col = mix(col, vec3f(0.0521, 0.0501, 0.0468), 0.85 * ff * rind);
          glossy = mix(glossy, 0.28, ff * rind);
          h += 0.03 * ff;
        }
      }
    }
    if (spec.shore_wet_top_m > 0.01) {
      let foot_alg = 0.7 * rock_step(3.4, 1.2, pos.z - spec.sea_level_m + 0.6 * rock_noise2(pos.x / 4.0, pos.y / 4.0, 394u)) * rock_step(-1.0, 1.0, pos.z - spec.sea_level_m);
      col = mix(col, vec3f(0.0517, 0.0469, 0.0194), foot_alg);
      wet_v = max(wet_v, rock_step(1.8, 0.2, pos.z - spec.sea_level_m));
    }
  }

  open_v *= 1.0 - 0.7 * (1.0 - gap);
  return RockSkinOut(max(col, vec3f(0.008)), h, glossy, wet_v, open_v, 0.0);
}

fn rock_skin_height_eval(
  pos: vec3f,
  n: vec3f,
  pid: u32,
  bed_id: i32,
  col_id: u32,
  col_face: i32,
  is_stone: bool,
  fp: f32,
  spec: RockSkinSpec
) -> f32 {
  if (spec.top_turf_z_m > 0.0 && !is_stone && n.z > 0.70 && pos.z > spec.top_turf_z_m) {
    return 0.03 * rock_f2_oct(pos.x, pos.y, 0.4, 0.6, fp, 393u, 4);
  }
  let skin_seed = select(spec.seed + 20u, spec.seed + 40u + (pid & 7u), is_stone);
  let l1 = min(1.0, 1.2) * spec.big_s;
  let rf_l = min(l1, 0.35);
  var h = spec.rough_rock * pow(l1, 0.8) * 0.55 * rock_f3_oct(pos.x, pos.y, pos.z, rf_l, 0.8, fp, skin_seed + 1u, 8) * pow(min(1.0, 0.35 / l1), 0.8);

  if (spec.bed_tone > 0.001 && spec.lam_m > 0.001) {
    let b_l = max(spec.bed_m, 0.3) * spec.big_s;
    let vis = max(fp * min(length(n.xy) / max(abs(n.z), 0.08) + spec.dip + 0.05, 1.0), 1e-6);
    if (spec.lam_m * spec.big_s > 1.6 * vis) {
      let zz = pos.z + spec.dip * (cos(spec.dip_way) * pos.x + sin(spec.dip_way) * pos.y)
        + 0.12 * b_l * rock_noise2(pos.x / (6.0 * b_l), pos.y / (6.0 * b_l), skin_seed + 20u);
      let bd = rock_bed_eval(zz, b_l, skin_seed + 23u);
      let bid = rock_hash2(bed_id, 3, skin_seed);
      let a_cr = spec.cross_k * (0.3 + rock_bit(bid, 15u));
      let an = 0.6 + (rock_bit(bid, 20u) - 0.5) * 1.6;
      let lm = spec.lam_m * spec.big_s;
      let sl = zz + a_cr * (0.45 + 0.55 * bd.y) * (cos(an) * pos.x + sin(an) * pos.y)
        + 0.10 * lm * rock_noise2(pos.x / (9.0 * lm), pos.y / (9.0 * lm), skin_seed + 26u);
      let on = rock_step(-0.9, 0.8, rock_noise3(pos.x / (30.0 * lm), pos.y / (30.0 * lm), pos.z / (8.0 * lm), skin_seed + 27u));
      var wl = lm * 2.6;
      for (var q: i32 = 0; q < 2; q++) {
        if (wl < 1.6 * vis) { break; }
        let lb = rock_bed_eval(sl, wl, skin_seed + 25u + u32(9 * q));
        let lg = rock_step(1.6, 4.0, wl / vis) * on;
        let lid = u32(lb.x);
        h += lg * wl * 0.09 * (rock_bit(lid, 10u) - 0.5 - rock_step(0.18, 0.0, lb.z) * 0.5);
        wl /= 2.6;
      }
    }
  }

  if (spec.pit_l > 0.001 && spec.pit_l * spec.big_s > 2.0 * fp) {
    let pl = spec.pit_l * spec.big_s;
    let cl = spec.pit_share * (0.4 + 1.2 * clamp(0.5 + 0.8 * rock_noise3(pos.x / (pl * 9.0), pos.y / (pl * 9.0), pos.z / (pl * 5.0), skin_seed + 33u), 0.0, 1.0));
    for (var q: i32 = 0; q < 2; q++) {
      let lq = pl * select(1.0, 0.38, q == 1);
      if (lq < 2.0 * fp) { break; }
      let cc = rock_c3_cell(pos.x / lq + f32(q) * 3.0, pos.y / lq, pos.z / lq, skin_seed + 30u + u32(q));
      let cid = u32(cc.w);
      let rad = 0.22 + 0.30 * rock_bit(cid, 10u);
      let d = cc.x * (1.0 + 0.25 * rock_noise3(pos.x / (0.4 * lq), pos.y / (0.4 * lq), pos.z / (0.4 * lq), skin_seed + 34u));
      if (rock_bit(cid, 0u) < cl && d < rad) {
        let q2 = sqrt(max(0.0, 1.0 - (d / rad) * (d / rad))) * rock_step(2.0, 4.0, lq / max(fp, 1e-6));
        h -= spec.pit_deep * lq * rad * 2.0 * q2;
      }
    }
  }

  if (spec.grain_m > 0.0005 && spec.grain_m > 0.8 * fp) {
    let f_g = rock_step(0.8, 2.2, spec.grain_m / max(fp, 1e-6));
    let wx = 0.35 * rock_noise3(pos.x / spec.grain_m * 0.8, pos.y / spec.grain_m * 0.8, pos.z / spec.grain_m * 0.8, skin_seed + 12u);
    let cc = rock_c3_cell(pos.x / spec.grain_m + wx, pos.y / spec.grain_m - wx, pos.z / spec.grain_m + wx, skin_seed + 10u);
    h += f_g * spec.grain_m * 0.10 * (rock_bit(u32(cc.w), 20u) - 0.5);
  }

  if (spec.column_width_m > 0.001 && !is_stone && abs(n.z) < 0.6) {
    let bl = 0.085 * spec.column_width_m / 0.5 * (0.8 + 0.5 * rock_bit(rock_hash2(i32(col_id), col_face, 3u), 0u));
    if (bl > 2.5 * fp) {
      let bd = rock_bed_eval(pos.z + 0.012 * rock_noise3(pos.x / 0.12, pos.y / 0.12, pos.z / 0.12, spec.seed + 61u), bl, rock_hash2(i32(col_id), col_face, 7u));
      let kb = rock_step(2.5, 6.0, bl / max(fp, 1e-6)) * (0.4 + 0.6 * clamp(0.5 + rock_noise3(pos.x / 0.4, pos.y / 0.4, pos.z / 0.3, spec.seed + 62u), 0.0, 1.0));
      h += kb * bl * (0.022 * rock_step(0.0, 0.5, bd.y) * rock_step(1.0, 0.8, bd.y) + 0.016 * (rock_bit(u32(bd.x), 0u) - 0.5));
    }
  }

  if (spec.flint_spacing_m > 0.01 && !is_stone && fp < 0.25) {
    let sp = spec.flint_spacing_m;
    let zf = pos.z + 0.10 * rock_noise2(pos.x / 9.0, pos.y / 9.0, 401u) + 0.02 * pos.x;
    let kf = i32(floor(zf / sp));
    let z0 = (f32(kf) + 0.5 + 0.35 * (rock_bit(rock_hash2(kf, 4, 402u), 0u) - 0.5)) * sp;
    let much = rock_step(0.25, 0.90, rock_bit(rock_hash2(kf, 5, 402u), 0u)) * rock_step(-0.6, 0.7, rock_noise2(pos.x / 6.0, pos.y / 6.0 + f32(kf) * 7.0, 403u));
    if (much > 0.02 && abs(zf - z0) < 0.40) {
      let wob = 0.5 * rock_noise3(pos.x / 0.11, pos.y / 0.11, zf / 0.09, 404u);
      let cc = rock_c3_cell(pos.x / 0.42, pos.y / 0.42, 0.5 + (zf - z0) / 0.34, 405u + (u32(kf) & 63u));
      let cid = u32(cc.w);
      if (rock_bit(cid, 0u) <= 0.8 * much) {
        let rad = 0.13 + 0.22 * rock_bit(cid, 10u);
        let d = cc.x + 0.16 * wob - rad;
        h += 0.03 * rock_step(0.25, 0.08, fp) * rock_step(0.02 + fp, -0.02 - fp, d);
      }
    }
  }
  return h;
}
