// Rock of the alien seas: `coat` and `crust` of makers/alien-seas/core/planet-ocean/src/alien/land.rs and `ice_from_below` of makers/alien-seas/core/planet-ocean/src/dive/trace.rs (cloud/alien-seas-2 289eefed4), line by line, in three of their eight bands. A row, by
// src/makers/alien-seas/rock.ts: 0 kind, 1 form (1 springs and towers, 2 basin, 3 blocks and slopes, 0 the others), 2 seed, then colours, each in one number: 3 loose ground, 4 rock, 5 stain, 6 film, 7 other film, 8 white
// mineral, 9 rust; 10 cover of the film, 11 share of the other, 12 level of the brine. l: on the maker's own axes.
var<private> bed_at: vec3f;
var<private> bed_fp: f32;
var<private> bed_seed: u32;
fn bed_o(l: f32, k: u32) -> f32 { let f = old_smooth(0.8, 0.25, bed_fp / l); if (f <= 0.0) { return 0.0; } return f * sea_grad(bed_at / l, bed_seed ^ k); }
fn bed_askew(p: vec3f) -> vec3f { return vec3f(dot(p, vec3f(0.768, -0.424, 0.480)), dot(p, vec3f(0.640, 0.509, -0.575)), dot(p, vec3f(0.0, 0.749, 0.662))); }
fn bed_n(p: vec3f, l: f32, k: u32) -> f32 { let f = old_smooth(0.6, 0.2, bed_fp / l); if (f <= 0.0) { return 0.0; } return f * sea_grad(bed_askew(p) / l, bed_seed ^ k); }
fn bed_knob(p: vec3f, l: f32, a: f32, k: u32) -> f32 {
  let f = old_smooth(0.5, 0.15, bed_fp / l);
  if (f <= 0.0) { return 0.0; }
  let q = bed_askew(p) / l;
  let b = vec3i(floor(q - 0.5));
  var m = 9.0;
  var id = 0u;
  for (var i = 0; i < 8; i++) {
    let c = b + vec3i(i & 1, (i >> 1u) & 1, i >> 2u);
    let h = sea_hash(c.x, c.y, c.z, bed_seed ^ k);
    let j = vec3f(c) + 0.25 + 0.5 * vec3f(f32(h & 255u), f32((h >> 8u) & 255u), f32((h >> 16u) & 255u)) / 255.0;
    let d = length(q - j) - (0.16 + 0.34 * (f32(h >> 24u) / 255.0));
    if (d < m) { m = d; id = h; }
  }
  return f * a * clamp(m, -0.5, 0.5) * select(-1.3, 1.5, (id & 3u) == 0u);
}
// Relief finer than the shape, m outward. broad: the shape is too coarse to have the widest of it.
fn bed_crust(p: vec3f, form: u32, broad: bool) -> f32 {
  var h = 0.0;
  if (form == 1u || form == 2u) {
    if (broad) { h += 0.045 * bed_n(p, 0.22, 165u); }
    h += 0.020 * bed_n(p, 0.08, 166u) + 0.008 * bed_n(p, 0.026, 167u) + bed_knob(p, 0.11, 0.030, 168u) + bed_knob(p, 0.034, 0.008, 169u);
  } else if (form == 3u) {
    if (broad) { h += 0.050 * bed_n(p, 0.35, 150u); }
    h += 0.026 * bed_n(p, 0.12, 151u) + 0.011 * bed_n(p, 0.04, 152u) + 0.004 * bed_n(p, 0.013, 153u) + bed_knob(p, 0.15, 0.022, 154u);
  } else {
    if (broad) { h += 0.045 * bed_n(p, 0.31, 150u); }
    h += 0.026 * bed_n(p, 0.13, 151u) + 0.012 * bed_n(p, 0.048, 152u) + 0.005 * bed_n(p, 0.017, 153u) + bed_knob(p, 0.17, 0.040, 154u) + bed_knob(p, 0.062, 0.015, 155u);
  }
  return h;
}
// Distance to the nearest point of cells in the plane, and to the second.
fn bed_cells(p: vec2f, s: u32) -> vec2f {
  let i = vec2i(floor(p));
  var a = vec2f(9.0);
  for (var m = -1; m <= 1; m++) { for (var n = -1; n <= 1; n++) {
    let h = sea_hash(i.x + n, i.y + m, 1, s);
    let v = vec2f(vec2i(i.x + n, i.y + m)) + vec2f(f32(h & 0xffffu), f32(h >> 16u)) / 65536.0 - p;
    let d = dot(v, v);
    if (d < a.x) { a = vec2f(d, a.x); } else if (d < a.y) { a.y = d; }
  } }
  return sqrt(a);
}
fn bed_done(r: vec3f, through: vec3f, n: vec3f, n0: vec3f) -> Matter {
  let c = clamp(r, vec3f(0.004), vec3f(0.92));
  let hide = old_matter(OldMat(4u, 0u, 0u, c, through, 0.4, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, vec3f(0.0)), Dressed(c, through, n, 0.4), vec3f(0.0));
  tissue.front = 0.004;
  tissue.plain = n0;
  return hide;
}
// q: how much white mineral, and what it is of (0 rock, 1 to 2 a piece of rock, 2 to 3 of what stains it, by its shade; 4 ice); near: 1 where the shape is fine; open: share of the open water it sees.
fn bed_matter(o: u32, q: vec2f, near: f32, open: f32, p: vec3f, n0: vec3f, fp: f32) -> Matter {
  let form = u32(old_f(o + 1u));
  bed_at = p; bed_fp = fp; bed_seed = u32(old_f(o + 2u));
  corner_sky = min(corner_sky, open);
  if (q.y > 3.5) {
    bed_seed = 5u;
    let thick = max(-p.z, 0.05);
    let c = bed_cells(vec2f(p.x / 13.0 + 0.25 * bed_o(3.0, 9u), p.y / 13.0 + 0.25 * bed_o(3.0, 10u)), 8u);
    let crack = old_smooth(0.022, 0.0, c.y - c.x) * old_smooth(-0.1, 0.2, bed_o(9.0, 11u));
    let t = exp(-thick * 0.75) * max(0.75 + 0.7 * bed_o(6.0, 1u) + 0.25 * bed_o(0.7, 2u), 0.12) + 1.6 * crack * exp(-0.3 * thick);
    let brown = old_sat(0.3 + 0.9 * bed_o(1.6, 3u) + 0.5 * bed_o(0.35, 4u));
    let passes = t * vec3f(0.872, 1.0, 1.0) * mix(vec3f(1.0), 0.35 + 2.2 * vec3f(0.188, 0.130, 0.0575), 0.55 * brown) * exp(-0.35 * thick * vec3f(0.23, 0.075, 0.03));
    return bed_done(vec3f(0.508, 0.570, 0.620), min(passes * (0.55 + 0.45 * abs(n0.z)), vec3f(0.9)), n0, n0);
  }
  let e = max(0.6 * fp, 0.0005);
  let broad = near < 0.75;
  let h0 = bed_crust(p, form, broad);
  let slope = vec3f(bed_crust(p + vec3f(e, 0.0, 0.0), form, broad), bed_crust(p + vec3f(0.0, e, 0.0), form, broad), bed_crust(p + vec3f(0.0, 0.0, e), form, broad)) - h0;
  let n = normalize(n0 - (slope - n0 * dot(slope, n0)) / e);
  let up = n.z;
  let loose = isle_paint(o + 3u);
  let film = isle_paint(o + 6u);
  let white = isle_paint(o + 8u);
  let cover = old_f(o + 10u);
  if (q.y > 0.5) {
    let kind = floor(q.y);
    var r = select(isle_paint(o + 4u), isle_paint(o + 5u), kind > 1.5) * (0.7 + 0.6 * (q.y - kind));
    r = mix(r, film, cover * old_sat(0.3 + 0.6 * up));
    r = mix(r, loose, old_sat(up * 1.4 - 0.7 + 0.5 * bed_o(0.05, 212u)) * 0.4);
    return bed_done(r * max(1.0 + 0.35 * bed_o(0.03, 213u) + 0.3 * bed_o(0.009, 214u), 0.3), vec3f(0.0), n, n0);
  }
  let tone = max(1.0 + 0.26 * bed_o(0.5, 220u) + 0.28 * bed_o(0.11, 221u) + 0.25 * bed_o(0.03, 222u) + 0.2 * bed_o(0.009, 223u), 0.25);
  var r = mix(isle_paint(o + 4u), isle_paint(o + 5u), old_sat(0.30 + 0.9 * bed_o(0.9, 224u) + 0.6 * bed_o(0.2, 225u)));
  if (form == 1u) { r = mix(r, white, 0.75 * q.x * old_sat(0.5 + 1.2 * bed_o(0.25, 226u))); }
  r = mix(r, film, old_sat(cover * (0.75 + 0.9 * bed_o(0.75, 227u) + 0.6 * bed_o(0.17, 228u)) * (0.55 + 0.5 * max(up, -0.4))));
  let share = old_f(o + 11u);
  if (share > 0.0) { r = mix(r, isle_paint(o + 7u), share * old_smooth(0.12, 0.24, bed_o(0.9, 229u) + 0.4 * bed_o(0.16, 230u) + 0.10 * up)); }
  r = mix(r, loose, old_sat(up * 2.2 - 1.35 + 0.6 * bed_o(0.15, 231u)) * 0.7);
  if (form == 2u) { let d = p.z - old_f(o + 12u); r = mix(r, white, 0.8 * old_smooth(0.28, 0.02, d + 0.10 * bed_o(0.8, 209u)) * old_smooth(-0.3, 0.0, d)); }
  return bed_done(r * tone, vec3f(0.0), n, n0);
}
