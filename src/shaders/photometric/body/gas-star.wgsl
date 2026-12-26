// Stars whose look is their gas: a hot star's wind, a Wolf-Rayet star, a fast flattened star with the disc it throws off, a carbon star in its dust, a brown dwarf's bands and aurora, a white dwarf with a ring of rubble, the nebula round a
// Wolf-Rayet star. Line by line from cloud/stars-look-3 (stars-look/others.h, more.h); src/photometric/body/gas-star.ts gives the rows. Lengths in radii of the star, on its own turning axes. Needs star-noise.wgsl.
const GS_LIGHT = 2701u;
const GS_WIND = 0u; const GS_SHELL = 1u; const GS_BROWN = 2u; const GS_RUBBLE = 3u; const GS_NEBULA = 4u;
struct GasStar {
  kind: u32, kelvin: f32, seed: u32, t: f32, reach: f32,                      // what it is; heat; time of the patterns; no gas beyond
  a: vec4f, b: vec4f, c: vec4f, d: vec4f,                                     // numbers of each kind, named where they are read
  red: vec3f, blue: vec3f, hue: vec3f,                                        // light of its two families of lines in the bands; share of each band that molecules leave
}
struct GsSeen { light: vec3f, through: vec3f, hit: f32 }
var<private> gs: GasStar;
fn gs_row(i: u32) -> vec4f { return table_texel((view.remnants >> 16u) & 255u, i); }
fn gs_here(b: Ball) -> bool { return gs_row(0u).w == f32(b.id) && b.radius * gs_row(3u).w * view.focal > 6.0 * max(b.dist - b.radius, 1e-6); }
fn gs_own(v: vec3f) -> vec3f { return vec3f(dot(v, gs_row(0u).xyz), dot(v, gs_row(1u).xyz), dot(v, gs_row(2u).xyz)); }
fn gs_load() {
  let a = gs_row(3u); gs.kind = u32(a.x); gs.kelvin = a.y; gs.seed = u32(a.z); gs.reach = a.w; gs.t = gs_row(1u).w; gs.a = gs_row(4u); gs.b = gs_row(5u); gs.c = gs_row(6u); gs.d = gs_row(7u); gs.red = gs_row(8u).xyz; gs.blue = gs_row(9u).xyz; gs.hue = gs_row(10u).xyz;
}
fn gs_glow(kelvin: f32) -> vec3f { let x = clamp((log(max(kelvin, 1.0)) - 6.2146081) / 16.811243, 0.0, 1.0) * 2700.0; let i = min(u32(x), 2699u); return exp(mix(gs_row(GS_LIGHT + i).rgb, gs_row(GS_LIGHT + i + 1u).rgb, x - f32(i))) * gs.hue; }
fn gs_top(v: vec3f) -> f32 { return max(v.x, max(v.y, v.z)); }
fn gs_sphere(o: vec3f, d: vec3f, r: f32) -> vec2f { let b = dot(o, d); let c = o - d * b; let h2 = r * r - dot(c, c); if (h2 <= 0.0) { return vec2f(1.0, 0.0); } let s = sqrt(h2); if (s - b <= 0.0) { return vec2f(1.0, 0.0); } return vec2f(-b - s, s - b); }
fn gs_dilute(r: f32) -> f32 { return 0.5 * (1.0 - sqrt(max(1.0 - 1.0 / (r * r), 0.0))); }
fn gs_turned(p: vec3f, a: f32) -> vec3f { let c = cos(a); let s = sin(a); return vec3f(c * p.x - s * p.y, s * p.x + c * p.y, p.z); }
fn gs_rnd(i: i32, j: i32, k: i32) -> f32 { return sn_01(sn_hash(i, j, k, gs.seed)); }
// Light toward the edge over that at the middle: 1 - a (1 - mu^b), both by heat: .6 in green for the Sun, deeper in blue and on cool stars, shallow and sharp at the edge on hot ones.
fn gs_edge(kelvin: f32, mu: f32) -> vec3f {
  let x = clamp(5800.0 / kelvin, 0.16, 1.9); let a = min(vec3f(0.44, 0.60, 0.76) * select(1.0 + 0.16 * (x - 1.0), 0.30 + 0.70 * x, x < 1.0), vec3f(0.93, 0.94, 0.96)); let b = select(0.55 + 0.25 * x, 0.80 - 0.10 * (x - 1.0), x > 1.0); return 1.0 - a * (1.0 - pow(max(mu, 1e-4), b));
}

// ---- winds. a: depth of its electrons, lines, second lines, clumps; b: streams, where they stood when the pattern began, their winding, law of speed; c: Wolf-Rayet, disc, square of the turning, equator over pole; d: level and mean pull of the flattened surface
fn gs_pull(p: vec3f) -> vec3f { let r = max(length(p), 1e-5); return p * (-1.0 / (r * r * r)) + vec3f(p.xy, 0.0) * gs.c.z; }
fn gs_inside(p: vec3f) -> bool { return length(p) < gs.c.w * 1.02 && 1.0 / max(length(p), 1e-5) + 0.5 * gs.c.z * dot(p.xy, p.xy) > gs.d.x; }
fn gs_flat(o: vec3f, d: vec3f) -> f32 {
  let w = gs_sphere(o, d, gs.c.w * 1.04); if (w.x > w.y) { return 1e9; } let a = max(w.x, 0.0); var from_ = a;
  for (var i = 1; i <= 90; i++) { let s = a + (w.y - a) * f32(i) / 90.0; if (gs_inside(o + d * s)) { var lo = from_; var hi = s; for (var k = 0; k < 18; k++) { let m = 0.5 * (lo + hi); if (gs_inside(o + d * m)) { hi = m; } else { lo = m; } } return hi; } from_ = s; }
  return 1e9;
}
// x: gas times r^2 v; y: shocks. Three streams from bright patches: a sharp leading edge where fast gas rams slow, a soft trailing one, thin gas ahead; clumps that ride out and stretch.
fn gs_gale(p: vec3f, r: f32) -> vec2f {
  let v = max(pow(max(1.0 - 0.99 / r, 0.01), gs.b.w), 0.03); if (gs.a.w <= 0.0) { return vec2f(1.0 / (r * r * v), 0.0); }
  let n = p / r; let lr = log(r); let tr = r - 1.0 + 2.2 * log(max(r, 1.0)); let adv = tr - gs.t; var cir = 0.0; var hole = 0.0;
  if (gs.b.x > 0.0) {
    let m = gs_turned(n, gs.b.z * tr); let wob = 0.10 * sn_noise(n * 2.0 + vec3f(0.0, 0.0, adv * 0.4), gs.seed + 41u); let az = atan2(m.y, m.x) - gs.b.y; let la = asin(clamp(n.z, -1.0, 1.0));
    for (var i = 0; i < 3; i++) {
      var a = az - 6.283 * (f32(i) / 3.0 + 0.16 * gs_rnd(i, 3, 7)) + wob; a -= 6.283 * floor(a / 6.283 + 0.5); let w = 0.17 + 0.035 * tr; let l = exp(-sn_sq((la - (gs_rnd(i, 9, 7) - 0.5) * 0.5) / 0.42)) * (0.6 + 0.7 * gs_rnd(i, 5, 7));
      cir += select(exp(a / w), exp(-sn_sq(a / (0.45 * w))), a > 0.0) * l; hole += exp(-sn_sq((a - 0.30 - w) / 0.30)) * l;
    }
  }
  var c = 0.0; var a = 1.0; var sum = 0.0; var f = 3.4; let n1 = n + sn_noise3(n * 2.6 + vec3f(0.0, 0.0, adv * 0.4), gs.seed + 30u) * 0.11 + vec3f(0.577) * (2.0 * lr - gs.t * 0.5);
  for (var o = 0u; o < 4u; o++) { c += a * sn_noise(n1 * f + vec3f(11.3 * f32(o), 0.0, 0.0), gs.seed + 11u + o); sum += a * a; a *= 0.78; f *= 2.1; } c /= sqrt(sum);
  let k = gs.a.w * sn_smooth(1.03, 1.8, r); return vec2f(exp(k * c - 0.5 * k * k) * (1.0 + gs.b.x * cir) * (1.0 - 0.55 * min(hole, 1.0)) / (r * r * v), sn_smooth(0.9, 2.0, c) * sn_smooth(1.2, 1.7, r));
}
fn gs_wind(o: vec3f, d: vec3f, jit: f32) -> GsSeen {
  let core = gs_glow(gs.kelvin); let W = gs_top(gs_glow(gs.kelvin * select(1.0, 0.55556, gs.c.x > 0.0)));      // the lines of a Wolf-Rayet star of 90 000 K are told against 50 000 K
  let flat = gs.c.z > 0.0; var ts = 1e9; if (flat) { ts = gs_flat(o, d); } else { let s = gs_sphere(o, d, 1.0); if (s.x <= s.y && s.x > 0.0) { ts = s.x; } } let on = ts < 1e8; var st = vec3f(0.0); var light = vec3f(0.0);
  if (on) {
    let p = o + d * ts; let u = normalize(p); var n = u; var T = gs.kelvin; if (flat) { let g = gs_pull(p); let gm = length(g); n = -g / gm; T *= pow(gm / gs.d.y, 0.25 - 0.333 * (1.0 - 1.0 / gs.c.w)); }      // the power falls with flattening (Espinosa Lara and Rieutord 2011)
    let mu = clamp(-dot(n, d), 0.0, 1.0); var wave = 0.0; if (gs.c.y > 0.0) { let az = atan2(u.y, u.x); let sl = sqrt(max(1.0 - u.z * u.z, 0.0)); wave = 0.022 * pow(sl, 6.0) * sin(7.0 * az + f32(gs.seed)) + 0.014 * pow(sl, 3.0) * u.z * 2.6 * sin(4.0 * az + 1.3); }
    T *= 1.0 + wave + 0.008 * sn_fbm(u * 9.0, gs.seed + 71u, 5u, 0.7) + 0.010 * sn_noise(u * 2.3, gs.seed + 72u); st = gs_edge(T, mu) * gs_glow(T);      // waves of a pulsing hot star, faint patches from its thin iron layer
  }
  if (gs.c.y > 0.0) {
    // Gas thrown off the equator: thin and flat, so its column has a closed form. It shears as planets do, with a one-armed wave and fine rings.
    var tr = 1.0;
    if (abs(d.z) > 1e-3) {
      let t = -o.z / d.z;
      if (t > 0.0 && t < ts) {
        let p = o + d * t; let R = length(p.xy); let x = R / gs.c.w;
        if (x > 0.97 && x < 7.0) {
          let az = atan2(p.y, p.x); let lr = log(x); let sp = az - gs.t * pow(x, -1.5); let arm = 1.0 + 0.62 * cos(az - 2.2 * lr - 0.5); let fine = 0.55 * sn_noise(vec3f(lr * 14.0, 3.1, 0.4), gs.seed + 81u) + 0.40 * sn_noise(vec3f(lr * 37.0, 1.1, 2.4), gs.seed + 82u) + 0.45 * sn_fbm(vec3f(cos(sp) * 1.6, sin(sp) * 1.6, lr * 7.0), gs.seed + 83u, 4u, 0.62);
          let dn = pow(x, -2.5) * arm * exp(0.55 * fine) * sn_smooth(0.98, 1.06, x) * sn_smooth(6.8, 2.4, x); let sl = max(abs(d.z), 0.06); let tau = gs.c.y * 0.04 * dn / sl; let a = 1.0 - exp(-tau);
          light += gs_glow(0.60 * gs.kelvin) * (0.34 * pow(x, -0.75) * a) + W * gs.red * (gs.a.y * gs.c.y * 0.05 * dn * dn / sl / (1.0 + 2.0 * tau) * exp(-0.35 * tau) * sqrt(x)); tr = 1.0 - a;
        }
      }
    }
    return GsSeen(light + st * tr, vec3f(select(tr, 0.0, on)), f32(on));
  }
  let w = gs_sphere(o, d, gs.reach); if (w.x > w.y) { return GsSeen(st, vec3f(select(1.0, 0.0, on)), f32(on)); }
  let a0 = max(w.x, 0.0); let e = min(ts, w.y); let b = -dot(o, d); let h = max(length(o + d * b), 0.35); let u0 = asinh((a0 - b) / h); let u1 = asinh((e - b) / h); let N = select(120, 170, gs.c.x > 0.0); var tr = 1.0; let haze = select(2.2, 1.0, on);      // beside the star the study's picture has the scattered light 2.2 times up [A]
  for (var i = 0; i < N; i++) {
    let u = mix(u0, u1, (f32(i) + jit) / f32(N)); let ds = h * cosh(u) * (u1 - u0) / f32(N); let p = o + d * (b + h * sinh(u)); var r = length(p); if (flat) { let z2 = sn_sq(p.z / r); r *= sqrt((1.0 - z2) / (gs.c.w * gs.c.w) + z2 * gs.d.x * gs.d.x); } r = max(r, 1.004);
    let g = gs_gale(p, r); let rho = g.x * sn_smooth(gs.reach, 0.45 * gs.reach, r); let dt = rho * gs.a.x * ds; let wd = gs_dilute(r); let cs = dot(p, d) / r; let ph = 0.75 * (1.0 + cs * cs);
    if (gs.c.x > 0.0) { let x = exp(-dt); light += core * (min(1.0, wd * ph * 1.2 + 0.75 * gs.a.x / (3.0 * r * r * r)) * tr * (1.0 - x)) + W * tr * rho * rho * ds * (gs.blue * (gs.a.y * (1.0 + 2.0 * g.y)) + gs.red * (gs.a.z * sn_smooth(1.3, 3.5, r))); tr *= x; if (tr < 0.002) { break; } }
    else { light += core * (tr * dt * wd * ph * haze) + W * (tr * gs.a.y * rho * rho * ds) * (gs.red + gs.blue); tr *= exp(-dt); }
  }
  return GsSeen(light + st * tr, vec3f(select(tr, 0.0, on)), f32(on));
}

// ---- dust of a cool giant: arcs from its pulses, each puff a sphere of its own with a slightly other middle. a: where dust begins, depth, distance between puffs, how much less of it over the poles
fn gs_puffs(p: vec3f, r: f32, oct: u32) -> f32 {
  let n = p / r; let w = sn_noise3(n * 2.3, gs.seed + 1u); let fine = sn_noise(n * 6.0, gs.seed + 3u); let gap = gs.a.z; var sum = 0.0; let k0 = i32(floor((r - gs.t) / gap));
  for (var i = k0 - 1; i <= k0 + 2; i++) {
    let h = sn_hash(i, 5, 9, gs.seed); if (sn_01(h) < 0.12) { continue; } let R = (f32(i) + 0.75 * (sn_01(h * 0x2c1b3c6du) - 0.5)) * gap + gs.t; if (R < gs.a.x * 0.8) { continue; }
    let h2 = (h * 0x9e3779b1u) ^ (h >> 13u); let c = normalize(vec3f(sn_01(h2), sn_01(h2 * 0x8da6b343u), sn_01(h2 * 0xd8163841u)) - 0.5); let r0 = length(p - c * (0.05 * R)); let thick = 0.075 * gap + 0.008 * R; let x0 = (r0 - R) / thick; if (x0 > 3.2 || x0 < -5.5) { continue; }
    let x = (r0 * (1.0 + 0.010 * w.x + 0.006 * fine) - R) / thick; let cap = sn_smooth(-0.75, 0.35, dot(n, c) + 0.22 * sn_noise(n * 3.1 + vec3f(f32(i) * 3.7, 0.0, 0.0), gs.seed + 4u) + 0.5 * (sn_01(h2 * 0x1b873593u) - 0.5)); sum += select(exp(x * 1.5), exp(-sn_sq(x * 1.8)), x > 0.0) * cap * (0.35 + 1.3 * sn_sq(sn_01(h2 * 0x5bd1e995u)));
  }
  let clump = exp(0.85 * sn_fbm(n * 7.5 + vec3f(0.577) * (log(r / gs.a.x) * 6.0), gs.seed + 5u, oct, 0.66) - 0.35);
  return (0.055 + 5.0 * sum) * clump * (1.0 - gs.a.w * sn_smooth(0.62, 0.95, abs(n.z + 0.1 * w.z)) * 0.8) * sn_smooth(gs.a.x * 0.9, gs.a.x * 1.25, r) * gs.a.x / (r * r);
}
fn gs_shell(o: vec3f, d: vec3f, jit: f32) -> GsSeen {
  let s = gs_sphere(o, d, 1.0); let on = s.x <= s.y && s.x > 0.0; let a = gs_sphere(o, d, gs.reach); if (a.x > a.y) { return GsSeen(vec3f(0.0), vec3f(1.0), 0.0); }
  let a0 = max(a.x, 0.0); let e = select(a.y, s.x, on); let b = -dot(o, d); let h = max(length(o + d * b), 0.5 * gs.a.x); let u0 = asinh((a0 - b) / h); let u1 = asinh((e - b) / h); let core = gs_glow(gs.kelvin); let k = vec3f(0.72, 1.0, 1.42); var light = vec3f(0.0); var tr = vec3f(1.0);
  for (var i = 0; i < 150; i++) {
    let u = mix(u0, u1, (f32(i) + jit) / 150.0); let ds = h * cosh(u) * (u1 - u0) / 150.0; let p = o + d * (b + h * sinh(u)); let r = length(p); if (r < gs.a.x * 0.9) { continue; } let dn = gs_puffs(p, r, 6u) * gs.a.y * sn_smooth(gs.reach, 0.55 * gs.reach, r); let n = p / r;
    var sh = 0.0; for (var j = 0; j < 3; j++) { let x = gs.a.x * pow(r / gs.a.x, (f32(j) + 0.5) / 3.0); sh += gs_puffs(n * x, x, 2u) * x * log(max(r / gs.a.x, 1.0)) / 3.0; } sh *= gs.a.y;
    let hg = 0.7975 / pow(1.2025 - 0.9 * dot(n, d), 1.5); let from_ = core * exp(-k * sh) * (gs_dilute(max(r, 1.0)) * hg * 0.62) + gs_glow(max(gs.kelvin * pow(0.5 / r, 0.4), 501.0)) * 0.4 + core * vec3f(0.55, 0.72, 1.0) * 5.5e-5; let x = exp(-k * (dn * ds)); light += tr * (1.0 - x) * from_; tr *= x;
  }
  if (on) { let n = normalize(o + d * s.x); let fl = huge_flux(n, 0.5, 0.0, gs.seed + 50u, 0.01); light += tr * gs_edge(gs.kelvin, clamp(-dot(n, d), 0.0, 1.0)) * gs_glow(gs.kelvin * pow(max(1.0 + 0.4 * fl, 0.2), 0.25)); tr = vec3f(0.0); }
  return GsSeen(light, tr, f32(on));
}

// ---- a brown dwarf. a: heat of the deep layers and of the clouds' tops, number of bands, light of its aurora; b: lean of its field, where to, radius of the oval
fn gs_bands(n: vec3f, foot: f32) -> vec3f {
  let s = gs.seed; var sum = 0.0; var sw = 0.0; var wv = 0.0; var storm = 0.0; let jet = sn_noise(vec3f(3.3, 1.7, n.z * gs.a.z * 0.5), s + 1u);
  // Winds of alternating sign shear the clouds; two lives of the pattern are cross-faded, so nothing winds up.
  for (var m = 0; m < 2; m++) {
    var u = gs.t / 30.0 + 0.5 * f32(m); let k = floor(u); u -= k; let w = sin(3.14159265 * u); if (w < 0.02) { continue; } let sk = s + u32(i32(k) * 17 + m) * 91u; let p = gs_turned(n, 0.55 * jet * (u + 0.6)); let g = sn_noise3(p * vec3f(4.0, 4.0, 7.0), sk + 2u) * 0.055 + sn_noise3(p * vec3f(11.0, 11.0, 20.0), sk + 3u) * 0.022; let e = p + g;
    var f = 0.62 * sn_noise(e * vec3f(3.2, 3.2, 13.0), sk + 4u) + 0.50 * sn_noise(e * vec3f(8.0, 8.0, 31.0), sk + 5u) + 0.34 * sn_noise(e * vec3f(19.0, 19.0, 64.0), sk + 6u); if (foot < 0.02) { f += 0.24 * sn_noise(e * vec3f(46.0, 46.0, 130.0), sk + 7u); } if (foot < 0.008) { f += 0.16 * sn_noise(e * vec3f(105.0, 105.0, 260.0), sk + 8u); }
    let turb = sn_noise(p * 15.0 + g * 60.0, sk + 9u) * 0.5 + sn_noise(p * 34.0 + g * 90.0, sk + 10u) * 0.35; sum += w * (f + 0.45 * turb * sn_smooth(-0.4, 1.0, sn_noise(p * 3.0, sk + 11u))); sw += w * w; wv += w * g.z * 3.0;
    for (var i = 0; i < 7; i++) {
      let z = 1.5 * (gs_rnd(i, 1, 2) - 0.5); let lo = 6.283 * sn_01(sn_hash(i, 3, 4, s + u32(i32(k)))); let r = 0.030 + 0.07 * sn_sq(gs_rnd(i, 5, 6)); let q = sqrt(1.0 - z * z); let c = vec3f(q * cos(lo), q * sin(lo), z); let x = p - c; let along = dot(x, normalize(cross(vec3f(0.0, 0.0, 1.0), c))); let r2 = (sn_sq(along * 0.55) + dot(x, x) - along * along) / (r * r);
      if (r2 < 5.0) { storm += w * (exp(-r2) * 1.7 - 0.9 * exp(-sn_sq(sqrt(r2) - 1.25) * 6.0)) * select(-1.0, 1.0, gs_rnd(i, 7, 8) < 0.65); }
    }
  }
  let lat = n.z + 0.05 * wv; let belt = (0.85 * sn_noise(vec3f(7.1, 2.2, lat * gs.a.z * 0.55), s + 21u) + 0.55 * sn_noise(vec3f(1.9, 5.5, lat * gs.a.z * 1.35), s + 22u)) * sn_smooth(1.0, 0.72, abs(n.z)); let deck = belt + 0.55 * sum / sqrt(max(sw, 0.05)) + storm * 0.8;      // over 0 thick cloud, under 0 gaps that show the hot deep layers
  // The oval: a folded thin arc round a leaning magnetic pole, brighter on one side, with a moon's spot and trail.
  let k = gs_turned(vec3f(sin(gs.b.x), 0.0, cos(gs.b.x)), gs.b.y); let e1 = normalize(cross(select(vec3f(1.0, 0.0, 0.0), vec3f(0.0, 0.0, 1.0), abs(k.z) < 0.9), k)); let f1 = cross(k, e1); let th = acos(clamp(dot(n, k), -1.0, 1.0)); let ph = atan2(dot(n, f1), dot(n, e1)); let u = vec3f(cos(ph), sin(ph), gs.t * 0.4);
  let r0 = gs.b.z * (1.0 + 0.10 * sn_noise(u * 1.3, s + 31u) + 0.028 * sn_noise(u * vec3f(6.0, 6.0, 1.0), s + 32u) + 0.005 * sn_noise(u * vec3f(23.0, 23.0, 1.0), s + 33u)); let ray = exp(0.8 * sn_noise(u * vec3f(38.0, 38.0, 2.0), s + 34u) + 0.7 * sn_noise(u * vec3f(5.0, 5.0, 1.0), s + 35u) + 0.4 * cos(ph - 1.0) - 0.5); let w1 = max(0.0055, 0.7 * foot); let x = (th - r0) / w1;
  var a = exp(-min(x * x, 80.0)) * ray * (0.0055 / w1) * 1.6; let x2 = (th - r0 * (0.84 + 0.05 * sn_noise(u * 2.1, s + 36u))) / (0.8 * w1); a += 0.35 * exp(-min(x2 * x2, 80.0)) * exp(sn_noise(u * vec3f(16.0, 16.0, 1.0), s + 37u)) * sn_smooth(-0.2, 0.9, sn_noise(u * 1.9, s + 38u));
  a += 0.022 * sn_smooth(r0, 0.5 * r0, th) * exp(0.8 * sn_noise(n * 26.0, s + 39u)) + 0.035 * select(exp(-x / 2.5), exp(x / 5.0), x < 0.0) * exp(0.6 * sn_noise(u * vec3f(9.0, 9.0, 1.0), s + 40u)); var dp = ph - 2.2; dp -= 6.283 * floor(dp / 6.283 + 0.5);
  a += 2.5 * exp(-min(sn_sq((th - 1.22 * r0) / 0.012), 80.0)) * (exp(-min(sn_sq(dp / 0.03), 80.0)) + 0.22 * exp(-max(dp, 0.0) / 0.35) * f32(dp > 0.0)); return vec3f(sn_smooth(0.55, -1.5, deck), clamp(deck, 0.0, 2.0), a);
}
fn gs_brown(o: vec3f, d: vec3f, pix: f32) -> GsSeen {
  let s = gs_sphere(o, d, 1.0); if (s.x > s.y || s.x < 0.0) { return GsSeen(vec3f(0.0), vec3f(1.0), 0.0); } let n = normalize(o + d * s.x); let mu = clamp(-dot(n, d), 0.0, 1.0); let m = gs_bands(n, s.x * pix / max(mu, 0.15));
  let T = pow(mix(sn_sq(sn_sq(gs.a.y)), sn_sq(sn_sq(gs.a.x)), m.x * (0.35 + 0.65 * mu)) * (1.0 - 0.10 * m.y), 0.25); return GsSeen(gs_edge(2600.0, mu) * gs_glow(T) + gs_top(gs_glow(gs.a.x)) * gs.red * (gs.a.w * m.z / (mu + 0.18)), vec3f(0.0), 1.0);
}

// ---- a white dwarf with a flat ring of rubble: torn asteroids, solid and opaque like planets' rings, turning to gas at the inner edge. a: inner and outer edge, depth, light of the gas
fn gs_ring(R: f32, az: f32, foot: f32) -> f32 {
  let x = log(R / gs.a.x) / log(gs.a.y / gs.a.x); if (x < -0.06 || x > 1.06) { return 0.0; } var f = 0.0; var a = 1.0; var k = 9.0;
  for (var i = 0u; i < 6u; i++) { if (foot * k * 1.6 > R) { break; } f += a * sn_noise(vec3f(R / gs.a.x * k * 0.5, 4.4 * f32(i), 1.1), gs.seed + 41u + i); a *= 0.74; k *= 2.1; }
  let az2 = az - gs.t * pow(R / gs.a.x, -1.5); let clump = 0.30 * sn_noise(vec3f(cos(az2) * 3.0, sin(az2) * 3.0, R / gs.a.x * 6.0), gs.seed + 51u) + 0.2 * sn_noise(vec3f(cos(az2) * 9.0, sin(az2) * 9.0, R / gs.a.x * 17.0), gs.seed + 52u);
  return exp(0.95 * f + clump) * sn_smooth(-0.03, 0.05, x + 0.012 * clump) * sn_smooth(1.03, 0.80, x) * (1.0 - 0.97 * exp(-sn_sq((x - 0.37) / 0.016))) * (1.0 - 0.92 * exp(-sn_sq((x - 0.71) / 0.028))) * (0.35 + 0.9 * sn_smooth(0.05, 0.3, x) * sn_smooth(1.0, 0.5, x));
}
fn gs_rubble(o: vec3f, d: vec3f, pix: f32) -> GsSeen {
  let s = gs_sphere(o, d, 1.0); let on = s.x <= s.y && s.x > 0.0; var light = vec3f(0.0); var tr = 1.0; let core = gs_glow(gs.kelvin); var td = -1.0; if (abs(d.z) > 1e-4) { td = -o.z / d.z; }
  if (td > 0.0 && (!on || td < s.x)) {
    let p = o + d * td; let R = length(p.xy); let az = atan2(p.y, p.x); let tau = gs_ring(R, az, td * pix / abs(d.z)) * gs.a.z;
    // A flat ring sees the star's disc at a low angle: 4 / (3 pi) of its radius over the distance.
    if (tau > 0.0) { let a = 1.0 - exp(-tau / max(abs(d.z), 0.05)); let lit = core * vec3f(0.62, 0.47, 0.34) * (0.125 / (R * R) * 0.42 / R * (1.0 + 0.25 * sn_noise(vec3f(R * 1.7, 2.0, 3.0), gs.seed + 61u)) * 0.9); light = (lit + gs_glow(max(501.0, gs.kelvin * 0.6787 * pow(R, -0.75))) * 0.85) * a; tr = 1.0 - a; }
    let x = R / gs.a.x; let gas = exp(-min(sn_sq((x - 1.02) / 0.10), 80.0)) * max(0.0, 1.0 + 0.5 * cos(az - gs.t * 0.3) + 0.4 * sn_noise(vec3f(cos(az) * 5.0, sin(az) * 5.0, x * 9.0), gs.seed + 71u)) * 0.5; light += gs.red * (gas * gs.a.w * gs_top(core) / (gs.a.x * gs.a.x * gs.a.x));
  }
  if (on) { let n = normalize(o + d * s.x); let g = 0.5 * sn_noise(n * 2.1, gs.seed + 81u) + 0.3 * sn_noise(n * 5.0, gs.seed + 82u); light += gs_edge(gs.kelvin, clamp(-dot(n, d), 0.0, 1.0)) * gs_glow(gs.kelvin * (1.0 + 0.006 * g + 0.035 * exp(-sn_sq(n.z / 0.12)) * (1.0 + 0.4 * g))) * tr; tr = 0.0; }      // the falling rock lands on a faint warm belt
  return GsSeen(light, vec3f(tr), f32(on));
}

// ---- gas thrown off by a Wolf-Rayet star: lumps with tails, broken arcs, a bright bow side; its square gives the lines. Lengths here in radii of the nebula. a: that radius, depth, light, its scattered part
fn gs_thrown(p: vec3f) -> vec2f {
  let s = gs.seed; let r = length(p); if (r > 1.25 || r < 0.02) { return vec2f(0.0); } let n = p / r; let R0 = 0.80 + 0.085 * sn_noise(n * 1.15 + vec3f(0.37, 5.2, 8.6), s + 1u) + 0.075 * sn_noise(n * 2.9 + vec3f(0.2, 0.6, 0.4), s + 2u) + 0.035 * sn_noise(n * 7.3, s + 12u); let x = r / R0; let env = sn_smooth(1.16, 0.90, x) * (0.16 + 0.84 * sn_smooth(0.22, 0.86, x)); if (env <= 0.001) { return vec2f(0.0); }
  let side = 1.0 + 0.55 * dot(n, vec3f(0.7598, 0.2026, 0.6281)); let w = sn_noise3(p * 2.1, s + 3u) * 0.09 + sn_noise3(p * 5.5, s + 4u) * 0.010 + sn_noise3(p * 17.0, s + 15u) * 0.004; let q = p + w; let rad = log(r + 0.15); let fil = sn_ridge(q / (r + 0.25) * 3.4 + vec3f(rad * 1.6, 0.0, 0.0), s + 5u, 4u, 0.60, 1.0); let fan = sn_fbm(n * 6.5 + vec3f(rad * 2.6, 0.0, 0.0) + w * 9.0, s + 6u, 4u, 0.6);
  let arc = exp(-min(sn_sq((sn_noise(q * 2.3, s + 7u) + 0.16 * sn_noise(q * 13.0, s + 13u)) / 0.085), 80.0)) * sn_smooth(-0.1, 1.0, sn_noise(q * 1.7, s + 8u)) * sn_smooth(0.35, 0.62, r) * exp(0.7 * sn_noise(q * 19.0, s + 14u) - 0.2); let arc2 = exp(-min(sn_sq(sn_noise(q * 5.1, s + 9u) / 0.16), 80.0)) * sn_smooth(0.0, 1.0, sn_noise(q * 3.1, s + 10u));
  // Knots: compact heads, each with a tail that points away from the star.
  var kn = 0.0;
  for (var L = 0u; L < 2u; L++) {
    let c = q * select(12.0, 25.0, L == 1u); let f = vec3i(floor(c));
    for (var m = 0; m < 27; m++) {
      let at = f + vec3i(m / 9, (m / 3) % 3, m % 3) - 1; let h = sn_hash(at.x, at.y, at.z, s + 20u + L); if (sn_01(h) > 0.34) { continue; } let h2 = (h * 0x9e3779b1u) ^ (h >> 13u); let y = c - vec3f(at) - vec3f(sn_01(h2), sn_01(h2 * 0x2c1b3c6du), sn_01(h2 * 0x297a2d39u)); let al = dot(y, n); let pe = max(dot(y, y) - al * al, 0.0);
      let wd = (0.10 + 0.16 * sn_01(h2 * 0x8da6b343u)) * (1.0 + 0.5 * max(al, 0.0)); kn += exp(-min(pe / (wd * wd), 80.0)) * select(exp(-min(sn_sq(al / (0.5 * wd)), 80.0)), exp(-al / 0.30), al > 0.0) * select(1.6, 1.0, L == 1u) * (0.4 + sn_01(h2 * 0x1b873593u));
    }
  }
  let dn = env * side * (0.10 + 0.42 * fil * fil * (0.25 + 0.75 * sn_smooth(0.2, 0.55, r)) + 0.42 * arc + 0.16 * arc2 + 1.7 * min(kn, 1.6) * sn_smooth(-0.9, 0.5, fan) * sn_smooth(0.28, 0.55, r)) * exp(0.62 * fan - 0.15); return vec2f(dn / (1.0 + 0.30 * dn), sn_smooth(0.75, 0.2, x));
}
fn gs_nebula(o0: vec3f, d: vec3f, jit: f32) -> GsSeen {
  let o = o0 / gs.a.x; let a = gs_sphere(o, d, 1.25); var tr = 1.0; var li = 0.0; var hi = 0.0; var sc = 0.0;
  if (a.x <= a.y) { let from_ = max(a.x, 0.0); let ds = (a.y - from_) / 130.0; for (var i = 0; i < 130; i++) { let p = o + d * (from_ + (f32(i) + jit) * ds); let g = gs_thrown(p); if (g.x <= 0.0) { continue; } let e = g.x * g.x * ds; li += tr * e; hi += tr * e * g.y + tr * 0.015 * g.x * g.y * ds; let r2 = dot(p, p) + 0.004; sc += tr * g.x * ds / r2 * (0.6 + 0.4 * dot(p, d) / sqrt(r2)); tr *= exp(-g.x * gs.a.y * ds); } }
  return GsSeen((gs.red * li + gs.blue * (hi * 1.12)) * gs.a.z + gs_glow(gs.kelvin) * (sc * gs.a.w), vec3f(tr), 0.0);
}
fn gs_look(b: Ball, p: vec2f, d: vec3f, ahead: bool, id: vec2u) -> GsSeen {
  gs_load(); let away = b.dist / b.radius; var m = cross(d, b.dir); if (ahead && b.ahead > 0.5) { let k = vec3f(b.at, -1.0); let q = p - b.at; m = vec3f(-q.y, q.x, q.x * k.y - q.y * k.x) / (length(vec3f(p, -1.0)) * length(k)); }
  // From no farther than 40 times its reach, whatever the eye's distance: from there places are exact.
  let ct = dot(d, b.dir); let far = 40.0 * gs.reach; let o = gs_own(cross(b.dir, m) * ct - b.dir * dot(m, m)) * away; let way = gs_own(d); let start = o - way * min(away * ct, far); let jit = sn_01(sn_hash(i32(id.x), i32(id.y), 0, 77u)); let pix = away / min(away, far) / view.focal;
  switch (gs.kind) { case GS_SHELL: { return gs_shell(start, way, jit); } case GS_BROWN: { return gs_brown(start, way, pix); } case GS_RUBBLE: { return gs_rubble(start, way, pix); } case GS_NEBULA: { return gs_nebula(start, way, jit); } default: { return gs_wind(start, way, jit); } }
}
