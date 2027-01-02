// #import ../../../../core/math/integration/erf.wgsl
// source: cloud/stars-look-3 corona.h (quiet_corona), look.cpp (euv)
@group(0) @binding(21) var hole_seen: texture_2d<u32>;
struct Corona { mm: f32, seed: u32, t: f32, sort: f32, super_: f32, heat: f32, poles: u32, unit: f32 }
var<private> co: Corona;
const CO_POLES = 17u;
const CO_LINES = 2701u;
const CO_BELT = 54020u;
fn co_row(i: u32) -> vec4f { return table_texel((view.remnants >> 24u) & 255u, i); }
fn co_here(b: Ball) -> bool { return co_row(0u).w == f32(b.id) && b.radius * view.focal > 6.0 * max(b.dist - b.radius, 1e-6); }
fn co_sort() -> f32 { return co_row(3u).w; }
fn co_own(v: vec3f) -> vec3f { return vec3f(dot(v, co_row(0u).xyz), dot(v, co_row(1u).xyz), dot(v, co_row(2u).xyz)); }
fn co_load() { let a = co_row(3u); let b = co_row(4u); co.mm = a.x; co.seed = u32(a.y); co.t = a.z; co.sort = a.w; co.super_ = b.x; co.heat = b.y; co.poles = u32(b.z); co.unit = b.w; }
fn co_threads(id: vec2u) -> vec3f { return bitcast<vec4f>(textureLoad(hole_seen, id, 0)).rgb; }
fn co_field(n: vec3f) -> f32 { var up = 0.0; for (var i = 0u; i < co.poles; i++) { let s = co_row(CO_POLES + i); let d = n - s.xyz; let l = dot(d, d); up += s.w * dot(d, n) / (l * sqrt(l)); } return up; }
fn co_large(n: vec3f) -> f32 { var q = vec3f(n.xy, n.z * 1.35); q += sn_noise3(q * 1.6, co.seed + 301u) * 0.16; return sn_noise(q * 2.1, co.seed + 302u) + 0.45 * sn_noise(q * 4.3, co.seed + 303u) + 0.12 * sn_noise(q * 11.0, co.seed + 304u) + 0.9 * n.z * abs(n.z); }
fn co_wisp(q: vec3f, t: vec3f, k: f32, s: u32, pull: f32) -> f32 { var sum = 0.0; var ww = 0.0; for (var i = -3; i <= 3; i++) { let w = 1.0 - 0.06 * f32(i * i); sum += w * sn_noise((q + t * (f32(i) * pull / k)) * k, s); ww += w * w; } return sum / sqrt(ww) * 0.8; }
fn co_quiet(n: vec3f, px: f32, bz: f32) -> vec3f {
  let s = co.seed; let e = normalize(cross(select(vec3f(1.0, 0.0, 0.0), vec3f(0.0, 0.0, 1.0), abs(n.z) < 0.9), n)); let f = cross(n, e); let h = 0.012; let a = co_large(n); let ax = (co_large(normalize(n + e * h)) - a) / h; let ay = (co_large(normalize(n + f * h)) - a) / h; let near = abs(a) / (sqrt(ax * ax + ay * ay) + 0.8);
  let ragged = 1.0 + 0.45 * sn_noise(n * 9.0, s + 311u) + 0.3 * sn_noise(n * 26.0, s + 312u); let chan = exp(-min(sn_sq(near / (0.030 * max(ragged, 0.35))), 80.0)) * sn_smooth(-0.5, 0.7, sn_noise(n * 3.1, s + 313u)); let along = sn_noise(n * 5.2, s + 314u) + 0.35 * sn_noise(n * 31.0, s + 315u);
  let wf = max(0.0062 * (1.0 + 0.5 * sn_noise(n * 40.0, s + 316u) + 0.35 * sn_noise(n * 90.0, s + 317u)), 0.5 * px); let fil = exp(-min(sn_sq((near + 0.0025 * sn_noise(n * 60.0, s + 318u)) / wf), 80.0)) * sn_smooth(0.05, 0.6, along) * sn_smooth(1.4, 0.7, abs(bz) / 90.0);
  let t = normalize(e * ax + f * ay); let q = n + sn_noise3(n * 7.0, s + 321u) * 0.035; let big = 0.62 * sn_noise(n * 2.3 + vec3f(5.0, 0.0, 0.0), s + 322u) + 0.42 * sn_noise(n * 5.1, s + 323u); let m1 = co_wisp(q, t, 15.0, s + 324u, 0.42); var m2 = 0.0; var m3 = 0.0; var m4 = 0.0; var m5 = 0.0;
  if (px < 0.012) { m2 = co_wisp(q, t, 42.0, s + 325u, 0.40); }
  if (px < 0.005) { m3 = co_wisp(q, t, 105.0, s + 326u, 0.38); }
  if (px < 0.0024) { m4 = co_wisp(q, t, 240.0, s + 328u, 0.36) * sn_smooth(0.0024, 0.0010, px); }
  if (px < 0.0011) { m5 = co_wisp(q, t, 520.0, s + 329u, 0.34) * sn_smooth(0.0011, 0.00045, px); }
  let sp = n * (1.0 / max(co.super_, 0.01)); let sq = sp + sn_noise3(sp * 1.3, s + 346u) * 0.22 + sn_noise3(sp * 4.1, s + 347u) * 0.07; let sc = sn_cells(sq * 0.8, s + 348u, co.t / 30.0); let net = exp(-sn_sq(max(sc.e, 0.0) / 0.16)) * clamp(0.55 + 0.55 * sn_noise(sp * 3.0, s + 349u), 0.0, 1.0);
  let rough = sn_smooth(-0.8, 1.2, sn_noise(n * 4.1, s + 327u)); var l = exp(0.58 * big + (0.15 + 0.30 * rough) * m1 + (0.08 + 0.26 * rough) * m2 + (0.05 + 0.22 * rough) * m3 + (0.04 + 0.18 * rough) * m4 + (0.03 + 0.15 * rough) * m5 - 0.22) * (1.0 + 0.65 * net);
  let u = n * (co.mm / 60.0); let c0 = vec3i(floor(u)); var bp = 0.0;
  for (var m = 0; m < 27; m++) {
    let at = c0 + vec3i(m / 9, (m / 3) % 3, m % 3) - 1; let tt = co.t / 8.0 + sn_01(sn_hash(at.x, at.y, at.z, s + 331u)); let hh = sn_hash(at.x, at.y, at.z, s + 332u + u32(i32(floor(tt))) * 31u); if (sn_01(hh) > 0.20) { continue; } let h2 = (hh * 0x9e3779b1u) ^ (hh >> 13u);
    var d = u - vec3f(at) - vec3f(sn_01(h2), sn_01(h2 * 0x2c1b3c6du), sn_01(h2 * 0x297a2d39u)); d -= n * dot(d, n); let way = normalize(cross(n, vec3f(sn_01(h2 * 0x8da6b343u), sn_01(h2 * 0xd8163841u), sn_01(h2 * 0xcb1ab31fu)) - 0.5)); let sz = 0.045 + 0.085 * sn_sq(sn_01(h2 * 0x5bd1e995u)); let r2 = (sn_sq(dot(d, way)) + sn_sq(dot(d, cross(n, way)) * 1.9)) / (sz * sz);
    if (r2 < 9.0) { bp += exp(-r2 * max(0.35, 1.0 + 0.5 * sn_noise(u * 14.0, s + 333u))) * sin(3.14159265 * fract(tt)) * (1.2 + 5.0 * sn_sq(sn_01(h2 * 0x1b873593u))); }
  }
  let pole = sn_smooth(0.86, 0.94, abs(n.z) + 0.035 * sn_noise(n * 6.0, s + 341u) + 0.012 * sn_noise(n * 24.0, s + 342u)); let gap = sn_smooth(0.42, 0.98, 0.62 * sn_noise(n * 1.55 + vec3f(0.0, 3.0, 0.0), s + 343u) + 0.17 * sn_noise(n * 7.0, s + 344u) + 0.08 * sn_noise(n * 24.0, s + 345u)) * sn_smooth(50.0, 20.0, abs(bz)); let hole = max(pole, gap);
  l *= 1.0 - 0.50 * chan; l = mix(l, 0.12 + 0.24 * l, hole) + bp * 0.75; return vec3f(l, fil, hole);
}
// source: Del Zanna et al., ApJ 909, 38 (2021) CHIANTI v10; Boerner et al., Sol. Phys. 275, 41 (2012)
fn co_chianti(log10T: f32) -> array<f32, 5> {
  let center = array<f32, 5>(4.85, 5.88, 6.17, 6.28, 6.90);
  let width = array<f32, 5>(0.20, 0.13, 0.13, 0.12, 0.15);
  let peak = array<f32, 5>(2.2, 3.0, 1.0, 0.6, 0.055);
  var resp = array<f32, 5>(0.0, 0.0, 0.0, 0.0, 0.0);
  for (var i = 0u; i < 5u; i++) {
    let x = (log10T - center[i]) / width[i];
    resp[i] = peak[i] * exp(-min(0.5 * x * x, 60.0));
  }
  return resp;
}
fn co_chapman(p: f32, half: f32, on: bool, hEm: f32) -> f32 {
  let h = max(hEm, 1e-4);
  if (!on) { return sqrt(6.2831853 * p * h) * exp(-min((p - 1.0) / h, 80.0)); }
  let x = half / sqrt(2.0 * h);
  let erfcx = select(0.56418958 / (x + 0.5 / (x + 1.0 / (x + 1.5 / x))), exp(x * x) * (1.0 - erf(x)), x < 3.5);
  return sqrt(1.5707963 * h) * erfcx;
}
fn co_look(b: Ball, d: vec3f, m: vec3f, sin_t: f32, cos_t: f32, pixel: f32, id: vec2u) -> vec4f {
  co_load(); let away = b.dist / b.radius; let way = co_own(d); let off = co_own(cross(b.dir, m) * cos_t - b.dir * (sin_t * sin_t)) * away; let p = length(off); let on = p < 1.0 && cos_t > 0.0; if (p > 2.6) { return vec4f(0.0); }
  let half = sqrt(max(1.0 - p * p, 0.0)); let n = normalize(off - way * half); let px = pixel * max(away * cos_t - half, 0.0);
  let rays = exp(0.55 * sn_noise(n * 8.0, co.seed + 351u) + 0.40 * sn_noise(n * 23.0, co.seed + 352u) + 0.3 * sn_noise(n * 61.0, co.seed + 353u) - 0.30);
  let hScale = clamp(695.7 / max(co.mm, 50.0), 0.1, 4.0);
  let hCool = 0.0338 * 0.90 * hScale; let hWarm = 0.0338 * 1.55 * hScale;
  let cCool = co_chapman(p, half, on, hCool); let cWarm = co_chapman(p, half, on, hWarm);
  let gCool = co_chianti(log(9.0e5) * 0.4342945);
  let poleOpen = sn_smooth(0.80, 0.95, abs(n.z));
  var bz = 0.0; var q = vec3f(1.0, 0.0, poleOpen);
  if (on) { bz = co_field(n); q = co_quiet(n, px, bz); }
  let hole = max(q.z, poleOpen);
  let tCor = mix(1.55e6, 0.95e6, hole);
  let gCor = co_chianti(log(tCor) * 0.4342945);
  let chDens2 = 1.0 - 0.78 * hole;
  let bgScale = select(1.0, 0.35, on) * rays * chDens2;
  var gas = array<f32, 5>(0.0, 0.0, 0.0, 0.0, 0.0);
  for (var i = 0u; i < 5u; i++) { gas[i] = (0.0014 * gCool[i] * cCool + 0.0015 * gCor[i] * cWarm) * bgScale; }
  if (on) {
    // source: Anzer & Heinzel, ApJ 622, 714 (2005) H I / He I EUV continuum photoionization sigma ~ lambda^2.8
    let sigmaRel = array<f32, 5>(4.9, 1.0, 1.4, 1.8, 0.19);
    let tau171 = 1.35 * q.y * (1.0 - hole);
    for (var i = 0u; i < 5u; i++) { gas[i] *= exp(-min(tau171 * sigmaRel[i], 20.0)); }
    let plage = sn_smooth(25.0, 300.0, abs(bz)) * sn_smooth(2400.0, 1200.0, abs(bz));
    let mossCell = sn_fbm(n * (co.mm / 3.2), co.seed + 79u, 3u, 0.65);
    let mossFine = sn_noise(n * (co.mm / max(1.4, 2.5 * px * co.mm)), co.seed + 80u);
    let moss = sn_smooth(-0.35, 1.0, mossCell) * (0.45 + 0.85 * sn_smooth(-0.4, 0.9, mossFine));
    let hTr = 0.006 * hScale; let cTr = co_chapman(p, half, true, hTr);
    let cMoss = co_chapman(p, half, true, 0.0338 * 0.80 * hScale);
    let cAr = co_chapman(p, half, true, 0.0338 * 1.95 * hScale);
    let gTr = co_chianti(log(7.5e4) * 0.4342945);
    let gMoss = co_chianti(log(8.0e5) * 0.4342945);
    let gAr = co_chianti(log(1.95e6) * 0.4342945);
    let trThick = 1.0 - exp(-min(1.5 * cTr / hTr, 20.0));
    let emTr = (0.0055 * q.x + 0.038 * plage) * trThick;
    let emMoss = (0.040 * q.x + 0.18 * plage * moss) * cMoss;
    let emAr = (0.022 * q.x * chDens2 + 0.16 * plage * moss) * cAr;
    for (var i = 0u; i < 5u; i++) {
      let atten = exp(-min(0.65 * tau171 * sigmaRel[i], 20.0));
      gas[i] += emTr * gTr[i] + emMoss * gMoss[i] * atten + emAr * gAr[i];
    }
  }
  var light = vec3f(0.0); for (var i = 0u; i < 5u; i++) { light += co_row(5u + i).rgb * gas[i]; }
  return vec4f((light + co_threads(id)) * co.unit, f32(on));
}

// source: cloud/stars-look-3 others.h (corona_ray)
const CO_RSS = 2.5;
fn co_line(k: i32, j: i32, n: i32) -> vec4f { return co_row(CO_LINES + u32((k * 40 + clamp(j, 0, 39)) * 80 + ((n % 80) + 80) % 80)); }
fn co_follow(d: vec3f, r: f32) -> vec4f {
  let h = sqrt(clamp((r - 1.002) / (CO_RSS * 0.985 - 1.002), 0.0, 1.0)) * 15.0; let v = (asin(clamp(d.z, -1.0, 1.0)) / 3.14159265 + 0.5) * 40.0 - 0.5; let u = atan2(d.y, d.x) * 12.7323954; let k = min(i32(h), 14); let j = i32(floor(v)); let n = i32(floor(u)); let f = vec3f(h - f32(k), v - floor(v), u - floor(u));
  let a = mix(mix(co_line(k, j, n), co_line(k, j, n + 1), f.z), mix(co_line(k, j + 1, n), co_line(k, j + 1, n + 1), f.z), f.y); let b = mix(mix(co_line(k + 1, j, n), co_line(k + 1, j, n + 1), f.z), mix(co_line(k + 1, j + 1, n), co_line(k + 1, j + 1, n + 1), f.z), f.y);
  let o = mix(a, b, f.x); return vec4f(o.xyz / max(length(o.xyz), 1e-4), o.w);
}
fn co_edge_at(j: i32, n: i32) -> f32 { return co_row(CO_BELT + u32(clamp(j, 0, 31) * 64 + ((n % 64) + 64) % 64)).x; }
fn co_edge(d: vec3f) -> f32 { let v = (asin(clamp(d.z, -1.0, 1.0)) / 3.14159265 + 0.5) * 32.0 - 0.5; let u = atan2(d.y, d.x) * 10.1859164; let j = i32(floor(v)); let n = i32(floor(u)); return mix(mix(co_edge_at(j, n), co_edge_at(j, n + 1), u - floor(u)), mix(co_edge_at(j + 1, n), co_edge_at(j + 1, n + 1), u - floor(u)), v - floor(v)); }
fn co_streamer(n: vec3f) -> f32 {
  let s = co.seed; let q = n + sn_noise3(n * 2.4, s + 605u) * 0.10; let gate = sn_smooth(-0.1, 1.3, sn_noise(q * 3.1, s + 608u)); let gate2 = sn_smooth(0.2, 1.5, sn_noise(q * 5.3, s + 609u));
  return exp(1.15 * sn_noise(q * 2.6, s + 606u) + 0.75 * sn_noise(q * 7.5, s + 607u) * (0.35 + 0.65 * gate) + 0.75 * gate * sn_noise(q * 21.0, s + 610u) + 0.8 * gate2 * sn_noise(q * 48.0, s + 611u) - 1.0);
}
fn co_strands(f: vec3f) -> f32 { let s = co.seed; let gt = sn_smooth(-0.2, 1.4, sn_noise(f * 4.7, s + 601u)); return 0.75 * sn_noise(f * 7.5, s + 603u) + gt * (0.75 * sn_noise(f * 21.0, s + 602u) + 0.45 * sn_noise(f * 60.0, s + 604u)) + 0.25 * sn_noise(f * 34.0, s + 612u); }
struct CoFront { f: f32, sh: f32, u: vec3f }
fn co_front(e: u32, p: vec3f) -> CoFront {
  let r0 = co_row(e); let r1 = co_row(e + 1u); let r2 = co_row(e + 2u); let s = u32(r2.w); let k = r0.xyz; let a = r1.xyz; let R = 0.5 * (r0.w - 0.9); let x = (dot(p, k) - 0.9) / R - 1.0; let slim = 0.30 + 0.70 * sn_smooth(-1.05, 0.25, x);
  let q = vec3f(x, dot(p, a) / (r1.w * slim), dot(p, cross(k, a)) / (r2.x * slim)); let l = length(q); let u = q / max(l, 1e-4); if (l > 1.6) { return CoFront(l / 1.1, l / r2.z, u); }
  let big = 0.085 * sn_noise(u * 1.25, s + 1u); let d = big + 0.040 * sn_noise(u * 2.9, s + 2u) + 0.013 * sn_noise(u * 7.0 + sn_noise3(u * 3.0, s + 4u) * 0.3, s + 3u); return CoFront(l / (1.0 + d), l / (r2.z * (1.0 + 0.45 * big)), u);
}
fn co_slab(f0: f32, f1: f32, c: f32, w: f32) -> f32 { let a = (f0 - c) / w; let b = (f1 - c) / w; if (abs(b - a) < 0.02) { return exp(-min(sn_sq(0.5 * (a + b)), 80.0)); } if ((a > 4.0 && b > 4.0) || (a < -4.0 && b < -4.0)) { return 0.0; } return 0.8862269 * (erf(b) - erf(a)) / (b - a); }
fn co_front_mean(e: u32, A: CoFront, B: CoFront, r: f32) -> f32 {
  let s = u32(co_row(e + 2u).w); let u = normalize(A.u + B.u + vec3f(1e-6)); let fm = 0.5 * (A.f + B.f); let sm = 0.5 * (A.sh + B.sh); if (sm > 1.03 || fm < 0.60 || r < 1.05) { return 0.0; }
  let ahead = sn_smooth(-1.0, 0.55, u.x + 0.25 * sn_noise(u * 1.1, s + 5u)); let w = u + sn_noise3(u * 2.2, s + 6u) * 0.10; let lum = exp(0.75 * sn_noise(w * 1.7, s + 7u) + 0.55 * sn_noise(w * 4.3, s + 8u) + 0.30 * sn_noise(w * 11.0, s + 9u) - 0.5);
  let g1 = -0.050 - 0.040 * sn_noise(w * 2.3, s + 10u); let g2 = -0.13 - 0.06 * sn_noise(w * 1.9, s + 11u);
  var o = lum * co_slab(A.f, B.f, 1.0, 0.016) + 0.60 * exp(0.9 * sn_noise(w * 3.1, s + 12u) - 0.4) * co_slab(A.f, B.f, 1.0 + g1, 0.012) + 0.30 * exp(0.9 * sn_noise(w * 2.6, s + 13u) - 0.4) * co_slab(A.f, B.f, 1.0 + g2, 0.022) + 0.16 * lum * co_slab(A.f, B.f, 0.95, 0.075);
  o += 0.10 * sn_smooth(1.012, 0.985, sm) * sn_smooth(0.97, 1.02, fm) * (1.0 + 1.4 * sn_smooth(0.86, 1.0, sm)); return o * ahead * co_row(e + 2u).y / (r * r);
}
// source: Billings, A Guide to the Solar Corona (1966) p. 150; van de Hulst, BAN 11, 135 (1950)
fn co_thomson(r: f32, cs: f32, limbU: f32) -> f32 {
  let s = min(1.0 / max(r, 1.0001), 0.9999);
  let s2 = s * s; let c = sqrt(max(1.0 - s2, 0.0)); let c2 = 1.0 - s2;
  let lnTerm = 0.5 * log((1.0 + s) / max(1.0 - s, 1e-7));
  let A = c * s2;
  let B = select(0.66666667 * s2 - 0.26666667 * s2 * s2, -0.125 * (1.0 - 3.0 * s2 - (c2 / s) * (1.0 + 3.0 * s2) * lnTerm), s > 0.06);
  let C = 1.33333333 - c - 0.33333333 * c * c2;
  let D = select(0.66666667 * s2, 0.125 * (5.0 + s2 - (c2 / s) * (5.0 - s2) * lnTerm), s > 0.06);
  let sin2Chi = max(1.0 - cs * cs, 0.0);
  let k = ((1.0 - limbU) * C + limbU * D) - 0.5 * sin2Chi * ((1.0 - limbU) * A + limbU * B);
  return 0.375 * 6.6524587e-17 * max(k, 0.0);
}
fn co_white(b: Ball, d: vec3f, m: vec3f, sin_t: f32, cos_t: f32, id: vec2u) -> vec4f {
  co_load(); let mask = co_row(10u); let away = b.dist / b.radius; let way = co_own(d); let off = co_own(cross(b.dir, m) * cos_t - b.dir * (sin_t * sin_t)) * away; let p = length(off); let on = p < 1.0 && cos_t > 0.0;
  if (on && mask.y <= 0.0) { return vec4f(0.0, 0.0, 0.0, -1.0); } let shown = select(1.0, sn_smooth(mask.x, mask.y, p), mask.y > 0.0); if (shown <= 0.0) { return vec4f(0.0, 0.0, 0.0, 1.0); }
  let R = 14.0; let mid = away * cos_t; if (p >= R) { return vec4f(0.0, 0.0, 0.0, 1.0 - shown); } let half = sqrt(R * R - p * p); let h = max(p, 0.6); let t0 = max(-half, -mid); let t1 = select(half, -sqrt(max(1.0 - p * p, 0.0)), on); if (t1 <= t0) { return vec4f(0.0, 0.0, 0.0, 1.0 - shown); }
  let u0 = asinh(t0 / h); let u1 = asinh(t1 / h); let steps = 110u; let jitter = sn_01(sn_hash(i32(id.x), i32(id.y), 3, 17u)); let fronts = u32(mask.z); var sum = 0.0; var old = array<CoFront, 2>(); var last = 0.0;
  let limbU = clamp(b.albedo, 0.0, 0.95);
  for (var i = 0u; i < steps; i++) {
    let u = mix(u0, u1, (f32(i) + jitter) / f32(steps)); let t = h * sinh(u); let ds = h * cosh(u) * (u1 - u0) / f32(steps); let p0 = off + way * t; var at = p0; let r = max(length(p0), 1.001); let cs = dot(p0, way) / r;
    let sent = co_thomson(r, cs, limbU) * ds * co.mm; var left = 1.0; var thrown = 0.0;
    for (var j = 0u; j < fronts; j++) {
      let A = co_front(11u + 3u * j, p0); if (i > 0u) { thrown += co_front_mean(11u + 3u * j, old[j], A, r) * (t - last) / ds; } old[j] = A; left *= mix(0.13, 1.0, sn_smooth(0.93, 1.03, A.f));
      if (A.f > 0.9 && A.f < 2.2) { let k = co_row(11u + 3u * j).xyz; at -= (p0 - k * dot(p0, k)) * (0.24 * exp(-max(A.f - 1.0, 0.0) / 0.28) * sn_smooth(1.2, 2.5, r)); }
    }
    last = t; let rn = max(length(at), 1.001); let n = at / rn; let line = co_follow(n, min(rn, CO_RSS * 0.985));
    // source: Saito, Poland & Munro, Solar Phys. 55, 121 (1977); Gibson et al., JGR 104, 9691 (1999)
    let r214 = pow(r, -2.14); let r613 = pow(r, -6.13); let r16 = pow(r, -16.0);
    let nOpen = 0.50e6 * r214 + 0.35e8 * r613 + 0.60e8 * r16;
    let nClosed = 1.36e6 * r214 + 1.68e8 * r613 + 2.99e8 * r16;
    let nSheet = 4.2e6 * r214 + 1.1e8 * r613;
    let closed = sn_smooth(4.4, 1.5, line.w);
    let tube = exp(0.65 * co_strands(line.xyz) - 0.21);
    let belt = exp(-min(sn_sq(co_edge(n) / (0.10 + 0.26 * sn_smooth(2.6, 1.2, rn))), 80.0)) * sn_smooth(1.2, 2.5, rn);
    var ne = mix(nOpen, nClosed * (0.65 + 0.70 * sn_smooth(0.4, 1.6, line.w)), closed) * tube;
    if (belt > 1e-3) { ne += nSheet * belt * co_streamer(n); }
    sum += (ne * left + thrown) * sent;
  }
  return vec4f(co_row(5u).rgb * ((sum + co_threads(id).x) * shown), 1.0 - shown);
}
