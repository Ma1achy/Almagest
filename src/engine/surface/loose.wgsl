// Loose things on the wind (cloud/planet-effects, blow.rs): grains, drops, sparks, seeds and pollen. Each picture they are made anew from their seeds and the time, so nothing is remembered:
// where one is follows from the wind along its way. The words of the place lie in the air's store (src/makers/ground/effects): its ground, its gusts, and a record for each source.
// Follows on body/light, body/air with mist, the sun view and matter.
struct View { size: vec2f, focal: f32, omega: f32, balls: u32, sources: u32, near: f32, pad: f32 }
@group(0) @binding(0) var<uniform> view: View;
@group(0) @binding(6) var<storage, read> matter_table: array<vec4u>;
@group(0) @binding(13) var<uniform> sun_view: SunView;
@group(0) @binding(14) var sun_depth: texture_depth_2d_array;
@group(0) @binding(16) var sun_near: sampler_comparison;
struct Drawn { corners: u32, count: atomic<u32>, first: u32, from_: u32, rows: array<vec4f> }
@group(0) @binding(5) var<storage, read_write> drawn: Drawn;

struct Kind { size: f32, fall: f32, flutter: f32, gloss: f32, c: vec3f, onward: f32, tran: vec3f, flat_: f32 }
struct Piece { p: vec3f, v: vec3f, n: vec3f, kelvin: f32, size: f32, tone: f32, glow: f32, there: bool }
struct Blown { sort: u32, count: u32, seed: u32, n: i32, tall: i32, cell: f32, wide_box: f32, k: Kind, at: vec3f, spread: f32, v: vec3f, life: f32, heat: f32, lift: f32, wide: f32, share: f32 }
fn loose_source(i: u32) -> Blown {
  let o = air.store[17] + LOOSE_WORDS * i;
  let f = o + 8u;
  return Blown(air.store[o], air.store[o + 1u], air.store[o + 2u], i32(air.store[o + 3u]), i32(air.store[o + 4u]), mist_number(o + 5u), mist_number(o + 6u),
    Kind(mist_number(f), mist_number(f + 1u), mist_number(f + 2u), mist_number(f + 3u), loose_three(f + 4u), mist_number(f + 7u), loose_three(f + 8u), mist_number(f + 11u)),
    loose_three(f + 12u), mist_number(f + 15u), loose_three(f + 16u), mist_number(f + 19u), mist_number(f + 20u), mist_number(f + 21u), mist_number(f + 22u), mist_number(f + 23u));
}
fn loose_three(i: u32) -> vec3f { return vec3f(mist_number(i), mist_number(i + 1u), mist_number(i + 2u)); }
// The k-th free number in 0 to 1 that belongs to a hash.
fn loose_bit(h: u32, k: u32) -> f32 {
  var q = h + stream_mul(k, 0x9e3779b9u);
  q = stream_mul(q ^ (q >> 16u), 0x85ebca6bu);
  q = stream_mul(q ^ (q >> 13u), 0xc2b2ae35u);
  return f32((q ^ (q >> 16u)) >> 8u) / 16777216.0;
}
fn loose_swirl(p: vec3f, z: f32, l: f32, s: u32) -> vec3f { let a = p / l; return vec3f(stream_noise3(a, s), stream_noise3(a, s + 1u), 0.7 * stream_noise3(a, s + 2u) * law_step(0.0, 0.8 * l, z)); }
// The wind at a height over the ground: the logarithm law from the map 8 m up, and swirls finer than the map.
fn loose_wind(p: vec3f, z: f32, t: f32) -> vec3f {
  let v = vec3f(law_wind(p.xy, t) * clamp(log(max(z, 0.03) / 0.02) / log(400.0), 0.0, 1.25), 0.0);
  let a = p - vec3f(loose_mean() * (0.7 * t), 0.0);
  return v + (loose_swirl(a, z, 2.4, 3001u) + 0.5 * loose_swirl(a, z, 0.7, 3011u)) * (1.6 * (0.25 * length(v) + 0.05));
}
fn loose_mean() -> vec2f { return vec2f(mist_number(10u), mist_number(11u)); }
fn loose_none() -> Piece { return Piece(vec3f(0.0), vec3f(0.0), vec3f(0.0, 0.0, 1.0), 0.0, 0.0, 0.0, 0.0, false); }
// Pieces adrift in the air round the eye: a box of cells that moves with the mean wind, one piece a cell.
fn loose_adrift(s: Blown, i: u32, eye: vec3f, t: f32) -> Piece {
  let half = s.n / 2;
  let side = 2 * half;
  let c = i32(i) % s.tall;
  let b = (i32(i) / s.tall) % side - half;
  let a = i32(i) / (s.tall * side) - half;
  let go = vec3f(loose_mean() * 0.75, 0.0);
  let o = vec3f(eye.xy - go.xy * t, s.k.fall * t);
  let at = vec3i(floor(o / s.cell)) + vec3i(a, b, c);
  let h = stream_hash(at.x, at.y, at.z, s.seed);
  let q = (vec3f(at) + vec3f(loose_bit(h, 1u), loose_bit(h, 2u), loose_bit(h, 3u))) * s.cell;
  let g0 = law_ground(eye.xy);
  var p = vec3f(q.xy + go.xy * t, g0 + q.z - o.z);
  if (length(p.xy - eye.xy) > 0.5 * s.wide_box) { return loose_none(); }
  // Gusts: how far it was pushed off the mean way in the last second or two.
  var push = vec3f(0.0);
  for (var k = 0; k < 4; k++) { push += (loose_wind(p, p.z - g0, t - 0.35 * (f32(k) + 0.5)) - go) * (0.35 * (0.9 - 0.2 * f32(k))); }
  p += push;
  let z = p.z - law_ground(p.xy);
  if (z < 0.02) { return loose_none(); }
  // Loose snow leaves the ground where the wind is over what moves it.
  if (s.share > 0.0) {
    let u = law_drag(p.xy, t) * 1.3;
    let flux = select(0.0, 1.22 / 9.81 * u * (u * u - s.share * s.share) * 1.8, u > s.share);
    if (loose_bit(h, 4u) > min(flux * 14.0 * exp(-z / 0.16), 1.0)) { return loose_none(); }
  }
  let ph = 6.2831853 * loose_bit(h, 5u);
  let f = 2.0 + 3.0 * loose_bit(h, 6u);
  let wob = vec3f(sin(f * t * 2.0 + ph), cos(f * t * 1.7 + 2.0 * ph), 0.0) * (0.12 * s.k.flutter);
  let turn = f * 2.2 * t + ph;
  var size = s.k.size * (0.6 + 0.8 * loose_bit(h, 7u));
  var glow = 0.0;
  if (s.sort == 2u) {
    // Fireflies: a flash in five and a half seconds, a third of a second long.
    let u = fract(t / 5.5 + loose_bit(stream_hash(i32(size * 1e7), 1, 2, 5052u), 1u)) * 5.5;
    let x = (u - 0.2) / 0.11;
    glow = exp(-x * x);
    size = s.k.size;
    if (glow < 1e-6) { return loose_none(); }
  }
  return Piece(p + wob, loose_wind(p, z, t) - vec3f(0.0, 0.0, s.k.fall) + wob * 4.0, normalize(vec3f(sin(turn) * cos(ph * 3.0), sin(turn) * sin(ph * 3.0), cos(turn))), 0.0, size, 0.75 + 0.5 * loose_bit(h, 8u), glow, true);
}
// Things thrown from a spot, born again and again, each with its own push: carried by the wind, slowed by the air, pulled down.
fn loose_thrown(s: Blown, i: u32, t: f32) -> Piece {
  let h0 = stream_hash(i32(i), 0, 0, s.seed);
  let life = s.life * (0.5 + loose_bit(h0, 1u));
  let u = t / life + loose_bit(h0, 2u);
  let age = fract(u) * life;
  let h = stream_hash(i32(i), i32(floor(u)), 1, s.seed);
  let r = 2.0 * vec3f(loose_bit(h, 4u), loose_bit(h, 5u), loose_bit(h, 6u)) - 1.0;
  let w = 2.0 * vec2f(loose_bit(h, 7u), loose_bit(h, 8u)) - 1.0;
  var v = s.v * (0.55 + 0.6 * loose_bit(h, 3u)) + r * vec3f(1.0, 1.0, 0.6) * s.spread;
  var p = s.at + vec3f(w, 0.0) * s.wide;
  let big = loose_bit(h, 9u);
  let size = s.k.size * (0.45 + 1.1 * big * big);
  let fall = s.k.fall * sqrt(size / s.k.size);
  let dt = age / 14.0;
  let g0 = law_ground(s.at.xy);
  for (var n = 0; n < 14; n++) {
    let a = loose_wind(p, max(p.z - g0, 0.05), t - age + f32(n) * dt) + vec3f(0.0, 0.0, s.lift * exp(-(p.z - s.at.z) / 3.0));
    let k = 9.81 / (fall * fall) * length(a - v);
    let term = a + max(vec3f(0.0, 0.0, -9.81 / max(k, 1e-3)), vec3f(-99.0, -99.0, -fall * 1.3));
    v = term + (v - term) * exp(-k * dt);
    p += v * dt;
    if (p.z < law_ground(p.xy)) { return loose_none(); }
  }
  var kelvin = 0.0;
  if (s.heat > 0.0) {
    // A hot flake loses heat by its glow and by the air that passes it.
    kelvin = s.heat;
    let hot = s.heat / 1000.0;
    let burn = 0.62 * 2.0 * (5.67e4 * 0.9 * hot * hot * hot * hot + 60.0 * (s.heat - 290.0)) * select(0.0, 1.0, loose_bit(h, 10u) > 0.25) * law_step(life, 0.4 * life, age);
    for (var n = 0; n < 12; n++) {
      let q = kelvin / 1000.0;
      let lose = 2.0 * (5.67e4 * 0.9 * (q * q * q * q - 0.00707281) + 60.0 * (kelvin - 290.0));
      kelvin = max(kelvin - (lose - burn) * (age / 12.0) / (400.0 * 1100.0 * 0.35 * size), 290.0);
    }
  }
  let a = 9.0 * t + 6.28 * loose_bit(h, 11u);
  return Piece(p, v, normalize(vec3f(sin(a) * 0.8, cos(a) * 0.3, 0.6)), kelvin, size, 0.7 + 0.6 * loose_bit(h, 12u), 0.0, true);
}
fn loose_ahead(c: f32) -> f32 { return (1.0 - 0.7225) / pow(1.7225 - 1.7 * c, 1.5); }
// What a piece sends to the eye along -d of light that comes along `way`.
fn loose_sent(s: Blown, one: Piece, d: vec3f, n: vec3f, way: vec3f) -> vec3f {
  if (s.k.flat_ > 0.5) {
    let nl = dot(n, way);
    return select(s.k.tran, s.k.c, -nl * dot(n, d) > 0.0) * (one.tone * abs(nl) / 3.14159265) + s.k.gloss * 0.6 * pow(abs(dot(n, normalize(way - d))), 24.0);
  }
  let c = dot(d, way);
  return (s.k.c * (0.25 * (1.0 - c) + 0.12) + s.k.tran * (0.02 * s.k.onward * loose_ahead(c))) * (one.tone / 3.14159265);
}
// The light of a piece to the eye. p: m from the eye, on the view's axes; n: its flat side, there too.
fn loose_light(s: Blown, one: Piece, b: Ball, p: vec3f, n: vec3f) -> vec3f {
  let km = p / 1000.0 - b.dir * b.dist;
  let up = normalize(km);
  let h = max(length(km) - b.radius, 0.0);
  let dip = b.radius / (b.radius + h);
  let here = BodyPoint(b.id, up, -sqrt(max(1.0 - dip * dip, 0.0)), h);
  let d = normalize(p);
  var sky = vec3f(0.0);
  var sum = vec3f(0.0);
  for (var k = 0u; k < min(view.sources, 4u); k++) {
    let l = light_at(here, k);
    let rise = dot(up, l.dir);
    let beam = l.light * air_beam(h, rise, b.radius);
    sky += l.soft * air_sky(h, rise) + b.albedo * beam * max(rise, 0.0);
    // Its flash is as bright as a five-hundredth of a candela over its own disc; a white card in the sun above the air has 133,000 lux.
    if (k == 0u && one.glow > 0.0) { sum += l.whole * vec3f(0.0375, 0.0587, 0.00543) * (0.0025 / (0.785 * one.size * one.size) / 1.33e5 * 19.6 * one.glow); }
    if (all(beam <= vec3f(0.0))) { continue; }
    let x = beam * view_share(p, l.dir, k);
    sum += x * loose_sent(s, one, d, n, l.dir);
  }
  // Those near the lens stand pale in a flash or a hand lamp.
  for (var i = 0u; i < min(lamp_count(), 12u); i++) { let l = lamp_at(i, p); if (any(l.light > vec3f(0.0))) { sum += l.light * lamp_share_air(i, p) * loose_sent(s, one, d, n, l.way); } }
  // The mean light about it.
  sum += (s.k.c + s.k.tran) * (sky / 6.2831853) * (0.5 * one.tone);
  if (one.kelvin > 500.0) { sum += planck(log(one.kelvin)); }
  return sum;
}
fn loose_home() -> MistBody {
  for (var i = 0u; i < mist_count(); i++) { let m = mist_body(i); if (m.sort == 8u && m.seed == 8.0) { return m; } }
  return MistBody(vec3f(0.0), 0u, vec3f(0.0), 0.0, vec3f(0.0), 0.0, vec3f(0.0), 0.0, vec3f(0.0), 0.0, vec2f(0.0), 0.0, 0.0);
}

@compute @workgroup_size(64) fn loose_made(@builtin(global_invocation_id) id: vec3u) {
  let m = loose_home();
  if (m.sort != 8u) { return; }
  var i = id.x;
  var s = loose_source(0u);
  for (var k = 1u; k < air.store[18] && i >= s.count; k++) { i -= s.count; s = loose_source(k); }
  if (i >= s.count) { return; }
  let eye = -mist_own(m, m.at);
  let t = air.mist.y;
  var one: Piece;
  if (s.sort == 1u) { one = loose_thrown(s, i, t); } else { one = loose_adrift(s, i, eye, t); }
  if (!one.there) { return; }
  let p = m.at + m.x * one.p.x + m.y * one.p.y + m.z * one.p.z;
  let q = p - LOOSE_OPEN * (m.x * one.v.x + m.y * one.v.y + m.z * one.v.z);
  let far = length(p);
  if (p.z > -1e-3 || far < 0.15) { return; }
  let at = 0.5 * view.size + vec2f(view.focal, -view.focal) * p.xy / -p.z;
  if (any(at < vec2f(0.0)) || any(at >= view.size)) { return; }
  let past = select(at, 0.5 * view.size + vec2f(view.focal, -view.focal) * q.xy / -q.z, q.z < -1e-3);
  // Its true share of the pixels it is drawn over (blow.rs, lay): a stroke as long as it moves while the shutter is open.
  let len = min(length(past - at), 400.0);
  let true_ = one.size * view.focal / far;
  let wd = length(vec2f(max(true_, 1.0), 0.6));
  let n = m.x * one.n.x + m.y * one.n.y + m.z * one.n.z;
  let area = 0.785 * true_ * true_ * select(1.0, 0.35 + 0.65 * abs(dot(n, p / far)), s.k.flat_ > 0.5);
  var a = min(area * (1.0 + len / max(true_, 1e-3)) / (0.785 * wd * wd + wd * len), 1.0);
  if (true_ < 1.0) { a = min(area / (0.785 * wd * wd), 1.0) * max(wd / (wd + len), 0.0); }
  a = min(a, 0.97);
  if (a < 1e-5) { return; }
  let row = atomicAdd(&drawn.count, 1u);
  if (row >= LOOSE_MOST) { atomicStore(&drawn.count, LOOSE_MOST); return; }
  let b = balls[air.body];
  let light = loose_light(s, one, b, p, n);
  var hazed = light;
  if (air.top > 0.0) { let haze = air_on(b, -b.dir * b.dist, p / far, 0.0, far / 1000.0); hazed = light * haze.soft + haze.light; }
  drawn.rows[4u * row] = vec4f(at, past);
  drawn.rows[4u * row + 1u] = vec4f(light, a);
  drawn.rows[4u * row + 2u] = vec4f(hazed, wd);
  drawn.rows[4u * row + 3u] = vec4f(-p.z, far, 0.0, 0.0);
}
