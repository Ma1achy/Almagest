// Broken cloud over a place, a body of drops that repeats sideways: the law of cloud/cinematic-light (light/cloud.rs), number for number, for whoever has the air's buffer: ground, haze, water and things.
// Its grid lies in the air's store (src/weather/heaps/src/door.rs `words`), the place it hangs over in the first row of the mist (body/cloud.ts), sort 9. The same row says how the haze of that place lies
// (air.wgsl, air_dust), how wet its rock is, and what share of the clear sky's light its clouds let down. Goes with air.wgsl and mist.wgsl. Places on the place's own axes in m, z up, unless they say km.
// Exact: loss of sunlight along straight lines through the grid. Approximate: light scattered many times, by the sum of octaves of Wrenninge, Kulla and Lundqvist 2013.
// `heaps_open` is the one question that ground, haze and things ask: the share of the first sun that reaches a place in the air. Heaps of the weather (src/weather) are to answer it here when they stand.
const HEAPS = 9u;
const HEAPS_HEAD = 32u;
const HEAPS_TAU = 80.0;
var<private> heaps_free: bool = false;    // the open sky behind the clouds: its light is that of a clear day
fn heaps_on(body: u32) -> bool { return air.mist.x > 0.0 && air.mists[0].w == 9.0 && air.body == body; }
fn heaps_there(body: u32) -> bool { return heaps_on(body) && air.mists[5].x > 0.0; }
fn heaps_share() -> vec3f { return air.mists[1].xyz; }
// The two old programs put cloud and air together in ways of their own: photo-real (0), and living-ground after cinematic-light/lit.rs (1).
fn heaps_soft_air() -> bool { return air.mists[5].y > 0.5; }
fn heaps_wet(body: u32) -> f32 { return select(0.0, air.mists[1].w, heaps_on(body)); }
// p: km from the eye on the view's axes.
fn heaps_place(p: vec3f) -> vec3f { let q = p * 1000.0 - air.mists[0].xyz; return vec3f(dot(q, air.mists[2].xyz), dot(q, air.mists[3].xyz), dot(q, air.mists[4].xyz)); }
fn heaps_way(d: vec3f) -> vec3f { return vec3f(dot(d, air.mists[2].xyz), dot(d, air.mists[3].xyz), dot(d, air.mists[4].xyz)); }
fn heaps_num(i: u32) -> f32 { return bitcast<f32>(air.store[i]); }
fn heaps_step(a: f32, b: f32, x: f32) -> f32 { let t = clamp((x - a) / (b - a), 0.0, 1.0); return t * t * (3.0 - 2.0 * t); }
struct HeapsSpot { a: vec4u, b: vec4u, f: vec3f }   // the eight cells about a place, and where it is between them
fn heaps_spot(p: vec3f) -> HeapsSpot {
  let n = air.store[0]; let nz = air.store[1]; let side = f32(n);
  let g = vec2f(fract(p.x / heaps_num(4u)), fract(p.y / heaps_num(4u))) * side - 0.5;
  let w = clamp((p.z - heaps_num(5u)) / (heaps_num(7u) - heaps_num(5u)) * f32(nz) - 0.5, 0.0, f32(nz) - 1.001);
  let i = vec2i(floor(g)); let k = u32(floor(w)); let s = i32(n);
  let i0 = u32((i.x + s) % s); let i1 = u32((i.x + 1) % s); let j0 = u32((i.y + s) % s); let j1 = u32((i.y + 1) % s);
  let o = k * n * n; let a = vec4u(o + j0 * n + i0, o + j0 * n + i1, o + j1 * n + i0, o + j1 * n + i1);
  return HeapsSpot(a, a + n * n, vec3f(g - floor(g), w - floor(w)));
}
fn heaps_mix(a: vec4f, b: vec4f, f: vec3f) -> f32 { return mix(mix(mix(a.x, a.y, f.x), mix(a.z, a.w, f.x), f.y), mix(mix(b.x, b.y, f.x), mix(b.z, b.w, f.x), f.y), f.z); }
fn heaps_body(i: u32) -> f32 { return f32(air.store[HEAPS_HEAD + i] & 0xffffu) / 65535.0 * 2.5 - 1.0; }
fn heaps_tau(i: u32) -> f32 { let q = f32(air.store[HEAPS_HEAD + i] >> 16u) / 65535.0; return q * q * HEAPS_TAU; }
fn heaps_deep(i: u32) -> f32 { let q = f32((air.store[air.store[2] + i / 2u] >> (16u * (i & 1u))) & 0xffffu) / 65535.0; return q * q * heaps_num(15u); }
fn heaps_relief(s: HeapsSpot) -> f32 { return heaps_mix(vec4f(heaps_body(s.a.x), heaps_body(s.a.y), heaps_body(s.a.z), heaps_body(s.a.w)), vec4f(heaps_body(s.b.x), heaps_body(s.b.y), heaps_body(s.b.z), heaps_body(s.b.w)), s.f); }
fn heaps_to_sun(s: HeapsSpot) -> f32 { return heaps_mix(vec4f(heaps_tau(s.a.x), heaps_tau(s.a.y), heaps_tau(s.a.z), heaps_tau(s.a.w)), vec4f(heaps_tau(s.b.x), heaps_tau(s.b.y), heaps_tau(s.b.z), heaps_tau(s.b.w)), s.f); }
fn heaps_from_top(s: HeapsSpot) -> f32 { return heaps_mix(vec4f(heaps_deep(s.a.x), heaps_deep(s.a.y), heaps_deep(s.a.z), heaps_deep(s.a.w)), vec4f(heaps_deep(s.b.x), heaps_deep(s.b.y), heaps_deep(s.b.z), heaps_deep(s.b.w)), s.f); }
fn heaps_falls(p: vec2f) -> f32 { let n = air.store[0]; let c = min(vec2u(floor(fract(p / heaps_num(4u)) * f32(n))), vec2u(n - 1u)); let i = c.y * n + c.x; return f32((air.store[air.store[3] + i / 2u] >> (16u * (i & 1u))) & 0xffffu) / 65535.0; }
fn heaps_shift() -> vec2f { return vec2f(heaps_num(10u), heaps_num(11u)); }
// Share of the sun's own light that reaches a place.
fn heaps_sunlit(p: vec3f) -> f32 {
  if (p.z >= heaps_num(7u)) { return 1.0; }
  let q = vec3f(p.xy + heaps_shift(), p.z); let lo = heaps_num(5u);
  if (p.z >= lo) { return exp(-heaps_to_sun(heaps_spot(q))); }
  let sun = vec3f(heaps_num(12u), heaps_num(13u), heaps_num(14u));
  let l = (lo - p.z) / max(sun.z, 0.012);
  if (l > 6.0e4) { return 1.0; }
  return exp(-heaps_to_sun(heaps_spot(vec3f(q.xy + sun.xy * l, lo + 1.0))));
}
// The same for a place given in km from the eye on the view's axes, for source k; 1 where no such cloud is.
fn heaps_open(body: u32, k: u32, p: vec3f) -> f32 { if (k > 0u || heaps_free || !heaps_there(body)) { return 1.0; } return heaps_sunlit(heaps_place(p)); }
// Its mean over a piece of a ray, in the haze.
fn heaps_shaft(body: u32, k: u32, from_: vec3f, step: vec3f, own: f32) -> f32 {
  if (k > 0u || heaps_free || !heaps_there(body)) { return 1.0; }
  var s = 0.0;
  for (var i = 0u; i < 4u; i++) { s += heaps_sunlit(heaps_place(from_ + step * ((f32(i) + own) * 0.25))); }
  return 0.25 * s;
}
fn heaps_hash(x: i32, y: i32, z: i32, s: u32) -> f32 {
  var n = stream_mul(bitcast<u32>(x), 374761393u) ^ stream_mul(bitcast<u32>(y), 668265263u) ^ stream_mul(bitcast<u32>(z), 2147483647u) ^ stream_mul(s, 1442695041u);
  n = stream_mul(n ^ (n >> 13u), 1274126177u); n = stream_mul(n ^ (n >> 16u), 2246822519u);
  return f32(n ^ (n >> 15u)) / 4294967296.0;
}
// Value noise, -1 to 1; sideways its cells count round after 2^20.
fn heaps_noise(p: vec3f, s: u32) -> f32 {
  let c = floor(p); let t = p - c; let f = t * t * t * (t * (t * 6.0 - 15.0) + 10.0); let i = vec3i(c); let r = 0xfffff;
  let x0 = i.x & r; let x1 = (i.x + 1) & r; let y0 = i.y & r; let y1 = (i.y + 1) & r;
  let a = mix(mix(heaps_hash(x0, y0, i.z, s), heaps_hash(x1, y0, i.z, s), f.x), mix(heaps_hash(x0, y1, i.z, s), heaps_hash(x1, y1, i.z, s), f.x), f.y);
  let b = mix(mix(heaps_hash(x0, y0, i.z + 1, s), heaps_hash(x1, y0, i.z + 1, s), f.x), mix(heaps_hash(x0, y1, i.z + 1, s), heaps_hash(x1, y1, i.z + 1, s), f.x), f.y);
  return 2.0 * mix(a, b, f.z) - 1.0;
}
fn heaps_soft(b: f32) -> f32 { let t = clamp(b * 5.0, 0.0, 1.0); return t * t * (3.0 - 2.0 * t); }
fn heaps_hg(g: f32, c: f32) -> f32 { return 0.0795775 * (1.0 - g * g) / pow(max(1.0 + g * g - 2.0 * g * c, 1e-4), 1.5); }
struct HeapsSeen { light: vec3f, left: f32, far: f32 }   // far: m
// Light from the cloud along a ray, what it lets through, and how far off its light comes from. sun: light on a face square to it at the cloud's height; sky, ground: mean radiance from above and below; u: 0 to 1, where in a step it is asked.
fn heaps_along(o: vec3f, d: vec3f, far: f32, sun: vec3f, sky: vec3f, ground: vec3f, u: f32, steps: u32) -> HeapsSeen {
  let lo = heaps_num(5u); let base = heaps_num(6u); let top = heaps_num(7u); let ext = heaps_num(8u); let rain = heaps_num(9u);
  let dz = select(d.z, 1e-5, abs(d.z) < 1e-5); let a = (lo - o.z) / dz; let b = (top - o.z) / dz;
  let t0 = max(min(a, b), 0.0); let t1 = min(min(max(a, b), far), heaps_num(16u));
  if (t1 <= t0) { return HeapsSeen(vec3f(0.0), 1.0, far); }
  let small = heaps_num(4u) / f32(air.store[0]) * 0.7;
  let c = dot(d, vec3f(heaps_num(12u), heaps_num(13u), heaps_num(14u)));
  var ph: array<f32, 6>; var w0 = 1.0; var k0 = 1.0;
  for (var i = 0u; i < 6u; i++) { ph[i] = (0.75 * heaps_hg(0.85 * w0, c) + 0.25 * heaps_hg(-0.25 * w0, c)) * k0; w0 *= 0.5; k0 *= 0.65; }
  let dt0 = max((t1 - t0) / f32(steps), small);
  var t = t0 + u * dt0; var l = vec3f(0.0); var tr = 1.0; var w = 0.0; var s = 0.0; let shift = heaps_shift();
  for (var i = 0u; i < steps && t < t1 && tr > 0.004; i++) {
    let dt = max(dt0, t * 0.006); let p = o + d * t; let q = vec3f(p.xy + shift, p.z); let at = heaps_spot(q); let body = heaps_relief(at); var e = 0.0;
    if (body > -0.16) {
      // Relief finer than the grid, only where it can be seen.
      var v = body;
      if (t < 2.5e4 && body < 0.32) {
        let k = 1.0 / (small * 2.6);
        v += 0.075 * (1.0 - 2.0 * abs(heaps_noise(q * k, 71u))) - 0.03;
        if (t < 9.0e3) { v += 0.040 * (1.0 - 2.0 * abs(heaps_noise(q * (k * 2.3), 72u))); }
        if (t < 5.0e3) { v += 0.022 * (1.0 - 2.0 * abs(heaps_noise(q * (k * 5.1), 74u))); }
        v *= 1.8;   // the grid smears an edge over a cell; seen from near it is crisper
      }
      e = ext * heaps_soft(v);
    }
    if (rain > 0.0 && p.z < base) { e += rain * heaps_falls(q.xy) * (0.65 + 0.7 * abs(heaps_noise(vec3f(q.xy / 260.0, p.z / 2600.0), 73u))); }
    if (e > 1e-7) {
      let tau = heaps_to_sun(at); var f = 0.0; var g = 1.0;
      for (var j = 0u; j < 6u; j++) { f += ph[j] * exp(-g * tau); g *= 0.45; }
      let ab = heaps_from_top(at); let total = heaps_from_top(heaps_spot(vec3f(q.xy, lo)));
      let src = sun * f + sky * (0.75 * exp(-0.22 * ab) + 0.12) + ground * (0.6 * exp(-0.22 * max(total - ab, 0.0)));
      let k = 1.0 - exp(-e * dt);
      l += src * (tr * k); w += t * tr * k; s += tr * k; tr *= 1.0 - k;
    }
    t += dt;
  }
  return HeapsSeen(l, tr, select(far, w / max(s, 1e-9), s > 1e-4));
}
// The light that falls on the clouds of a ball over the eye, and what the air leaves of a stretch of m metres.
struct HeapsLight { sun: vec3f, sky: vec3f, under: vec3f }
fn heaps_light(b: Ball, eye: vec3f) -> HeapsLight {
  let r = length(eye); let up = eye / r; let h = max(r - b.radius, 0.0); let z = air.mists[3].w + 0.0005 * (heaps_num(6u) + heaps_num(7u)) - 0.000075 * (heaps_num(7u) - heaps_num(6u)) / 1.15;
  var o = HeapsLight(vec3f(0.0), vec3f(0.0), vec3f(0.0));
  for (var k = 0u; k < min(view.sources, 4u); k++) {
    let l = light_at(BodyPoint(b.id, up, -1.0, h), k); let rise = dot(up, l.dir);
    if (k == 0u) { o.sun = l.light * air_beam(z, rise, b.radius); }
    o.sky += l.soft * air_sky(h, rise) / 3.14159265;
    if (k == 0u) { o.under = l.light * air_beam(h, rise, b.radius) * (0.12 * max(rise, 0.0) / 3.14159265); }
  }
  if (heaps_soft_air()) { o.under += 0.12 * o.sky; } else { o.sky *= heaps_share(); o.under = 0.2 * o.sky; }
  return o;
}
fn heaps_clear(b: Ball, eye: vec3f, d: vec3f, m: f32) -> vec3f {
  let h = max(length(eye) - b.radius, 0.0); let rise = dot(eye, d) / length(eye); let t = 0.001 * m; let g = rise * t / air.scale; let falls = air.mists[2].w; let q = rise * t / falls;
  let gas = exp(-h / air.scale) * t * select((1.0 - exp(-g)) / g, 1.0, abs(g) < 1e-3); let dust = air_dust(h) * t * select((1.0 - exp(-q)) / q, 1.0, abs(q) < 1e-3);
  return exp(-(air.gas.rgb * gas + air.taken.rgb * dust));
}
// The open sky with its clouds. sky: the clear one on that ray; low: that of the ray, or of one just over the edge of the world. w: what is left of what lies beyond.
fn heaps_over(b: Ball, eye: vec3f, d: vec3f, sky: vec3f, low: vec3f, u: f32, steps: u32) -> vec4f {
  if (!heaps_there(b.id)) { return vec4f(sky, 1.0); }
  let on = heaps_light(b, eye); let c = heaps_along(heaps_place(eye + b.dir * b.dist), heaps_way(d), 1e9, on.sun, on.sky, on.under, u, steps);
  if (c.left > 0.9995) { return vec4f(sky, 1.0); }
  if (heaps_soft_air()) {
    let was = heaps_free; heaps_free = true;
    let ahead = air_on(b, eye, d, 0.0, 0.001 * min(c.far, 6e4)); heaps_free = was;
    return vec4f(sky * c.left + c.light * ahead.soft + ahead.light * (1.0 - c.left), c.left);
  }
  let q = heaps_clear(b, eye, d, min(c.far, 6e4));
  return vec4f(sky * c.left + (c.light * q + low * (1.0 - q) * 0.8) * (1.0 - c.left), c.left);
}
// Cloud and rain between the eye and land `m` metres off: their light, and what they leave (w).
fn heaps_before(b: Ball, eye: vec3f, d: vec3f, m: f32, u: f32) -> vec4f {
  if (!heaps_there(b.id) || m <= 150.0) { return vec4f(0.0, 0.0, 0.0, 1.0); }
  let on = heaps_light(b, eye); let c = heaps_along(heaps_place(eye + b.dir * b.dist), heaps_way(d), m, on.sun, on.sky, 0.2 * on.sky, u, select(20u, 40u, heaps_soft_air()));
  return vec4f(c.light * heaps_clear(b, eye, d, c.far), c.left);
}
// What a mirror sees that looks this way from a place, km from the ball's middle.
fn heaps_mirrored(b: Ball, at: vec3f, way: vec3f, u: f32) -> vec3f {
  let up = normalize(at); let r = normalize(way + up * max(0.02 - dot(way, up), 0.0));
  heaps_free = true; let sky = air_on(b, at, r, 0.0, 1e30); heaps_free = false;
  return heaps_over(b, at, r, sky.light, sky.light, u, 24u).rgb;
}
// Skin of water after rain (photo-real/src/draw.rs): where it gathers, by the maker's own noise.
fn heaps_grad(h: u32, p: vec3f) -> f32 {
  switch (h & 15u) { case 0u, 12u: { return p.x + p.y; } case 1u, 13u: { return p.y - p.x; } case 2u: { return p.x - p.y; } case 3u: { return -p.x - p.y; } case 4u: { return p.x + p.z; } case 5u: { return p.z - p.x; }
    case 6u: { return p.x - p.z; } case 7u: { return -p.x - p.z; } case 8u: { return p.y + p.z; } case 9u, 14u: { return p.z - p.y; } case 10u: { return p.y - p.z; } default: { return -p.y - p.z; } }
}
fn heaps_mixed(x: i32, y: i32, z: i32, s: u32) -> u32 { var h = stream_mul(bitcast<u32>(x), 0x8da6b343u) ^ stream_mul(bitcast<u32>(y), 0xd8163841u) ^ stream_mul(bitcast<u32>(z), 0xcb1ab31fu) ^ stream_mul(s, 0x9e3779b9u); h = stream_mul(h ^ (h >> 15u), 0x2c1b3c6du); h = stream_mul(h ^ (h >> 12u), 0x297a2d39u); return h ^ (h >> 15u); }
fn heaps_gn(p: vec3f, s: u32) -> f32 {
  let c = floor(p); let t = p - c; let f = t * t * t * (t * (t * 6.0 - 15.0) + 10.0); let i = vec3i(c); var n = array<f32, 2>(0.0, 0.0);
  for (var k = 0; k < 2; k++) { let q = t - vec3f(0.0, 0.0, f32(k)); let z = i.z + k;
    n[k] = mix(mix(heaps_grad(heaps_mixed(i.x, i.y, z, s) >> 7u, q), heaps_grad(heaps_mixed(i.x + 1, i.y, z, s) >> 7u, q - vec3f(1.0, 0.0, 0.0)), f.x),
      mix(heaps_grad(heaps_mixed(i.x, i.y + 1, z, s) >> 7u, q - vec3f(0.0, 1.0, 0.0)), heaps_grad(heaps_mixed(i.x + 1, i.y + 1, z, s) >> 7u, q - vec3f(1.0, 1.0, 0.0)), f.x), f.y); }
  return mix(n[0], n[1], f.z);
}
// x: how whole the skin is, thickest on what lies level; y: the share that stands in shallow pools. p: on the place; up: how level the ground is there.
fn heaps_skin(wet: f32, p: vec2f, up: f32) -> vec2f {
  if (wet <= 0.0) { return vec2f(0.0); }
  let hold = 0.5 + 0.9 * heaps_gn(vec3f(p * 0.55, 0.5), 951u) + 0.4 * heaps_gn(vec3f(p * 2.1, 0.5), 952u);
  let pool = wet * heaps_step(0.55, 0.75, hold) * heaps_step(0.965, 0.99, up);
  return vec2f(wet * max(0.45 + 0.55 * heaps_step(0.2, 0.9, up), pool), pool);
}
// The mountain lake's water (photo-real/src/lake.rs `ripple`): fourteen small waves from a faint breeze that comes in puffs. `LAKE_WAVES` are the numbers of its waves that do not depend on the place, as the core says
// them (src/ground/valley/src/lake.rs `waves`; tests/unit/pictures.test.ts holds them to it): length, m, way x and y, slope, phase.
// What its water has: 0 nothing of its own, 1 these waves, 2 those of a wind (heaps_waves).
fn heaps_ripples(body: u32) -> f32 { return select(0.0, air.mists[5].z, heaps_on(body)); }
const LAKE = 700u;
const LAKE_WAVES = array<f32, 70>(
  1.525065, 0.01716752, 0.9998526, 0.0072, 2.677969,
  1.1996, 0.55594, 0.8312224, 0.008175691, 2.564644,
  0.7247264, -0.6911672, 0.7226949, 0.01182785, 2.671036,
  0.4975027, -0.1212894, 0.9926172, 0.01344136, 3.894585,
  0.4079853, 0.7039527, 0.7102469, 0.01390609, 0.0003155494,
  0.2251504, 0.01663866, 0.9998615, 0.01439202, 2.971674,
  0.1913722, -0.6015662, 0.7988229, 0.0144, 0.6324134,
  0.1331312, -0.259748, 0.9656764, 0.0144, 3.006421,
  0.07699189, 0.5647068, 0.8252916, 0.0144, 4.554438,
  0.06581829, 0.9810342, 0.1938349, 0.0144, 5.067394,
  0.0476029, 0.6470206, 0.7624725, 0.0144, 3.148929,
  0.02908654, 0.7978151, 0.6029022, 0.0144, 4.473732,
  0.02325603, 0.340185, 0.9403585, 0.0144, 1.681861,
  0.01294974, -0.09083695, 0.9958658, 0.0144, 0.8861585,
);
struct Ripple { high: f32, slope: vec2f, spread: f32 }
// Height, m, and slopes at a place; waves shorter than twice `fp` left out, whose slopes are in the spread.
fn heaps_ripple(p: vec2f, fp: f32) -> Ripple {
  let puff = 0.16 + 0.5 * heaps_step(30.0, 6.0, length(p)) + 0.45 * heaps_step(-0.25, 0.60, heaps_gn(vec3f(p.x / 150.0, p.y / 60.0, 0.5), LAKE + 40u) + 0.5 * heaps_gn(vec3f(p.x / 34.0, p.y / 16.0, 0.5), LAKE + 41u) + 0.25 * heaps_gn(vec3f(p.x / 9.0, p.y / 5.0, 0.5), LAKE + 45u));
  var o = Ripple(0.0, vec2f(0.0), 0.0);
  for (var i = 0u; i < 14u; i++) {
    let l = LAKE_WAVES[5u * i]; let way = vec2f(LAKE_WAVES[5u * i + 1u], LAKE_WAVES[5u * i + 2u]); let w = heaps_step(0.8, 5.0, l / fp);
    let g = 0.6 + heaps_gn(vec3f(p / (l * 7.0), f32(i) + 0.5), LAKE + 44u); let q = puff * LAKE_WAVES[5u * i + 3u] * g;
    if (w > 0.0) {
      let k = 6.2832 / l; let a = k * dot(p, way) + LAKE_WAVES[5u * i + 4u] + 2.4 * heaps_gn(vec3f(p / (l * 5.0), f32(i)), LAKE + 43u);
      o.high += w * q / k * sin(a); o.slope += way * (w * q * cos(a));
    }
    o.spread += (1.0 - w * w) * 0.5 * q * q;
  }
  o.spread = sqrt(o.spread); return o;
}
// Sunlight that the waves gather on a bed `deep` m down, over that under still water (`net` there). sun: the way to it on the place.
fn heaps_lake_net(at: vec2f, deep: f32, sun: vec2f) -> f32 {
  if (deep < 0.02) { return 1.0; }
  let p = at + sun * (deep / 1.333); let e = 0.02 + 0.02 * deep;
  let a = heaps_ripple(p + vec2f(e, 0.0), e).slope; let b = heaps_ripple(p - vec2f(e, 0.0), e).slope; let c = heaps_ripple(p + vec2f(0.0, e), e).slope; let f = heaps_ripple(p - vec2f(0.0, e), e).slope;
  let q = 0.25 * deep / (2.0 * e); let j = abs((1.0 - q * (a.x - b.x)) * (1.0 - q * (c.y - f.y)) - q * q * (c.x - f.x) * (a.y - b.y)); let blur = 0.13 + 0.05 * deep;
  return 0.45 + 0.55 * min(1.0 / sqrt(j * j + blur * blur), 4.5);
}
// Waves of a wind on a small water (src/ground/pictures/waves.ts; cloud/cinematic-light, light/water.rs `slope` and living-ground/lit.rs `calm`), whose numbers lie behind the grid in the store.
// t: s. Waves shorter than about two of `fp` are left out, and their slopes are in the spread. The water between keeps still where the wind does not find it.
const HEAPS_WAVES = 44u;
fn heaps_waves(p: vec2f, fp: f32, t: f32) -> Ripple {
  var o = Ripple(0.0, vec2f(0.0), 0.0); let first = air.store[17]; let at = p + vec2f(heaps_num(19u), heaps_num(20u));
  for (var i = 0u; i < HEAPS_WAVES; i++) {
    let w = first + 5u * i; let k = vec2f(heaps_num(w), heaps_num(w + 1u)); let slope = heaps_num(w + 2u); let l = length(k);
    let v = heaps_step(1.2, 4.0, 6.2831853 / (l * max(fp, 1e-5)));
    if (v > 0.0) { let a = dot(k, at) + heaps_num(w + 3u) - heaps_num(w + 4u) * t; o.slope += k / l * (cos(a) * slope * v); o.high += sin(a) * slope * v / l; }
    o.spread += (1.0 - v * v) * 0.25 * slope * slope;
  }
  let still = heaps_num(18u); var calm = 1.0;
  if (still > 0.0) { calm = 1.0 - still * (1.0 - 0.8 * heaps_step(0.55, 1.05, 0.5 + 0.7 * mist_noise(vec3f(at.x / 34.0, at.y / 13.0, 0.5)) + 0.35 * mist_noise(vec3f(at.x / 9.0, at.y / 4.0, 4.5)))); }
  o.high *= calm; o.slope *= calm; o.spread = sqrt(o.spread) * calm; return o;
}
// Of the sky's light in the air: under trees little of it is left, and that came through leaves (photo-real/src/air.rs `glow`). far: km from the eye.
fn heaps_under(body: u32, far: f32) -> vec3f { if (heaps_on(body) && air.mists[4].w < 1.0 && far < 0.2) { return vec3f(0.8, 1.0, 0.55) * air.mists[4].w; } return vec3f(1.0); }
// The stars of a moonlit picture (living-ground/main.rs `stars`), over the mean light of its sky. d: on the place; wide: angle of a pixel. A star narrower than that is spread over it, with the same light.
fn heaps_chance(c: vec3f, s: f32) -> f32 { return 0.5 + 0.65 * mist_noise(vec3f(c.x * 1.37 + s, c.y * 1.61 + 0.5, c.z * 1.19 + 0.25)); }
fn heaps_star(d: vec3f, wide: f32) -> vec3f {
  let c = floor(d * 190.0); let u = heaps_chance(c, 0.31); if (u < 0.80) { return vec3f(0.0); }
  let at = normalize((c + vec3f(heaps_chance(c, 7.1), heaps_chance(c, 13.3), heaps_chance(c, 19.7))) / 190.0); let r = max(0.00042, 0.6 * wide); let e = length(d - at) / r;
  if (e > 4.0) { return vec3f(0.0); }
  let q = 0.00042 / r;
  return mix(vec3f(1.15, 0.95, 0.75), vec3f(0.80, 0.95, 1.25), heaps_chance(c, 23.9)) * ((pow((u - 0.80) * 5.0, 5.0) * 6.0 + 0.10) * exp(-e * e) * q * q);
}
fn heaps_stars(b: Ball, eye: vec3f, d: vec3f, wide: f32) -> vec3f {
  if (!heaps_on(b.id) || air.store[21] == 0u || dot(d, normalize(eye)) < 0.0) { return vec3f(0.0); }
  return heaps_star(heaps_way(d), wide) * (heaps_num(21u) * dot(heaps_light(b, eye).sky, vec3f(0.2126, 0.7152, 0.0722)));
}
