// The ocean world of the moving-observer study (planet.py: _table, land, cover, shade), line by line: marched at whatever wavelengths, .1 um to 1 mm, the eye's speed slides into its bands. So leaves turn white, seas black, and at last its own
// warmth is seen. After passes.wgsl and station.wgsl, whose record it takes: the axes are the world's own, z its pole, its radius 1. Exact: geometry, frequency, Planck light. Rounded: band strengths, reflectances; light scattered once.
const OW_KM = 1.0 / 6371.0; const OW_TOP = 1.0 + 70.0 / 6371.0; const OW_SEED = 11;
const OW_BAND = array<vec4f, 16>(vec4f(0.94, 0.5, 0.03, 0.0), vec4f(1.13, 0.7, 0.035, 0.0), vec4f(1.38, 5.0, 0.05, 0.0), vec4f(1.87, 8.0, 0.05, 0.0), vec4f(2.7, 60.0, 0.10, 0.0), vec4f(6.3, 60.0, 0.085, 0.0), vec4f(30.0, 60.0, 0.30, 0.0), vec4f(90.0, 200.0, 0.7, 0.0), vec4f(400.0, 60.0, 0.7, 0.0),   // water: um, depth to space, width in ln um
  vec4f(2.0, 0.8, 0.02, 1.0), vec4f(2.72, 15.0, 0.03, 1.0), vec4f(4.28, 200.0, 0.03, 1.0), vec4f(15.0, 90.0, 0.085, 1.0), vec4f(0.255, 60.0, 0.10, 2.0), vec4f(0.60, 0.035, 0.14, 2.0), vec4f(9.6, 1.0, 0.03, 2.0));   // carbon dioxide; ozone
const OW_UM = array<f32, 24>(0.1, 0.3, 0.4, 0.45, 0.5, 0.55, 0.6, 0.67, 0.70, 0.75, 0.9, 1.2, 1.4, 1.65, 1.9, 2.2, 2.7, 3.7, 5.0, 8.0, 9.0, 10.0, 14.0, 1000.0);
const OW_SENT = array<vec4f, 24>(vec4f(0.05, 0.03, 0.05, 0.8), vec4f(0.06, 0.03, 0.07, 0.93), vec4f(0.07, 0.035, 0.12, 0.96), vec4f(0.06, 0.04, 0.16, 0.96), vec4f(0.045, 0.055, 0.21, 0.96), vec4f(0.03, 0.10, 0.29, 0.95), vec4f(0.02, 0.065, 0.37, 0.94), vec4f(0.015, 0.045, 0.42, 0.92),   // sea, plants, sand, snow
  vec4f(0.013, 0.10, 0.43, 0.91), vec4f(0.012, 0.42, 0.45, 0.89), vec4f(0.01, 0.47, 0.50, 0.80), vec4f(0.01, 0.46, 0.56, 0.45), vec4f(0.01, 0.22, 0.50, 0.10), vec4f(0.01, 0.28, 0.60, 0.12), vec4f(0.01, 0.08, 0.45, 0.03), vec4f(0.01, 0.14, 0.55, 0.05),
  vec4f(0.01, 0.03, 0.25, 0.01), vec4f(0.01, 0.03, 0.35, 0.02), vec4f(0.01, 0.02, 0.15, 0.01), vec4f(0.01, 0.02, 0.06, 0.01), vec4f(0.01, 0.02, 0.22, 0.01), vec4f(0.01, 0.02, 0.10, 0.01), vec4f(0.02, 0.02, 0.04, 0.02), vec4f(0.1, 0.05, 0.05, 0.1));
const OW_KEPT = array<vec2f, 13>(vec2f(0.1, 1.0), vec2f(1.2, 1.0), vec2f(1.5, 0.985), vec2f(1.7, 0.995), vec2f(2.0, 0.96), vec2f(2.3, 0.985), vec2f(3.0, 0.45), vec2f(3.7, 0.88), vec2f(5.0, 0.6), vec2f(8.0, 0.5), vec2f(12.0, 0.4), vec2f(100.0, 0.4), vec2f(1000.0, 0.2));   // light kept at each bounce in a cloud
struct OceanBand { air: vec3f, kept: f32, gas: vec2f, sent: vec4f }   // of one wavelength: depth to space of air, haze, water; carbon dioxide and ozone
fn ow_seen(um0: f32) -> OceanBand {
  let um = clamp(um0, 0.08, 1200.0); let x = log(um); var s: OceanBand; var gas = vec3f(0.0); for (var k = 0; k < 16; k++) { let b = OW_BAND[k]; let q = (x - log(b.x)) / b.z; gas[i32(b.w)] += b.y * exp(-min(0.5 * q * q, 80.0)); }
  s.air = vec3f(0.0088 * pow(um, -4.05), 0.10 * pow(um / 0.55, -1.3), gas.x); s.gas = vec2f(gas.y + 300.0 / (1.0 + exp(clamp((x - log(0.185)) / 0.035, -50.0, 50.0))), gas.z);
  var i = 0; for (var k = 1; k < 23; k++) { if (um > OW_UM[k]) { i = k; } } s.sent = mix(OW_SENT[i], OW_SENT[i + 1], clamp(log(um / OW_UM[i]) / log(OW_UM[i + 1] / OW_UM[i]), 0.0, 1.0));
  i = 0; for (var k = 1; k < 12; k++) { if (um > OW_KEPT[k].x) { i = k; } } s.kept = mix(OW_KEPT[i].y, OW_KEPT[i + 1].y, clamp(log(um / OW_KEPT[i].x) / log(OW_KEPT[i + 1].x / OW_KEPT[i].x), 0.0, 1.0)); return s;
}
fn ow_exp(x: vec3f) -> vec3f { return exp(-min(x, vec3f(80.0))); }
// heat(T), also for what is colder than its table begins
fn ow_heat(T: f32, um: vec3f) -> vec3f { return heat(max(T, 300.0)) * exp(-min(14387.77 / um * max(1.0 / T - 1.0 / 300.0, 0.0), vec3f(80.0))); }
// Height above the sea, about -1 to 1, and dryness.
fn ow_land(p: vec3f, lod: f32) -> vec2f {
  let o = clamp(log2(0.5 / max(lod, 1e-5)), 1.0, 11.0); let q = p * 1.6; let w = 0.1225 * vec3f(sn_noise(q, OW_SEED), sn_noise(q + vec3f(9.0, 0.0, 0.0), OW_SEED + 1), sn_noise(q + vec3f(0.0, 7.0, 0.0), OW_SEED + 2));
  let x = p + w; var h = sn_fbm(x * 1.35, OW_SEED + 5, o, 0.56, 0); if (h > 0.0) { h += 0.35 * (sn_ridge(x * 5.0, OW_SEED + 6, 6, 0.6, 0) - 0.3) * h; } return vec2f(h - 0.32, sn_fbm(x * 2.1, OW_SEED + 9, min(o, 6.0), 0.55, 0));
}
// Depth of cloud looking straight down: sheets, streaks and curls.
fn ow_cover(p: vec3f, lod: f32) -> f32 {
  let o = clamp(log2(0.6 / max(lod, 1e-5)), 1.0, 10.0); let q = p * vec3f(2.2, 2.2, 3.52); let a = sn_noise(q, OW_SEED + 20); let b = sn_noise(q + vec3f(5.0, 0.0, 0.0), OW_SEED + 21); let c = sn_noise(q + vec3f(0.0, 3.0, 0.0), OW_SEED + 22);
  let x = p + vec3f(0.16 * a - 0.10 * p.y * b, 0.16 * b + 0.10 * p.x * a, 0.10 * c); let f = sn_fbm(x * vec3f(2.6, 2.6, 4.6), OW_SEED + 23, o, 0.62, 0); let r = sn_ridge(x * vec3f(3.4, 3.4, 6.5), OW_SEED + 24, 7, 0.68, 0); let la = abs(p.z);
  let e = vec3f(la / 0.10, (la - 0.42) / 0.16, (la - 0.78) / 0.16); let band = 0.25 * exp(-e.x * e.x) - 0.30 * exp(-e.y * e.y) + 0.25 * exp(-e.z * e.z); let bare = 0.40 * f + 1.15 * r - 0.50 + band; if (bare <= 0.0) { return 0.0; }
  let tex = 0.5 + 0.5 * sn_ridge(x * vec3f(13.0, 13.0, 15.0), OW_SEED + 25, 6, 0.75, 0) + 0.10 * sn_noise(x * 60.0, OW_SEED + 26) * min(o / 10.0, 1.0); return 20.0 * pow(max(bare * tex, 0.0), 2.1);
}
fn ow_top(cover: f32) -> f32 { return 2.5 + 6.5 * sqrt(min(cover / 26.0, 1.0)); }
struct Ocean { light: vec3f, clear: f32 }
fn ocean_light(S: Station, e: vec3f, d: vec3f, pixel: f32, gc: f32) -> Ocean {
  let b = dot(e, d); let c = dot(e, e); var q = b * b - c + OW_TOP * OW_TOP; if (q <= 0.0 || -b + sqrt(max(q, 0.0)) < 0.0) { return Ocean(vec3f(0.0), 1.0); }
  q = sqrt(q); let t0 = max(-b - q, 0.0); var t1 = -b + q; let g = b * b - c + 1.0; let hit = g > 0.0 && -b - sqrt(max(g, 0.0)) > 0.0; if (hit) { t1 = -b - sqrt(g); }
  let um = S.um.xyz; let slide = 1.0 / (gc * gc * gc); let A = ow_seen(um.x * gc); let B = ow_seen(um.y * gc); let C = ow_seen(um.z * gc); let P0 = vec3f(A.air.x, B.air.x, C.air.x); let P1 = vec3f(A.air.y, B.air.y, C.air.y); let P2 = vec3f(A.air.z, B.air.z, C.air.z); let P3 = vec3f(A.gas.x, B.gas.x, C.gas.x); let P4 = vec3f(A.gas.y, B.gas.y, C.gas.y);
  let kept = vec3f(A.kept, B.kept, C.kept); let star = heat(5772.0 * gc) * 6.8e-5; let sun = S.sun.xyz; var T = vec3f(1.0); var I = vec3f(0.0); let cs = dot(d, sun); let ray_ph = 0.0597 * (1.0 + cs * cs); let hz = 0.0796 * 0.51 / pow(1.49 - 1.4 * cs, 1.5); var kd = 1.0;
  for (var s = 0; s < 34; s++) {
    var u0 = f32(s) / 34.0; var u1 = f32(s + 1) / 34.0; if (hit) { u0 = 1.0 - pow(1.0 - u0, 2.2); u1 = 1.0 - pow(max(1.0 - u1, 0.0), 2.2); }   // small steps towards the ground
    let a = t0 + (t1 - t0) * u0; let h = (t1 - t0) * (u1 - u0); let X = e + (a + 0.5 * h) * d; let r = length(X); let z = max((r - 1.0) / OW_KM, 0.0); let mu = dot(X, sun) / r;
    let lit = 1.0 / (1.0 + exp(clamp(-(mu + sqrt(2.0 * z * OW_KM)) / 0.012, -80.0, 80.0))); let ch = 1.0 / max(mu + 0.15 * exp(-max(mu, 0.0) * 10.0), 0.035);
    let rr = exp(-z / 8.0) / 8.0; let ra = exp(-z / 1.2) / 1.2; let rw = exp(-z / 2.0) / 2.0; let oz = (z - 22.0) / 6.0; let ro = exp(-oz * oz) / 10.6; let Ta = max(288.0 - 6.5 * z, 216.0 + max(z - 20.0, 0.0) * 0.9); let L = h / OW_KM;
    let sR = P0 * rr; let sA = P1 * ra; let ab = P2 * rw + P3 * rr + P4 * ro; let x = (sR + sA + ab) * L; let f = ow_exp(x); let w = select(vec3f(L), (1.0 - f) / max(sR + sA + ab, vec3f(1e-30)), x > vec3f(1e-4));
    let td = (P0 * exp(-z / 8.0) + P1 * exp(-z / 1.2) + P2 * exp(-z / 2.0) + P3 * exp(-z / 8.0) + P4 * select(0.1, 1.0, z < 22.0)) * ch; let sl = star * lit * ow_exp(td); I += T * w * (sl * (sR * (ray_ph + 0.03) + sA * (hz + 0.015)) + ab * ow_heat(Ta * gc, um)); T *= f;
    if (hit || z < 12.0) {   // clouds: the layer from 2 to 9 km, marched where the ray is inside it
      let zl = max((length(e + a * d) - 1.0) / OW_KM, 0.0); let zh = max((length(e + (a + h) * d) - 1.0) / OW_KM, 0.0);
      if (max(zl, zh) > 2.0 && min(zl, zh) < 9.0 && kd > 0.004) {
        for (var v = 0; v < 3; v++) {
          let mm = a + h * (f32(v) + 0.5) / 3.0; let Y = e + mm * d; let ry = length(Y); let zz = (ry - 1.0) / OW_KM; if (zz < 2.0 || zz > 9.0) { continue; }
          let lod = max(mm * pixel, 0.0008); let cv = ow_cover(Y / ry, lod); if (cv <= 0.0) { continue; } let top = ow_top(cv); if (zz > top) { continue; }
          let dn = cv / (top - 2.0); let fc = exp(-min(dn * L / 3.0, 50.0)); var above = dn * (top - zz); let mc = dot(Y, sun) / ry;
          for (var n = 0; n < 2; n++) { let W = Y + sun * (f32(n + 1) * 10.0 * OW_KM); let rs = length(W); let cn = ow_cover(W / rs, max(lod, 0.003)); let tp = ow_top(cn); above += 0.5 * cn * clamp((tp - (rs - 1.0) / OW_KM) / (tp - 2.0), 0.0, 1.0); }   // tall cloud throws shade on low cloud
          let day = 1.0 / (1.0 + exp(clamp(-(mc + 0.03) / 0.02, -80.0, 80.0))); let dayr = max(mc, 0.0) + 0.04 * day; let tR = (P0 * 0.5 + P1 * 0.1 + P2 * 0.12 + P3 * 0.5 + P4) / max(mc, 0.06);
          let dif = 1.0 / (1.0 + 0.10 * above) * pow(kept, vec3f(4.0 + 1.2 * sqrt(above * dn))); let sf = 0.16 * (exp(-min(above / max(mc, 0.1), 80.0)) * 0.6 + dif * 1.35);
          I += T * (1.0 - fc) * (star * day * dayr * ow_exp(tR) * sf * kept + sqrt(max(1.0 - kept, vec3f(0.0))) * ow_heat((288.0 - 6.5 * zz) * gc, um)); T *= fc; kd *= fc;
        }
      }
    }
  }
  if (hit && max(T.x, max(T.y, T.z)) > 0.002) {
    let p = e + t1 * d; let lod = max(t1 * pixel, 5e-4); let ld = ow_land(p, lod); let ht = ld.x; let dry = ld.y; let mu = dot(p, sun); let la = abs(p.z); let dir = -dot(p, d); var h2 = 0.0; if (ht > 0.0) { h2 = ow_land(normalize(p + sun * max(lod, 0.002) * 1.5), lod).x; }   // slope towards the sun
    var m = mu; if (ht > 0.0) { m += clamp((ht - max(h2, 0.0)) * 5.0, -1.2, 1.2) * sqrt(max(1.0 - mu * mu, 0.0)); } m = select(0.0, max(m, 0.0), mu > -0.02);
    let sh = 0.25 + 0.75 * exp(-0.25 * ow_cover(p, max(lod, 0.002))); let ice = 1.0 / (1.0 + exp(clamp(-(la + 0.10 * dry + max(ht, 0.0) * 0.22 - 0.90) / 0.012, -80.0, 80.0))); let sand = 1.0 / (1.0 + exp(clamp(-(dry * 0.45 + 0.62 - 3.4 * abs(la - 0.38)) / 0.10, -80.0, 80.0))); let wet = 1.0 / (1.0 + exp(clamp(ht / 0.004, -80.0, 80.0)));
    let Ts = 303.0 - 42.0 * la * la - 42.0 * max(ht, 0.0) + (9.0 * max(mu, 0.0) - 4.0) * (1.0 - wet) * (1.0 + sand); let H = sun - d; let ndh = dot(p, H) / length(H); let fr = 1.0 - max(dir, 0.0); let nn = min(ndh, 1.0); var gl = 0.0;
    if (mu > 0.0) { gl = wet * (1.0 - ice) * exp(-min((1.0 - nn * nn) / max(ndh * ndh, 0.01) / 0.012, 80.0)) / 0.048 * 0.45 * (0.02 + 0.98 * fr * fr * fr * fr * fr) / max(abs(dir), 0.15) / 3.1416; }
    let sea = vec3f(A.sent.x, B.sent.x, C.sent.x); let leaf = vec3f(A.sent.y, B.sent.y, C.sent.y); let dune = vec3f(A.sent.z, B.sent.z, C.sent.z); let snow = vec3f(A.sent.w, B.sent.w, C.sent.w);
    var al = sea * wet * (1.0 + 1.2 * exp(-min(abs(ht) * 14.0, 80.0))) + (1.0 - wet) * (leaf * (1.0 - sand) + dune * sand * (0.75 + 0.25 * tanh(dry))); al = al * (1.0 - ice) + snow * ice; let td = (P0 + P1 + P2 + P3 + P4) / max(mu, 0.04);
    I += T * (star * sh * (ow_exp(td) * (al / 3.1416 * m + gl) + al / 3.1416 * max(mu + 0.08, 0.0) * 0.5 * (1.0 - ow_exp(P0 + P1))) + (1.0 - al) * ow_heat(Ts * gc, um));
  }
  return Ocean(I * slide, select(T.y * select(kd, 1.0, kd > 0.5), 0.0, hit));
}
