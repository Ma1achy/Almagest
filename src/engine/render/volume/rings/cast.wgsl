// source: cloud/ringed-giants scene.py; planet radii, on the axes of the planet
struct Ring {
  r0: f32, wide: f32, across: u32, kind: u32,
  part: vec4f,
  law: vec4f,
  dust: vec3f, haze: f32,
  glow: vec3f, age: f32,
  turn: vec2f,
  means: u32, edge: u32, shine: u32, back: u32,
  row: u32,
}
const RING_SHINE_ACROSS: u32 = 8u;
const RING_SHINE_DOWN: u32 = 15u;

fn ring_texel(i: u32) -> vec4f { return volume_store[i]; }
// source: kinds/cosmos/ring/sheets/rows.ts, how much of the sheet has come, 0 to 1
fn ring_come(row: u32) -> f32 { return ring_texel(row + 5u).w; }
fn ring_load(row: u32) -> Ring {
  let size = ring_texel(row);
  let dust = ring_texel(row + 3u);
  let glow = ring_texel(row + 4u);
  let at = bitcast<vec4u>(ring_texel(row + 6u));
  return Ring(size.x, size.y, u32(size.z), u32(size.w), ring_texel(row + 1u), ring_texel(row + 2u), dust.xyz, dust.w, glow.xyz, glow.w,
    ring_texel(row + 5u).xy, at.x, at.y, at.z, at.w, row);
}
fn sq(x: f32) -> f32 { return x * x; }

struct RingRow { a: vec4f, b: vec4f }
struct RingWindow { mid: f32, reach: f32, share: f32 }
fn ring_within(x: f32) -> f32 { let t = clamp(x, -1.0, 1.0); return 0.5 + t * (1.0 - 0.5 * abs(t)); }
// source: OURS, a tent and no box: a ringlet thinner than a pixel is shared between the pixels beside it, and its rim does not step
fn ring_window(mid: f32, wide: f32, across: f32) -> RingWindow {
  let reach = max(wide, 1.0);
  return RingWindow(mid, reach, ring_within((across - mid) / reach) - ring_within(-mid / reach));
}
fn ring_mean(first: u32, across: u32, window: RingWindow) -> RingRow {
  let l = u32(clamp(floor(log2(window.reach)) - 1.0, 0.0, log2(f32(across))));
  let k = exp2(-f32(l));
  let mid = window.mid * k;
  let reach = window.reach * k;
  let row = first + 2u * (2u * across - ((2u * across) >> l));
  var o = RingRow();
  var before = ring_within((floor(max(mid - reach, 0.0)) - mid) / reach);
  for (var i = u32(max(mid - reach, 0.0)); f32(i) < mid + reach && i < (across >> l); i++) {
    let through = ring_within((f32(i) + 1.0 - mid) / reach);
    let part = through - before;
    before = through;
    o.a += part * ring_texel(row + 2u * i);
    o.b += part * ring_texel(row + 2u * i + 1u);
  }
  return o;
}
fn ring_span(R: Ring, r: f32, w: f32) -> RingWindow {
  let fine = f32(R.across) / R.wide;
  return ring_window((r - R.r0) * fine, w * fine, f32(R.across));
}
fn ring_hash(i: i32, j: i32, s: i32) -> f32 {
  var n = bitcast<u32>(i * 374761393 + j * 668265263 + s * 1442695041);
  n = (n ^ (n >> 13u)) * 1274126177u;
  return f32(n ^ (n >> 16u)) / 4294967295.0;
}
fn ring_noise(x: f32, y: f32, s: i32, wrap: i32) -> f32 {
  let i = i32(floor(x));
  let j = i32(floor(y));
  var f = x - floor(x);
  var g = y - floor(y);
  f = f * f * f * (f * (6.0 * f - 15.0) + 10.0);
  g = g * g * g * (g * (6.0 * g - 15.0) + 10.0);
  var a = i;
  var b = i + 1;
  if (wrap > 0) { a = ((i % wrap) + wrap) % wrap; b = (((i + 1) % wrap) + wrap) % wrap; }
  return mix(mix(ring_hash(a, j, s), ring_hash(b, j, s), f), mix(ring_hash(a, j + 1, s), ring_hash(b, j + 1, s), f), g) * 2.0 - 1.0;
}
fn ring_round(R: Ring, r: f32, phi: f32, w: f32) -> vec2f {
  let at = R.part.x;
  if (R.kind == 1u && r > at - 0.02 && r < at + 0.02) {
    var k = 0.0; var q = 0.0; var a = 1.0; var n = 7;
    for (var o = 0; o < 5; o++) {
      k += a * ring_noise(phi / 6.2831853 * f32(n), 3.5, 11 + o, n);
      q += a * ring_noise(phi / 6.2831853 * f32(n) * 5.0, 1.5, 31 + o, n * 5);
      a *= 0.62; n *= 2;
    }
    return vec2f(r - 0.0011 * k - 0.0006 * sin(phi * 3.0 + 1.0), exp(0.75 * q));
  }
  if (R.kind == 2u && r > at * (1.0 - R.part.y) - 0.01 - w) {
    let c = cos(phi - 0.6);
    let a = at * (1.0 - R.part.y * c);
    let f = 1.0 - R.part.z * c;
    return vec2f(select(r + 0.05 + 2.0 * w / f, at + (r - a) / f, abs(r - a) < 0.01 + w), 1.0 / f);
  }
  if (R.kind == 3u && abs(r - at) < 6.0 * R.part.y) {
    let d = fract(phi / 6.2831853) * 360.0;
    var f = 1.0;
    for (var i = 0u; i < 5u; i++) {
      let g = array<vec3f, 5>(vec3f(251.9, 4.8, 24.0), vec3f(261.8, 1.6, 25.0), vec3f(266.2, 1.1, 22.0), vec3f(276.6, 2.0, 15.0), vec3f(285.5, 0.7, 9.0))[i];
      let x = (d - g.x) / g.y;
      if (abs(x) < 3.0) { f += g.z * exp(-sq(x * x * x) * 0.7) * exp(0.45 * ring_noise(d * 1.1, 0.5, 5, 0) + 0.4 * ring_noise(d * 2.9, 0.5, 6, 0) + 0.35 * ring_noise(d * 7.0, 0.5, 7, 0)); }
    }
    return vec2f(r - 0.12 * R.part.y * sin(phi * 42.0), f);
  }
  return vec2f(r, 1.0);
}
fn ring_clumps(r: f32, phi: f32, w: f32, t: f32) -> f32 {
  let om = pow(r, -1.5);
  var s = 0.0;
  var a = 1.0;
  var L = 0.16;
  var age = t;
  for (var k = 0; k < 9; k++) {
    if (L < 1.2 * w) { break; }
    let wrap = max(6, i32(6.2831853 * 2.0 / (L * (5.5 + 2.0 * f32(k)))));
    let ps = (phi - age * (om - 0.35)) / 6.2831853 * f32(wrap);
    var v = ring_noise(ps + 13.7 * f32(k), r / L, 71 + k, wrap);
    if (k % 3 == 1) { v = 0.55 - 1.5 * abs(v); }
    s += a * v * min(1.0, L / (1.2 * w) - 1.0);
    a *= 0.86; L *= 0.58; age *= 0.62;
  }
  for (var k = 0; k < 3; k++) {
    let l = array<f32, 3>(0.021, 0.0095, 0.0042)[k];
    if (l < 1.2 * w) { break; }
    let wrap = i32(6.2831853 * 1.9 / (l * 4.0));
    let x = (phi - 2.2 * (om - 0.35)) / 6.2831853 * f32(wrap);
    let y = r / l;
    let i = i32(floor(x));
    let j = i32(floor(y));
    var v = 0.0;
    for (var m = 0; m < 9; m++) {
      let a_ = i + m % 3 - 1;
      let b_ = j + m / 3 - 1;
      let c = ((a_ % wrap) + wrap) % wrap;
      let q = ring_hash(c, b_, 131 + k);
      if (q < 0.62) { continue; }
      let dx = x - f32(a_) - ring_hash(c, b_, 141 + k);
      let dy = y - f32(b_) - ring_hash(c, b_, 151 + k);
      let g = 0.10 + 0.28 * sq(ring_hash(c, b_, 161 + k));
      v += (q - 0.5) * 2.4 * exp(-(sq(dx + 0.5 * dy) + dy * dy) / (g * g));
    }
    s += 2.4 * v * min(1.0, l / (1.2 * w) - 1.0);
  }
  for (var k = 0; k < 26; k++) {
    let d = r - (1.5 + 1.15 * ring_hash(k, 1, 5));
    let h = 0.006 + 0.013 * sq(ring_hash(k, 2, 5));
    if (abs(d) > 7.0 * h) { continue; }
    let f = fract((phi - 6.2831853 * ring_hash(k, 3, 5) + 9.42477796) / 6.2831853) * 6.2831853 - 3.14159265;
    let wide = max(h, 0.7 * w);
    let drawn = 0.35 + 0.9 * ring_hash(k, 4, 5);
    let q = d + 0.5 * h * tanh(f / 0.05) + 0.028 * h / 0.01 * f * 0.3;
    s += min(1.0, h / wide) * (3.0 * exp(-sq(q / wide) - abs(f) / drawn) - 1.5 * exp(-sq((q - 2.4 * wide * sign(f)) / (1.1 * wide)) - abs(f) / (0.6 * drawn)) + 1.6 * exp(-sq(d / (1.4 * wide)) - sq(f * r / (2.2 * wide))));
  }
  return s;
}
fn ring_stretched(R: Ring, w: f32, stretch: f32) -> f32 { return select(w, w * stretch, R.kind == 2u); }
fn ring_way(R: Ring, x: f32, y: f32) -> f32 { return atan2(y * R.turn.x - x * R.turn.y, x * R.turn.x + y * R.turn.y); }

fn ring_passed(R: Ring, sun: u32, at: vec3f, s: vec3f, foot: f32, starWide: f32) -> f32 {
  let t = -at.z / select(s.z, 1e-6, abs(s.z) < 1e-6);
  if (t <= 0.0 || sun > 3u) { return 1.0; }
  let q = at.xy + t * s.xy;
  let r = length(q);
  let along = abs(dot(q, s.xy)) / r;
  let ms = max(abs(s.z), 1e-4);
  let w = sqrt(0.5 * sq(foot * along / ms) + sq(1.6 * starWide * t * sqrt(sq(along / ms) + 1.0)));
  let phi = ring_way(R, q.x, q.y);
  let turned = ring_round(R, r, phi, w);
  let span = ring_span(R, turned.x, ring_stretched(R, w, turned.y));
  if (span.share <= 0.0) { return 1.0; }
  let means = ring_mean(R.means, R.across, span);
  var g = turned.y;
  if (R.kind == 4u) { g *= exp(1.25 * ring_clumps(r, phi, w, R.age) - 1.0); }
  return mix(1.0, pow(max(means.b[sun] + 1.0 - span.share, 1e-9), g), ring_come(R.row));
}
fn ring_back(R: Ring, n: vec3f, s: vec3f) -> vec3f {
  if (R.back == 0u) { return vec3f(0.0); }
  let hour = acos(clamp(dot(n.xy, s.xy) / max(length(n.xy) * length(s.xy), 1e-9), -1.0, 1.0)) / 3.14159265;
  let q = vec2f(hour * (f32(RING_SHINE_ACROSS) - 1.001), clamp(asin(clamp(n.z, -1.0, 1.0)) / 3.14159265 + 0.5, 0.0, 1.0) * (f32(RING_SHINE_DOWN) - 1.001));
  let i = vec2u(q);
  // source: OURS, level at each hour, so that both halves of the night meet without a crease
  let f = vec2f(smoothstep(0.0, 1.0, fract(q.x)), fract(q.y));
  let at = R.back + RING_SHINE_ACROSS * i.y + i.x;
  return ring_come(R.row) * mix(mix(ring_texel(at).rgb, ring_texel(at + 1u).rgb, f.x), mix(ring_texel(at + RING_SHINE_ACROSS).rgb, ring_texel(at + RING_SHINE_ACROSS + 1u).rgb, f.x), f.y);
}
