// The Sun in the middle of the red hydrogen line, line by line from cloud/stars-look-3 (stars-look: solar.h canopy, corona.h prom_density and spicule_density, look.cpp halpha): fibrils combed along the low
// field, bright plage, spicules at the edge, prominences and filaments. Light over that of the disc's middle beside the line. Needs star-noise.wgsl and star-sun.wgsl. Whoever takes this in gives
// `sun_line: LineRow` and `sun_proms: array<Prominence>`. Nothing is chosen here.
struct LineRow { fib: f32, spic: f32, proms: f32, curves: f32 }            // width of a fibril, radii; height scale of the spicules, Mm; number of prominences; 1: hairs and jets are drawn as curves (curves.wgsl) over this
struct Prominence { mid: vec3f, long: f32, ax: vec3f, high: f32, wide: f32, tilt: f32, seed: f32, pad0: f32 }      // its spine runs along ax; lengths in radii
fn hy_canopy(n: vec3f, h: f32) -> vec3f {
  let b = sn_field(n * (1.0 + h)); let k = 1.0 / (sun.super_ * 1.15); let e = 0.06 / k; let a = normalize(cross(select(vec3f(1.0, 0.0, 0.0), vec3f(0.0, 0.0, 1.0), abs(n.z) < 0.9), n)); let c = cross(n, a);
  let s = u32(sun.seed) + 211u; let N = n * k + sn_noise3(n * (k * 0.45), s + 9u) * 0.35;
  let f0 = sn_fbm(N, s, 2u, 0.3); let g = (a * (sn_fbm(N + a * (e * k), s, 2u, 0.3) - f0) + c * (sn_fbm(N + c * (e * k), s, 2u, 0.3) - f0)) * (1.0 / (e * k)); return b - n * dot(b, n) - g * sun.qnet;
}
fn hy_way(p: vec3f) -> vec3f { return normalize(hy_canopy(p, 0.0045 * 696.0 / sun.mm)); }
fn hy_comb(n: vec3f, w: f32, extent: f32, s: u32, shift: f32) -> f32 {
  let N = i32(clamp(extent / (w * 0.75), 3.0, 22.0)); let ds = extent / f32(N); var sum = 0.0; var ww = 0.0; let k = 1.0 / w;
  for (var side = 0; side < 2; side++) {
    let way = select(1.0, -1.0, side == 0); var p = n; var d = hy_way(p) * way;
    for (var i = select(0, 1, side == 0); i <= N; i++) {
      let u = f32(i) / f32(N + 1); let g = 1.0 - u * u; sum += g * sn_noise(p * k + vec3f(shift, 0.0, 0.0), s); ww += g * g;
      if (i % 3 == 2) { let e = hy_way(p) * way; if (dot(e, d) < -0.3) { break; } d = e; }
      p = normalize(p + d * ds);
    }
  }
  return sum / sqrt(ww) * 0.82;
}
fn hy_strands(q: vec3f, tw: f32, fall: f32, s: u32) -> f32 {
  var a = vec3f(q.x / tw, q.y / (2.2 * tw), (q.z + fall) / (13.0 * tw)); a.x += sn_noise(vec3f(q.x / 14.0, 0.0, q.z / 11.0), s + 7u) * 2.6;
  return 0.75 * sn_noise(a, s + 11u) + 0.6 * sn_noise(a * vec3f(0.37, 0.5, 0.55), s + 12u) + 0.6 * sn_noise(a * vec3f(0.13, 0.4, 0.3), s + 13u);
}
// density of one prominence (1: a dense thread): curtains of falling threads, arches, feet, plumes
fn hy_prominence(P: Prominence, p: vec3f, px: f32) -> f32 {
  let z = length(p) - 1.0; let x = dot(p, P.ax); let y = dot(p, cross(P.mid, P.ax)); if (dot(p, P.mid) < 0.0 || z < -0.001 || z > P.high * 1.7 || abs(x) > P.long * 0.62) { return 0.0; }
  let mm = sun.mm; let X = x * mm; let Z = z * mm; let Hm = P.high * mm; let Lm = P.long * mm; let Wm = P.wide * mm; let s = u32(P.seed);
  let Y = y * mm - (0.10 * Lm * sin(2.6 * X / Lm + P.seed) + 0.035 * Lm * sin(8.0 * X / Lm + 2.0 * P.seed) + P.tilt * Z); if (abs(Y) > 5.0 * Wm) { return 0.0; }
  let q0 = vec3f(X, Y, Z); let w1 = sn_noise3(q0 * (1.0 / (0.62 * Hm)), s + 1u) * (0.10 * Hm); let w2 = sn_noise3(q0 * (1.0 / (0.20 * Hm)), s + 2u) * (0.016 * Hm); let q = q0 + w1 * vec3f(1.0, 0.4, 1.0) + w2 * vec3f(1.0, 0.5, 1.0);
  let u = 2.0 * X / Lm; let top = Hm * sqrt(max(1.0 - u * u, 0.0)) * (0.70 + 0.22 * sn_noise(vec3f(X / (0.6 * Hm), 0.5, 0.5), s + 3u) + 0.12 * sn_noise(vec3f(X / (0.16 * Hm), 0.5, 7.5), s + 4u));
  let zz = q.z / max(top, 0.1); var env = sn_smooth(1.12, 0.55, zz) * sn_smooth(1.0, 0.8, abs(u)); let low = sn_smooth(0.05, 0.42, zz);
  env *= mix(sn_smooth(0.15, 0.75, sn_noise(vec3f(q.x / (0.40 * Hm), 0.3, 0.4), s + 5u) + 0.55), 1.0, low);        // arches between legs
  env *= sn_smooth(-1.15, -0.1, sn_noise(vec3f(q.x / (0.30 * Hm), q.y / (0.5 * Hm), q.z / (0.42 * Hm)), s + 6u) + 0.5 * zz);        // rising dark plumes
  env *= exp(-sn_sq(q.y / (Wm * (0.35 + 0.25 * low)))); if (env < 0.004) { return 0.0; }
  let tw = max(0.55, 0.8 * px * mm); let n = hy_strands(q, tw, sun.t * 40.0, s);        // 11 km/s drift, Mm an hour
  return env * exp(1.75 * n + 0.3 * sn_noise(vec3f(q.x / (tw * 0.5), q.y / tw, q.z / (tw * 3.0)), s + 14u) - 1.35);
}
// separate jets on a jittered lattice of feet, about one a square megametre
fn hy_spicules(p: vec3f, px: f32, lean: vec3f) -> f32 {
  let mm = sun.mm; let k = sun_line.spic; let h = (length(p) - 1.0) * mm / k; if (h < 0.0 || h > 14.0) { return 0.0; } let n = normalize(p); let q = n * (mm / k); let s = u32(sun.seed);
  if (sun_line.curves > 0.5) {        // only the uneven layer the jets grow from
    let u = 0.5 + 0.5 * clamp(0.8 * sn_noise(q * 0.30, s + 57u) + 0.5 * sn_noise(q * 0.95, s + 58u), -1.0, 1.0); let patches = clamp(0.55 + 0.75 * clamp(0.5 + 0.5 * sn_noise(q * 0.045, s + 52u), 0.0, 1.0), 0.0, 1.0);
    return 0.65 * exp(-sn_sq(h / (0.40 + 2.0 * u * patches)));
  }
  var tilt = sn_noise3(q * 0.22, s + 51u) * 0.20 + lean * 0.22; tilt -= n * dot(tilt, n); let foot = q - tilt * h; let web = 0.55 + 0.75 * clamp(0.5 + 0.5 * sn_noise(foot * 0.045, s + 52u), 0.0, 1.0);
  let w = max(0.13, 0.55 * px * mm / k); var o = 0.9 * exp(-sn_sq(h / 1.5)); if (h < 0.3) { return o; } let at = floor(foot - vec3f(0.5));
  for (var m = 0u; m < 8u; m++) {
    let c = at + vec3f(f32(m & 1u), f32((m >> 1u) & 1u), f32(m >> 2u)); let cx = i32(c.x); let cy = i32(c.y); let cz = i32(c.z); let u = sun.t / 0.117 + sn_01(sn_hash(cx, cy, cz, s + 55u)); let g = floor(u); let f = u - g; let h1 = sn_hash(cx, cy, cz, s + 56u + u32(i32(g)) * 977u);
    let top = (1.2 - 1.9 * log(max(sn_01(h1), 1e-4))) * web * 4.0 * f * (1.0 - f); if (h > top) { continue; } let h2 = (h1 * 0x9e3779b1u) ^ (h1 >> 13u);
    var e = foot - (c + vec3f(sn_01(h2), sn_01(h2 * 0x2c1b3c6du), sn_01(h2 * 0x297a2d39u))); e -= n * dot(e, n); e -= vec3f(sn_01(h2 * 0x8da6b343u) - 0.5, sn_01(h2 * 0xd8163841u) - 0.5, sn_01(h2 * 0xcb1ab31fu) - 0.5) * (h * 0.16);
    let r2 = dot(e, e) / (w * w); if (r2 < 6.0) { o += 5.0 * exp(-r2) * sn_smooth(top, 0.6 * top, h) * (0.13 / w); }
  }
  return o;
}
// what lies under the fibrils where those are curves: soft mottles, bright grains gathered on the network, plage as a broken sponge
fn hy_under(n: vec3f, mu: f32, foot: f32, a: SunAt) -> f32 {
  let s = u32(sun.seed); let k = sun.mm; let soft = sn_fbm(n * (k / 7.0), s + 141u, 3u, 0.6); let fine = sn_noise(n * (k / max(1.1, 3.0 * foot * k)), s + 142u); let grain = sn_noise(n * (k / max(0.55, 3.0 * foot * k)), s + 143u);
  let big = sn_fbm(n * (1.0 / (0.9 * sun.super_)), s + 43u, 3u, 0.5); let clump = sn_smooth(-0.3, 1.5, fine + 0.6 * grain); let sponge = sn_smooth(-0.7, 1.1, sn_fbm(n * (k / 3.2), s + 144u, 4u, 0.7)); let plage = sn_smooth(22.0, 210.0, abs(a.bz)) * (1.0 - a.pen) * (0.25 + 1.1 * sponge);
  return 0.168 * (0.42 + 0.58 * mu) * exp(0.13 * soft + 0.08 * fine + 0.16 * big * 0.6) * (1.0 + 0.75 * sn_network(n, 0.13) * clump) * (1.0 + 1.35 * plage) * (1.0 - 0.45 * a.pen - 0.30 * a.um);
}
fn hy_floor(n: vec3f, mu: f32, foot: f32) -> f32 {
  let s = u32(sun.seed); let a = sun_surface(n, foot / sqrt(max(mu, 0.1))); if (sun_line.curves > 0.5) { return hy_under(n, mu, foot, a); } let w = max(sun_line.fib, 1.05 * foot); let f1 = hy_comb(n, w, w * 16.0, s + 41u, sun.t * 1.6); let f2 = hy_comb(n, w * 2.7, w * 30.0, s + 42u, sun.t * 0.8);
  let big = sn_fbm(n * (1.0 / (0.9 * sun.super_)), s + 43u, 3u, 0.5); let web = sn_network(n, 0.22); let hair = 0.62 * f1 + 0.55 * f2; let cell = clamp(sn_sq(sn_sq(a.t / sun.t0)) - 1.0, -0.8, 0.4);
  let plage = sn_smooth(28.0, 330.0, abs(a.bz)) * (1.0 - a.pen) * clamp(0.62 + 0.4 * sn_fbm(n * (1.0 / (0.22 * sun.super_)), s + 44u, 3u, 0.5), 0.0, 1.0);
  return 0.165 * (0.45 + 0.55 * mu) * exp(0.36 * hair * (1.0 - 0.75 * a.um) + 0.13 * big - 0.10) * (1.0 + 0.22 * cell * mu) * (1.0 + 1.5 * plage * exp(0.25 * hair)) * (1.0 + 0.38 * web) * (1.0 - 0.42 * a.pen - 0.30 * a.um);
}
fn hy_sphere(o: vec3f, d: vec3f, r: f32) -> vec2f { let b = dot(o, d); let c = o - d * b; let h2 = r * r - dot(c, c); if (h2 <= 0.0) { return vec2f(1.0, 0.0); } let s = sqrt(h2); return vec2f(-b - s, s - b); }
// o in radii from the middle; x: light of the line, y: 1 where the ray meets the disc
fn hydrogen_ray(o: vec3f, d: vec3f, jit: f32, pixel: f32) -> vec2f {
  let t = hy_sphere(o, d, 1.0); let on = t.x <= t.y && t.x > 0.0; let mm = sun.mm; let spic = sun_line.spic; let curves = sun_line.curves > 0.5; let top = hy_sphere(o, d, 1.0 + select(14.0, 5.5, curves) * spic / mm); let end = select(top.y, t.x, on); let px = select(-dot(o, d), t.x, on) * pixel;
  var light = 0.0; var through = 1.0; var base = 0.0; if (on) { let n = normalize(o + d * t.x); base = hy_floor(n, -dot(n, d), px); }
  var high = 0.0; let count = u32(sun_line.proms); for (var i = 0u; i < count; i++) { high = max(high, sun_proms[i].high * 1.7); }
  let whole = hy_sphere(o, d, 1.0 + high);
  if (count > 0u && whole.x <= whole.y) {
    let first = max(whole.x, 0.0); let last = select(whole.y, t.x, on);
    for (var i = 0u; i < count; i++) {
      let P = sun_proms[i]; let hit = hy_sphere(o - P.mid * (1.0 + 0.4 * P.high), d, 0.62 * P.long + P.high); if (hit.x > hit.y) { continue; } let b0 = max(hit.x, first); let b1 = min(hit.y, last);
      if (b1 <= b0 || (dot(o + d * b0, P.mid) < 0.0 && dot(o + d * b1, P.mid) < 0.0)) { continue; }
      let N = min(i32((b1 - b0) / clamp(P.wide * 0.20, 0.0004, 0.01)) + 1, 420); let ds = (b1 - b0) / f32(N);
      for (var k = 0; k < N; k++) {
        let p = o + d * (b0 + (f32(k) + jit) * ds); let den = hy_prominence(P, p, px); if (den <= 0.0) { continue; } let rest = exp(-den * ds * mm * 0.16);
        light += through * (1.0 - rest) * 0.10 * (1.0 - sqrt(max(1.0 - 1.0 / dot(p, p), 0.0))); through *= rest; if (through < 0.01) { break; }        // scattered starlight: one value on and off the disc
      }
    }
  }
  if (top.x <= top.y) {        // the thin hairy shell, marched only where the ray is slanted enough to see it
    let b = max(top.x, 0.0); let nm = normalize(o + d * select(-dot(o, d), end, on)); let mu = select(0.0, -dot(nm, d), on);
    if (mu < 0.45) {
      var lean = vec3f(0.0); if (!curves) { lean = hy_canopy(nm, 0.006 * 696.0 / mm); lean *= 1.0 / (length(lean) + 12.0); } let N = i32(clamp((end - b) / max(select(0.30, 1.1, curves) * spic / mm, 0.8 * px), 8.0, 620.0)); let ds = (end - b) / f32(N); let fade = sn_smooth(0.40, 0.10, mu);
      for (var k = 0; k < N; k++) {
        let p = o + d * (b + (f32(k) + jit) * ds); let den = hy_spicules(p, px, lean); if (den <= 0.0) { continue; } let rest = exp(-den * ds * mm / spic * select(0.16, 0.030, on) * fade);
        light += through * (1.0 - rest) * (0.085 + 0.035 * exp(-(length(p) - 1.0) * mm / (3.0 * spic))); through *= rest; if (through < 0.01) { break; }
      }
    }
  }
  return vec2f(light + through * base, f32(on));
}
