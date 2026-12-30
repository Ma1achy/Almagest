// #import ./photo-laws.wgsl

// source: photo-real/src/{rock,valley,air}.rs and photo-real/gpu/parts.wgsl

fn sd_u32(v: f32) -> u32 { return bitcast<u32>(v); }

fn sd_has_air() -> bool { return sd_u32(scene_data[0].x) > 0u; }
fn sd_film_aces() -> bool { return scene_data[8].x > 0.5; }
fn sd_wall_count() -> u32 { return sd_u32(scene_data[0].w); }
fn sd_wall_head_off(wi: u32) -> u32 { return sd_u32(scene_data[1].x) + wi * 6u; }

fn sd_lerp_table(off: u32, w: u32, h: u32, x_in: f32, y_in: f32) -> vec3f {
  let x = clamp(x_in, 0.0, f32(w) - 1.001);
  let y = clamp(y_in, 0.0, f32(h) - 1.001);
  let i = u32(floor(x));
  let j = u32(floor(y));
  let p = x - f32(i);
  let q = y - f32(j);
  let o00 = off + j * w + i;
  let c00 = scene_data[o00].rgb;
  let c10 = scene_data[o00 + 1u].rgb;
  let c01 = scene_data[o00 + w].rgb;
  let c11 = scene_data[o00 + w + 1u].rgb;
  return mix(mix(c00, c10, p), mix(c01, c11, p), q);
}

fn sd_air_pass(h_m: f32, mu: f32) -> vec3f {
  let off = sd_u32(scene_data[0].x);
  if (off == 0u) { return vec3f(1.0); }
  let dims = sd_u32(scene_data[1].y);
  let w = dims & 0xffffu;
  let h = dims >> 16u;
  let y = sqrt(max(h_m, 0.0) / 8.0e4) * f32(h - 1u);
  let x = (sqrt(abs(mu)) * sign(mu) * 0.5 + 0.5) * f32(w - 1u);
  return sd_lerp_table(off, w, h, x, y);
}

fn sd_air_even(h_m: f32, mus: f32) -> vec3f {
  let off = sd_u32(scene_data[0].y);
  if (off == 0u) { return vec3f(0.0); }
  let dims = sd_u32(scene_data[1].z);
  let w = dims & 0xffffu;
  let h = dims >> 16u;
  let x = max((mus + 0.4) / 1.4, 0.0) * f32(w - 1u);
  let y = sqrt(max(h_m, 0.0) / 6.0e4) * f32(h - 1u);
  return sd_lerp_table(off, w, h, x, y);
}

fn sd_air_sky(d: vec3f) -> vec3f {
  let off = sd_u32(scene_data[0].z);
  if (off == 0u) { return vec3f(0.0); }
  let dims = sd_u32(scene_data[1].w);
  let sw = dims & 0xffffu;
  let sh = dims >> 16u;
  let u = fract(atan2(d.y, d.x) / 6.2831853 + 1.0) * f32(sw) - 0.5;
  let v = (sqrt(asin(min(abs(d.z), 1.0)) / 1.5707964) * sign(d.z) * 0.5 + 0.5) * f32(sh) - 0.5;
  let j = u32(clamp(floor(v), 0.0, f32(sh) - 2.0));
  let q = clamp(v - f32(j), 0.0, 1.0);
  let i0 = i32(floor(u));
  let p = u - f32(i0);
  let swi = i32(sw);
  let ia = u32(((i0 % swi) + swi) % swi);
  let ib = u32((((i0 + 1) % swi) + swi) % swi);
  let c00 = scene_data[off + j * sw + ia].rgb;
  let c10 = scene_data[off + j * sw + ib].rgb;
  let c01 = scene_data[off + (j + 1u) * sw + ia].rgb;
  let c11 = scene_data[off + (j + 1u) * sw + ib].rgb;
  return mix(mix(c00, c10, p), mix(c01, c11, p), q) * scene_data[6].rgb;
}

fn sd_air_heaven(d: vec3f) -> vec3f {
  let b = sd_air_sky(d);
  let cirrus = scene_data[5].w;
  if (d.z < 0.01 || cirrus <= 0.0) { return b; }
  let t = 8000.0 / (d.z + 0.03);
  let x = d.x * t / 1000.0;
  let y = d.y * t / 1000.0;
  let u = 0.86 * x + 0.5 * y;
  let v = -0.5 * x + 0.86 * y;
  let w = 0.9 * pr_gn(vec3f(u / 9.0, v / 7.0, 0.5), 901u);
  let big = pr_fbm(vec3f(u / 17.0, v / 9.0 + w, 0.5), 0.55, 0.05, 902u);
  let hair = pr_fbm(vec3f(u / 6.5 + w, v / 0.9 + 2.0 * w, 0.5), 0.66, 0.03, 903u);
  let m = pr_sm(-0.05, 0.75, big + 0.45 * hair);
  let tau = cirrus * m * (0.6 + 0.8 * clamp(0.5 + hair, 0.0, 1.0)) * min(1.0 / (d.z + 0.12), 4.0);
  let c = dot(d, cfg.sunDir.xyz);
  let g = 0.75;
  let ph = 0.0795775 * (0.75 * (1.0 - g * g) / pow(max(1.0 + g * g - 2.0 * g * c, 1e-4), 1.5) + 0.25);
  let a = exp(-tau);
  let star = scene_data[6].rgb;
  let l = star * sd_air_pass(9000.0, cfg.sunDir.z) * (ph * 1.25 + 0.045) + scene_data[5].rgb * star * 0.8;
  let ray = scene_data[2].rgb;
  let air_h = scene_data[2].w;
  let mie = scene_data[3].rgb;
  let hm = scene_data[3].w;
  let alt0 = scene_data[4].x;
  let mie_abs_rgb = select(vec3f(scene_data[4].y), scene_data[8].yzw, any(scene_data[8].yzw > vec3f(0.0)));
  let hz = pr_thru(alt0, d.z, min(t, 6.0e4), ray, air_h, mie + mie_abs_rgb, 0.0, hm);
  return b * a + l * hz * (1.0 - a);
}

fn sd_air_beam(z_rel: f32) -> vec3f {
  let alt0 = scene_data[4].x;
  return scene_data[6].rgb * sd_air_pass(alt0 + z_rel, cfg.sunDir.z);
}

fn sd_air_aerial(eye_alt_rel: f32, d: vec3f, dist_m: f32) -> array<vec3f, 2> {
  let ray = scene_data[2].rgb;
  let air_h = scene_data[2].w;
  let mie = scene_data[3].rgb;
  let hm = scene_data[3].w;
  let alt0 = scene_data[4].x + eye_alt_rel;
  let mie_abs_rgb = select(vec3f(scene_data[4].y), scene_data[8].yzw, any(scene_data[8].yzw > vec3f(0.0)));
  let g = scene_data[4].z;
  let r0 = scene_data[4].w;
  let star = scene_data[6].rgb;
  let thru_all = pr_thru(alt0, d.z, dist_m, ray, air_h, mie + mie_abs_rgb, 0.0, hm);
  let c = clamp(dot(d, cfg.sunDir.xyz), -1.0, 1.0);
  let pr = pr_phase_ray(c);
  let pm = pr_phase_mie(c, g);
  var add_l = vec3f(0.0);
  let steps = 4u;
  let dt = dist_m / f32(steps);
  for (var k = 0u; k < steps; k++) {
    let x = (f32(k) + 0.5) * dt;
    let y = max(alt0 + d.z * x, 0.0);
    let rf = ray * exp(-y / max(air_h, 1.0));
    let mf = mie * exp(-y / max(hm, 1.0));
    let mu = ((r0 + alt0) * cfg.sunDir.z + x * c) / (r0 + y);
    let passed = sd_air_pass(y, mu);
    let even = sd_air_even(y, mu);
    let glow = star * ((rf * pr + mf * pm) * passed + (rf + mf) * even);
    let tr_x = pr_thru(alt0, d.z, x, ray, air_h, mie + mie_abs_rgb, 0.0, hm);
    add_l += glow * tr_x * dt;
  }
  return array<vec3f, 2>(thru_all, add_l);
}

fn sd_find_bed(bed_off: u32, bed_count: u32, z: f32) -> u32 {
  var lo = 0u;
  var hi = bed_count;
  while (lo < hi) {
    let m = (lo + hi) / 2u;
    if (scene_data[bed_off + m].x <= z) { lo = m + 1u; } else { hi = m; }
  }
  return max(lo, 1u) - 1u;
}

fn sd_find_unit(unit_off: u32, unit_count: u32, y: f32) -> u32 {
  var lo = 0u;
  var hi = unit_count;
  while (lo < hi) {
    let m = (lo + hi) / 2u;
    if (scene_data[unit_off + m * 2u].x <= y) { lo = m + 1u; } else { hi = m; }
  }
  return max(lo, 1u) - 1u;
}

// source: photo-real/gpu/parts.wgsl (face) — exact twin of Strata::face
fn sd_strata_face(s: f32, z: f32, fp: f32, dip: f32, sd: u32, unit_off: u32, bed_off: u32, bed_count: u32) -> PrFace {
  let y = z + dip * s + 3.0 * pr_gn(vec3f(s / 260.0, z / 500.0, 1.5), sd + 1u) + 0.25 * pr_gn(vec3f(s / 9.0, z / 14.0, 0.5), sd + 2u);
  var b_vec = scene_data[bed_off + sd_find_bed(bed_off, bed_count, y)];
  var b_z = b_vec.x;
  var b_thick = b_vec.y;
  var b_unit = sd_u32(b_vec.z);
  var b_id = sd_u32(b_vec.w);
  let bed0_z = scene_data[bed_off].x;
  if (pr_bit(b_id, 31u) < 0.22 && pr_gn(vec3f(s / (30.0 * max(b_thick, 0.5)), pr_bit(b_id, 32u) * 60.0, 0.5), sd + 41u) > 0.05) {
    b_vec = scene_data[bed_off + sd_find_bed(bed_off, bed_count, max(b_z - 0.01, bed0_z))];
    b_z = b_vec.x; b_thick = b_vec.y; b_unit = sd_u32(b_vec.z); b_id = sd_u32(b_vec.w);
  }
  let u_vec1 = scene_data[unit_off + b_unit * 2u + 1u];
  let u_hard = u_vec1.x;
  let u_kind = sd_u32(u_vec1.y);
  let up = min((y - b_z) / max(b_thick, 1e-4), 1.0);
  let h = b_id;
  var f = PrFace(0.0, 0.0, 0.0, select(h, pr_hash(i32(b_unit), 1, 1, sd), u_kind == 2u), u_kind, u_hard, up);

  let scar = pr_fbm(vec3f(s / 38.0, z / 26.0, 4.5), 0.55, 0.1, sd + 3u);
  let wear = pr_fbm(vec3f(s / 14.0, z / 6.0, 9.5), 0.6, 0.15, sd + 4u);
  let w1 = 17.0;
  let r1 = pr_row((s + 0.10 * z + 1.6 * pr_gn(vec3f(s / 21.0, z / 17.0, 2.5), sd + 5u)) / w1, 0.8, sd + 6u);
  let w2 = 5.3;
  let r2 = pr_row((s - 0.17 * z + 0.8 * pr_gn(vec3f(s / 8.0, z / 9.0, 3.5), sd + 7u)) / w2, 0.85, sd + 8u);
  let g1 = pr_hash(i32(r1.x), i32(b_unit), 1, sd + 9u);
  let g2 = pr_hash(i32(r2.x), i32(b_unit) * 3, 2, sd + 9u);
  let big = u_hard;
  f.out_m += big * (1.9 * pr_bell(g1, 1u) + 0.75 * pr_bell(g2, 1u))
    + big * ((r1.y - r1.z) * 0.5 * w1 * 0.10 * pr_bell(g1, 2u) + (r2.y - r2.z) * 0.5 * w2 * 0.10 * pr_bell(g2, 2u));
  let a1 = 0.10 + 0.5 * pow(pr_bit(pr_hash(i32(r1.x), 3, 3, sd), 1u), 3.0);
  let a2 = 0.05 + 0.18 * pow(pr_bit(pr_hash(i32(r2.x), 4, 3, sd), 1u), 3.0);
  let j1 = pr_gap(min(r1.y, r1.z) * w1, a1, fp) * big;
  let j2 = pr_gap(min(r2.y, r2.z) * w2, a2, fp) * big;
  f.out_m += 4.2 * a1 * j1 + 3.0 * a2 * j2;
  let t = min(b_thick, 2.2);
  f.out_m += t * 0.30 * pr_bell(h, 1u) * (0.5 + u_hard) + 0.12 * t * pr_gn(vec3f(s / 11.0, pr_bit(h, 4u) * 90.0, 0.5), sd + 10u);

  let w = max(b_thick * (0.7 + 1.1 * pr_bit(h, 5u)), 0.22);
  if (w > 1.5 * fp) {
    let r = pr_row((s + 0.12 * (y - b_z) * pr_bell(h, 6u)) / w + 31.0 * pr_bit(h, 7u), 0.75, h);
    let q = pr_hash(i32(r.x), 0, 7, h);
    let lost = 0.10 + 0.55 * pr_sm(0.05, 0.55, scar) + 0.18 * clamp(wear, 0.0, 1.0);
    let gone = select(0.0, 1.0, pr_bit(q, 1u) < lost);
    f.out_m += t * (0.10 * pr_bell(q, 2u) + gone * (0.25 + 0.85 * pr_bit(q, 3u)));
    f.fresh = gone * (0.3 + 0.7 * pr_bit(q, 4u)) * pr_sm(-0.1, 0.5, scar);
    f.out_m += (r.y - r.z) * 0.5 * w * 0.16 * pr_bell(q, 5u) + (up - 0.5) * t * 0.14 * pr_bell(q, 6u);
    let e = min(r.y, r.z) * w;
    let a = 0.015 + 0.05 * pow(pr_bit(q, 7u), 2.0);
    let j = pr_gap(e, a, fp);
    f.out_m += 2.6 * a * j;
    f.crack = j;
    let c = min(e, min(up, 1.0 - up) * b_thick);
    let rr = 0.05 + 0.10 * pr_bit(q, 8u);
    if (c < rr) {
      let v = 1.0 - c / rr;
      f.out_m += 0.55 * rr * v * v;
    }
  }

  let e = min(up, 1.0 - up) * b_thick;
  let ih = pr_hash(i32(select(b_z + b_thick, b_z, up < 0.5) * 50.0), 0, 9, sd);
  let a = 0.012 + 0.09 * pow(pr_bit(ih, 1u), 3.0) * (0.4 + min(b_thick, 1.0));
  let j = pr_gap(e, a, fp) * pr_sm(-0.6, 0.2, pr_gn(vec3f(s / 5.0, pr_bit(ih, 2u) * 70.0, 0.5), sd + 11u) + 0.35);
  f.out_m += 3.2 * a * j;
  f.crack = max(max(f.crack, j), max(0.8 * j1, 0.6 * j2));

  let k = 0.4 + 0.6 * u_hard;
  var ls = array<vec2f, 4>(vec2f(9.0, 1.5), vec2f(3.4, 0.62), vec2f(1.3, 0.26), vec2f(0.5, 0.11));
  for (var i = 0; i < 4; i++) {
    let l = ls[i];
    if (l.x > 2.5 * fp) {
      f.out_m += k * l.y * pr_sm(2.5, 5.0, l.x / fp) * pr_facet(vec3f(s / l.x, z / (l.x * 0.8), l.x), 1.1, sd + 14u + u32(l.x * 10.0));
    }
  }
  f.out_m += 0.30 * k * pr_fbm(vec3f(s / 4.2, z / 3.1, 0.5), 0.56, fp / 4.0, sd + 12u);
  f.fresh = max(f.fresh, pr_sm(0.42, 0.75, scar) * 0.8);
  return f;
}

struct WallNear {
  s: f32,
  depth_in: f32,
  crest_m: f32,
  d_min: f32,
  d_max: f32,
  s_idx: f32,
  in_range: bool,
}

fn wall_near_point(wi: u32, xy: vec2f) -> WallNear {
  let ho = sd_wall_head_off(wi);
  let bbox = scene_data[ho];
  if (xy.x < bbox.x || xy.x > bbox.y || xy.y < bbox.z || xy.y > bbox.w) {
    return WallNear(0.0, -1e9, 0.0, 0.0, 0.0, 0.0, false);
  }
  let off_b = scene_data[ho + 4u];
  let sp_off = sd_u32(off_b.x);
  let sp_cnt = sd_u32(off_b.y);
  var coarse_i = 0u;
  var coarse_d2 = 1e30;
  for (var i = 0u; i < sp_cnt; i += 8u) {
    let p = scene_data[sp_off + i * 2u].xy;
    let d = xy - p;
    let d2 = dot(d, d);
    if (d2 < coarse_d2) { coarse_d2 = d2; coarse_i = i; }
  }
  let i_start = max(i32(coarse_i) - 8, 1);
  let i_stop = min(i32(coarse_i) + 8, i32(sp_cnt) - 1);
  var best_d2 = 1e30;
  var best_s_idx = 0.0;
  var best_sign = 1.0;
  var best_t = 0.0;
  var best_i = 1u;
  for (var ii = i_start; ii <= i_stop; ii++) {
    let ui = u32(ii);
    let a = scene_data[sp_off + (ui - 1u) * 2u].xy;
    let b = scene_data[sp_off + ui * 2u].xy;
    let ab = b - a;
    let l2 = max(dot(ab, ab), 1e-6);
    let t = clamp(dot(xy - a, ab) / l2, 0.0, 1.0);
    let q = xy - a - ab * t;
    let d2 = dot(q, q);
    if (d2 < best_d2) {
      best_d2 = d2;
      best_t = t;
      best_i = ui;
      best_s_idx = f32(ui - 1u) + t;
      best_sign = select(-1.0, 1.0, -(q.x * ab.y - q.y * ab.x) >= 0.0);
    }
  }
  let m0 = scene_data[sp_off + (best_i - 1u) * 2u + 1u];
  let m1 = scene_data[sp_off + best_i * 2u + 1u];
  let wall_meta = mix(m0, m1, best_t);
  let depth_in = -sqrt(best_d2) * best_sign;
  return WallNear(wall_meta.w, depth_in, wall_meta.x, wall_meta.y, wall_meta.z, best_s_idx, true);
}

fn wall_col_read(col_off: u32, stride_v4: u32, si: u32, u_idx: u32) -> f32 {
  let v = scene_data[col_off + si * stride_v4 + (u_idx >> 2u)];
  return v[u_idx & 3u];
}

struct WallDeep {
  depth_m: f32,
  kind: u32,
}

fn wall_deep(wi: u32, s_idx: f32, s_m: f32, z_rel: f32) -> WallDeep {
  let ho = sd_wall_head_off(wi);
  let dip = scene_data[ho + 1u].w;
  let off_a = scene_data[ho + 3u];
  let unit_off = sd_u32(off_a.x);
  let unit_cnt = sd_u32(off_a.y);
  let off_b = scene_data[ho + 4u];
  let sp_cnt = sd_u32(off_b.y);
  let col_off = sd_u32(off_b.z);
  let stride_v4 = sd_u32(off_b.w);

  let y = z_rel + dip * s_m;
  let u = sd_find_unit(unit_off, unit_cnt, y);
  let u0 = scene_data[unit_off + u * 2u];
  let u1 = scene_data[unit_off + u * 2u + 1u];
  let s0 = min(u32(floor(s_idx)), sp_cnt - 1u);
  let s1 = min(s0 + 1u, sp_cnt - 1u);
  let frac = clamp(s_idx - f32(s0), 0.0, 1.0);
  let c_lo = mix(wall_col_read(col_off, stride_v4, s0, u), wall_col_read(col_off, stride_v4, s1, u), frac);
  var c_hi = c_lo + u0.y;
  if (u + 1u < unit_cnt) {
    c_hi = mix(wall_col_read(col_off, stride_v4, s0, u + 1u), wall_col_read(col_off, stride_v4, s1, u + 1u), frac);
  }
  let d = c_lo + (c_hi - c_lo) * (y - u0.x) / max(u0.y, 1e-4);
  return WallDeep(d, sd_u32(u1.y));
}

fn wall_macro(wi: u32, s_idx: f32, z_rel: f32) -> vec2f {
  let ho = sd_wall_head_off(wi);
  let off_c = scene_data[ho + 5u];
  let m_off = sd_u32(off_c.x);
  let mw = sd_u32(off_c.y);
  let mh = sd_u32(off_c.z);
  let z_max = max(off_c.w, 1.0);
  let sp_cnt = sd_u32(scene_data[ho + 4u].y);
  let fx = clamp(s_idx * f32(mw - 1u) / max(f32(sp_cnt - 1u), 1.0), 0.0, f32(mw) - 1.001);
  let fy = clamp(z_rel / z_max * f32(mh - 1u), 0.0, f32(mh) - 1.001);
  let ix = u32(floor(fx));
  let iy = u32(floor(fy));
  let px = fx - f32(ix);
  let py = fy - f32(iy);
  let o00 = m_off + iy * mw + ix;
  let a = mix(scene_data[o00].xy, scene_data[o00 + 1u].xy, px);
  let b = mix(scene_data[o00 + mw].xy, scene_data[o00 + mw + 1u].xy, px);
  return mix(a, b, py);
}

struct WallEval {
  gap_m: f32,
  wall_idx: u32,
  s: f32,
  z_rel: f32,
  d_base: f32,
  d_surf: f32,
  chute: f32,
  kind: u32,
  over_crest: bool,
  snow_w: f32,
  face: PrFace,
  is_bbox: bool,
}

fn eval_single_wall(wi: u32, world_p: vec3f, fp_m: f32, with_face: bool) -> WallEval {
  let empty_f = PrFace(0.0, 0.0, 0.0, 0u, 0u, 0.0, 0.0);
  let ho = sd_wall_head_off(wi);
  let bbox = scene_data[ho];
  let geom = scene_data[ho + 1u];
  let base_m = geom.y;
  let max_crest = scene_data[ho + 2u].y;
  let d_xy = max(max(vec2f(bbox.x, bbox.z) - world_p.xy, world_p.xy - vec2f(bbox.y, bbox.w)), vec2f(0.0));
  let d_z = max(max((base_m - 40.0) - world_p.z, world_p.z - (base_m + max_crest + 24.0)), 0.0);
  let d_box = length(vec3f(d_xy, d_z));
  if (d_box > 0.0) {
    return WallEval(d_box, wi, 0.0, 0.0, 0.0, 0.0, 0.0, 0u, false, 0.0, empty_f, true);
  }
  let wn = wall_near_point(wi, world_p.xy);
  if (!wn.in_range) {
    return WallEval(1e9, wi, 0.0, 0.0, 0.0, 0.0, 0.0, 0u, false, 0.0, empty_f, true);
  }
  let len_m = geom.x;
  let top_m = geom.z;
  let dip = geom.w;
  let look = scene_data[ho + 2u];
  let snow_bias = look.x;
  let sd = sd_u32(look.w);

  let z_rel = world_p.z - base_m;
  let end_pad = max(-wn.s + 2.0, wn.s - (len_m - 2.0));
  if (end_pad > 60.0 || z_rel < -40.0 || z_rel > wn.crest_m + 420.0) {
    return WallEval(max(max(wn.d_min - wn.depth_in, z_rel - wn.crest_m), end_pad), wi, wn.s, z_rel, 0.0, 0.0, 0.0, 0u, false, 0.0, empty_f, false);
  }
  let z_clamped = clamp(z_rel, 0.0, wn.crest_m);
  let dp = wall_deep(wi, wn.s_idx, wn.s, z_clamped);
  let mac = wall_macro(wi, wn.s_idx, z_clamped);
  let d_base = dp.depth_m + mac.x;
  let chute = mac.y;
  let gap_coarse = d_base - wn.depth_in;

  var f = empty_f;
  var d_surf = d_base;
  var snow_w = 0.0;
  var over_crest = false;

  if (with_face && abs(gap_coarse) < 22.0 && z_rel <= wn.crest_m + 14.0) {
    let off_a = scene_data[ho + 3u];
    let unit_off = sd_u32(off_a.x);
    let bed_off = sd_u32(off_a.z);
    let bed_cnt = sd_u32(off_a.w);
    f = sd_strata_face(wn.s, z_clamped, fp_m, dip, sd, unit_off, bed_off, bed_cnt);
    let steep = dp.kind != 2u;
    var f_out = f.out_m;
    if (!steep) {
      f_out += 0.55 * pr_fbm(vec3f(wn.s / 2.6, z_clamped / 2.0, 0.5), 0.75, fp_m / 2.6, sd + 77u);
    }
    let k = top_m / 500.0;
    let keep = snow_bias
      + 1.0 * pr_gn(vec3f(wn.s / (120.0 * k), z_clamped / (70.0 * k), 0.5), sd + 74u)
      + 0.7 * pr_fbm(vec3f(wn.s / 40.0, z_clamped / 34.0, 0.5), 0.6, 0.02, sd + 71u)
      + 0.20 * z_clamped / max(top_m, 1.0)
      + select(0.0, -0.9, steep)
      + 1.25 * max(chute, 0.0);
    let thick = 1.6 * keep;
    let ds = d_base - thick - 0.1;
    let w_sn = pr_sm(-0.02, 0.05, d_base + f_out - ds) * select(0.0, 1.0, keep > 0.0);
    snow_w = w_sn;
    d_surf = select(d_base + f_out, ds, w_sn > 0.5);
  }

  let gap_face = d_surf - wn.depth_in;
  let back_d = max(wn.depth_in - d_surf, 0.0);
  var crest_cap = wn.crest_m - back_d * 0.22;
  if (with_face && z_rel > wn.crest_m - 12.0 && back_d > 0.1) {
    let e_back = back_d / 2.2;
    crest_cap += 0.35 * min(e_back, 30.0) * pr_fbm(vec3f(wn.s / 22.0, e_back / 16.0, 0.5), 0.6, 0.05, 3u);
    over_crest = (z_rel > wn.crest_m - 1.5) && (z_rel - crest_cap > gap_face - 0.5);
  }
  let gap_top = z_rel - crest_cap;
  let gap_m = max(max(gap_face, gap_top), end_pad);
  return WallEval(gap_m, wi, wn.s, z_rel, d_base, d_surf, chute, dp.kind, over_crest, snow_w, f, false);
}

fn ray_aabb_span(ro: vec3f, rd: vec3f, bmin: vec3f, bmax: vec3f) -> vec2f {
  let safe_rd = select(rd, vec3f(1e-8), abs(rd) < vec3f(1e-8));
  let inv = 1.0 / safe_rd;
  let t0 = (bmin - ro) * inv;
  let t1 = (bmax - ro) * inv;
  let lo = min(t0, t1);
  let hi = max(t0, t1);
  return vec2f(max(max(lo.x, lo.y), lo.z), min(min(hi.x, hi.y), hi.z));
}

fn eval_walls_ray(ro: vec3f, rd: vec3f, fp_m: f32, pad_m: f32) -> vec2f {
  let count = sd_wall_count();
  if (count == 0u || is_sphere()) { return vec2f(1e9, 1e9); }
  var best_inside = 1e9;
  var best_enter = 1e9;
  for (var wi = 0u; wi < count; wi++) {
    let ho = sd_wall_head_off(wi);
    let bbox = scene_data[ho];
    let base_m = scene_data[ho + 1u].y;
    let max_crest = scene_data[ho + 2u].y;
    let bmin = vec3f(bbox.x - pad_m, bbox.z - pad_m, base_m - 40.0 - pad_m);
    let bmax = vec3f(bbox.y + pad_m, bbox.w + pad_m, base_m + max_crest + 24.0 + pad_m);
    let sp = ray_aabb_span(ro, rd, bmin, bmax);
    if (sp.y < max(sp.x, 0.0)) { continue; }
    if (sp.x > 0.0) {
      best_enter = min(best_enter, sp.x);
    } else {
      let ev = eval_single_wall(wi, ro, fp_m, false);
      if (ev.is_bbox) {
        best_enter = min(best_enter, ev.gap_m);
      } else {
        best_inside = min(best_inside, ev.gap_m);
      }
    }
  }
  return vec2f(best_inside, best_enter);
}

fn eval_walls_gap(world_p: vec3f, fp_m: f32, with_face: bool) -> WallEval {
  let empty_f = PrFace(0.0, 0.0, 0.0, 0u, 0u, 0.0, 0.0);
  var best = WallEval(1e9, 0u, 0.0, 0.0, 0.0, 0.0, 0.0, 0u, false, 0.0, empty_f, true);
  let count = sd_wall_count();
  if (count == 0u || is_sphere()) { return best; }
  for (var wi = 0u; wi < count; wi++) {
    let ev = eval_single_wall(wi, world_p, fp_m, with_face);
    if (ev.gap_m < best.gap_m) { best = ev; }
  }
  return best;
}

fn shade_wall_hit(ev: WallEval, fp_m: f32) -> vec4f {
  if (ev.over_crest) {
    let e = max(ev.d_surf - ev.d_base, 0.0);
    let c = vec3f(0.25, 0.232, 0.20) * (1.0 + 0.5 * pr_fbm(vec3f(ev.s / 14.0, e / 10.0, 7.5), 0.7, 0.05, 4u));
    return vec4f(c, 0.0);
  }
  let ho = sd_wall_head_off(ev.wall_idx);
  let sd = sd_u32(scene_data[ho + 2u].w);
  let s = ev.s;
  let z = max(ev.z_rel, 0.0);
  let d = ev.d_base;
  let p = vec3f(s, d + ev.face.out_m, z);
  let steep = ev.kind != 2u;
  let rs = pr_gn(vec3f(s / 2.4, z / 75.0, 0.5), sd + 63u) + 0.6 * pr_gn(vec3f(s / 0.9, z / 45.0, 0.5), sd + 64u);
  let run = select(0.0, 0.7 * pr_sm(0.25, 0.85, rs + 0.8 * pr_gn(vec3f(s / 70.0, z / 60.0, 0.5), sd + 65u) - 0.2) * (1.0 - 0.8 * ev.face.fresh), steep);
  let rust = select(0.0, pr_sm(0.35, 0.8, pr_gn(vec3f(s / 7.0, z / 40.0, 0.5), sd + 66u) + 0.4 * pr_gn(vec3f(s / 1.7, z / 25.0, 0.5), sd + 67u)) * 0.5, steep);
  let crust = clamp(0.7 + 0.5 * pr_gn(vec3f(s / 50.0, z / 50.0, 0.5), sd + 68u), 0.0, 1.0) * (1.0 - ev.face.fresh);
  let dust = select(0.75, 0.12, steep);
  var col = pr_carbonate(
    p,
    vec4f(ev.face.fresh, ev.face.crack, run, rust),
    vec2f(crust, dust),
    ev.face.kind,
    ev.face.bed,
    fp_m,
    sd + 70u,
    cfg.rockWeathered.rgb,
    mix(cfg.rockWeathered.rgb, cfg.rockSecondary.rgb, 0.52),
    cfg.rockSecondary.rgb,
    cfg.rockFresh.rgb,
    cfg.rockFresh.rgb * vec3f(0.977, 0.778, 0.529),
    cfg.rockStain.rgb,
  );
  if (!steep) {
    col = col * (1.0 + 0.85 * pr_grain(vec3f(s, d * 0.7, z), 1.6, fp_m, sd + 75u))
      * (1.0 + 0.35 * pr_gn(vec3f(s / 14.0, z / 30.0, 0.5), sd + 76u));
  }
  if (ev.snow_w > 0.0) {
    col = mix(col, pr_snow_col(vec3f(s, d, z), 0.35, cfg.snowColor.rgb, sd + 72u), ev.snow_w);
  }
  return vec4f(col, ev.snow_w);
}
