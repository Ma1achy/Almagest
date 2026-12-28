// Rough matte ground (Oren and Nayar 1994): facets of this spread of slopes, each matte, some hidden and some in shadow. For even ground
// it is the plain cosine. The one light law of the ground: cloud/rock-look's replaces it.
fn land_law(n: vec3f, l: vec3f, v: vec3f, spread: f32) -> f32 {
  let nl = dot(n, l);
  let nv = max(dot(n, v), 1e-3);
  if (nl <= 0.0) { return 0.0; }
  let s = dot(l, v) - nl * nv;
  return nl * (1.0 - 0.5 * spread / (spread + 0.33)) + 0.45 * spread / (spread + 0.09) * select(s * nl, s * nl / max(nl, nv), s > 0.0);
}

// source: cloud/planet-land-2 planet-surfaces/materials.ts (Hapke)
fn hapke_part(w: vec3f, mu0: f32, mu: f32, P: f32) -> vec3f {
  let g = sqrt(vec3f(1.0) - w);
  let h0 = (1.0 + 2.0 * mu0) / (vec3f(1.0) + 2.0 * mu0 * g);
  let h1 = (1.0 + 2.0 * mu) / (vec3f(1.0) + 2.0 * mu * g);
  return w / 4.0 * (mu0 / (mu0 + mu + 1e-6)) * (vec3f(P) + h0 * h1 - vec3f(1.0));
}
fn hapke_phase(g: f32, surge: f32, width: f32) -> f32 {
  let b = 0.24;
  let c = 0.45;
  let cg = cos(g);
  let P = (1.0 + c) / 2.0 * (1.0 - b * b) / pow(1.0 - 2.0 * b * cg + b * b, 1.5) + (1.0 - c) / 2.0 * (1.0 - b * b) / pow(1.0 + 2.0 * b * cg + b * b, 1.5);
  return (1.0 + surge / (1.0 + tan(min(g, 3.1) / 2.0) / width)) * P;
}
fn hapke_w(r: vec3f) -> vec3f {
  let P = hapke_phase(0.5236, 1.6, 0.06);
  var a = vec3f(0.0);
  var b = vec3f(0.9999);
  for (var i = 0u; i < 16u; i++) {
    let m = (a + b) / 2.0;
    let less = hapke_part(m, 0.866, 1.0, P) / 0.866 < r;
    a = select(a, m, less);
    b = select(m, b, less);
  }
  return (a + b) / 2.0;
}
// source: cloud/ground-real draw.rs (way 1)
fn land_airless(n: vec3f, l: vec3f, v: vec3f, sent: vec3f) -> vec3f {
  let nl = dot(n, l);
  if (nl <= 0.0) { return vec3f(0.0); }
  let nv = max(dot(n, v), 0.03);
  let cg = clamp(dot(v, l), -1.0, 1.0);
  let b = 1.0 + 1.0 / (1.0 + tan(min(acos(cg), 3.1) * 0.5) / 0.06);
  let ph = 1.0 + 0.30 * cg * 0.8 + 0.25 * (1.5 * cg * cg - 0.5);
  let dark = max(vec3f(1.0) - sent * 1.6, vec3f(0.0));
  let w = vec3f(1.0) - dark * dark * 0.85;
  let y = sqrt(max(vec3f(1.0) - w, vec3f(0.0)));
  let hl = (1.0 + 2.0 * nl) / (vec3f(1.0) + 2.0 * nl * y);
  let hv = (1.0 + 2.0 * nv) / (vec3f(1.0) + 2.0 * nv * y);
  return w / 4.0 / (nl + nv) * (vec3f(b * ph) + hl * hv - vec3f(1.0)) * nl * 1.15;
}
fn slopes_hide(mu: f32, sigma: f32) -> f32 {
  if (mu >= 0.9999 || sigma < 1e-4) { return 0.0; }
  let a = max(mu, 1e-4) / (sigma * 1.41421356 * sqrt(1.0 - min(mu * mu, 0.99999)));
  return select((1.0 - 1.259 * a + 0.396 * a * a) / (3.535 * a + 2.181 * a * a), 0.0, a > 1.6);
}
fn made_law(n: vec3f, l: vec3f, v: vec3f, sigma2: f32, w: vec3f, surge: f32, width: f32) -> vec3f {
  if (width < -1.5) { return w * land_law(n, l, v, surge); }
  let ml = dot(n, l);
  let mv = max(dot(n, v), 0.02);
  let soil = width > 0.0;
  var P = 0.0;
  if (soil) { P = hapke_phase(acos(clamp(dot(l, v), -1.0, 1.0)), surge, width); }
  if (sigma2 < 4e-4) {
    if (ml <= 0.0) { return vec3f(0.0); }
    if (soil) { return hapke_part(w, ml, mv, P); }
    return w * ml;
  }
  let s = sqrt(min(sigma2, 0.6));
  let side = select(-1.0, 1.0, n.z >= 0.0);
  let a = -1.0 / (side + n.z);
  let k = n.x * n.y * a;
  let t = vec3f(1.0 + side * n.x * n.x * a, side * k, -side * n.x);
  let b = vec3f(k, side + n.y * n.y * a, -n.y);
  let lt = dot(t, l);
  let lb = dot(b, l);
  let vt = dot(t, v);
  let vb = dot(b, v);
  var sum = vec3f(0.0);
  var seen = 0.0;
  for (var i = 0; i < 3; i++) { for (var j = 0; j < 3; j++) {
    let x = f32(i - 1) * 1.7320508 * s;
    let y = f32(j - 1) * 1.7320508 * s;
    let c = 1.0 / sqrt(1.0 + x * x + y * y);
    let fl = (ml - x * lt - y * lb) * c;
    let fv = (mv - x * vt - y * vb) * c;
    if (fv <= 0.0) { continue; }
    let area = select(1.0 / 6.0, 2.0 / 3.0, i == 1) * select(1.0 / 6.0, 2.0 / 3.0, j == 1) * fv / c;
    seen += area;
    if (fl <= 0.0) { continue; }
    if (soil) { sum += area * hapke_part(w, fl, fv, P); } else { sum += area * w * fl; }
  } }
  if (seen <= 0.0) { return vec3f(0.0); }
  return sum / seen / (1.0 + slopes_hide(max(ml, 0.01), s));
}

fn glow_at(soil: u32, kelvin: f32) -> vec4f {
  let x = clamp(log(max(kelvin, 20.0) / 20.0) / log(200.0) * 63.0, 0.0, 62.999);
  let g = mix(lands.bodies[ground].glow[soil][u32(x)], lands.bodies[ground].glow[soil][u32(x) + 1u], fract(x));
  return vec4f(exp(g.rgb), g.a);
}
struct Places { row: u32, f: vec2f }
fn heat_place(p: vec3f) -> Places {
  let y = clamp((asin(clamp(dot(p, lands.bodies[ground].pole), -1.0, 1.0)) / 3.14159265 + 0.5) * 36.0, 0.0, 35.999);
  let x = clamp(fract(atan2(dot(p, cross(lands.bodies[ground].pole, lands.bodies[ground].noon)), dot(p, lands.bodies[ground].noon)) / 6.2831853) * 72.0, 0.0, 71.999);
  let o = u32(y) * 73u + u32(x);
  let f = vec2f(fract(x), fract(y));
  return Places(o, f);
}
fn level_heat(at: Places, soil: u32) -> f32 {
  let v = soil / 4u;
  let c = soil % 4u;
  let o = at.row;
  return mix(mix(lands.bodies[ground].heat[o][v][c], lands.bodies[ground].heat[o + 1u][v][c], at.f.x), mix(lands.bodies[ground].heat[o + 73u][v][c], lands.bodies[ground].heat[o + 74u][v][c], at.f.x), at.f.y);
}
