// Materials of the old makers of other life (cloud/studio-life, other-life/draw main.rs `dress`, `relief`, `crusted`, `flake` and stuff.rs `airy`): kinds 10 dull, 11 clear, 12 metal under a film, 14 film.
// Words of a row by src/makers/alien/stuff.ts. o: its first word. uv: kelvin and thickness of a film, nm. Light went into their clear bodies and about in them; here a clear one sends back what
// deepShare says and mirrors at its front, and nothing is seen through it; a film alone is seen through.
fn stuff_cells(p: vec3f) -> vec2f {
  let f = floor(p);
  var a = 9.0;
  var b = 9.0;
  var id = 0.0;
  for (var w = -1; w < 2; w++) { for (var v = -1; v < 2; v++) { for (var u = -1; u < 2; u++) {
    let c = f + vec3f(f32(u), f32(v), f32(w));
    let s = vec3f(c.x * 7.31 + 0.5, c.y * 5.17 + 0.5, c.z * 6.43 + 0.5);
    let q = c + 0.5 + 0.48 * vec3f(old_noise(s + vec3f(1.5, 0.0, 0.0)), old_noise(s + vec3f(28.5, 0.0, 0.0)), old_noise(s + vec3f(57.5, 0.0, 0.0))) - p;
    let d = dot(q, q);
    if (d < a) { b = a; a = d; id = 0.5 + 0.48 * old_noise(s + vec3f(91.0, 0.0, 0.0)); } else if (d < b) { b = d; }
  } } }
  return vec2f(sqrt(b) - sqrt(a), id);
}
fn stuff_three(q: vec3f, a: vec3f, b: vec3f) -> vec3f { return vec3f(old_noise(q), old_noise(q + a), old_noise(q + b)); }
fn stuff_relief(bump: f32, grain: f32, n: vec3f, p: vec3f, fp: f32) -> vec3f {
  if (bump <= 0.0) { return n; }
  var g = vec3f(0.0);
  var w = grain;
  var a = 1.0;
  for (var i = 0; i < 4; i++) {
    let k = old_sat(1.5 - 1.6 * fp / w);
    if (k <= 0.0) { break; }
    g += stuff_three(p / w, vec3f(19.0, 3.0, 11.0), vec3f(7.0, 23.0, 5.0)) * (a * k);
    a *= 0.75;
    w *= 0.37;
  }
  return normalize(n + g * bump);
}
fn stuff_crusted(patch_: f32, sharp: f32, l: vec3f) -> f32 {
  let q = l / max(patch_, 1e-4);
  let f = old_fbm(q, 5) * 1.5;
  if (sharp < 1.5) { return f; }
  let c = stuff_cells(q * 1.15 + stuff_three(q * 1.9, vec3f(3.0, 8.0, 1.0), vec3f(6.0, 2.0, 9.0)) * 0.30);
  return 0.55 * f + 1.25 * old_smooth(0.02, 0.30, c.x) - 0.62 + 0.5 * (c.y - 0.5);
}
fn stuff_cooled(s: f32) -> f32 {
  let x = log(max(s, 0.5)) / 2.302585;
  var a = vec2f(-0.3, 1400.0);
  let to = array<vec2f, 5>(vec2f(0.0, 1356.0), vec2f(1.0, 1222.0), vec2f(2.0, 969.0), vec2f(3.556, 577.0), vec2f(5.0, 420.0));
  for (var i = 0; i < 5; i++) { let b = to[i]; if (x <= b.x) { return mix(a.y, b.y, old_sat((x - a.x) / (b.x - a.x))); } a = b; }
  return 420.0;
}
fn cx_mul(a: vec2f, b: vec2f) -> vec2f { return vec2f(a.x * b.x - a.y * b.y, a.x * b.y + a.y * b.x); }
fn cx_div(a: vec2f, b: vec2f) -> vec2f { return vec2f(a.x * b.x + a.y * b.y, a.y * b.x - a.x * b.y) / max(dot(b, b), 1e-30); }
fn cx_root(a: vec2f) -> vec2f { let r = length(a); let y = sqrt(max((r - a.x) * 0.5, 0.0)); return vec2f(sqrt(max((r + a.x) * 0.5, 0.0)), select(y, -y, a.y < 0.0)); }
fn stuff_waves(r1: vec2f, r2: vec2f, turn: vec2f) -> f32 { let x = cx_mul(r2, turn); let r = cx_div(r1 + x, vec2f(1.0, 0.0) + cx_mul(r1, x)); return dot(r, r); }
fn stuff_step(p: vec2f, q: vec2f) -> vec2f { return cx_div(p - q, p + q); }
// A film of index f, d nm thick, on a body of index b, met from air at cosine c: all waves inside added up, both ways of swinging.
fn stuff_airy(c: f32, um: f32, f: vec2f, d: f32, b: vec2f) -> f32 {
  let s2 = vec2f(1.0 - c * c, 0.0);
  let one = vec2f(1.0, 0.0);
  let cf = cx_root(one - cx_div(s2, cx_mul(f, f)));
  let cb = cx_root(one - cx_div(s2, cx_mul(b, b)));
  let ph = cx_mul(f, cf);
  let w = 12.56637 * d * 1e-3 / um;
  let e = exp(-w * max(ph.y, 0.0));
  let turn = e * vec2f(cos(w * ph.x), sin(w * ph.x));
  let c0 = vec2f(c, 0.0);
  let s = stuff_waves(stuff_step(c0, cx_mul(f, cf)), stuff_step(cx_mul(f, cf), cx_mul(b, cb)), turn);
  let p = stuff_waves(stuff_step(cx_mul(f, c0), cf), stuff_step(cx_mul(b, cf), cx_mul(f, cb)), turn);
  return clamp(0.5 * (s + p), 0.0, 1.0);
}
// Over the width of each of the three colours, 0.07 of it, as a camera's filters do.
fn stuff_airy3(c: f32, n: f32, k: vec3f, d: f32, bn: vec3f, bk: vec3f) -> vec3f {
  let um = vec3f(0.61, 0.55, 0.465);
  var o = vec3f(0.0);
  for (var i = 0; i < 3; i++) { for (var j = 0; j < 5; j++) { o[i] += 0.2 * stuff_airy(c, um[i] * (1.0 + 0.035 * f32(j - 2)), vec2f(n, k[i]), d, vec2f(bn[i], bk[i])); } }
  return o;
}
var<private> stuff_mu: f32;   // cosine between a film and the way to the eye
// col: the copy's tint; open: how much of the sky it sees; nv: cosine to the eye.
fn stuff_matter(o: u32, kind: u32, col: vec3f, open: f32, uv: vec2f, l: vec3f, n0: vec3f, fp: f32) -> Matter {
  let m = old_mat(o);
  let sharp = m.moss;
  let grain = m.spot;
  let crust = m.lichen;
  let patch_ = m.nv;
  var n = stuff_relief(m.bump, grain, n0, l, fp);
  var refl = m.refl;
  var through = vec3f(0.0);
  var rough = m.rough;
  var kelvin = select(0.0, uv.x, uv.x > 1.0);
  var dull = kind == 10u;
  if ((kind == 11u || kind == 12u) && crust > 0.0) {
    let q = stuff_crusted(patch_, sharp, l) + 0.35 * n0.z;
    let share = clamp(1.0 - old_smooth(-0.02, 0.12, 1.0 - 1.35 * crust - q - 0.35 * (1.0 - min(open, 1.0))), 0.0, 1.0);
    if (share > 0.5) {
      dull = true;
      refl = select(m.tran, vec3f(0.12, 0.08, 0.06), kind == 12u) * (1.0 + 0.35 * old_fbm(l * (3.0 / max(patch_, 1e-4)), 4));
      rough = 0.9;
      return stuff_out(OldMat(4u, 0u, 0u, refl, through, rough, 0.035, 0.0, 0.0, 0.0, 0.0, 0.0, vec3f(0.0)), refl * col, through, n, rough, kelvin);
    }
  }
  if (dull) {
    var w = 0.0;
    let near = 1.5 - fp * 41.0 / max(patch_, 1e-6);
    if (patch_ > 0.0) { let q = l / patch_; let v = old_fbm(q, 5) * 1.5 + 0.18 * old_noise(q * 41.0) * old_sat(near); let h = 0.5 / max(sharp, 0.05); w = old_smooth(-h, h, v + crust - 0.5); }
    let v = 1.0 + 0.22 * old_fbm(l * (3.1 / max(patch_, 1e-3)), 4) + 0.16 * old_noise(l * (3.0 / max(grain, 1e-4))) * old_sat(1.5 - 3.0 * fp / max(grain, 1e-4));
    refl = min(mix(m.refl, m.tran, w) * col * v, vec3f(0.92));
    let plate = old_f(o + 1u);
    let inside = old_f(o + 2u);
    if (plate > 0.0) {
      var q = l / plate;
      q += stuff_three(q * 1.7, vec3f(5.0, 2.0, 1.0), vec3f(1.0, 9.0, 4.0)) * 0.24 + vec3f(old_noise(q * 9.0), old_noise(q * 9.0 + vec3f(3.0, 2.0, 1.0)), 0.0) * 0.06;
      let c = stuff_cells(q);
      let e = c.x * 0.5 * plate;
      if (inside > 0.0) {
        let c2 = stuff_cells(q * 4.3);
        let wide = 0.5 + 0.8 * old_noise(q * 0.8);
        let age = e / max(0.010 * old_smooth(0.0, 0.7, wide), 0.0006) + 0.4 + 420.0 * c.y * old_smooth(0.0, 0.15 * plate, e);
        let fine = select(1e9, 200.0 * c.y, c2.x * 0.116 * plate < 0.004 * plate && c.y > 0.62);
        kelvin = max(kelvin, stuff_cooled(min(age, fine)) * inside / 1400.0 * old_smooth(0.35, 0.75, uv.y));
        n = normalize(n + vec3f(old_noise(q * 3.0), old_noise(q * 3.0 + vec3f(2.0, 1.0, 0.0)), 0.0) * 0.25);
      } else {
        n = normalize(n + stuff_three(q * 5.0, vec3f(8.0, 1.0, 2.0), vec3f(1.0, 4.0, 6.0)) * (0.5 * (1.0 - old_smooth(0.0, 0.05 * plate, e))));
      }
    }
    through = m.emit * col;
    refl *= 0.45 + 0.55 * min(open, 1.0);
    rough = clamp(rough + 0.12 * (v - 1.0), 0.08, 1.0);
    return stuff_out(m, refl, through, n, rough, kelvin);
  }
  if (kind == 11u) { return stuff_out(m, m.refl * col, through, n, max(rough, 0.05), kelvin); }
  let q = l / max(patch_, 1e-4);
  let shade = min(col, vec3f(1.0)) * (0.35 + 0.65 * min(open, 1.0));
  if (kind == 12u) {
    let nm = max(uv.y * (1.0 + 0.35 * old_fbm(q, 4) + 0.06 * old_noise(q * 37.0)), 0.0);
    maker_mirror = old_bands(stuff_airy3(1.0, m.f0, m.emit, nm, m.refl, m.tran) * shade);
    return stuff_out(m, vec3f(0.0), through, n, max(rough, 0.05), kelvin);
  }
  // A film alone: what it does not mirror goes on through it, and what is there is seen. Its waves are added up for the way it is looked at; how a metal's mirror grows along the surface is taken out again.
  let nm = max(uv.y * (1.0 + 0.45 * old_fbm(q, 4)), 8.0);
  let grown = mirror_grow(max(stuff_mu, 0.05));
  let back = clamp((stuff_airy3(max(stuff_mu, 0.05), m.f0, vec3f(0.0), nm, vec3f(1.0), vec3f(0.0)) - grown) / (1.0 - grown), vec3f(1e-4), vec3f(1.0));
  maker_mirror = old_bands(back);
  return stuff_out(m, vec3f(0.0), vec3f(0.0), n, max(rough, 0.05), kelvin);
}
fn stuff_out(m: OldMat, refl: vec3f, tran: vec3f, n: vec3f, rough: f32, kelvin: f32) -> Matter {
  var out = old_matter(m, Dressed(refl, tran, n, rough), vec3f(0.0));
  out.kelvin = kelvin;
  return out;
}
