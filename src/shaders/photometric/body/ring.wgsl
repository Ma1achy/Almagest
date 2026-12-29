// Rings in the body trace (src/photometric/body/ring.ts puts this in): scene.py of cloud/ringed-giants. Lengths in the planet's equatorial radii about its middle, light over
// that of a white matt face turned to the sun. A place on the ring is on the ring's own axes: `east`, the way from it to growing longitudes, the pole.
struct Ring {
  pole: vec3f, ball: u32,
  east: vec3f, kind: u32,       // what goes round it: rings/systems.ts, Kind
  r0: f32, wide: f32, across: u32, thick: f32,   // inner end, width, stretches of its rows, least cosine
  part: vec4f,                  // numbers of its kind
  law: vec4f,                   // of its stones: scale, power, surge; the planet's equator over its polar radius
  dust: vec3f, haze: f32,       // colour of its dust; scale height of the planet's air
  glow: vec3f, age: f32,        // light of its own warmth; how long debris has been drawn out
  means: u32, edge: u32, shine: u32, gap: u32,   // first texels of its rows (rings/table.ts common), of the planet's edge, of the planet's light on it; texels from one rung's rows to the next
  looks: array<vec4u, 2>,       // for each of the two strongest suns: first texel, first rung, rungs a step, steps (0: none)
  // A window of finer rows about the place that the eye is near to: inner end, width; stretches (0: none), first texel of what every height shares, texels from rung to rung; its looks.
  near: vec4f,
  near_at: vec4u,
  near_looks: array<vec4u, 2>,
}
// One that need not lie flat (body/ring-tilted.wgsl).
struct Tilt {
  pole: vec3f, ball: u32,
  east: vec3f, seed: u32,                       // toward the side where the pole of the planet's orbit lies
  a0: f32, da: f32, rows: u32, first: u32,      // its inner end, step from row to row, rows, first texel
  way: f32, spin: f32, inv: f32, pad: f32,      // 1 with the planet's turn, -1 against it; how far its bunches have gone round; the planet's equator over its polar radius
}
// A cloud of debris (body/ring-debris.wgsl): inner end, step of its radii; how many (0: none), first texel; turn of its map; colours; the greatest glow.
struct Debris { pole: vec3f, ball: u32, east: vec3f, pad: u32, a0: f32, da: f32, rows: u32, first: u32, stones: vec3f, spin: f32, dust: vec3f, inv: f32, glow: f32, pad1: f32, pad2: f32, pad3: f32 }
struct Rings { count: u32, first: u32, tilted: u32, pad: u32, list: array<Ring, 3>, tilts: array<Tilt, 4>, debris: Debris, ice: Icy }
@group(0) @binding(17) var<uniform> rings: Rings;

const RING_RUNGS = 32.0;
const RING_LOW = 0.004;
struct RingHit { t: f32, light: vec3f, pass_on: f32 }
const RING_HITS = 12u;
var<private> ring_hits: array<RingHit, 12>;
var<private> ring_many: u32;     // of them in use: a place for each flat ring, then what the ray meets of the tilted
var<private> rings_left: u32;
var<private> ring_pixel: f32;

fn ring_texel(i: u32) -> vec4f { return table_texel(rings.first, i); }
fn ring_rung(j: f32) -> f32 { return RING_LOW * pow(1.0 / RING_LOW, min(j / RING_RUNGS, 1.0)); }
fn sq(x: f32) -> f32 { return x * x; }

struct RingRow { a: vec4f, b: vec4f }
// The mean of a run of rows over the stretches from `a` to `b`, by a width of `w` of them: each row half as fine as the one before, so four or five reads do for any width.
fn ring_mean(first: u32, across: u32, a: f32, b: f32, w: f32) -> RingRow {
  let l = u32(clamp(floor(log2(max(b - a, 1.0))) - 1.0, 0.0, log2(f32(across))));
  let k = exp2(-f32(l));
  let lo = a * k;
  let hi = b * k;
  let row = first + 2u * (2u * across - ((2u * across) >> l));
  var o = RingRow();
  for (var i = u32(lo); f32(i) < hi && i < (across >> l); i++) {
    let part = min(hi, f32(i) + 1.0) - max(lo, f32(i));
    o.a += part * ring_texel(row + 2u * i);
    o.b += part * ring_texel(row + 2u * i + 1u);
  }
  o.a /= w * k;
  o.b /= w * k;
  return o;
}
// Where a stretch `w` wide about radius r lies among the rows: from, to, share of it that is on the ring, its width.
fn ring_span(R: Ring, r: f32, w: f32) -> vec4f {
  let n = f32(R.across);
  let fine = n / R.wide;
  let wide = max(w * fine, 1.0);
  let mid = (r - R.r0) * fine;
  let a = clamp(mid - 0.5 * wide, 0.0, n);
  let b = clamp(mid + 0.5 * wide, 0.0, n);
  return vec4f(a, b, (b - a) / wide, wide);
}

// Rows for one sun and a height of the eye: between the two rungs that it lies between. k: first texel, first rung, rungs a step, steps.
fn ring_rungs(k: vec4u, gap: u32, across: u32, span: vec4f, mu: f32) -> RingRow {
  let u = clamp((log(mu / RING_LOW) / log(1.0 / RING_LOW) * RING_RUNGS - f32(k.y)) / f32(k.z), 0.0, f32(k.w - 1u));
  let j = min(u32(u), k.w - 2u);
  let low = ring_rung(f32(k.y + j * k.z));
  let f = clamp((mu - low) / (ring_rung(f32(k.y + (j + 1u) * k.z)) - low), 0.0, 1.0);
  let one = ring_mean(k.x + j * gap, across, span.x, span.y, span.w);
  let two = ring_mean(k.x + (j + 1u) * gap, across, span.x, span.y, span.w);
  return RingRow(mix(one.a, two.a, f), mix(one.b, two.b, f));
}
// The window of finer rows: where the stretch lies in it, and how far they count. They come in as a pixel gets finer than the rows of the whole ring, and end softly.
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
// Smooth noise from -1 to 1. wrap: its period along x.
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
// What goes round the ring: the radius to read instead, and how much deeper it is there.
fn ring_round(R: Ring, r: f32, phi: f32) -> vec2f {
  let at = R.part.x;
  if ((R.kind == 1u || R.kind == 5u) && r > at - 0.02 && r < at + 0.02) {
    // Kinks and strands set by its shepherds, and clumps.
    var k = 0.0; var q = 0.0; var a = 1.0; var n = 7;
    for (var o = 0; o < 5; o++) {
      k += a * ring_noise(phi / 6.2831853 * f32(n), 3.5, 11 + o, n);
      q += a * ring_noise(phi / 6.2831853 * f32(n) * 5.0, 1.5, 31 + o, n * 5);
      a *= 0.62; n *= 2;
    }
    return vec2f(r - 0.0011 * k - 0.0006 * sin(phi * 3.0 + 1.0), exp(0.75 * q));
  }
  if (R.kind == 2u && r > at - 0.02) {
    // An oval, wide and thin far out.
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
// A young ring: log of the depth of debris drawn out by its orbits. Patterns wound since the break-up; the finest are still knots with tails.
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
  // Fresh knots, only a little drawn out.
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
  // Big pieces that still feed the ring: a knot, a stream behind and one ahead, and a lane swept beside each.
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

// Stones send light back where it came from: a power of the angle, with a surge at none. c: cosine between the ways to the sun and to the eye.
fn ring_stones(R: Ring, c: f32) -> f32 {
  let a = acos(clamp(c, -1.0, 1.0));
  return R.law.x * pow(max(3.14159265 - a, 0.0), R.law.y) * (1.0 + R.law.z * exp(-a / 0.008) + 0.25 * exp(-a / 0.09));
}
// Dust sends it on: a sum of Henyey-Greenstein lobes.
fn ring_dust(c: f32) -> f32 {
  var o = 0.0;
  for (var i = 0u; i < 4u; i++) {
    let g = array<vec2f, 4>(vec2f(0.985, 0.10), vec2f(0.93, 0.16), vec2f(0.70, 0.36), vec2f(0.15, 0.38))[i];
    let e = 1.0 + g.x * g.x + 2.0 * g.x * c;
    o += g.y * (1.0 - g.x * g.x) / (e * sqrt(e));
  }
  return o;
}

struct RingSeen { pass_on: f32, light: vec3f }
// The old maker drew Saturn's structure where a pixel takes less than .003 of its radius; here it comes in softly over the half before that.
const FORM_FAR = 0.0045;
fn form_part(w: f32) -> f32 { return clamp((FORM_FAR - w) / 0.0015, 0.0, 1.0); }
fn ring_formed(R: Ring, r: f32, phi: f32, w: f32) -> RingForm {
  if (R.kind != 1u || w >= FORM_FAR) { return RingForm(0.0, 0.0, 0.0, 0.0); }
  let o = ring_form(RingAt(r * RING_KM, 0.0, phi, 0.0), w * RING_KM);
  let k = form_part(w);
  return RingForm(o.shift * k, o.deep * k, o.high, o.dust * k);
}
// Light toward the eye (v, from the ring) of one sun (s) at a place, without shadows, over a stretch of radius w.
fn ring_light(R: Ring, sun: u32, x: f32, y: f32, v: vec3f, s: vec3f, w: f32, form: RingForm) -> RingSeen {
  let r = length(vec2f(x, y));
  let phi = atan2(y, x);
  let mu = clamp(abs(v.z), RING_LOW, 1.0);
  let front = v.z * s.z > 0.0;
  let turned = ring_round(R, r, phi);
  let g = turned.y * exp(form.deep);
  let at = turned.x + form.shift / RING_KM;
  let k = R.looks[sun];
  let span = ring_span(R, at, w);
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
  var light = a.yzw * ring_stones(R, c) + R.dust * b.x * ring_dust(c) + b.yzw;
  if (R.kind == 1u && (form.high != 0.0 || (abs(s.z) < 0.12 && form_tall(r * RING_KM))) && w < FORM_FAR) { light *= mix(1.0, ring_relief(r * RING_KM, phi, w * RING_KM, s, form.high), form_part(w)); }
  if (g != 1.0) {
    T = pow(max(T, 1e-9), g);
    light *= select(g, (1.0 - T) / max(1.0 - whole, 1e-9), whole < 1.0 - 1e-6);
  }
  if (R.kind == 4u) {
    // Clumps act on the depth: light grows with it as it fills up.
    let more = exp(1.25 * ring_clumps(r, phi, w, R.age) - 1.0);
    let T1 = pow(max(T, 1e-6), more);
    light *= min(select(more * T1 / max(T, 1e-6), (1.0 - T1) / max(1.0 - T, 1e-6), front), 6.0);
    T = T1;
  }
  let lean = ring_mean(R.means, R.across, span.x, span.y, span.w).a.w;
  if (lean > 0.0) {
    // Wakes that lean: a change twice round the ring, gone as the eye climbs.
    let angle = atan2((x * v.y - y * v.x) / r, (x * v.x + y * v.y) / r) - 1.18682389;
    let m = lean * cos(2.0 * angle) * min(1.0, 0.45 / max(mu, 0.2));
    light *= 1.0 + 0.22 * m * select(-1.0, 1.0, front);
    T = pow(max(T, 1e-9), 1.0 + 0.3 * m);
  }
  if (form.dust > 0.0) {
    // Spokes: dust over the lit face darkens it from behind the sun's side and shines against the light.
    let e = exp(-form.dust * (1.0 / mu + 1.0 / max(abs(s.z), 0.02)));
    let more = (1.0 - exp(-form.dust / mu)) * ring_dust(c) / 4.0 * 0.9 * select(0.5 * T, 1.0, front);
    light = light * e + more;
    T *= exp(-form.dust / mu);
  }
  return RingSeen(T, light);
}

// Share of the star seen past the planet, flattened and with air at its edge that bends light (Baum and Code 1953): five slices of the star's disc. width: the star's angular radius.
fn ring_eclipse(R: Ring, p: vec3f, s: vec3f, width: f32) -> f32 {
  let tall = vec3f(1.0, 1.0, R.law.w);
  let q = p * tall;
  let e_ = s * tall;
  let d = -dot(q, e_) / dot(e_, e_);
  if (d <= 0.0) { return 1.0; }
  let e = length(q + d * e_) - 1.0;
  let soft = width * d;
  if (e > 40.0 * R.haze + soft) { return 1.0; }
  if (e < -60.0 * R.haze - soft) { return 0.0; }
  var o = 0.0;
  for (var k = 0; k < 5; k++) {
    let u = -0.8 + 0.4 * f32(k);
    let f = ((e + u * soft) / R.haze + 60.0) / 100.0 * 2047.0;
    let part = sqrt(1.0 - u * u) / 4.1716;
    if (f <= 0.0) { continue; }
    if (f >= 2047.0) { o += part; continue; }
    let v = ring_texel(R.edge + u32(f));
    o += part * mix(v.x, v.y, fract(f));
  }
  o = min(o, 1.0);
  // Far off the star is wider than the planet.
  return select(1.0 - (1.0 - o) / (soft * soft), o, soft <= 1.0);
}
// The same past the other balls. at: km from the planet's middle, view axes.
fn ring_moons(body: u32, at: vec3f, s: vec3f, width: f32) -> f32 {
  var o = 1.0;
  for (var j = 0u; j < view.balls; j++) {
    if (j == body || balls[j].star > 0.5) { continue; }
    let m = pairs[body * view.balls + j];
    let to = m.xyz - at;
    let d = dot(to, s);
    if (d <= m.w) { continue; }
    let off = length(to - d * s);
    let p = d * width;
    if (off > m.w + p) { continue; }
    let t = clamp((m.w + p - off) / (2.0 * min(p, m.w)), 0.0, 1.0);
    o *= 1.0 - min(1.0, sq(m.w / p)) * t * t * (3.0 - 2.0 * t);
  }
  return o;
}
// The planet's light on a face of the ring: half a turn from noon in 19 steps, 14 radii, the pole's side first.
fn ring_shone(R: Ring, x: f32, from_noon: f32, north: bool) -> vec3f {
  let p = vec2f(clamp(from_noon / 3.14159265, 0.0, 1.0) * 17.999, clamp(x, 0.0, 1.0) * 12.999);
  let i = vec2u(p);
  let f = fract(p);
  let at = R.shine + select(266u, 0u, north) + i.y * 19u + i.x;
  return mix(mix(ring_texel(at).rgb, ring_texel(at + 1u).rgb, f.x), mix(ring_texel(at + 19u).rgb, ring_texel(at + 20u).rgb, f.x), f.y);
}
// The view's coordinates are mirrored against space (body/frame.ts viewAxes), and so is their cross product.
fn ring_side(R: Ring) -> vec3f { return cross(R.east, R.pole); }
fn ring_axes(R: Ring, v: vec3f) -> vec3f { return vec3f(dot(v, R.east), dot(v, ring_side(R)), dot(v, R.pole)); }

// A sun's light on the ball as the rings let it through.
fn rings_shade(p: BodyPoint, src: u32, bare: Lit) -> Lit {
  var l = bare;
  for (var k = 0u; k < rings.count; k++) {
    let R = rings.list[k];
    let b = balls[R.ball];
    if (b.id != p.body || src > 3u || all(l.light == vec3f(0.0))) { continue; }
    let at = ring_axes(R, p.normal * (1.0 + p.rise / b.radius));
    let s = ring_axes(R, l.dir);
    let t = -at.z / select(s.z, 1e-6, abs(s.z) < 1e-6);
    if (t <= 0.0) { continue; }
    let q = at.xy + t * s.xy;
    let r = length(q);
    // The mean over what the pixel and the star's disc take.
    let ra = abs(dot(q, s.xy)) / r;
    let ms = max(abs(s.z), 1e-4);
    let eye = b.dir * (b.dist / b.radius) + p.normal * (1.0 + p.rise / b.radius);
    let far = length(eye);
    let w = sqrt(0.5 * sq(ring_pixel * far / max(-dot(p.normal, eye) / far, 0.15) * ra / ms) + sq(1.6 * l.width * t * sqrt(sq(ra / ms) + 1.0)));
    let turned = ring_round(R, r, atan2(q.y, q.x));
    let span = ring_span(R, turned.x, w);
    if (span.z <= 0.0) { continue; }
    let means = ring_mean(R.means, R.across, span.x, span.y, span.w);
    var g = turned.y;
    if (R.kind == 4u) { g *= exp(1.25 * ring_clumps(r, atan2(q.y, q.x), w, R.age) - 1.0); }
    let passed = pow(max(means.b[src] + 1.0 - span.z, 1e-9), g);
    l.light *= passed;
    l.share *= passed;
  }
  for (var k = 0u; k < rings.tilted; k++) {
    let T = rings.tilts[k];
    if (balls[T.ball].id != p.body || all(l.light == vec3f(0.0))) { continue; }
    // One look goes through all rings of the ball.
    let b = balls[T.ball];
    let eye = b.dir * (b.dist / b.radius) + p.normal * (1.0 + p.rise / b.radius);
    let foot = tilt_foot(tilt_axes(T, p.normal), tilt_axes(T, normalize(eye)), ring_pixel * length(eye));
    let passed = tilt_passed(T.ball, tilt_axes(T, p.normal * (1.002 + p.rise / b.radius)), tilt_axes(T, l.dir), foot);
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
    // From the middle of the ball: exact also where both ways are long.
    let at = b.dist / down * cross(R.pole, m);
    let r = length(at) / b.radius;
    let q = ring_axes(R, at / b.radius);
    let v = ring_axes(R, -d);
    let mu = max(abs(v.z), 1e-4);
    // How much of the radius a pixel takes.
    let ra = dot(q.xy, v.xy) / max(r * length(v.xy), 1e-9);
    let w = pixel * t / b.radius * sqrt(max(sq(ra / mu) + 1.0 - ra * ra, 0.0));
    if (r + w < R.r0 - 0.02 || r - w > R.r0 + R.wide + 0.02) { continue; }
    let form = ring_formed(R, r, atan2(q.y, q.x), w);
    var pass_on = 1.0;
    var sum = vec3f(0.0);
    for (var s = 0u; s < min(view.sources, 2u); s++) {
      let star = pairs[b.id * view.balls + sources[s].body];
      let to = star.xyz - at;
      let far = length(to);
      let way = to / far;
      let near = KM_PER_AU / far;
      let to_sun = ring_axes(R, way);
      let seen = ring_light(R, s, q.x, q.y, v, to_sun, w, form);
      pass_on = seen.pass_on;
      var got = seen.light * ring_eclipse(R, vec3f(q.xy, 0.0), to_sun, star.w / far) * ring_moons(b.id, at, way, star.w / far);
      if (s == 0u) {
        let at = r + select(0.0, form.shift / RING_KM, form_tall(r * RING_KM));
        let span = ring_span(R, at, w);
        if (span.z > 0.0) {
          var sent = ring_mean(R.means, R.across, span.x, span.y, span.w).a.rgb;
          let near = ring_near(R, at, w);
          if (near.part > 0.0) { sent = mix(sent, ring_mean(R.near_at.y, R.near_at.x, near.span.x, near.span.y, near.span.w).a.rgb, near.part); }
          got += 0.45 * sent * ring_shone(R, (r - R.r0) / R.wide, acos(clamp(dot(q.xy, to_sun.xy) / max(r * length(to_sun.xy), 1e-9), -1.0, 1.0)), v.z > 0.0);
        }
      }
      sum += got * sources[s].flux * near * near / 3.14159265;
    }
    if (pass_on >= 1.0 && all(sum <= vec3f(0.0))) { continue; }
    ring_hits[k] = RingHit(t, sum + R.glow * (1.0 - pass_on), pass_on);
    rings_left += 1u;
  }
  if (rings.tilted > 0u) { tilts_meet(d, p, len, pixel); }
  debris_meet(d, p, len);
}

// How far the ray goes before it meets a ball, or passes it.
fn ring_limit(b: Ball, d: vec3f, p: vec2f, len: f32) -> f32 {
  let c = dot(d, b.dir);
  let half2 = (c - b.cos_a) * (c + b.cos_a);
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
