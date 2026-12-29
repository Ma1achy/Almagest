// The space station of the relativity study's fast passes (flyby.py: station, march_station, shade of kind 1; noise.py), line by line: a shape by its distance, met along a ray in the frame where it rests. Lengths in 10 m.
// It is lit by a star, S.sun, with the share S.light of the Sun's light at the Earth, and by its own warmth. The caller declares  heat(T), light of a black body in the bands in use, and gives their wavelengths, um.
struct Station { eye: vec3f, light: f32, right: vec4f, up: vec4f, back: vec4f, sun: vec4f, um: vec4f }   // right, up, back: the ray's axes on the station's; w of the first: 1 where there is one
fn sn_h(i: i32, j: i32, k: i32, s: i32) -> u32 {
  var h = (bitcast<u32>(i) * 0x8da6b343u) ^ (bitcast<u32>(j) * 0xd8163841u) ^ (bitcast<u32>(k) * 0xcb1ab31fu) ^ (bitcast<u32>(s) * 0x9e3779b1u);
  h = (h ^ (h >> 15u)) * 0x2c1b3c6du; h = (h ^ (h >> 12u)) * 0x297a2d39u; return h ^ (h >> 15u);
}
fn sn_u(i: i32, j: i32, k: i32, s: i32) -> f32 { return f32(sn_h(i, j, k, s)) * 2.3283064365386963e-10; }
fn sn_g(h: u32, p: vec3f) -> f32 { return dot(vec3f(f32(h & 1023u), f32((h >> 10u) & 1023u), f32((h >> 20u) & 1023u)) / 511.5 - 1.0, p); }
fn sn_noise(q: vec3f, s: i32) -> f32 {
  let f = floor(q); let i = vec3i(f); let p = q - f; let u = p * p * p * (p * (p * 6.0 - 15.0) + 10.0); var c: array<f32, 8>;
  for (var k = 0; k < 8; k++) { let o = vec3i(k & 1, (k >> 1u) & 1, k >> 2u); c[k] = sn_g(sn_h(i.x + o.x, i.y + o.y, i.z + o.z, s), p - vec3f(o)); }
  return mix(mix(mix(c[0], c[1], u.x), mix(c[2], c[3], u.x), u.y), mix(mix(c[4], c[5], u.x), mix(c[6], c[7], u.x), u.y), u.z) * 3.4;
}
fn st_box(p: vec3f, a: vec3f) -> f32 { let q = abs(p) - a; return length(max(q, vec3f(0.0))) + min(max(q.x, max(q.y, q.z)), 0.0); }
fn st_rod(a: f32, b: f32, r: f32) -> f32 { return sqrt(a * a + b * b) - r; }
// Python's round: a half goes to the even one, as here
fn st_truss(q: vec3f, L: f32, w: f32, p: f32, r: f32) -> f32 {
  let b = st_box(q, vec3f(L + r, w + r * 2.0, w + r * 2.0)); if (b > 0.4 * w) { return b; }
  let ay = abs(q.y) - w; let az = abs(q.z) - w; var d = st_rod(ay, az, r * 1.5); let n = clamp(round(q.x / p), -round(L / p), round(L / p)); let e = q.x - n * p;
  d = min(d, min(max(st_rod(e, ay, r), az), max(st_rod(e, az, r), ay))); let m = fract(q.x / p); let s = select(-1.0, 1.0, (i32(floor(q.x / p)) & 1) == 0); let g = sqrt(p * p + 4.0 * w * w);
  d = min(d, min(max(st_rod(((m - 0.5) * p * 2.0 * w - s * q.y * p) / g, az, r * 0.8), ay), max(st_rod(((m - 0.5) * p * 2.0 * w - s * q.z * p) / g, ay, r * 0.8), az))); return max(d, abs(q.x) - L - r);
}
// distance and what it is: 4 white paint, 5 foil, 6 solar cells, 7 grey metal, 8 red lamp
fn station(p: vec3f) -> vec2f {
  var o = vec2f(st_truss(p, 9.0, 0.22, 0.5, 0.018), 7.0);
  for (var k = 0; k < 4; k++) {
    let c = select(-1.0, 1.0, k > 1) * (3.6 + 3.2 * f32(k & 1)); let X = p.x - c; let q = vec3f(X, p.y, abs(p.z) - 2.65); let b = st_box(q, vec3f(1.12, 0.02, 1.95));
    if (b < 0.3) { let fr = max(st_box(q, vec3f(1.15, 0.035, 1.98)), -st_box(q, vec3f(1.09, 0.2, 1.92))); if (fr < o.x) { o = vec2f(fr, 7.0); } }
    if (b < o.x) { o = vec2f(b, 6.0); }
    let t = st_truss(vec3f(p.z, X, p.y), 4.65, 0.06, 0.24, 0.010); if (t < o.x) { o = vec2f(t, 7.0); }
  }
  for (var k = 0; k < 3; k++) {
    let X = p.x - f32(k - 1) * 1.02; let r = sqrt(X * X + p.z * p.z); let y = abs(p.y - 0.95); let e = max(r - 0.42 - select(0.0, 0.012, abs(p.y * 4.0 - round(p.y * 4.0)) < 0.08), y - 0.72 - select(0.0, 0.18, k == 1)); let e2 = max(r - 0.42 + 0.5 * max(y - 0.6, 0.0), y - 0.92);
    if (e < o.x) { o = vec2f(e, select(5.0, 4.0, k != 1)); } if (e2 < o.x) { o = vec2f(e2, 7.0); }
  }
  var b = max(st_box(p + vec3f(0.0, 0.62, 0.0), vec3f(2.3, 0.30, 0.52)), -st_box(vec3f(abs(p.x) - 1.2, p.y + 0.62, p.z - 0.55), vec3f(0.8, 0.16, 0.12))); if (b < o.x) { o = vec2f(b, 4.0); }
  b = st_box(p + vec3f(0.0, 1.12, 0.0), vec3f(0.5, 0.24, 0.5)); if (b < o.x) { o = vec2f(b, 5.0); }
  for (var k = 0; k < 2; k++) {
    let s = f32(2 * k - 1); b = st_box(p - vec3f(s * 1.9, -1.7, 0.0), vec3f(0.35, 0.75, 0.015)); if (b < o.x) { o = vec2f(b, 4.0); }
    let X = p.x - s * 9.25; b = max(abs(length(vec3f(X, p.z, p.y - 0.75)) - 0.62) - 0.012, p.y - 0.52); if (b < o.x) { o = vec2f(b, 4.0); }
    b = max(st_rod(X, p.z, 0.03), abs(p.y - 0.3) - 0.35); if (b < o.x) { o = vec2f(b, 7.0); }
    b = length(p - vec3f(s * 9.1, -0.33, 0.0)) - 0.07; if (b < o.x) { o = vec2f(b, 8.0); }
  }
  return o;
}
// way to the first surface and what it is; below 0: none
fn station_meet(o: vec3f, d: vec3f, most: f32) -> vec2f {
  let b = dot(o, d); let q = b * b - dot(o, o) + 112.36; if (q < 0.0) { return vec2f(-1.0, 0.0); } var t = max(-b - sqrt(q), 0.0); let end = min(most, -b + sqrt(q));
  for (var k = 0; k < 260; k++) { let h = station(o + t * d); if (h.x < 2.5e-4 * (1.0 + 0.15 * t)) { return vec2f(t, h.y); } t += h.x * 0.92; if (t > end) { break; } }
  return vec2f(-1.0, 0.0);
}
// what each sends back, by wavelength, um: white paint, foil, solar cells, grey metal, red lamp
const ST_UM = array<f32, 22>(0.03, 0.1, 0.2, 0.3, 0.4, 0.47, 0.55, 0.65, 0.75, 0.89, 1.0, 1.15, 1.3, 1.4, 1.6, 1.75, 2.0, 2.3, 3.0, 5.0, 10.0, 1000.0);
const ST_SENT = array<f32, 110>(0.03, 0.04, 0.05, 0.08, 0.75, 0.84, 0.86, 0.86, 0.85, 0.84, 0.82, 0.78, 0.74, 0.70, 0.66, 0.50, 0.45, 0.35, 0.10, 0.08, 0.07, 0.1,
  0.05, 0.10, 0.25, 0.35, 0.38, 0.45, 0.78, 0.92, 0.95, 0.96, 0.97, 0.97, 0.97, 0.97, 0.98, 0.98, 0.98, 0.98, 0.98, 0.98, 0.98, 0.98,
  0.05, 0.06, 0.07, 0.06, 0.07, 0.06, 0.035, 0.03, 0.03, 0.04, 0.10, 0.25, 0.30, 0.30, 0.28, 0.26, 0.22, 0.18, 0.1, 0.08, 0.08, 0.1,
  0.10, 0.15, 0.30, 0.42, 0.46, 0.48, 0.50, 0.52, 0.53, 0.52, 0.56, 0.60, 0.62, 0.64, 0.66, 0.68, 0.70, 0.72, 0.76, 0.8, 0.85, 0.9,
  0.02, 0.03, 0.03, 0.03, 0.03, 0.03, 0.05, 0.60, 0.75, 0.8, 0.8, 0.8, 0.8, 0.8, 0.7, 0.7, 0.6, 0.5, 0.2, 0.1, 0.05, 0.05);
fn station_sent(um: f32, what: i32) -> f32 { var i = 0; for (var k = 1; k < 21; k++) { if (um > ST_UM[k]) { i = k; } } let f = clamp(log(um / ST_UM[i]) / log(ST_UM[i + 1] / ST_UM[i]), 0.0, 1.0); let o = 22 * (what - 4) + i; return mix(ST_SENT[o], ST_SENT[o + 1], f); }
// Light it sends along the ray, of the wavelengths that a shift by gc brings into the bands; w: 1 where the ray meets it.
fn station_light(S: Station, o: vec3f, d: vec3f, pixel: f32, gc: f32) -> vec4f {
  let hit = station_meet(o, d, 1e4); if (hit.x < 0.0) { return vec4f(0.0); }
  let m = i32(hit.y); let p = o + hit.x * d; let e = max(2e-3, hit.x * pixel * 0.5); let x = vec3f(e, 0.0, 0.0);
  let g = normalize(vec3f(station(p + x.xyy).x - station(p - x.xyy).x, station(p + x.yxy).x - station(p - x.yxy).x, station(p + x.yyx).x - station(p - x.yyx).x) + 1e-12); let L = S.sun.xyz; let mu = dot(g, L); var s = 0.0;
  if (mu > 0.0) { s = select(0.0, 1.0, station_meet(p + g * 8e-3, L, 40.0).x < 0.0); }
  var ao = 1.0; for (var k = 1; k < 4; k++) { let h = 0.09 * f32(k * k); ao -= 0.5 / f32(k) * max(h - station(p + g * h).x, 0.0) / h; } ao = max(ao, 0.05);
  let w = normalize(L - d); let nh = max(dot(g, w), 0.0); let sh = select(12.0, 60.0, m >= 5 && m <= 7); var spec = 0.0; if (mu > 0.0) { spec = s * mu * pow(nh, sh) * (sh + 8.0) / 8.0 * select(select(0.03, 0.10, m == 6), 0.5, m == 5 || m == 7); }
  var tex = 1.0; var T = 230.0;
  if (m == 4) { let a = p * 3.3; let c = vec3i(floor(a)); let near = abs(a - round(a)); tex = 0.80 + 0.20 * sn_u(c.x, c.y, c.z, 3); if (min(near.x, min(select(1.0, near.y, abs(g.y) < 0.7), select(1.0, near.z, abs(g.z) < 0.7))) < 0.018) { tex *= 0.55; } T = 285.0; }
  if (m == 5) { tex = 0.75 + 0.45 * max(sn_noise(p * 14.0, 8) * 0.5 + 0.3, 0.0); spec *= 0.4 + 1.2 * abs(sn_noise(p * 21.0, 4)); }
  if (m == 6) { tex = select(5.0, 1.0, min(abs(p.x / 0.28 - round(p.x / 0.28)), abs(p.z / 0.195 - round(p.z / 0.195))) > 0.045); T = 255.0; }
  let R0 = vec3f(station_sent(S.um.x * gc, m), station_sent(S.um.y * gc, m), station_sent(S.um.z * gc, m)); let R = min(R0 * tex, vec3f(1.0)); let sun = heat(5772.0 * gc) * (6.8e-5 * S.light / 3.14159265); let shine = select(vec3f(0.6), R, m == 5);
  var I = sun * (R * (max(mu, 0.0) * s + 0.05 * ao * (1.0 + g.x * L.x)) + spec * shine) + (1.0 - R) * heat(T * gc) * (0.6 + 0.4 * ao);
  if (m == 8) { I += heat(2400.0 * gc) * (1e-9 * S.light * 3e4) * select(vec3f(0.0), vec3f(1.0), R0 > vec3f(0.3)); }
  return vec4f(I / (gc * gc * gc), 1.0);
}
