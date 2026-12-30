// source: cloud/ringed-giants scene.py; planet radii
// #import ../../../engine/render/picture/ring-law.wgsl
struct Ring {
  pole: vec3f, ball: u32,
  east: vec3f, kind: u32,
  r0: f32, wide: f32, across: u32, thick: f32,
  part: vec4f,
  law: vec4f,
  dust: vec3f, haze: f32,
  glow: vec3f, age: f32,
  means: u32, edge: u32, shine: u32, gap: u32,
  looks: array<vec4u, 2>,
  near: vec4f,
  near_at: vec4u,
  near_looks: array<vec4u, 2>,
}
struct Tilt {
  pole: vec3f, ball: u32,
  east: vec3f, seed: u32,
  a0: f32, da: f32, rows: u32, first: u32,
  way: f32, spin: f32, inv: f32, pad: f32,
}
struct Rings { count: u32, first: u32, tilted: u32, firstSun: u32, list: array<Ring, 3>, tilts: array<Tilt, 4> }
@group(0) @binding(17) var<uniform> rings: Rings;

struct RingHit { t: f32, light: vec3f, pass_on: f32 }
const RING_HITS = 11u;
var<private> ring_hits: array<RingHit, 11>;
var<private> ring_many: u32;
var<private> rings_left: u32;
var<private> ring_pixel: f32;

fn ring_texel(i: u32) -> vec4f { return table_texel(rings.first, i); }
struct RingNear { span: vec4f, part: f32 }
fn ring_near(R: Ring, r: f32, w: f32) -> RingNear {
  if (R.near_at.x == 0u) { return RingNear(vec4f(0.0), 0.0); }
  let n = f32(R.near_at.x);
  let mid = (r - R.near.x) / R.near.y * n;
  let wide = max(w / R.near.y * n, 1.0);
  let part = clamp(2.0 - w * f32(R.across) / R.wide, 0.0, 1.0) * clamp((min(mid, n - mid) - 0.5 * wide) / (0.04 * n), 0.0, 1.0);
  return RingNear(vec4f(mid - 0.5 * wide, mid + 0.5 * wide, 1.0, wide), part);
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
fn ring_round(R: Ring, r: f32, phi: f32) -> vec2f {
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
  if (R.kind == 2u && r > at - 0.02) {
    let c = cos(phi - 0.6);
    let a = at * (1.0 - R.part.y * c);
    let f = 1.0 - R.part.z * c;
    return vec2f(select(r + 0.05, at + (r - a) / f, abs(r - a) < 0.01), 1.0 / f);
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

struct RingSeen { pass_on: f32, light: vec3f }
const FORM_FAR = 0.0045;
fn form_part(w: f32) -> f32 { return clamp((FORM_FAR - w) / 0.0015, 0.0, 1.0); }
fn ring_formed(R: Ring, r: f32, phi: f32, w: f32) -> RingForm {
  if (R.kind != 1u || w >= FORM_FAR) { return RingForm(0.0, 0.0, 0.0, 0.0); }
  let o = ring_form(RingAt(r * RING_KM, 0.0, phi, 0.0), w * RING_KM);
  let k = form_part(w);
  return RingForm(o.shift * k, o.deep * k, o.high, o.dust * k);
}
fn ring_light(R: Ring, sun: u32, x: f32, y: f32, v: vec3f, s: vec3f, w: f32, form: RingForm) -> RingSeen {
  let r = length(vec2f(x, y));
  let phi = atan2(y, x);
  let mu = clamp(abs(v.z), RING_LOW, 1.0);
  let front = v.z * s.z > 0.0;
  let turned = ring_round(R, r, phi);
  let g = turned.y * exp(form.deep);
  let at = turned.x + form.shift / RING_KM;
  let k = R.looks[sun];
  let span = ring_span(R.across, R.r0, R.wide, at, w);
  if (span.z <= 0.0 || k.w == 0u) { return RingSeen(1.0, vec3f(0.0)); }
  var rows = ring_rungs(k, R.gap, R.across, span, mu);
  rows.a.x += 1.0 - span.z;
  let near = ring_near(R, at, w);
  if (near.part > 0.0) {
    let fine = ring_rungs(R.near_looks[sun], R.near_at.z, R.near_at.x, near.span, mu);
    rows = RingRow(mix(rows.a, fine.a, near.part), mix(rows.b, fine.b, near.part));
  }
  let a = rows.a;
  let b = rows.b;
  let c = dot(v, s);
  let whole = a.x;
  var T = whole;
  var light = a.yzw * ring_stones(R.law.xyz, c) + R.dust * b.x * ring_dust(c) + b.yzw;
  if (R.kind == 1u && (form.high != 0.0 || (abs(s.z) < 0.12 && form_tall(r * RING_KM))) && w < FORM_FAR) { light *= mix(1.0, ring_relief(r * RING_KM, phi, w * RING_KM, s, form.high), form_part(w)); }
  if (g != 1.0) {
    T = pow(max(T, 1e-9), g);
    light *= select(g, (1.0 - T) / max(1.0 - whole, 1e-9), whole < 1.0 - 1e-6);
  }
  if (R.kind == 4u) {
    let more = exp(1.25 * ring_clumps(r, phi, w, R.age) - 1.0);
    let T1 = pow(max(T, 1e-6), more);
    light *= min(select(more * T1 / max(T, 1e-6), (1.0 - T1) / max(1.0 - T, 1e-6), front), 6.0);
    T = T1;
  }
  let lean = ring_mean(R.means, R.across, span.x, span.y, span.w).a.w;
  if (lean > 0.0) {
    let angle = atan2((x * v.y - y * v.x) / r, (x * v.x + y * v.y) / r) - 1.18682389;
    let m = lean * cos(2.0 * angle) * min(1.0, 0.45 / max(mu, 0.2));
    light *= 1.0 + 0.22 * m * select(-1.0, 1.0, front);
    T = pow(max(T, 1e-9), 1.0 + 0.3 * m);
  }
  if (form.dust > 0.0) {
    let e = exp(-form.dust * (1.0 / mu + 1.0 / max(abs(s.z), 0.02)));
    let more = (1.0 - exp(-form.dust / mu)) * ring_dust(c) / 4.0 * 0.9 * select(0.5 * T, 1.0, front);
    light = light * e + more;
    T *= exp(-form.dust / mu);
  }
  return RingSeen(T, light);
}

fn ring_moons(body: u32, at: vec3f, s: vec3f, width: f32) -> f32 {
  var o = 1.0;
  for (var j = 0u; j < view.balls; j++) {
    if (j == body || balls[j].star > 0.5) { continue; }
    let m = pairs[body * view.balls + j];
    o *= ring_moon_share(m.xyz - at, m.w, s, width);
  }
  return o;
}
fn ring_shone(R: Ring, x: f32, from_noon: f32, north: bool) -> vec3f {
  let p = vec2f(clamp(from_noon / 3.14159265, 0.0, 1.0) * 17.999, clamp(x, 0.0, 1.0) * 12.999);
  let i = vec2u(p);
  let f = fract(p);
  let at = R.shine + select(266u, 0u, north) + i.y * 19u + i.x;
  return mix(mix(ring_texel(at).rgb, ring_texel(at + 1u).rgb, f.x), mix(ring_texel(at + 19u).rgb, ring_texel(at + 20u).rgb, f.x), f.y);
}
fn ring_side(R: Ring) -> vec3f { return cross(R.east, R.pole); }
fn ring_axes(R: Ring, v: vec3f) -> vec3f { return vec3f(dot(v, R.east), dot(v, ring_side(R)), dot(v, R.pole)); }

fn rings_shade(p: BodyPoint, src: u32, bare: Lit) -> Lit {
  var l = bare;
  if (balls[sources[src].body].star < 0.5) { return l; }
  let sun = src - rings.firstSun;
  for (var k = 0u; k < rings.count; k++) {
    let R = rings.list[k];
    let b = balls[R.ball];
    if (b.id != p.body || sun > 3u || all(l.light == vec3f(0.0))) { continue; }
    let at = ring_axes(R, p.normal * (1.0 + p.rise / b.radius));
    let s = ring_axes(R, l.dir);
    let t = -at.z / select(s.z, 1e-6, abs(s.z) < 1e-6);
    if (t <= 0.0) { continue; }
    let q = at.xy + t * s.xy;
    let r = length(q);
    let ra = abs(dot(q, s.xy)) / r;
    let ms = max(abs(s.z), 1e-4);
    let eye = b.dir * (b.dist / b.radius) + p.normal * (1.0 + p.rise / b.radius);
    let far = length(eye);
    let w = sqrt(0.5 * sq(ring_pixel * far / max(-dot(p.normal, eye) / far, 0.15) * ra / ms) + sq(1.6 * l.width * t * sqrt(sq(ra / ms) + 1.0)));
    let turned = ring_round(R, r, atan2(q.y, q.x));
    let span = ring_span(R.across, R.r0, R.wide, turned.x, w);
    if (span.z <= 0.0) { continue; }
    let means = ring_mean(R.means, R.across, span.x, span.y, span.w);
    var g = turned.y;
    if (R.kind == 4u) { g *= exp(1.25 * ring_clumps(r, atan2(q.y, q.x), w, R.age) - 1.0); }
    let passed = pow(max(means.b[sun] + 1.0 - span.z, 1e-9), g);
    l.light *= passed;
    l.share *= passed;
  }
  for (var k = 0u; k < rings.tilted; k++) {
    let T = rings.tilts[k];
    if (balls[T.ball].id != p.body || all(l.light == vec3f(0.0))) { continue; }
    let passed = exp(-tilt_depth(T.ball, tilt_axes(T, p.normal * (1.002 + p.rise / balls[T.ball].radius)), tilt_axes(T, l.dir)));
    l.light *= passed;
    l.share *= passed;
    break;
  }
  return l;
}

fn rings_meet(d: vec3f, p: vec2f, len: f32, pixel: f32) {
  rings_left = 0u;
  ring_many = rings.count;
  ring_pixel = pixel;
  for (var k = 0u; k < rings.count; k++) {
    let R = rings.list[k];
    let b = balls[R.ball];
    ring_hits[k].t = 0.0;
    let down = dot(R.pole, d);
    if (abs(down) < 1e-6) { continue; }
    let t = b.dist * dot(R.pole, b.dir) / down;
    if (t <= 0.0) { continue; }
    var m = cross(d, b.dir);
    if (b.ahead > 0.5) {
      let c = vec3f(b.at, -1.0);
      let o = p - b.at;
      m = vec3f(-o.y, o.x, o.x * c.y - o.y * c.x) / (len * length(c));
    }
    let at = b.dist / down * cross(R.pole, m);
    let r = length(at) / b.radius;
    let q = ring_axes(R, at / b.radius);
    let v = ring_axes(R, -d);
    let mu = max(abs(v.z), 1e-4);
    let ra = dot(q.xy, v.xy) / max(r * length(v.xy), 1e-9);
    let w = pixel * t / b.radius * sqrt(max(sq(ra / mu) + 1.0 - ra * ra, 0.0));
    if (r + w < R.r0 - 0.02 || r - w > R.r0 + R.wide + 0.02) { continue; }
    let form = ring_formed(R, r, atan2(q.y, q.x), w);
    var pass_on = 1.0;
    var sum = vec3f(0.0);
    for (var s = 0u; s < 2u && s + rings.firstSun < view.sources; s++) {
      let src = s + rings.firstSun;
      if (balls[sources[src].body].star < 0.5) { break; }
      let star = pairs[b.id * view.balls + sources[src].body];
      let to = star.xyz - at;
      let far = length(to);
      let way = to / far;
      let near = KM_PER_AU / far;
      let to_sun = ring_axes(R, way);
      let seen = ring_light(R, s, q.x, q.y, v, to_sun, w, form);
      pass_on = seen.pass_on;
      var got = seen.light * ring_eclipse(R.edge, R.law.w, R.haze, vec3f(q.xy, 0.0), to_sun, star.w / far) * ring_moons(b.id, at, way, star.w / far);
      if (s == 0u) {
        let at = r + select(0.0, form.shift / RING_KM, form_tall(r * RING_KM));
        let span = ring_span(R.across, R.r0, R.wide, at, w);
        if (span.z > 0.0) {
          var sent = ring_mean(R.means, R.across, span.x, span.y, span.w).a.rgb;
          let near = ring_near(R, at, w);
          if (near.part > 0.0) { sent = mix(sent, ring_mean(R.near_at.y, R.near_at.x, near.span.x, near.span.y, near.span.w).a.rgb, near.part); }
          got += 0.45 * sent * ring_shone(R, (r - R.r0) / R.wide, acos(clamp(dot(q.xy, to_sun.xy) / max(r * length(to_sun.xy), 1e-9), -1.0, 1.0)), v.z > 0.0);
        }
      }
      sum += got * sources[src].flux * near * near / 3.14159265;
    }
    if (pass_on >= 1.0 && all(sum <= vec3f(0.0))) { continue; }
    ring_hits[k] = RingHit(t, sum + R.glow * (1.0 - pass_on), pass_on);
    rings_left += 1u;
  }
  if (rings.tilted > 0u) { tilts_meet(d, p, len, pixel); }
}

fn ring_limit(b: Ball, d: vec3f, p: vec2f, len: f32) -> f32 {
  let c = dot(d, b.dir);
  var half2 = (c - b.cos_a) * (c + b.cos_a);
  if (b.ahead > 0.5 && b.sin_a < 0.7) {
    let o = p - b.at;
    let m = vec3f(-o.y, o.x, o.x * b.at.y - o.y * b.at.x);
    let off = length(m) / (len * length(vec3f(b.at, -1.0)));
    half2 = (b.sin_a - off) * (b.sin_a + off);
  }
  if (c > 0.0 && half2 > 0.0) { return b.power / (b.dist * (c + sqrt(half2))); }
  return b.dist;
}

fn rings_upto(limit: f32, light: ptr<function, vec3f>, through: ptr<function, vec3f>, dist: ptr<function, f32>) {
  for (var turn = 0u; turn < ring_many; turn++) {
    var next = 0u;
    var t = limit;
    var found = false;
    for (var k = 0u; k < ring_many; k++) { if (ring_hits[k].t > 0.0 && ring_hits[k].t < t) { t = ring_hits[k].t; next = k; found = true; } }
    if (!found) { return; }
    *light += *through * ring_hits[next].light;
    *through *= ring_hits[next].pass_on;
    if (*dist == 0.0 && ring_hits[next].pass_on < 0.98) { *dist = t; }
    ring_hits[next].t = 0.0;
    rings_left -= 1u;
  }
}
