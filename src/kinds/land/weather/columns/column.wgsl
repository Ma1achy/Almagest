@group(0) @binding(1) var<storage, read> fine: array<f32>;
@group(0) @binding(2) var<storage, read> land: array<vec2f>;
@group(0) @binding(3) var<storage, read_write> page: array<f32>;

fn hash(x: i32, y: i32, z: i32, s: u32) -> u32 { return lattice_weather(u32(x), u32(y), u32(z), s); }
fn sm(a: f32, b: f32, x: f32) -> f32 { let t = clamp((x - a) / (b - a), 0.0, 1.0); return t * t * (3.0 - 2.0 * t); }
fn pw(x: f32, y: f32) -> f32 { return select(pow(max(x, 1e-30), y), 0.0, x <= 0.0); }
fn g3(h: u32, v: vec3f) -> f32 { return dot(vec3f(f32(h & 1023u), f32((h >> 10u) & 1023u), f32((h >> 20u) & 1023u)) * (2.0 / 1023.0) - 1.0, v); }
fn noise(p: vec3f, s: u32) -> f32 {
  let f = floor(p); let i = vec3i(f); let v = p - f; let w = v * v * v * (v * (v * 6.0 - 15.0) + 10.0);
  let a = mix(g3(hash(i.x, i.y, i.z, s), v), g3(hash(i.x + 1, i.y, i.z, s), v - vec3f(1.0, 0.0, 0.0)), w.x); let b = mix(g3(hash(i.x, i.y + 1, i.z, s), v - vec3f(0.0, 1.0, 0.0)), g3(hash(i.x + 1, i.y + 1, i.z, s), v - vec3f(1.0, 1.0, 0.0)), w.x);
  let c = mix(g3(hash(i.x, i.y, i.z + 1, s), v - vec3f(0.0, 0.0, 1.0)), g3(hash(i.x + 1, i.y, i.z + 1, s), v - vec3f(1.0, 0.0, 1.0)), w.x); let d = mix(g3(hash(i.x, i.y + 1, i.z + 1, s), v - vec3f(0.0, 1.0, 1.0)), g3(hash(i.x + 1, i.y + 1, i.z + 1, s), v - vec3f(1.0)), w.x);
  return 3.52 * mix(mix(a, b, w.y), mix(c, d, w.y), w.z);
}
fn fbm(p: vec3f, long: f32, short: f32, cut: f32, h: f32, s: u32) -> f32 { var l = long; var sum = 0.0; var tot = 0.0; var o = 0u; let k = pow(2.03, -h); var a = 1.0; loop { if (l < short) { break; } tot += a * a; let w = clamp((l / cut - 1.6) / 1.6, 0.0, 1.0); if (w > 0.0) { let f = f32(o); sum += a * w * noise(p / l + vec3f(17.3, -9.1, 4.7) * f, s + o * 131u); } a *= k; l /= 2.03; o += 1u; } return sum / sqrt(max(tot, 1e-9)); }
fn fbm_rest(long: f32, short: f32, cut: f32, h: f32) -> f32 { var l = long; var t = 0.0; var o = 0.0; var a = 1.0; loop { if (l < short) { break; } let w = clamp((l / cut - 1.6) / 1.6, 0.0, 1.0); t += a * a; o += a * a * (1.0 - w * w); a *= pow(2.03, -h); l /= 2.03; } return o / max(t, 1e-9) * 0.45; }
fn worley(p: vec3f, s: u32) -> vec3f { let f = floor(p); let i = vec3i(f); let v = p - f; var b = vec3f(9.0); for (var z = -1; z <= 1; z++) { for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) { let h = hash(i.x + x, i.y + y, i.z + z, s); let q = vec3f(f32(x), f32(y), f32(z)) + vec3f(f32(h & 1023u), f32((h >> 10u) & 1023u), f32((h >> 20u) & 1023u)) / 1023.0 - v; let d = dot(q, q); if (d < b.x) { b = vec3f(d, b.x, b.y); } else if (d < b.y) { b = vec3f(b.x, d, b.y); } else if (d < b.z) { b.z = d; } } } } return sqrt(b); }
fn cdf(x: f32) -> f32 { return 1.0 / (1.0 + exp(-1.5976 * x - 0.07056 * x * x * x)); }
fn soft(a: f32, v: f32) -> f32 { if (v < 1e-6) { return max(a, 0.0); } let s = sqrt(v); let x = a / s; if (x > 5.0) { return a; } if (x < -5.0) { return 0.0; } return s * (0.3989423 * exp(-0.5 * x * x)) + a * cdf(x); }
fn blend(t: f32, f: f32) -> f32 { let a = clamp(f, 0.0, 1.0) * t / (t + 9.0); return 9.0 * a / (1.0 - a); }
fn warp(p: vec3f, a: f32, l: f32, s: u32) -> vec3f { return p + a * vec3f(noise(p / l, s), noise(p / l, s + 1u), noise(p / l, s + 2u)); }
fn streak(p: vec3f, along: vec3f, aspect: f32, long: f32, cut: f32, h: f32, s: u32) -> f32 {
  let up = normalize(p); let side = cross(up, along); var l = long; var a = 1.0; var sum = 0.0; var tot = 0.0; var o = 0u;
  loop { if (l <= 0.09) { break; } tot += a * a; let w = clamp((l / cut - 1.6) / 1.6, 0.0, 1.0); if (w > 0.0) {
      let g = 3.0 * aspect * l; let q = p / g + vec3f(0.31, 0.17, 0.77) * f32(o); let f = floor(q); let u = clamp((q - f - 0.34) / 0.32, vec3f(0.0), vec3f(1.0)); let t = u * u * (3.0 - 2.0 * u); var m = 0.0; var n2 = 0.0;
      for (var c = 0u; c < 8u; c++) { let b = vec3f(f32(c & 1u), f32((c >> 1u) & 1u), f32(c >> 2u)); let k = mix(1.0 - t, t, b); let wc = k.x * k.y * k.z; if (wc < 1e-3) { continue; } let r = (q - f - b) * g; let i = vec3i(f + b); let sd = hash(i.x, i.y, i.z, s + 31u * o); m += wc * noise(vec3f(dot(r, along) / (aspect * l), dot(r, side) / l, dot(r, up) / l), sd); n2 += wc * wc; }
      sum += a * w * m / sqrt(n2); } a *= pow(0.5, h); l *= 0.49; o += 1u; }
  return sum / sqrt(tot);
}
var<private> p: vec3f; var<private> e: vec3f; var<private> n: vec3f; var<private> tx: f32; var<private> F: u32; var<private> dvl: vec2f; var<private> dvh: vec2f;
fn f(k: u32) -> f32 { return fine[F + k]; }
fn f3(k: u32) -> vec3f { return vec3f(fine[F + k], fine[F + k + 1u], fine[F + k + 2u]); }
fn dir(w: vec2f) -> vec3f { let s = length(w); if (s < 1e-3) { return e; } return (e * w.x + n * w.y) / s; }
fn drift(w: vec2f, h: f32) -> vec3f { let q = p - (e * w.x + n * w.y) * (3.6 * h); return q * (P.r / length(q)); }
fn age(g: u32) -> f32 { return P.gb[2u * g] - 3.0; }
fn gw(g: u32) -> f32 { return P.gb[2u * g + 1u]; }
fn gs(g: u32) -> u32 { return bitcast<u32>((P.gai[2u + g] - 15) * 1013); }
fn ds(g: u32) -> u32 { return bitcast<u32>((P.gai[g] - 3) * 1009); }
fn seen(l: f32) -> f32 { return 1.0 - sm(0.10, 0.30, tx / l); }
fn day_fbm(k: vec2u, long: f32, short: f32, cut: f32, h: f32, s: u32) -> f32 { var o = 0.0; for (var g = 0u; g < 2u; g++) { let w = P.ga[2u * g + 1u]; if (w > 0.01) { o += w * fbm(f3(k[g]) * P.r, long, short, cut, h, s + ds(g)); } } return 1.49 * o; }
fn hour_streak(w: vec2f, along: vec3f, wa: f32, wl: f32, ws: u32, aspect: f32, long: f32, cut: f32, h: f32, s: u32) -> f32 { var o = 0.0; for (var g = 0u; g < 2u; g++) { if (gw(g) > 0.01) { o += gw(g) * streak(warp(drift(w, age(g)), wa, wl, ws), along, aspect, long, cut, h, s + gs(g)); } } return 1.49 * o; }
fn cell3(q0: vec3f, size: f32, s: u32) -> vec2f { let q = warp(warp(q0, size * 0.17, size * 1.6, 31u), size * 0.065, size * 0.30, 34u); let a = worley(q / size, 5u + s); return vec2f(a.y - a.x, a.z - a.x); }
fn hour_cell(size: f32) -> vec2f { var o = vec2f(0.0); for (var g = 0u; g < 2u; g++) { if (gw(g) > 0.01) { o += gw(g) * cell3(drift(dvl, age(g)), size, gs(g)); } } return max(o, vec2f(0.0)); }
fn lumps(l: f32, s: u32) -> f32 { let v = seen(l * 0.8); if (v <= 0.0) { return 0.0; } let q = warp(drift(dvl, age(1u)), l * 0.25, l * 1.3, s); return v * (0.52 - worley(q / l, s + 3u).x) * 3.4; }
struct Spot { ok: bool, v: vec3f, h: u32 };
fn spot(q: vec3f, size: f32, s: u32, reach: f32, x: vec3i) -> Spot { var o: Spot; o.ok = false; let g = q / size; let rg = P.r / size; let u = q / P.r; let m = vec3f(x) + 0.5 - g; let up = dot(m, u); if (abs(up) > 1.40 || dot(m, m) - up * up > (reach + 0.87) * (reach + 0.87)) { return o; } let h = hash(x.x, x.y, x.z, s); let a = vec3f(x) + vec3f(f32(h & 1023u), f32((h >> 10u) & 1023u), f32((h >> 20u) & 1023u)) / 1023.0; let l2 = dot(a, a); if (l2 < (rg - 0.5) * (rg - 0.5) || l2 > (rg + 0.5) * (rg + 0.5)) { return o; } let v = q - a * (P.r / sqrt(l2)); if (dot(v, v) > reach * reach * size * size) { return o; } o.ok = true; o.v = v; o.h = hash(x.x, x.y, x.z, s ^ 0x5bd1e995u); return o; }
fn lo_(q: vec3f, size: f32, reach: f32) -> vec3i { return vec3i(floor(q / size - reach - 0.5)); }
fn hi_(q: vec3f, size: f32, reach: f32) -> vec3i { return vec3i(floor(q / size + reach + 0.5)); }
fn b8(h: u32, k: u32) -> f32 { return f32((h >> k) & 255u) / 255.0; }
fn grow(rad: f32) -> f32 { return 3.0 * (1.0 - exp(-0.36 * pw(rad, 0.8))); }
struct Ice { t: f32, top: f32, thick: f32, e: f32, far: f32 };
fn an_n(x: f32, y: f32, o: f32, s: f32) -> f32 { return noise(vec3f(x, y, s + o), 640u); }
fn anvil(al: f32, ac: f32, a: f32, len: f32, seed: u32) -> Ice {
  let rho = max(sqrt(al * al + ac * ac), 1e-3); let th = atan2(ac, al); let s = f32(seed & 1023u); let c = vec2f(cos(th), sin(th)); var wob = 0.0; var F1 = array<f32, 5>(1.6, 3.7, 8.0, 17.0, 35.0); var A1 = array<f32, 5>(0.07, 0.06, 0.030, 0.012, 0.006); for (var k = 0u; k < 5u; k++) { if (a * 2.0 / F1[k] > 1.5 * tx) { wob += A1[k] * an_n(c.x * F1[k], c.y * F1[k], 9.7 * f32(k), s); } }
  let q0 = PI - abs(th); let r0 = select(a * q0 / max(sin(q0), 1e-4), a, q0 < 0.02); let rim = pow(1.0 / (pow(1.0 / max(r0, 1e-6), 4.0) + pow(1.0 / len, 4.0)), 0.25) * (1.0 + wob); let far = rho / rim; var o: Ice; o.far = far; o.e = 1.0 - far; if (far > 1.6) { return o; }
  let psi = th + ac / a; let down = sm(-0.4 * a, 2.2 * a, al); var fib = 0.0; var tot = 0.0; var W1 = array<f32, 5>(6.0, 2.9, 1.4, 0.68, 0.33); for (var k = 0u; k < 5u; k++) { let am = pow(0.80, f32(k)); tot += am * am; let v = clamp((W1[k] / tx - 1.6) / 1.6, 0.0, 1.0); if (v > 0.0) { fib += am * v * an_n(psi * a / W1[k], rho / (13.0 * W1[k]) + 0.15 * an_n(psi * 2.0, rho / 30.0, 71.0, s), 31.0 + 5.3 * f32(k), s); } } fib = 1.49 * fib / sqrt(tot);
  let ee = 1.0 - far + 0.11 * fib * down * sm(0.45, 1.0, far); let body = sm(0.0, mix(0.20, 0.80, down), ee); let ar = rho / (0.62 * a); let ds_ = max(al, 0.0) / len;
  let t = 60.0 * exp(-ar * ar) + body * (15.0 * exp(-rho / (1.7 * a)) + 7.0 * exp(-ds_ / 0.55)) * exp(0.50 * fib * (0.25 + 0.75 * down));
  let ring = 0.11 * sin(rho * 0.95 - 1.5) * exp(-rho / 16.0) * sm(0.45 * a, 0.9 * a, rho) * (1.0 - sm(0.7, 2.2, tx)); var knob = 0.0; if (tx < 1.5) { knob = 0.20 * an_n(al / 3.1, ac / 3.1, 3.0, s) + 0.11 * an_n(al / 1.4, ac / 1.4, 13.0, s); } let ak = rho / (0.55 * a); knob *= (0.12 + 0.88 * exp(-ak * ak)) * (1.0 - 0.6 * down); let ao = rho / (0.34 * a);
  o.top = -0.55 * sm(0.5, 1.05, far) + 0.75 * exp(-ao * ao) + ring + knob + 0.018 * fib * down; o.thick = 0.35 + (3.0 * exp(-rho / (1.25 * a)) + 1.1 * exp(-ds_ / 0.5)) * sqrt(clamp((ee + 0.03) / mix(0.55, 0.40, down), 0.0, 1.0)); o.t = select(0.0, t, ee > -0.05); o.e = ee; return o;
}
fn clump(h: u32, x: f32, y: f32, rad: f32, m: u32, stretch: f32) -> vec2f { var hh = 0.0; var mm = 0.0; for (var i = 0u; i < m; i++) { let u = hash(bitcast<i32>(h), i32(i), 5, 3u); var a = 0.0; var l = 0.0; var s = 0.8; if (i > 0u) { a = f32(u & 255u) * 0.02454; l = rad * (0.35 + 0.85 * b8(u, 8u)); let q = b8(u, 16u); s = 0.22 + 0.42 * q * q; } let d = vec2f(x - l * cos(a), y - stretch * l * sin(a)); let z = 1.0 - dot(d, d) / (rad * s * rad * s); if (z > 0.0) { hh = max(hh, pow(z, 0.45) * (0.45 + 0.6 * s)); mm = 1.0 - (1.0 - mm) * (1.0 - z); } } return vec2f(hh, mm); }

// source: Bolton (1980), Mon. Wea. Rev. 108, 1046; Holton moist adiabat; Brenguier et al. (2000), J. Atmos. Sci. 57, 803; Miles et al. (2000), J. Atmos. Sci. 57, 295; Martin et al. (1994), J. Atmos. Sci. 51, 1823; Stephens (1978), J. Atmos. Sci. 35, 2111.
fn sat_vapour_pa(temp_k: f32) -> f32 {
  let tc = clamp(temp_k - 273.15, -80.0, 60.0);
  return 611.2 * exp(17.67 * tc / (tc + 243.5));
}

fn adiabatic_lwc_rate(temp_k: f32, pressure_pa: f32) -> f32 {
  let es = sat_vapour_pa(temp_k);
  let qs = 0.62198 * es / max(pressure_pa - es, 100.0);
  let lv = 2.501e6;
  let cp = 1004.5;
  let rd = 287.05;
  let rv = 461.5;
  let gamma_d = 9.76e-3;
  let gamma_m = gamma_d * (1.0 + lv * qs / (rd * temp_k)) / (1.0 + lv * lv * qs / (cp * rv * temp_k * temp_k));
  let rho_a = pressure_pa / (rd * temp_k);
  return max(rho_a * (cp / lv) * (gamma_d - gamma_m), 0.0);
}

fn espy_lcl_km(ts_k: f32, rh: f32) -> f32 {
  // source: Lawrence (2005), Bull. Amer. Meteor. Soc. 86, 225; Espy lifting condensation level from Clausius-Clapeyron dewpoint depression.
  let t = clamp(ts_k, 210.0, 340.0);
  let depression = (461.5 * t * t / 2.501e6) * (-log(clamp(rh, 0.25, 0.99)));
  return clamp(0.125 * depression, 0.25, 3.0);
}

fn stephens_tau(ts_k: f32, base_km: f32, hgt_km: f32, thick_km: f32, f_ad: f32, sea: f32) -> f32 {
  if (thick_km <= 1e-4 || f_ad <= 1e-4) { return 0.0; }
  let h_m = thick_km * 1000.0;
  let z_b_km = max(base_km, hgt_km);
  let dz_tot = max(z_b_km - hgt_km, 0.0);
  // source: dry adiabat 9.76 K/km in the mixed boundary layer, US Standard Atmosphere 6.5 K/km in the free troposphere.
  let t_b = max(ts_k - 9.76 * min(dz_tot, 1.5) - 6.5 * max(dz_tot - 1.5, 0.0), 210.0);
  let p_b = 101325.0 * exp(-z_b_km / 8.4);
  let t_mid = max(t_b - 5.5 * 0.5 * thick_km, 210.0);
  let p_mid = 101325.0 * exp(-(z_b_km + 0.5 * thick_km) / 8.4);
  let c_w = 0.5 * (adiabatic_lwc_rate(t_b, p_b) + adiabatic_lwc_rate(t_mid, p_mid));
  let lwp = 0.5 * f_ad * c_w * h_m * h_m;
  let lwc = lwp / max(h_m, 1.0);
  let nd = mix(2.8e8, 7.0e7, clamp(sea, 0.0, 1.0));
  let k_disp = mix(0.67, 0.80, clamp(sea, 0.0, 1.0));
  let rho_w = 1000.0;
  let r_v = pw(3.0 * lwc / (4.0 * PI * rho_w * nd), 1.0 / 3.0);
  let r_eff = clamp(r_v / pw(k_disp, 1.0 / 3.0), 4.0e-6, 25.0e-6);
  let ice_frac = sm(268.0, 238.0, t_mid);
  let r_opt = mix(r_eff, 40.0e-6, ice_frac);
  return 1.5 * lwp / (rho_w * r_opt);
}

fn column(d: vec3f, at: u32) -> array<f32, 24> {
  var c: array<f32, 24>; p = d * P.r; tx = P.texel; F = at * C; e = east_of(d); n = cross(d, e); let ld = land[2u * at]; let hgt = max(ld.x, 0.0); let sea = mix(clamp(f(26u), 0.0, 1.0), select(0.0, 1.0, ld.x < 0.0), 0.25);
  dvl = vec2f(f(11u), f(12u)); dvh = vec2f(f(13u), f(14u)); let low_wind = dir(dvl); let wh = dir(dvh); let spl = length(dvl); let sph = length(dvh); let rh = vec4f(f(4u), f(5u), f(6u), f(7u)); let w = vec4f(f(0u), f(1u), f(2u), f(3u)); let ts = f(16u); let cl = tx * max(f(33u), 1.0); let ch = tx * max(f(34u), 1.0);
  let gl0 = day_fbm(vec2u(18u, 27u), 900.0, 9.0, cl, 0.36, 11u); let gh0 = day_fbm(vec2u(21u, 30u), 900.0, 9.0, ch, 0.36, 12u); var fl = 0.0; if (spl >= 6.0) { fl = 1.5 * hour_streak(dvl, low_wind, 6.0, 70.0, 24u, 5.0, 34.0, tx, 0.36, 21u); } var fh = 0.0; if (dot(dvh, dvh) >= 144.0) { fh = 1.5 * hour_streak(dvh, wh, 6.0, 70.0, 27u, 6.0, 34.0, tx, 0.36, 22u); }
  let kl = sm(6.0, 16.0, spl) * 0.22; let kh = sm(12.0, 35.0, sph) * 0.26; let gl = 0.52 * gl0 + 0.78 * f(35u) + kl * fl; let gh = 0.46 * gh0 + 0.80 * f(36u) + kh * fh; let gx = 0.50 * f(36u) + 0.8 * kh * fh + 1.1 * 0.55 * day_fbm(vec2u(21u, 30u), 420.0, 9.0, min(ch, cl), 0.32, 14u);
  var gm = 0.0; for (var g = 0u; g < 2u; g++) { if (gw(g) > 0.01) { gm += 1.49 * gw(g) * fbm(drift(dvl, age(g)), 60.0, 0.35, tx, 0.40, 13u + gs(g)); } } let vm = 2.2 * fbm_rest(60.0, 0.35, tx, 0.40);
  let calm = 1.0 - storm.suppression;
  let shallow = 1.0 - storm.shallow_loss;
  let wl = select(low_wind, dir(storm.wind), storm.suppression > 0.0);
  let warm = sm(283.0, 296.0, ts); let sink = sm(-0.05, 0.05, f(17u)) * (1.0 - sm(0.50, 0.85, rh.y)); let cold = sm(5.0, 9.5, f(15u)) * sm(5.0, 11.0, spl) * sea * (1.0 - sm(0.7, 0.95, rh.y));
  let sheet = max(max(sm(16.5, 23.0, f(10u)) * sink * (0.25 + 0.75 * sea) * sm(0.55, 0.85, rh.x), 0.75 * sm(0.82, 1.0, rh.x) * (1.0 - sm(270.0, 285.0, ts)) * sm(0.25, 0.7, rh.y)), 0.42 * sm(0.60, 0.92, rh.x) * (1.0 - sm(276.0, 290.0, ts)) * (0.45 + 0.55 * sea)) * (1.0 - cold);
  let front = sm(0.02, 0.25, w.x + w.y) * (1.0 - warm); let full = (2.1 * sheet + 0.55 * front + 0.62 * gl * (0.35 + 0.65 * sm(0.02, 0.35, sheet + front)) - 0.66) * calm; var tl = 0.0; var hl = 0.0; var heap = 0.0; let base0 = 0.45 + 1.4 * clamp(1.0 - rh.x, 0.0, 0.7); let base_low = max(base0 * mix(1.0, 0.85, sm(0.1, 0.6, sheet)), 0.25) + hgt; var rims = 0.0; var rimw = 0.0;
  if (full > -1.15) {
    let coarse = sm(-0.4, 0.4, gx + 0.4 * gl); var ec = vec2f(0.0); var sn = 0.0; for (var i = 0u; i < 2u; i++) { let sz = select(38.0, 21.0, i == 0u); let k = select(coarse, 1.0 - coarse, i == 0u); if (k < 0.01) { continue; } let v = 1.0 - sm(0.045, 0.125, tx / sz); sn += k * v; if (v > 0.0) { ec += k * v * hour_cell(sz); } }
    var LL = array<f32, 9>(64.0, 31.0, 15.0, 7.0, 3.2, 1.5, 0.7, 0.33, 0.15); var LA = array<f32, 9>(0.62, 0.70, 0.52, 0.28, 0.16, 0.10, 0.07, 0.05, 0.035); let cap = mix(0.30, 1.0, sm(15.0, 21.0, f(10u)) * (1.0 - 0.7 * front)); var cf = 0.0; var miss = 0.0; var all = 0.0; var bumps = 0.0;
    for (var i = 0u; i < 9u; i++) { let l = LL[i]; let am = LA[i]; let v = 1.0 - sm(0.16, 0.42, tx / l); all += am * am; miss += am * am * (1.0 - v * v); if (v <= 0.0) { continue; } let ac_ = am * select(1.0, cap, l > 10.0); let sd = 351u + 7u * i; var dome = 0.0; for (var g = 0u; g < 2u; g++) { if (gw(g) > 0.01) { let q = warp(warp(drift(dvl, age(g)), l * 0.24, l * 0.9, sd), l * 0.10, l * 0.33, sd + 3u); let a = worley(q / l, sd + gs(g)); dome += gw(g) * (2.6 * (0.52 - a.x) + 0.7 * (sm(0.0, 0.22, a.y - a.x) - 0.72)); } } cf += ac_ * v * dome; if (l < 4.0) { bumps += v * min(0.085 * l, 0.045 + 0.012 * l) * dome; } } miss /= all;
    var pg = 0.0; for (var g = 0u; g < 2u; g++) { if (gw(g) > 0.01) { pg += 1.49 * gw(g) * fbm(warp(drift(dvl, age(g)), 14.0, 60.0, 393u), 150.0, 9.0, tx, 0.55, 391u + gs(g)); } } let pocket = sm(1.35, 2.1, pg + 0.35 * gx);
    let open0 = 1.0 - sm(-0.30, 0.42, full + 0.22 * gx - 1.1 * pocket); let lump = 0.62 * lumps(5.5, 351u) + 0.50 * lumps(2.4, 361u) + 0.30 * lumps(1.1, 371u); let wall = 1.0 - sm(0.04, 0.42 + 0.10 * gm, ec.x); let knot = 1.0 - sm(0.05, 0.50, ec.y);
    let bare = sm(290.0, 296.0, ts) * (1.0 - sm(0.12, 0.45, sheet)); let mc = 0.13 + 0.60 * min(full, 1.1) - 0.9 * bare - 0.65 * pocket + 0.17 * gl + 0.10 * gh + 0.16 * cf; let made = sm(0.01, 0.16, sheet + 0.5 * front) * (1.0 - sm(290.0, 297.0, ts)); let mo = 0.60 * full - 0.30 + (1.05 * wall * (0.50 + 0.80 * knot) - 0.42) * sn + 0.30 * gm + 0.24 * lump - 1.6 * (1.0 - made); let open = open0 * (0.15 + 0.85 * made);
    let tc = min(soft(mc, 0.006 + 0.066 * miss), 1.5); let to = min(soft(mo, 0.012 + 0.04 * vm + 0.42 * (1.0 - sn)), 2.0); let t = mix(tc, to, open);
    let hc = 0.03 + max(0.34 * sqrt(min(tc, 1.2)) * (1.0 + 0.34 * cf), 0.02 + 0.05 * tc) + bumps * sm(0.05, 0.5, tc); let ho = max(1.35 * (0.35 + 0.65 * knot * sn) * sqrt(min(to, 1.5)) * max(1.0 + 0.30 * lump + 0.08 * gm, 0.20) + 0.17 * lump * sm(0.0, 0.4, to), 0.03); let hh = mix(hc, ho, open);
    // source: rust/src/clouds/column.rs, closed and open cell optical depths and unresolved variance.
    let kc = 17.0 * pw(tc, 1.35) * exp(min(0.60 * cf, 1.2)) * (1.0 - 0.02 * miss);
    let ko = 17.0 * pw(to, 1.35) * exp(min(0.85 * lump * (0.4 + 0.6 * sn) + 0.12 * gm, 1.3))
             * (1.0 - 0.08 * (1.0 - sn) - 0.10 * vm);
    tl += mix(kc, ko, open);
    hl = max(hl, 0.08 + hh); heap = max(heap, mix(0.30, 0.75, open) * sm(0.0, 0.1, t)); rimw = open0 * made * sm(-1.15, -0.7, full); rims = rimw * sn * (1.5 * wall * (0.5 + 0.7 * knot) - 0.75);
  }
  if (cold > 0.02) { let old = sm(-0.6, 0.5, gl + 1.2 * (cold - 0.5)); let v = seen(32.0); var ec = vec2f(0.2, 0.4); if (v > 0.0) { ec = hour_cell(32.0); } let knot = 1.0 - sm(0.05, 0.5, ec.y); let wall = (1.0 - sm(0.03, 0.24, ec.x)) * (0.7 + 0.5 * knot) - 0.36; let vs = seen(7.0); var st = 0.0; if (vs > 0.0) { st = hour_streak(dvl, wl, 1.2, 14.0, 44u, 9.0, 9.0, tx, 0.35, 41u); }
    let lump = 0.62 * lumps(4.5, 381u) + 0.50 * lumps(2.0, 391u); let m = cold - 0.55 + 0.30 * gl + mix(0.55 * st * vs, 1.25 * wall * v, old) + 0.24 * gm + 0.16 * lump; let t = soft(m, 0.02 + 0.06 * vm + 0.12 * (1.0 - mix(vs, v, old))); let h_cold = (0.4 + 2.0 * min(t, 1.2) * mix(0.6, 1.2, old)) * max(1.0 + 0.2 * lump, 0.3);
    tl += 26.0 * pw(min(t, 1.5), 1.2) * exp(0.25 * lump) * (1.0 - 0.22 * (1.0 - mix(vs, v, old)) - 0.12 * vm);
    hl = max(hl, h_cold); heap = max(heap, sm(0.0, 0.1, t)); }
  let damp = sm(0.42, 0.80, rh.x);
  let supply = clamp((0.44 * sea * (0.35 + 0.65 * warm) + 0.24 * (1.0 - sea) * warm) * damp * (1.0 - 0.8 * sm(0.05, 0.5, sheet) * (1.0 - rimw)) * (1.0 - 0.7 * cold) * shallow + 0.04 * damp * shallow + 0.10 * rimw * shallow, 0.0, 0.5);
  var cu = 0.0;
  var cc = 0.0;
  if (supply * 3.4 > 0.004) {
    let visibility = 1.0 - sm(0.12, 0.35, tx / 62.0);
    let va = seen(42.0); var arcs = (1.0 - va) * 0.24 * sm(-0.5, 0.9, gx + 0.3 * gh); if (va > 0.0) { arcs += va * sm(-0.5, 0.9, gx + 0.3 * gh) * 1.9 * ((1.0 - sm(0.03, 0.30, hour_cell(42.0).x)) - 0.42); }
    let vr = seen(9.0); var rows = 0.0; if (vr > 0.0) { rows = vr * hour_streak(dvl, wl, 2.0, 26.0, 44u, 6.0, 11.0, max(tx, 1.0), 0.30, 45u); } rows *= sm(3.0, 9.0, spl + 12.0 * storm.suppression); let call = 0.75 * rows + arcs * (1.0 - rimw) + 1.5 * rims;
    var ca = 0.0; var cb = 0.0; for (var g = 0u; g < 2u; g++) { if (gw(g) > 0.01) { let q = drift(dvl, age(g)); ca += gw(g) * fbm(warp(q, 16.0, 70.0, 403u), 190.0, 60.0, tx, 0.3, 401u + gs(g)); if (visibility > 0.0) { let a = worley(warp(warp(q, 11.0, 52.0, 409u), 3.0, 13.0, 412u) / 62.0, 415u + gs(g)); cb += gw(g) * (1.0 - sm(0.02, 0.42, a.y - a.x)); } } } cb *= visibility; cc = 1.49 * ca + 1.5 * (cb - 0.42); let crowd_ = min(1.05 * cc - 0.75 + 1.24 * sm(0.12, 0.35, tx / 62.0), 1.6) * (1.0 - rimw);
    cu = supply * min(exp(1.55 * gl + 1.35 * gx + 0.42 * clamp(gm, -1.8, 1.8) + 0.09 * vm + 1.35 * call - 1.00 + crowd_), 3.4);
  }
  var cu_top = 0.0; var core = 0.0; var cu_t = 0.0; var veil = 0.0; let big = sm(-1.0, 0.9, cc);
  if (cu > 0.004) { let deepn = mix(0.75, 1.25, sm(0.35, 0.75, rh.y)); var crowd = 0.0; var shown = 0.0; let wn = normalize(cross(d, wl)); var SZ = array<f32, 5>(23.0, 11.0, 5.2, 2.5, 1.2); var SH = array<f32, 5>(0.035 * big, 0.15 * big, 0.30 * (0.4 + 0.6 * big), 0.30, 0.28);
    for (var o = 0u; o < 5u; o++) { let sz = SZ[o]; let share = SH[o]; let v = 1.0 - sm(0.10, 0.24, tx / sz); let pr = min(cu * share / 0.105 * mix(1.0, 0.42 + 2.3 * crowd, shown), 0.95); let tn = 26.0 * 0.62 * grow(sz * 0.155) * deepn; if (v < 1.0) { veil += (1.0 - v) * blend(tn, 0.105 * min(cu * share / 0.105, 0.95) * max(1.0 + 0.3 * gm, 0.1)) * 0.33; }
      if (v > 0.0) { var near = 0.0; for (var g = 0u; g < 2u; g++) { if (gw(g) < 0.05) { continue; } let q = warp(drift(dvl, age(g)), sz * 0.05, sz * 0.22, 47u); let sd = 700u + 13u * o + gs(g); let a0 = lo_(q, sz, 0.62); let a1 = hi_(q, sz, 0.62);
          for (var z = a0.z; z <= a1.z; z++) { for (var y = a0.y; y <= a1.y; y++) { for (var x = a0.x; x <= a1.x; x++) { let S = spot(q, sz, sd, 0.62, vec3i(x, y, z)); if (!S.ok) { continue; } var ck = P.last_clock; if (o < 4u) { ck = P.clock[o]; } let kk = ck + f32((S.h >> 4u) & 0xffffu) / 65536.0; let id = floor(kk); let life = pw(sin(PI * (kk - id)), 1.2); let h = hash(bitcast<i32>(S.h), i32(id), 21, 6u);
            let supply_here = sm(0.0, 0.25, pr * 1.12 - b8(h, 0u)) * gw(g); let k = supply_here * life; if (k <= 0.0) { continue; } let width = sz * 0.098 * exp2(1.55 * pw(b8(h, 8u), 1.6)); let rad = width * sqrt(k); near = max(near, k * (1.0 - length(S.v) / (rad * 3.2)));
            if (P.grown[0].w > 0.0 && 1.25 * width * sqrt(supply_here) > P.least_km && covers(P.grown[0], normalize(d - S.v / P.r))) { continue; }
            var hh = 0.0; var mm = 0.0; let nh = select(5u, 8u, o < 2u); let el = select(vec2f(1.45, 0.85), vec2f(2.1, 0.75), o < 2u);
            for (var i = 0u; i < nh; i++) { let u0 = h * 2654435761u; let rt = (5u * i) & 31u; let u = select((u0 << rt) | (u0 >> (32u - rt)), u0, rt == 0u); var an = 0.0; var l = 0.0; var s = 1.0; if (i > 0u) { an = f32(u & 255u) * 0.02454; l = rad * (0.55 + 0.65 * b8(u, 8u)); s = 0.36 + 0.38 * b8(u, 16u); } let v2 = vec2f(dot(S.v, wl) - el.x * l * cos(an), dot(S.v, wn) - el.y * l * sin(an)); let zz = 1.0 - dot(v2, v2) / (rad * s * rad * s); if (zz > 0.0) { hh = max(hh, pow(zz, 0.42) * pow(s, 0.8)); mm = 1.0 - (1.0 - mm) * (1.0 - zz); } }
            cu_top = max(cu_top, v * k * hh * grow(rad) * deepn * (0.70 + 0.75 * b8(h, 16u))); core = max(core, v * mm); } } } } crowd = max(crowd, near * v); shown = max(shown, v); } }
    if (cu_top > 0.0) { cu_t = 26.0 * cu_top * (0.6 + 0.4 * min(cu_top, 2.5)); } }
  let solid = sm(0.0, 0.25, cu_top); if (tl > 0.0 || cu_top > 0.0 || veil > 0.0) { let base = base_low; let deep = max(max(hl, cu_top), max(select(0.0, 0.35, veil > 0.0), 0.05)); c[0] = base; c[1] = base + deep; c[2] = (tl + cu_t + veil) / deep; c[10] = max(heap, solid); c[15] = core * sm(0.0, 0.5, cu_t / (cu_t + tl + veil + 0.01)); } else { c[0] = max(base0, 0.25) + hgt; c[1] = c[0]; }
  if (tx < 3.0 && full < -0.2 && cold < 0.02) { var best = 0.0; let a0 = lo_(p, 1100.0, 0.42); let a1 = hi_(p, 1100.0, 0.42); for (var z = a0.z; z <= a1.z; z++) { for (var y = a0.y; y <= a1.y; y++) { for (var x = a0.x; x <= a1.x; x++) { let S = spot(p, 1100.0, 921u, 0.42, vec3i(x, y, z)); if (!S.ok || (S.h & 255u) > 90u) { continue; } let an = f32((S.h >> 16u) & 255u) * 0.02464; let xy = vec2f(dot(S.v, e), dot(S.v, n)); let u = xy.x * cos(an) + xy.y * sin(an); let v = xy.y * cos(an) - xy.x * sin(an) + u * u / 1900.0 + 1.6 * noise(vec3f(u / 70.0, 0.5, f32(S.h & 63u)), 922u); for (var i = 0u; i <= ((S.h >> 8u) & 3u); i++) { let fi = f32(i); let q = (v - 10.5 * fi) / (1.15 * pow(0.75, fi)); if (abs(q) < 1.0) { best = max(best, sqrt(1.0 - q * q) * sm(300.0, 190.0, abs(u) + 40.0 * fi) * pow(0.85, fi)); } } } } } if (best > 0.05 && c[2] * (c[1] - c[0]) < 12.0) { let h = 0.62 * best; c[0] = 0.95 - 0.85 * h; c[1] = 0.95 + h * (1.0 + 0.08 * gm); c[2] = 26.0; c[10] = 0.0; c[15] = 0.0; } }
  if (storm.low > 0.02) {
    c[0] = 0.5;
    c[1] = storm.low_top;
    c[2] = storm.low / max(storm.low_top - 0.5, 0.1);
    c[10] = 0.7;
    c[15] = 0.0;
  }
  let trop = 8.6 + 6.8 * sm(278.0, 300.0, ts); let lw = (w.x * 0.4 + w.y + w.z) * calm * (1.0 - 0.94 * sm(288.0, 296.5, ts)); let rm = 0.55 * sm(0.72, 1.0, rh.y) + 0.45 * sm(0.70, 1.0, rh.z); let s27 = sm(2.0, 7.0, tx);
  let af = 0.40 * clamp(log(max(lw, 1e-5) * 9.0), -5.0, 2.4) + 0.85 * (rm - 0.45) + 0.42 * gx + 0.36 * gl + 0.17 * gm * (1.0 - 0.45 * s27) + 0.12; let fr = soft(af, 0.012 + vm * 0.073 + 0.05 * s27); var tf = min(5.5 * pw(fr, 1.25) * exp(0.95 * min(fr, 2.4)), 130.0); var sq = 0.0; if (tf > 1.0 && w.y + w.z > 0.12) { let v = seen(13.0); if (v > 0.0) { var ce = 0.0; for (var g = 0u; g < 2u; g++) { if (gw(g) > 0.01) { ce += gw(g) * cell3(drift(dvl, age(g)), 13.0, gs(g)).x; } } sq = v * (sm(0.0, 0.4, ce) - 0.55); } } let burst = sm(0.12, 0.6, w.y + w.z) * sm(0.8, 1.6, fr); tf *= exp(0.9 * sq * burst);
  let topf = (3.0 * w.y + 6.0 * w.z + 9.4 * w.w + 0.08) / (w.y + w.z + w.w + 0.02) + 1.1 * clamp(fr - 0.7, -1.0, 1.4) + 0.45 * gm + 1.8 * sq * burst + 0.5 * gx;
  let cr = 1.15 * f(8u) + (20.0 * w.z + 12.0 * w.y + 9.0 * w.w) * sm(291.0, 298.0, ts); let conv = (1.0 - exp(-pw(cr / 12.0, 1.15))) * sm(0.42, 0.88, rh.y) * calm * sm(286.0, 294.0, ts); var td = 0.0; var dtop = 0.0; var an = 0.0; var atop = 0.0; var acl = 0.0; var athick = 0.0; var tower = 0.0; var shaft = 0.0; var halo = 0.0;
  if (conv > 0.006) { let crowd = min(exp(1.05 * gl + 0.45 * gx - 0.55), 2.6); let sh = dvh - dvl; let ss = max(length(sh), 1.0); let sx = sh / ss; var pouch = 0.0; { let v = 1.0 - sm(0.12, 0.35, tx); if (v > 0.0) { pouch = v * max(0.5 - worley(warp(p, 0.5, 5.0, 66u) / 2.1, 67u).x, -0.3); } }
    let SZ = vec3f(170.0, 72.0, 30.0); let AC = vec3f(0.50, 0.75, 0.9); let BL = vec3f(0.35, 0.27, 0.23); let ZT = vec3f(1.0, 0.97, 0.78); let RC = vec3f(9.0, 7.2, 4.6); let NP = vec3u(7u, 5u, 3u);
    for (var o = 0u; o < 3u; o++) { let sz = SZ[o]; let pr = min(conv * crowd * AC[o], 0.97); let v = 1.0 - sm(0.10, 0.25, tx / sz); if (v < 1.0) { an += (1.0 - v) * blend(9.0, BL[o] * pr); } if (v <= 0.0) { continue; }
      for (var g = 0u; g < 2u; g++) { if (gw(g) < 0.05) { continue; } let q = warp(drift(0.6 * dvl + 0.4 * dvh, age(g)), sz * 0.022, sz * 0.55, 57u); let sd = 800u + 17u * o + gs(g); let a0 = lo_(q, sz, 1.35); let a1 = hi_(q, sz, 1.35);
        for (var z = a0.z; z <= a1.z; z++) { for (var y = a0.y; y <= a1.y; y++) { for (var x = a0.x; x <= a1.x; x++) { let S = spot(q, sz, sd, 1.35, vec3i(x, y, z)); if (!S.ok) { continue; } let h = S.h; let k = sm(0.0, 0.30, pr - b8(h, 0u)) * gw(g); if (k <= 0.0) { continue; } let b = b8(h, 8u); let xy = vec2f(dot(S.v, e), dot(S.v, n)); let rad = sz * (0.26 + 0.18 * b) * (0.3 + 0.7 * k); let al = dot(xy, sx); let ac = xy.x * sx.y - xy.y * sx.x; let lean = min(ss / 20.0, 1.4); let zt = trop * ZT[o] * (0.90 + 0.12 * b) * (0.80 + 0.20 * k);
          let stop = rad * 0.62 / (0.7 + lean); let run = min(2.2 * stop + ss * 3.6 * (1.5 + 1.3 * b), 1.15 * sz) * (0.35 + 0.65 * k); let I = anvil(al, ac, stop, run, h); if (I.far < 2.7) { halo = max(halo, (1.0 - sm(1.0, 2.7, I.far)) * select(1.0, 0.8, o == 2u) * min(4.0 * k, 1.0) * v); atop = max(atop, zt - 0.5 * sm(0.5, 1.6, I.far)); }
          let held = storm_held(normalize(d - S.v / P.r));
          let own = select(1.0, mix(0.06, 1.0, sm(-0.15 * stop, 0.9 * stop, al)), held);
          if (I.t > 0.0) { atop = max(atop, zt + I.top); let hang = sm(0.15, 0.4, I.e) * sm(4.2 * stop, 1.6 * stop, length(vec2f(al, ac))); athick = max(athick, I.thick + 1.15 * pouch * hang); an += v * k * I.t * select(1.0, 0.7, o == 2u) * own; acl = max(acl, sm(-0.05, 0.3, I.e) * k); }
          let rc = RC[o] * (0.75 + 0.5 * b) * sqrt(k); let vt = v * (1.0 - sm(0.22, 0.55, tx / rc)); if (!held && abs(al) < 8.0 * rc && abs(ac) < 6.0 * rc && vt > 0.0) { for (var i = 0u; i <= NP[o]; i++) { var hm: vec2f; var peak: f32; if (i == 0u) { hm = clump(h, al, ac, rc, 12u, 0.9); peak = min(zt + 1.3 * sm(0.80, 0.95, hm.x) * k, 1.5 + 2.4 * rc); } else { let u = hash(bitcast<i32>(h), i32(i), 8, 5u); let cu_ = b8(u, 0u); let fi = f32(i); let l = rc * (0.55 + 0.62 * fi); let turn = 0.15 + 0.9 * cu_; let ww = rc * (0.62 - 0.045 * fi); hm = clump(u, al + l * cos(turn), ac - l * sin(turn), ww, 7u, 1.0); peak = zt * min(max(0.86 - 0.115 * fi + 0.10 * cu_, 0.18), (1.0 + 2.6 * ww) / zt); }
              if (hm.x > 0.0) { dtop = max(dtop, 1.0 + (peak - 1.0) * pw(min(hm.x / 0.93, 1.0), 0.62)); td = max(td, vt * k * 190.0 * sm(0.02, 0.27, hm.y)); tower = max(tower, vt * pw(hm.y, 2.2)); } } }
          shaft = max(shaft, v * k * 60.0 * (1.0 - sm(0.45, 0.95, length(vec2f(al - 0.55 * rc, ac)) / rc * (1.0 + 0.2 * gm)))); } } } } } }
  let tm = tf + td + storm.deep; if (tm > 0.02) { let wa = vec3f(tf, td, storm.deep) / tm; let ns = sm(0.0, 0.7, (w.z + w.w) / (w.x + w.y + w.z + w.w + 1e-4) - 0.5); let b = mix(mix(1.4, 0.9, warm), 2.8, ns); c[3] = wa.x * b + wa.y * max(base0, 0.9) + wa.z * storm.base + hgt; c[4] = max(wa.x * clamp(topf, b + 0.7, trop) + wa.y * dtop + wa.z * storm.top, c[3] + 0.3); c[5] = tm / (c[4] - c[3]); c[9] = min(wa.x * (0.30 + 0.5 * burst) + sm(0.0, 0.15, wa.y) + wa.z * storm.heap, 1.0); } else { c[3] = max(base0, 0.5) + hgt; c[4] = c[3] + 0.3; }
  var lee = 0.0; if (tx < 6.0 && spl > 4.0) { let q = select(land[2u * at + 1u], storm.upwind, storm.suppression > 0.0); lee = sm(0.7, 2.2, max(q.x, 0.0) - hgt + 0.5 * min(q.y, 1.0)) * sm(0.35, 0.7, rh.y); } let vs = seen(8.0); let across = normalize(cross(d, select(normalize(wh * sph - wl * spl), wl, lee > 0.3))); let patch_ = sm(0.5, 1.4, gh - 0.5 * gl + 0.4 * gm + 1.5 * lee); var rip = 0.0; if (vs > 0.0 && patch_ > 0.0) { rip = hour_streak(0.6 * dvl, across, 2.0, 40.0, 84u, 2.4, 6.0, tx, 0.45, 81u); }
  let am = 1.9 * (0.5 * rh.y + 0.5 * rh.z - 0.70) + 0.20 * clamp(log(max(max(w.y, w.z), 1e-5) * 14.0), -3.0, 1.0) + 0.50 * gx + 0.22 * gl + 0.95 * lee - 0.50 - 0.22 * warm; var ta = soft(am + 0.55 * rip * vs * patch_ + 0.22 * patch_ + 0.20 * gm * (1.0 - 0.4 * patch_), 0.02 + 0.03 * vm + 0.08 * (1.0 - vs)) * calm; var feather = 0.0;
  if (ta > 0.15 && tx < 8.0 && ts < 303.0) { let a0 = lo_(p, 120.0, 0.3); let a1 = hi_(p, 120.0, 0.3); for (var z = a0.z; z <= a1.z; z++) { for (var y = a0.y; y <= a1.y; y++) { for (var x = a0.x; x <= a1.x; x++) { let S = spot(p, 120.0, 901u, 0.3, vec3i(x, y, z)); if (!S.ok || (S.h & 255u) > 70u) { continue; } let b = b8(S.h, 8u); let a = f32((S.h >> 16u) & 255u) * 0.02464; let xy = vec2f(dot(S.v, e), dot(S.v, n)); let u = (xy.x * cos(a) + xy.y * sin(a)) / (5.0 + 13.0 * b); let v = (xy.y * cos(a) - xy.x * sin(a)) / (3.0 + 4.0 * b); ta *= sm(0.86, 1.04, length(vec2f(u, v)) * (1.0 + 0.10 * gm)); feather = max(feather, sm(0.62, 0.15, length(vec2f(u, 2.6 * v)) + 0.18 * gm)); } } } }
  { let z = 3.4 + 2.4 * warm + 0.5 * gl + 0.12 * rip * patch_ * vs + hgt * 0.6; let th = 0.25 + 0.35 * min(ta, 1.6); c[12] = z; c[13] = z + th; if (ta > 0.004) { c[14] = min(6.5 * pw(ta, 1.3), 22.0) / th; } }
  var st = 0.0; for (var g = 0u; g < 2u; g++) { let wg = P.ga[2u * g + 1u]; if (wg > 0.01) { st += 0.6 * 1.49 * wg * streak(f3(select(30u, 21u, g == 0u)) * P.r, wh, 6.0, 60.0, ch, 0.38, 71u + ds(g)); } } let ice_share = sm(-1.2, 0.8, gh); if (ice_share > 0.0) { st += 0.8 * hour_streak(dvh, wh, 5.0, 60.0, 74u, 7.0, 26.0, tx, 0.36, 72u) * ice_share; }
  let ic = 3.6 * (rh.w - 0.84) + 0.40 * clamp(log(max(w.w, 1e-5) * 22.0), -3.0, 1.8) + 0.50 * gh + 0.30 * gx + 0.36 * st + 0.17 * gm - 0.14 - 0.24 * warm; var ti = min(1.25 * pw(soft(ic, 0.03 + vm * 0.02), 1.35), 5.0) * calm * (1.0 - sm(0.0, 0.42, halo)); var tuft = 0.0;
  if (ti > 0.002 && tx < 1.2) { let v = 1.0 - sm(0.35, 1.2, tx); let th = hour_streak(dvh, wh, 1.4, 11.0, 77u, 8.0, 5.5, tx, 0.30, 75u); var tq = 0.0; for (var g = 0u; g < 2u; g++) { if (gw(g) > 0.01) { tq += 1.49 * gw(g) * fbm(drift(dvh, age(g)), 4.5, 0.4, tx, 0.5, 76u + gs(g)); } } tuft = v * (1.0 - sm(1.5, 4.5, ti)); ti *= mix(1.0, min(exp(1.15 * (1.05 * th + 0.55 * tq) - 0.80), 4.5), tuft); }
  ti += 1.4 * feather; let hi = ti + an + storm.ice; let t0 = trop - 1.6 + 0.35 * gh; let roof = one_sheet(t0, select(t0, atop, atop > 0.0), max(sm(0.0, 0.95, acl), sm(0.42, 0.74, halo))); let depth_km = 0.45 + 1.15 * tuft * (ti / (hi + 1e-4)) + max(athick - 0.3, 0.0) * (an / (an + ti + 0.01)) + 1.2 * ti / (ti + 3.0);
  let ice_share_storm = storm.ice / (hi + 1e-6);
  let top = mix(roof.x, storm.ice_top, ice_share_storm);
  let thick = mix(depth_km, max(storm.ice_thick, 0.2), ice_share_storm);
  c[6] = top - thick;
  c[7] = top;
  if (hi * roof.y > 0.004) { c[8] = hi * roof.y / thick; }
  c[20] = dvh.x - dvl.x; c[21] = dvh.y - dvl.y; c[11] = shaft + storm.rain; c[22] = tower * sm(0.0, 0.3, td / (td + tf + 0.01));
  hold_water(&c, f(C - 1u), ts);
  return c;
}
