// Remnants by element: tools/objects/elements/march.cpp, kinds 0 (core collapse) and 1 (Type Ia), line by line.
// Own rows: 0 Rr/Rb, shocked share, plume, jets; 1 lop, rows of the table, kind; 2, 3 which coasting columns shine and how;
// 4 axis; 5 kick; 6 offset of the noise; 8 on: the table, 4 rows a line: light of each column by layer coordinate.
const DB_COLUMNS: u32 = 14u;
fn db_hash(q: vec3i, s: u32) -> u32 {
  var h = bitcast<u32>(q.x) * 0x8da6b343u + bitcast<u32>(q.y) * 0xd8163841u + bitcast<u32>(q.z) * 0xcb1ab31fu + s * 0x9E3779B1u;
  h = (h ^ (h >> 16u)) * 0x7feb352du;
  h = (h ^ (h >> 15u)) * 0x846ca68bu;
  return h ^ (h >> 16u);
}
fn db_corner(h: u32, d: vec3f) -> f32 {
  let q = (h >> 2u) % 3u;
  let g = select(d.x, d.y, q == 2u);
  let e = select(d.z, d.y, q == 0u);
  return select(g, -g, (h & 1u) != 0u) + select(e, -e, (h & 2u) != 0u);
}
// Gradient noise, rms about 0.27.
fn db_noise(p: vec3f, s: u32) -> f32 {
  let f = floor(p);
  let x = p - f;
  let i = vec3i(f);
  let w = x * x * x * (x * (x * 6.0 - 15.0) + 10.0);
  var v: array<f32, 8>;
  for (var k = 0u; k < 8u; k++) {
    let o = vec3u(k & 1u, (k >> 1u) & 1u, k >> 2u);
    v[k] = db_corner(db_hash(i + vec3i(o), s), x - vec3f(o));
  }
  let a = mix(vec4f(v[0], v[1], v[2], v[3]), vec4f(v[4], v[5], v[6], v[7]), w.z);
  let b = mix(a.xy, a.zw, w.y);
  return mix(b.x, b.y, w.x);
}
// rms 1
fn db_fbm(p0: vec3f, s: u32, oct: u32, gain: f32) -> f32 {
  var p = p0;
  var a = 1.0;
  var t = 0.0;
  var n = 0.0;
  for (var o = 0u; o < oct; o++) { t += a * db_noise(p, s + 101u * o); n += a * a; a *= gain; p = p * 2.07 + vec3f(1.7, 9.2, 3.1); }
  return t / (0.27 * sqrt(n));
}
fn db_ridge(p0: vec3f, s: u32, oct: u32) -> f32 {
  var p = p0;
  var a = 1.0;
  var t = 0.0;
  var n = 0.0;
  for (var o = 0u; o < oct; o++) { let r = 1.0 - min(1.0, 3.0 * abs(db_noise(p, s + 131u * o))); t += a * r * r; n += a; a *= 0.6; p = p * 2.1 + vec3f(3.3, 7.9, 1.3); }
  return t / n;
}
fn db_pow(x: f32, y: f32) -> f32 { return pow(max(x, 0.0), y); }
fn db_light(p: vec3f, ds: f32) {
  let r = length(p);
  if (r > 1.1) { return; }
  let h0 = st_own(0u);
  let h1 = st_own(1u);
  let axis = st_own(4u).xyz;
  let kick = st_own(5u).xyz;
  let off = st_own(6u).xyz;
  let seed = st_seed();
  let ia = h1.z > 0.5;
  let d = p / max(r, 1e-6);
  let w = vec3f(db_fbm(p * 2.6 + off, seed + 1u, 4u, 0.55), db_fbm(p * 2.6 + off, seed + 2u, 4u, 0.55), db_fbm(p * 2.6 + off, seed + 3u, 4u, 0.55));
  let big = db_fbm(d * 1.5 + off, seed + 4u, 3u, 0.55);
  let lop = 1.0 + h1.x * dot(d, kick);
  let rb = 1.0 - 0.02 + select(0.02, 0.012, ia) * db_fbm(d * 2.2 + off, seed + 5u, 6u, 0.5);
  if (r > rb) { return; }
  let r1 = h0.x * (1.0 + 0.05 * big + 0.5 * h1.x * dot(d, kick));
  // Fingers: the edge of the debris reaches out in narrow plumes and falls back between them.
  let fing = db_fbm(d * select(6.0, 9.0, ia) + w * 0.10 + off, seed + 6u, 5u, 0.6);
  let rc = min(rb - 0.015, select(0.84, 0.90, ia) * rb * (1.0 + 0.045 * fing + 0.02 * big));
  if (r > rc) {
    let x = (r - rc) / max(rb - rc, 1e-3);
    st_out[14] += ds * (0.35 + 0.65 * x) * exp(0.6 * w.x + 0.3 * db_fbm(p * 7.0 + off, seed + 23u, 4u, 0.55));
    st_out[15] += ds * exp(-(rb - r) / 0.006) * (0.15 + 0.85 * db_pow(abs(dot(d, axis)), 3.0)) * exp(0.35 * db_fbm(d * 4.0 + off, seed + 9u, 4u, 0.55));
    let t = (rb - r) / 0.007;
    let x0 = dot(d, kick) + 0.45 * db_fbm(d * 1.6 + off, seed + 21u, 5u, 0.6);
    st_out[16] += ds * exp(-t) * exp(4.5 * min(x0 - 0.9, 0.6)) * exp(0.5 * db_fbm(d * 9.0 + off, seed + 22u, 4u, 0.55));
    return;
  }
  let hot = r > r1;
  var m = select(h0.y + (1.0 - h0.y) * (1.0 - db_pow(r / r1, 3.0)), h0.y * (rc - r) / max(rc - r1, 1e-3), hot);
  // Overturn: plumes carry deep gas outwards. Only the layer coordinate moves.
  let pl = db_fbm(d * select(2.1, 3.4, ia) + w * 0.12 + off, seed + 7u, 4u, 0.5);
  m += h0.z * (smoothstep(0.45, 1.25, pl) * (1.0 - m) - 0.35 * smoothstep(0.2, 1.5, -pl) * m) * select(0.7, 1.0, hot) + 0.05 * w.y * m * (1.0 - m) * 4.0;
  let jet = h0.w * smoothstep(0.90, 0.985, abs(dot(d, kick)));
  m = m + jet * (0.93 - m) * smoothstep(0.3, 0.8, r);
  let cell = db_ridge(p * 3.3 + w * 0.16 + off, seed + 8u, 3u);
  let fine = db_fbm(p * 11.0 + w * 0.5 + off, seed + 12u, 6u, 0.68);
  var n: f32;
  var knot = 0.0;
  if (hot) {
    n = exp(0.75 * fine - 0.28) * select(0.16 + 2.6 * cell * cell, 0.55 + 0.9 * cell, ia) * lop;
    n *= 0.45 + 0.55 * exp(-(r - r1) / (0.25 * (rc - r1))) + 0.35 * smoothstep(0.6, 1.0, (r - r1) / (rc - r1));
    knot = smoothstep(1.2, 2.6, db_fbm(p * 19.0 + off, seed + 15u, 4u, 0.75) + 0.8 * cell);
  } else {
    n = select(0.25 + 1.7 * cell * cell, 0.8, ia) * exp(0.4 * fine) * 0.45;
  }
  let x = clamp(m, 0.0, 1.0) * (h1.y - 1.0);
  let i = min(u32(h1.y) - 2u, u32(x));
  let f = x - f32(i);
  // First half of the channels: shocked. The other half: debris still coasting (its own table columns).
  for (var c = 0u; c < DB_COLUMNS; c++) {
    let e = mix(st_own(8u + 4u * i + c / 4u)[c % 4u], st_own(12u + 4u * i + c / 4u)[c % 4u], f);
    if (c < 7u) { if (hot) { st_out[c] += ds * e * n * n; } continue; }
    let how = st_own(2u + (c - 7u) / 4u)[(c - 7u) % 4u];
    if (how > 0.0) { if (hot) { st_out[c] += ds * e * how * knot * n * n * 6.0; } }
    if (how < 0.0) { st_out[c] += ds * e * n; }
  }
}
fn st_look(o: vec3f, d: vec3f, a: f32, b: f32, px: f32, jitter: f32) {
  // The old march took 260 looks however long the way; here a frame takes fewer, and the frames of a view at rest shift them.
  let n = st_steps();
  let ds = (b - a) / n;
  for (var i = 0.0; i < n; i += 1.0) { db_light(o + (a + (i + jitter) * ds) * d, ds); }
}
