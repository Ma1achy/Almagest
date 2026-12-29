// The ringed planet with its three moons, and the star, of the relativity study's fast passes (flyby.py: ring_depth, _sunny, _crater, shade of kinds 0 and 2), line by line. After passes.wgsl and station.wgsl, whose record it takes:
// here the axes are the planet's own, z its pole, its radius 1; up.w says which: 0 the planet, 1 the star. Reflectances are rounded, one bounce, all shapes made up.
const PS_SENT = array<f32, 88>(0.02, 0.15, 0.25, 0.34, 0.50, 0.60, 0.70, 0.74, 0.70, 0.25, 0.62, 0.22, 0.50, 0.12, 0.42, 0.06, 0.22, 0.02, 0.02, 0.05, 0.02, 0.02,   // cream cloud
  0.02, 0.10, 0.15, 0.16, 0.22, 0.30, 0.43, 0.52, 0.50, 0.18, 0.47, 0.17, 0.38, 0.09, 0.33, 0.05, 0.18, 0.02, 0.02, 0.04, 0.02, 0.02,   // brown cloud
  0.01, 0.04, 0.08, 0.30, 0.48, 0.56, 0.62, 0.65, 0.66, 0.66, 0.64, 0.60, 0.58, 0.45, 0.30, 0.48, 0.15, 0.30, 0.02, 0.03, 0.05, 0.1,   // ice of the rings
  0.03, 0.04, 0.05, 0.07, 0.10, 0.12, 0.14, 0.16, 0.17, 0.18, 0.19, 0.21, 0.23, 0.24, 0.26, 0.27, 0.28, 0.30, 0.20, 0.15, 0.08, 0.08);   // rock of the moons
fn passing_sent(um: f32) -> vec4f { let at = sent_at(um); let i = i32(at.x); return mix(vec4f(PS_SENT[i], PS_SENT[22 + i], PS_SENT[44 + i], PS_SENT[66 + i]), vec4f(PS_SENT[i + 1], PS_SENT[23 + i], PS_SENT[45 + i], PS_SENT[67 + i]), at.y); }
const PS_MOON = array<vec4f, 3>(vec4f(-3.1, 0.55, 0.10, 0.13), vec4f(2.9, -1.1, -0.10, 0.085), vec4f(0.7, 3.6, 0.02, 0.055));
// heat(T), also for what is colder than its table begins
fn passing_heat(T: f32, um: vec3f) -> vec3f { return heat(max(T, 300.0)) * exp(-14387.77 / um * max(1.0 / T - 1.0 / 300.0, 0.0)); }
fn passing_ball(o: vec3f, d: vec3f, b: vec4f) -> f32 { let x = o - b.xyz; let n = dot(x, d); let p = x - n * d; let q = b.w * b.w - dot(p, p); if (q < 0.0) { return -1.0; } let t = -n - sqrt(q); return select(-1.0, t, t > 1e-6); }
fn ring_depth(r: f32) -> f32 {
  if (r < 1.24 || r > 2.36) { return 0.0; }
  let n = sn_fbm(vec3f(r * 26.0, 0.0, 0.3), 5, 6.0, 0.72, 0); let f = sn_fbm(vec3f(r * 190.0, 0.0, 1.3), 9, 3.0, 0.7, 0); let b = 0.08 + 1.7 / (1.0 + exp(-(r - 1.53) / 0.012)) - 1.15 / (1.0 + exp(-(r - 1.96) / 0.008));
  let g1 = (r - 1.985) / 0.030; let g2 = (r - 2.24) / 0.007; let g = 1.0 - 0.97 * exp(-min(g1 * g1 * g1 * g1, 80.0)) - 0.9 * exp(-min(g2 * g2 * g2 * g2, 80.0)); let e = 1.0 / (1.0 + exp(-(r - 1.25) / 0.006)) / (1.0 + exp((r - 2.33) / 0.004)); return max(b * exp(0.42 * n + 0.16 * f) * g * e, 0.0);
}
// Share of the star's light that reaches p past the ball, the rings and the moons. skip: which of them it stands on.
fn passing_sunny(p: vec3f, L: vec3f, skip: i32) -> f32 {
  if (skip != 0 && passing_ball(p, L, vec4f(0.0, 0.0, 0.0, 1.0)) > 0.0) { return 0.0; }
  for (var k = 0; k < 3; k++) { if (skip != k + 2 && passing_ball(p, L, PS_MOON[k]) > 0.0) { return 0.0; } }
  if (skip != 1 && L.z != 0.0) { let t = -p.z / L.z; if (t > 0.0) { return exp(-ring_depth(length(p.xy + t * L.xy)) / max(abs(L.z), 0.05)); } }
  return 1.0;
}
// Height of cratered ground at a point of a ball of radius 1.
fn passing_crater(q: vec3f, who: i32, oc: f32) -> f32 {
  var h = 0.05 * sn_fbm(q * 4.0, 60 + who, min(oc, 7.0), 0.55, 0); var f = 3.0;
  for (var o = 0; o < i32(min(oc, 5.0)); o++) {
    let x = q * f + vec3f(7.0 * f32(o), 0.0, 0.0); let c = vec3i(floor(x));
    for (var m = 0; m < 27; m++) {
      let A = c + vec3i(m / 9, (m / 3) % 3, m % 3) - 1; let u = sn_u(A.x, A.y, A.z, 80 + who); let r = 0.20 + 0.28 * u * u; let D = length(vec3f(A) + vec3f(sn_u(A.x, A.y, A.z, 81), sn_u(A.x, A.y, A.z, 82), sn_u(A.x, A.y, A.z, 83)) - x) / r;
      if (D < 1.6) { let k = (D - 1.0) / 0.16; let w = min(D, 1.0); h += r / f * (0.55 * (w * w - 1.0) + 0.28 * exp(-k * k)) * 0.8; }
    }
    f *= 2.1;
  }
  return h;
}
struct Passing { light: vec3f, clear: f32 }
// Light sent along the ray, of the wavelengths that a shift by gc brings into the bands, and the share of what stands behind that is let through.
fn passing_light(S: Station, o: vec3f, d: vec3f, pixel: f32, gc: f32) -> Passing {
  let L = S.sun.xyz; let um = S.um.xyz * gc; let slide = 1.0 / (gc * gc * gc); var hit = passing_ball(o, d, vec4f(0.0, 0.0, 0.0, 1.0));
  if (S.up.w > 0.5) {   // a star: cells of hot gas, spots, darker edge; its own light only
    if (hit < 0.0) { return Passing(vec3f(0.0), 1.0); }
    let g = o + hit * d; let mv = max(-dot(g, d), 0.02); let oc = clamp(log2(0.05 / max(hit * pixel / sqrt(mv), 1e-5)), 1.0, 6.0); let c = sn_fbm(g * 42.0, 70, oc, 0.55, 0); let la = abs(asin(clamp(g.z, -1.0, 1.0))) - 0.38; let w = sn_fbm(g * 5.0, 77, min(oc + 2.0, 6.0), 0.62, 0);
    let sp = 1.0 / (1.0 + exp(-(w - 2.05 - 14.0 * la * la) / 0.10)); let pen = 1.0 / (1.0 + exp(-(w - 1.75 - 14.0 * la * la) / 0.08)); let net = sn_ridge(g * 9.0, 90, 5, 0.7, 0);
    let T = 5150.0 * pow(0.52 + 0.48 * mv, 0.27) * (1.0 + 0.022 * c) * (1.0 - 0.12 * pen) * (1.0 - 0.22 * sp) * (1.0 + 0.03 * max(net - 0.6, 0.0) * (1.5 - mv) * 3.0);
    return Passing((heat(T * gc) + select(vec3f(0.0), heat(9000.0 * gc) * 3e-3 * (0.3 + 3.0 * net * net * net) * (1.6 - mv), um < vec3f(0.16))) * slide, 0.0);
  }
  var who = select(-1, 0, hit > 0.0); if (who < 0) { hit = 1e30; }
  for (var k = 0; k < 3; k++) { let t = passing_ball(o, d, PS_MOON[k]); if (t > 0.0 && t < hit) { hit = t; who = k + 2; } }
  var tr = -1.0; if (d.z != 0.0) { tr = -o.z / d.z; } var dep = 0.0; if (tr > 0.0 && tr < hit) { dep = ring_depth(length(o.xy + tr * d.xy)); }
  let sun = heat(5772.0 * gc) * (6.8e-5 * S.light / 3.14159265); let sent = array<vec4f, 3>(passing_sent(um.x), passing_sent(um.y), passing_sent(um.z)); var light = vec3f(0.0); var clear = 1.0;
  if (who >= 0) {
    clear = 0.0; let p = o + hit * d; var g = normalize(p); var size = 1.0; if (who > 0) { let M = PS_MOON[who - 2]; size = M.w; g = (p - M.xyz) / size; }
    var mu = dot(g, L); var s = 0.0; if (mu > -0.05) { s = passing_sunny(p, L, who); } let mv = max(-dot(g, d), 1e-3); let lod = max(hit * pixel / size / sqrt(mv), 1e-4); let oc = clamp(log2(0.35 / lod), 1.0, 9.0); var al = vec4f(0.0); var T = 125.0; var dif = 0.0; var amb = 0.0;
    if (who == 0) {
      let la = asin(clamp(g.z, -1.0, 1.0)); let lo = atan2(g.y, g.x); let cl = max(cos(la), 0.05); let X = cos(lo) * cl; let Y = sin(lo) * cl; let jet = sin(la * 23.0) * 0.5 + sin(la * 11.0 + 1.0) * 0.5; let w1 = sn_fbm(vec3f(X * 2.2 + jet * 0.15, Y * 2.2, g.z * 5.0), 3, min(oc, 5.0), 0.6, 0);
      let sh = lo + 0.30 * jet; let X2 = cos(sh) * cl; let Y2 = sin(sh) * cl; let w2 = sn_fbm(vec3f(X2 * 5.0 + 0.5 * w1, Y2 * 5.0, g.z * 17.0 + 0.8 * w1), 14, min(oc, 8.0), 0.62, 0); let cu = sn_ridge(vec3f(X2 * 7.0 + 0.4 * w2, Y2 * 7.0, g.z * 20.0 + 0.5 * w2), 21, i32(min(oc, 7.0)), 0.66, 0);
      let v = la + 0.020 * w1 + 0.014 * w2; var band = 0.5 + 0.26 * sin(v * 21.0 + 0.6) + 0.20 * sin(v * 37.0 + 2.0) + 0.10 * sin(v * 71.0) + 0.13 * w2 + 0.24 * (cu - 0.35);
      let round_ = 6.28318531; let so = (fract((lo - 1.1) / round_ + 0.5) * round_ - 0.5 * round_) * cl / 0.24; let sv = (la + 0.36) / 0.11; let st = so * so + sv * sv; let spot = exp(-min(st * st * 0.5, 80.0)); band = band * (1.0 - spot); if (spot > 1e-30) { band += (0.02 + 0.25 * sin(6.0 * sqrt(st) + 2.0 * atan2(sv, so) + w2 * 0.6)) * spot; } band = clamp(band, 0.0, 1.0); let dk = 1.0 - 0.35 * max(abs(la) - 0.9, 0.0);
      al = vec4f(band * dk, (1.0 - band) * dk, 0.0, 0.0); let m0 = max(mu, 0.0); dif = s * m0 * 1.15 * pow(max(m0 * mv, 1e-20), 0.12) / (1.0 + exp(clamp(-mu / 0.015, -80.0, 80.0))); amb = 0.004 + 0.03 * max(-L.z * g.z, 0.0) * abs(L.z);
    } else {
      let e = 0.002 + lod; let x = vec3f(e, 0.0, 0.0); var gx = vec3f(passing_crater(g + x.xyy, who, oc) - passing_crater(g - x.xyy, who, oc), passing_crater(g + x.yxy, who, oc) - passing_crater(g - x.yxy, who, oc), passing_crater(g + x.yyx, who, oc) - passing_crater(g - x.yyx, who, oc)) / (2.0 * e);
      gx -= dot(gx, g) * g; let gg = normalize(g - gx * 0.9); if (mu > 0.0) { mu = dot(gg, L); } else { mu = 0.0; }
      let f = 0.8 + 0.175 * sn_fbm(g * 3.0, 40 + who, min(oc, 6.0), 0.6, 0); al = vec4f(0.0, 0.0, select(0.0, 0.7, who == 3), f * select(1.0, 0.4, who == 3)); let m0 = max(mu, 0.0); dif = s * m0 * 2.0 / (1.0 + m0 / mv * 0.5) * 0.75; T = 150.0; amb = 0.002;
    }
    let R = vec3f(dot(al, sent[0]), dot(al, sent[1]), dot(al, sent[2])); light = sun * R * (dif + amb) + (1.0 - min(R, vec3f(1.0))) * passing_heat(T * gc, S.um.xyz);
  }
  if (dep > 0.0) {
    let p = vec3f(o.xy + tr * d.xy, 0.0); let s = passing_sunny(p, L, 1); let mv = max(abs(d.z), 0.02); let a = exp(-dep / mv); let m0 = max(abs(L.z), 0.02); let u = max(dot(L, d), 0.0); let u4 = u * u * u * u; let ph = 0.9 + 2.2 * u4 * u4 * u4; var br = 0.0;
    if (-L.z * d.z > 0.0) { br = (1.0 - exp(-dep * (1.0 / m0 + 1.0 / mv))) * m0 / (m0 + mv); } else if (abs(m0 - mv) > 1e-3) { br = (exp(-dep / m0) - a) * m0 / (m0 - mv); } else { br = dep / m0 * exp(-dep / m0); }
    let ice = vec3f(sent[0].z, sent[1].z, sent[2].z); light = light * a + sun * ice * (0.75 + 0.25 * min(dep, 1.0)) * ph * (br * s * 0.9 + 0.003) + (1.0 - a) * passing_heat(90.0 * gc, S.um.xyz) * (1.0 - ice); clear *= a;
  }
  return Passing(light * slide, clear);
}
